"""FlowPilot Usage Metering & Billing Service: Idempotent action metering, KES cost calculation, and plan entitlements."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models.flowpilot import (
    FpAiExecutionLog,
    FpBillingEvent,
    FpBillingSubscription,
    FpCustomerCase,
    FpIntegrationConnection,
    FpSupplierInvoice,
    FpUsageMeterRecord,
    FpWorkflowDefinition,
)

PLAN_CATALOG: dict[str, dict[str, Any]] = {
    "Starter": {
        "monthly_price": Decimal("5000.00"),
        "ai_actions_limit": 200,
        "workflow_runs_limit": 400,
        "cases_limit": 250,
        "invoices_limit": 100,
        "workflows_limit": 5,
        "integrations_limit": 3,
        "monthly_spend_cap": Decimal("15000.00"),
    },
    "Growth": {
        "monthly_price": Decimal("15000.00"),
        "ai_actions_limit": 500,
        "workflow_runs_limit": 1000,
        "cases_limit": 1000,
        "invoices_limit": 500,
        "workflows_limit": 20,
        "integrations_limit": 10,
        "monthly_spend_cap": Decimal("50000.00"),
    },
    "Business": {
        "monthly_price": Decimal("45000.00"),
        "ai_actions_limit": 2500,
        "workflow_runs_limit": 5000,
        "cases_limit": 5000,
        "invoices_limit": 2500,
        "workflows_limit": 100,
        "integrations_limit": 30,
        "monthly_spend_cap": Decimal("150000.00"),
    },
    "Enterprise": {
        "monthly_price": Decimal("120000.00"),
        "ai_actions_limit": 25000,
        "workflow_runs_limit": 50000,
        "cases_limit": 50000,
        "invoices_limit": 25000,
        "workflows_limit": 500,
        "integrations_limit": 100,
        "monthly_spend_cap": Decimal("500000.00"),
    },
}

# Approximate KES per 1M tokens (using 130 KES/USD baseline)
_PROVIDER_RATES_KES: dict[str, tuple[Decimal, Decimal]] = {
    "OPENAI": (Decimal("0.000020"), Decimal("0.000078")),
    "ANTHROPIC": (Decimal("0.000032"), Decimal("0.000160")),
    "GROQ": (Decimal("0.000008"), Decimal("0.000016")),
}


def compute_token_cost_kes(provider: str, input_tokens: int, output_tokens: int) -> Decimal:
    base_prov = (provider or "OPENAI").split("_")[0].upper()
    in_rate, out_rate = _PROVIDER_RATES_KES.get(base_prov, (Decimal("0.000020"), Decimal("0.000078")))
    total = (Decimal(max(0, input_tokens)) * in_rate) + (Decimal(max(0, output_tokens)) * out_rate)
    return total.quantize(Decimal("0.000001"))


def get_or_create_subscription(db: Session, business_id: uuid.UUID) -> FpBillingSubscription:
    sub = db.scalar(select(FpBillingSubscription).where(FpBillingSubscription.business_id == business_id))
    if sub is None:
        now = datetime.now(timezone.utc)
        spec = PLAN_CATALOG["Growth"]
        sub = FpBillingSubscription(
            business_id=business_id,
            plan_tier="Growth",
            status="ACTIVE",
            currency="KES",
            monthly_price=spec["monthly_price"],
            ai_actions_limit=spec["ai_actions_limit"],
            workflow_runs_limit=spec["workflow_runs_limit"],
            monthly_spend_cap=spec["monthly_spend_cap"],
            current_period_start=now,
            current_period_end=now + timedelta(days=30),
        )
        db.add(sub)
        db.flush()
        db.add(
            FpBillingEvent(
                business_id=business_id,
                event_type="PLAN_ACTIVATED",
                description="Growth workspace plan activated",
                amount=spec["monthly_price"],
                currency="KES",
                status="RECORDED",
            )
        )
        db.flush()
    return sub


def record_usage_meter(
    db: Session,
    *,
    business_id: uuid.UUID,
    action_id: str,
    action_type: str,
    entity_type: str = "",
    entity_id: uuid.UUID | None = None,
    workflow_id: uuid.UUID | None = None,
    provider: str = "SYSTEM",
    model_name: str = "",
    input_tokens: int = 0,
    output_tokens: int = 0,
    execution_status: str = "SUCCESS",
    cost_amount: Decimal | None = None,
    currency: str = "KES",
) -> tuple[FpUsageMeterRecord, bool]:
    """Idempotently persist a usage meter record using stable (business_id, action_id)."""
    existing = db.scalar(
        select(FpUsageMeterRecord).where(
            FpUsageMeterRecord.business_id == business_id,
            FpUsageMeterRecord.action_id == action_id,
        )
    )
    if existing is not None:
        return existing, True

    computed_cost = (
        cost_amount.quantize(Decimal("0.000001"))
        if cost_amount is not None
        else compute_token_cost_kes(provider, input_tokens, output_tokens)
    )
    rec = FpUsageMeterRecord(
        business_id=business_id,
        action_id=action_id,
        action_type=action_type,
        workflow_id=workflow_id,
        entity_type=entity_type,
        entity_id=entity_id,
        provider=provider,
        model_name=model_name,
        input_tokens=max(0, input_tokens),
        output_tokens=max(0, output_tokens),
        execution_status=execution_status,
        cost_amount=computed_cost,
        currency=currency,
    )
    db.add(rec)
    db.flush()
    return rec, False


def enforce_usage_entitlement(db: Session, business_id: uuid.UUID, metric: str = "ai_actions") -> None:
    """Enforce plan limits against rolling 30-day persisted usage records."""
    sub = get_or_create_subscription(db, business_id)
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    if metric == "workflow_runs":
        used = (
            db.scalar(
                select(func.count())
                .select_from(FpUsageMeterRecord)
                .where(
                    FpUsageMeterRecord.business_id == business_id,
                    FpUsageMeterRecord.action_type == "WORKFLOW_EXECUTE",
                    FpUsageMeterRecord.recorded_at >= cutoff,
                )
            )
            or 0
        )
        if used >= sub.workflow_runs_limit:
            raise HTTPException(
                status.HTTP_402_PAYMENT_REQUIRED,
                f"30-day workflow execution limit ({sub.workflow_runs_limit}) reached on {sub.plan_tier} plan.",
            )
    else:
        used = (
            db.scalar(
                select(func.count())
                .select_from(FpUsageMeterRecord)
                .where(
                    FpUsageMeterRecord.business_id == business_id,
                    FpUsageMeterRecord.action_type != "WORKFLOW_EXECUTE",
                    FpUsageMeterRecord.recorded_at >= cutoff,
                )
            )
            or 0
        )
        if used >= sub.ai_actions_limit:
            raise HTTPException(
                status.HTTP_402_PAYMENT_REQUIRED,
                f"30-day AI action limit ({sub.ai_actions_limit}) reached on {sub.plan_tier} plan.",
            )


def get_rolling_30d_billing_summary(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
    sub = get_or_create_subscription(db, business_id)
    spec = PLAN_CATALOG.get(sub.plan_tier, PLAN_CATALOG["Growth"])
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)

    meter_rows = list(
        db.scalars(
            select(FpUsageMeterRecord)
            .where(FpUsageMeterRecord.business_id == business_id, FpUsageMeterRecord.recorded_at >= cutoff)
            .order_by(FpUsageMeterRecord.recorded_at)
        ).all()
    )

    ai_rows = [r for r in meter_rows if r.action_type != "WORKFLOW_EXECUTE"]
    wf_rows = [r for r in meter_rows if r.action_type == "WORKFLOW_EXECUTE"]

    # Daily 30-day series
    daily_map: dict[str, dict[str, Any]] = {}
    for offset in range(29, -1, -1):
        day = (datetime.now(timezone.utc) - timedelta(days=offset)).date().isoformat()
        daily_map[day] = {"date": day, "actions": 0, "tokens": 0, "cost_kes": 0.0}
    for r in meter_rows:
        d_key = (r.recorded_at or datetime.now(timezone.utc)).date().isoformat()
        if d_key not in daily_map:
            daily_map[d_key] = {"date": d_key, "actions": 0, "tokens": 0, "cost_kes": 0.0}
        daily_map[d_key]["actions"] += 1
        daily_map[d_key]["tokens"] += int(r.input_tokens or 0) + int(r.output_tokens or 0)
        daily_map[d_key]["cost_kes"] = round(daily_map[d_key]["cost_kes"] + float(r.cost_amount or 0), 4)

    # Provider cost breakdown
    prov_acc: dict[tuple[str, str], dict[str, Any]] = defaultdict(
        lambda: {"provider": "", "model_name": "", "actions": 0, "input_tokens": 0, "output_tokens": 0, "cost_kes": 0.0}
    )
    for r in meter_rows:
        key = (r.provider or "SYSTEM", r.model_name or "default")
        bucket = prov_acc[key]
        bucket["provider"] = key[0]
        bucket["model_name"] = key[1]
        bucket["actions"] += 1
        bucket["input_tokens"] += int(r.input_tokens or 0)
        bucket["output_tokens"] += int(r.output_tokens or 0)
        bucket["cost_kes"] = round(bucket["cost_kes"] + float(r.cost_amount or 0), 4)

    cases_count = db.scalar(
        select(func.count()).select_from(FpCustomerCase).where(
            FpCustomerCase.business_id == business_id,
            FpCustomerCase.created_at >= cutoff,
        )
    ) or 0
    invoices_count = db.scalar(
        select(func.count()).select_from(FpSupplierInvoice).where(
            FpSupplierInvoice.business_id == business_id,
            FpSupplierInvoice.created_at >= cutoff,
        )
    ) or 0
    workflows_count = db.scalar(
        select(func.count()).select_from(FpWorkflowDefinition).where(FpWorkflowDefinition.business_id == business_id)
    ) or 0
    integrations_count = db.scalar(
        select(func.count()).select_from(FpIntegrationConnection).where(FpIntegrationConnection.business_id == business_id)
    ) or 0

    ai_actions_30d = len(ai_rows)
    workflow_runs_30d = len(wf_rows)
    input_tokens_30d = sum(int(r.input_tokens or 0) for r in meter_rows)
    output_tokens_30d = sum(int(r.output_tokens or 0) for r in meter_rows)
    total_cost_kes = round(sum(float(r.cost_amount or 0) for r in meter_rows), 4)

    warnings: list[str] = []
    if sub.ai_actions_limit > 0 and ai_actions_30d >= int(sub.ai_actions_limit * 0.8):
        warnings.append(f"AI actions at {ai_actions_30d}/{sub.ai_actions_limit} ({round((ai_actions_30d / sub.ai_actions_limit) * 100)}%).")
    if sub.workflow_runs_limit > 0 and workflow_runs_30d >= int(sub.workflow_runs_limit * 0.8):
        warnings.append(f"Workflow runs at {workflow_runs_30d}/{sub.workflow_runs_limit}.")
    if sub.monthly_spend_cap > 0 and Decimal(str(total_cost_kes)) >= sub.monthly_spend_cap * Decimal("0.8"):
        warnings.append(f"30-day AI compute spend KSh {total_cost_kes:,.2f} approaching cap KSh {float(sub.monthly_spend_cap):,.2f}.")

    events = list(
        db.scalars(
            select(FpBillingEvent)
            .where(FpBillingEvent.business_id == business_id)
            .order_by(desc(FpBillingEvent.created_at))
            .limit(20)
        ).all()
    )

    return {
        "plan_name": sub.plan_tier,
        "subscription_status": sub.status,
        "currency": sub.currency,
        "monthly_price": float(sub.monthly_price),
        "monthly_spend_cap": float(sub.monthly_spend_cap),
        "usage": {
            "ai_actions_30d": ai_actions_30d,
            "ai_actions_limit": sub.ai_actions_limit,
            "workflow_runs_30d": workflow_runs_30d,
            "workflow_runs_limit": sub.workflow_runs_limit,
            "input_tokens_30d": input_tokens_30d,
            "output_tokens_30d": output_tokens_30d,
            "total_tokens_30d": input_tokens_30d + output_tokens_30d,
            "ai_cost_usd_30d": total_cost_kes,
            "ai_cost_kes_30d": total_cost_kes,
            "cases_30d": int(cases_count),
            "cases_limit": spec["cases_limit"],
            "invoices_30d": int(invoices_count),
            "invoices_limit": spec["invoices_limit"],
            "workflows_count": int(workflows_count),
            "workflows_limit": spec["workflows_limit"],
            "integrations_count": int(integrations_count),
            "integrations_limit": spec["integrations_limit"],
        },
        "daily_series": list(daily_map.values()),
        "provider_breakdown": list(prov_acc.values()),
        "warnings": warnings,
        "billing_events": [
            {
                "id": str(e.id),
                "event_type": e.event_type,
                "description": e.description,
                "amount": float(e.amount),
                "currency": e.currency,
                "status": e.status,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in events
        ],
        "plans": [
            {
                "tier": k,
                "monthly_price": float(v["monthly_price"]),
                "ai_actions_limit": v["ai_actions_limit"],
                "workflow_runs_limit": v["workflow_runs_limit"],
                "monthly_spend_cap": float(v["monthly_spend_cap"]),
            }
            for k, v in PLAN_CATALOG.items()
        ],
    }
