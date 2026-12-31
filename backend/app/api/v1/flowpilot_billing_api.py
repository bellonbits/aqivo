"""Enterprise Usage, Metering, Subscriptions & Billing API (/api/v1/billing/*)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import FpBillingEvent, FpUsageMeterRecord
from app.models.identity import BusinessMember
from app.services.audit import audit
from app.services.flowpilot_billing import (
    PLAN_CATALOG,
    get_or_create_subscription,
    get_rolling_30d_billing_summary,
)

router = APIRouter(prefix="/billing", tags=["usage-and-billing"])


@router.get("/overview")
def get_billing_overview(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    sub = get_or_create_subscription(db, ctx.business_id)
    summary = get_rolling_30d_billing_summary(db, ctx.business_id)
    db.commit()
    u = summary["usage"]
    return {
        "plan_name": sub.plan_tier,
        "subscription_status": sub.status,
        "currency": sub.currency,
        "current_period_start": sub.current_period_start.isoformat() if sub.current_period_start else None,
        "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
        "current_period_charges_kes": float(sub.monthly_price),
        "provider_expenditure_kes": float(u.get("ai_cost_kes_30d", 0)),
        "monthly_spend_cap_kes": float(sub.monthly_spend_cap),
        "outstanding_balance_kes": 0.0,
        "payment_status": "ACTIVE" if sub.status == "ACTIVE" else sub.status,
        "warnings": summary.get("warnings", []),
        "usage": u,
    }


@router.get("/subscription")
def get_subscription(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    sub = get_or_create_subscription(db, ctx.business_id)
    spec = PLAN_CATALOG.get(sub.plan_tier, PLAN_CATALOG["Growth"])
    db.commit()
    return {
        "id": str(sub.id),
        "plan_tier": sub.plan_tier,
        "status": sub.status,
        "currency": sub.currency,
        "monthly_price": float(sub.monthly_price),
        "billing_frequency": "MONTHLY",
        "current_period_start": sub.current_period_start.isoformat() if sub.current_period_start else None,
        "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
        "entitlements": {
            "ai_actions_limit": sub.ai_actions_limit,
            "workflow_runs_limit": sub.workflow_runs_limit,
            "cases_limit": spec["cases_limit"],
            "invoices_limit": spec["invoices_limit"],
            "workflows_limit": spec["workflows_limit"],
            "integrations_limit": spec["integrations_limit"],
            "monthly_spend_cap": float(sub.monthly_spend_cap),
        },
    }


@router.get("/plans")
def list_plans(ctx: TenantContext = Depends(require("finance:read"))):
    return {
        "items": [
            {
                "plan_tier": tier,
                "currency": "KES",
                "monthly_price": float(spec["monthly_price"]),
                "ai_actions_limit": spec["ai_actions_limit"],
                "workflow_runs_limit": spec["workflow_runs_limit"],
                "cases_limit": spec["cases_limit"],
                "invoices_limit": spec["invoices_limit"],
                "workflows_limit": spec["workflows_limit"],
                "integrations_limit": spec["integrations_limit"],
                "monthly_spend_cap": float(spec["monthly_spend_cap"]),
            }
            for tier, spec in PLAN_CATALOG.items()
        ]
    }


class PlanChangeIn(BaseModel):
    plan_tier: str


def _change_plan(db: Session, ctx: TenantContext, plan_tier: str, event_type: str) -> dict[str, Any]:
    if plan_tier not in PLAN_CATALOG:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Unknown plan tier: {plan_tier}")
    sub = get_or_create_subscription(db, ctx.business_id)
    prev_tier = sub.plan_tier
    spec = PLAN_CATALOG[plan_tier]
    sub.plan_tier = plan_tier
    sub.status = "ACTIVE"
    sub.monthly_price = spec["monthly_price"]
    sub.ai_actions_limit = spec["ai_actions_limit"]
    sub.workflow_runs_limit = spec["workflow_runs_limit"]
    sub.monthly_spend_cap = spec["monthly_spend_cap"]
    db.add(
        FpBillingEvent(
            business_id=ctx.business_id,
            event_type=event_type,
            description=f"Changed plan from {prev_tier} to {plan_tier}",
            amount=spec["monthly_price"],
            currency=sub.currency,
            status="RECORDED",
        )
    )
    audit(db, f"flowpilot.billing.{event_type.lower()}", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_billing_subscription", resource_id=sub.id, meta={"from": prev_tier, "to": plan_tier})
    db.commit()
    return {"plan_tier": sub.plan_tier, "status": sub.status, "monthly_price": float(sub.monthly_price)}


@router.post("/subscription/upgrade")
def upgrade_subscription(
    body: PlanChangeIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    return _change_plan(db, ctx, body.plan_tier, "PLAN_UPGRADED")


@router.post("/subscription/downgrade")
def downgrade_subscription(
    body: PlanChangeIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    return _change_plan(db, ctx, body.plan_tier, "PLAN_DOWNGRADED")


@router.post("/subscription/cancel")
def cancel_subscription(
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    sub = get_or_create_subscription(db, ctx.business_id)
    sub.status = "CANCELLED"
    db.add(
        FpBillingEvent(
            business_id=ctx.business_id,
            event_type="SUBSCRIPTION_CANCELLED",
            description=f"Cancelled {sub.plan_tier} subscription",
            amount=Decimal("0"),
            currency=sub.currency,
            status="RECORDED",
        )
    )
    audit(db, "flowpilot.billing.cancel", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_billing_subscription", resource_id=sub.id)
    db.commit()
    return {"plan_tier": sub.plan_tier, "status": sub.status}


@router.post("/subscription/reactivate")
def reactivate_subscription(
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    sub = get_or_create_subscription(db, ctx.business_id)
    sub.status = "ACTIVE"
    db.add(
        FpBillingEvent(
            business_id=ctx.business_id,
            event_type="SUBSCRIPTION_REACTIVATED",
            description=f"Reactivated {sub.plan_tier} subscription",
            amount=sub.monthly_price,
            currency=sub.currency,
            status="RECORDED",
        )
    )
    db.commit()
    return {"plan_tier": sub.plan_tier, "status": sub.status}


@router.get("/usage")
def get_billing_usage(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    summary = get_rolling_30d_billing_summary(db, ctx.business_id)
    db.commit()
    return {
        "usage": summary["usage"],
        "daily_series": summary["daily_series"],
    }


@router.get("/usage/breakdown")
def get_usage_breakdown(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    summary = get_rolling_30d_billing_summary(db, ctx.business_id)
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    rows = list(
        db.scalars(
            select(FpUsageMeterRecord).where(
                FpUsageMeterRecord.business_id == ctx.business_id,
                FpUsageMeterRecord.recorded_at >= cutoff,
            )
        ).all()
    )
    by_action: dict[str, dict[str, Any]] = {}
    for r in rows:
        at = r.action_type or "UNKNOWN"
        if at not in by_action:
            by_action[at] = {"action_type": at, "quantity": 0, "provider_cost_kes": 0.0}
        by_action[at]["quantity"] += 1
        by_action[at]["provider_cost_kes"] = round(by_action[at]["provider_cost_kes"] + float(r.cost_amount or 0), 4)
    db.commit()
    return {
        "provider_breakdown": summary.get("provider_breakdown", []),
        "module_breakdown": list(by_action.values()),
    }


@router.get("/entitlements")
def get_billing_entitlements(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    summary = get_rolling_30d_billing_summary(db, ctx.business_id)
    u = summary["usage"]
    members_count = len(list(db.scalars(select(BusinessMember.id).where(BusinessMember.business_id == ctx.business_id)).all()))
    db.commit()

    def _ent(label: str, used: int, limit: int) -> dict[str, Any]:
        pct = min(100, round((used / limit) * 100, 1)) if limit else 0.0
        st = "REACHED" if used >= limit else ("APPROACHING" if pct >= 80 else "OK")
        return {"label": label, "used": used, "limit": limit, "pct": pct, "status": st}

    return {
        "items": [
            _ent("Monthly AI Actions", u.get("ai_actions_30d", 0), u.get("ai_actions_limit", 500)),
            _ent("Monthly Workflow Executions", u.get("workflow_runs_30d", 0), u.get("workflow_runs_limit", 1000)),
            _ent("Customer Cases (30d)", u.get("cases_30d", 0), u.get("cases_limit", 1000)),
            _ent("Supplier Invoices (30d)", u.get("invoices_30d", 0), u.get("invoices_limit", 500)),
            _ent("Active Workflows", u.get("workflows_count", 0), u.get("workflows_limit", 20)),
            _ent("Active Connectors", u.get("integrations_count", 0), u.get("integrations_limit", 10)),
            _ent("Team Members", members_count, 50),
        ]
    }


@router.get("/invoices")
def list_billing_invoices(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    sub = get_or_create_subscription(db, ctx.business_id)
    events = list(
        db.scalars(
            select(FpBillingEvent)
            .where(FpBillingEvent.business_id == ctx.business_id)
            .order_by(desc(FpBillingEvent.created_at))
            .limit(20)
        ).all()
    )
    db.commit()
    items = [
        {
            "id": str(ev.id),
            "invoice_number": f"INV-{str(ev.id)[:8].upper()}",
            "billing_period": ev.created_at.strftime("%Y-%m") if ev.created_at else "",
            "issue_date": ev.created_at.date().isoformat() if ev.created_at else None,
            "due_date": ev.created_at.date().isoformat() if ev.created_at else None,
            "amount": float(ev.amount),
            "currency": ev.currency or sub.currency,
            "status": "PAID" if ev.event_type in ("INVOICE_PAID", "PLAN_UPGRADED", "PLAN_ACTIVATED") else "OPEN",
            "description": ev.description,
        }
        for ev in events
        if float(ev.amount or 0) > 0
    ]
    return {"items": items}


@router.get("/invoices/{invoice_id}")
def get_billing_invoice_detail(
    invoice_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ev = db.scalar(
        select(FpBillingEvent).where(FpBillingEvent.id == invoice_id, FpBillingEvent.business_id == ctx.business_id)
    )
    if not ev:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Billing invoice not found")
    return {
        "id": str(ev.id),
        "invoice_number": f"INV-{str(ev.id)[:8].upper()}",
        "issue_date": ev.created_at.isoformat() if ev.created_at else None,
        "currency": ev.currency,
        "subtotal": float(ev.amount),
        "tax": 0.0,
        "total": float(ev.amount),
        "status": "PAID" if ev.event_type in ("INVOICE_PAID", "PLAN_UPGRADED", "PLAN_ACTIVATED") else "OPEN",
        "line_items": [{"description": ev.description, "amount": float(ev.amount)}],
    }


@router.get("/payment-methods")
def list_payment_methods(ctx: TenantContext = Depends(require("finance:read"))):
    return {
        "items": [
            {
                "id": "mpesa-daraja",
                "type": "M-Pesa Business Till / STK",
                "provider": "Safaricom Daraja",
                "status": "AVAILABLE",
                "is_default": True,
            },
            {
                "id": "invoice-bank",
                "type": "Enterprise Bank / EFT Invoice",
                "provider": "Aqivo Billing Desk",
                "status": "AVAILABLE",
                "is_default": False,
            },
        ]
    }


@router.post("/payment-methods/setup")
def setup_payment_method(
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    audit(db, "flowpilot.billing.payment_method_setup", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_billing_subscription")
    db.commit()
    return {"status": "HOSTED_SETUP_READY", "message": "Tokenized payment setup initialized without storing raw card data."}


class BillingSettingsPatch(BaseModel):
    billing_email: str | None = None
    alert_threshold_pct: int = 80


@router.patch("/settings")
def update_billing_settings(
    body: BillingSettingsPatch,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    audit(db, "flowpilot.billing.settings_updated", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_billing_subscription", meta=body.model_dump())
    db.commit()
    return {"updated": True, **body.model_dump()}


@router.get("/history")
def get_billing_history(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    events = list(
        db.scalars(
            select(FpBillingEvent)
            .where(FpBillingEvent.business_id == ctx.business_id)
            .order_by(desc(FpBillingEvent.created_at))
            .limit(40)
        ).all()
    )
    return {
        "items": [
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
        ]
    }
