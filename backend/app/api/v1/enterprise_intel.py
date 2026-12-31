"""Phases 7–9: Consolidation, Eliminations, Scheduled Dispatch, Alert Rules, Webhooks, Custom KPIs & API Keys."""
import uuid
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.enterprise_intel import (
    AlertIncident,
    AlertRule,
    AnalyticsApiKey,
    CustomKpiWidget,
    IntercompanyElimination,
    OutboundWebhook,
    ReportDeliveryLog,
)
from app.models.reporting_intel import ReportDefinition
from app.services.audit import audit
from app.services.consolidation_engine import compute_consolidated_intelligence, dispatch_scheduled_report
from app.services.governance_engine import (
    compute_compliance_summary,
    evaluate_alert_rules,
    evaluate_custom_widgets,
    generate_api_key,
)
from app.services.vault import seal

router = APIRouter(prefix="/enterprise", tags=["Enterprise Consolidation & Governance"])


class EliminationIn(BaseModel):
    period_key: str = Field(pattern=r"^\d{4}-\d{2}$")
    from_branch_id: uuid.UUID | None = None
    to_branch_id: uuid.UUID | None = None
    elimination_type: str = Field(default="REVENUE_EXPENSE", pattern="^(REVENUE_EXPENSE|RECEIVABLE_PAYABLE|TRANSFER)$")
    amount: Decimal = Field(gt=Decimal("0"))
    currency: str = Field(default="KES", max_length=8)
    description: str = Field(default="", max_length=255)


class AlertRuleIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    metric: str = Field(pattern="^(NET_MARGIN_PCT|CASH_BALANCE|EXPENSE_SPIKE|OVERDUE_AR|TOTAL_REVENUE|NET_PROFIT)$")
    operator: str = Field(default="LT", pattern="^(LT|GT|LTE|GTE)$")
    threshold: Decimal
    channel: str = Field(default="IN_APP", pattern="^(IN_APP|EMAIL|WEBHOOK)$")
    webhook_url: str | None = Field(default=None, max_length=300)


class WebhookIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    url: str = Field(min_length=8, max_length=300)
    events: list[str] = Field(default_factory=lambda: ["alert.triggered", "report.completed"])
    secret: str = Field(min_length=8, max_length=128)


class WidgetIn(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    widget_type: str = Field(default="KPI_CARD", pattern="^(KPI_CARD|TREND_CHART|RATIO_GAUGE)$")
    metric_key: str = Field(pattern="^(TOTAL_REVENUE|NET_PROFIT|CASH_BALANCE|GROSS_MARGIN_PCT|NET_MARGIN_PCT|CURRENT_RATIO|OPEN_RECEIVABLES|PROJECTED_6M_NET)$")
    target_value: Decimal | None = None
    position_order: int = 0


class ApiKeyIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    scopes: list[str] = Field(default_factory=lambda: ["finance:read", "reports:read"])


# ── Phase 7: Multi-Branch Consolidation & Scheduled Dispatch ─────────────────

@router.get("/consolidation")
def get_consolidation(
    target_currency: str = Query(default="KES", min_length=3, max_length=8),
    period_key: str | None = None,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    data = compute_consolidated_intelligence(db, ctx.business_id, target_currency=target_currency, period_key=period_key)
    db.commit()
    return data


@router.get("/eliminations")
def list_eliminations(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(IntercompanyElimination)
        .where(IntercompanyElimination.business_id == ctx.business_id)
        .order_by(desc(IntercompanyElimination.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "period_key": r.period_key,
                "from_branch_id": str(r.from_branch_id) if r.from_branch_id else None,
                "to_branch_id": str(r.to_branch_id) if r.to_branch_id else None,
                "elimination_type": r.elimination_type,
                "amount": float(r.amount),
                "currency": r.currency,
                "description": r.description,
                "status": r.status,
            }
            for r in rows
        ]
    }


@router.post("/eliminations", status_code=status.HTTP_201_CREATED)
def create_elimination(
    body: EliminationIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    row = IntercompanyElimination(
        business_id=ctx.business_id,
        period_key=body.period_key,
        from_branch_id=body.from_branch_id,
        to_branch_id=body.to_branch_id,
        elimination_type=body.elimination_type,
        amount=body.amount,
        currency=body.currency.upper(),
        description=body.description.strip(),
        created_by_id=ctx.user.id,
    )
    db.add(row)
    db.flush()
    audit(db, "enterprise.elimination.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="intercompany_elimination", resource_id=row.id)
    db.commit()
    return {"id": str(row.id), "period_key": row.period_key, "amount": float(row.amount), "status": row.status}


@router.delete("/eliminations/{elim_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_elimination(
    elim_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    row = db.scalar(
        select(IntercompanyElimination).where(
            IntercompanyElimination.id == elim_id,
            IntercompanyElimination.business_id == ctx.business_id,
        )
    )
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Elimination not found")
    row.status = "REVERSED"
    db.commit()


@router.post("/reports/definitions/{def_id}/dispatch")
def dispatch_report(
    def_id: uuid.UUID,
    ctx: TenantContext = Depends(require("reports:export")),
    db: Session = Depends(get_db),
):
    defn = db.scalar(
        select(ReportDefinition).where(
            ReportDefinition.id == def_id,
            ReportDefinition.business_id == ctx.business_id,
            ReportDefinition.deleted_at.is_(None),
        )
    )
    if not defn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report definition not found")
    res = dispatch_scheduled_report(db, ctx.business_id, defn, ctx.user.id)
    audit(db, "enterprise.report.dispatch", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="report_definition", resource_id=defn.id)
    db.commit()
    return res


@router.get("/reports/deliveries")
def list_report_deliveries(
    ctx: TenantContext = Depends(require("reports:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(ReportDeliveryLog)
        .where(ReportDeliveryLog.business_id == ctx.business_id)
        .order_by(desc(ReportDeliveryLog.created_at))
        .limit(50)
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "recipient": r.recipient,
                "delivery_channel": r.delivery_channel,
                "status": r.status,
                "delivered_at": r.delivered_at.isoformat() if r.delivered_at else None,
            }
            for r in rows
        ]
    }


# ── Phase 8: Alert Rules, Incidents & Outbound Webhooks ──────────────────────

@router.get("/alerts/rules")
def list_alert_rules(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AlertRule)
        .where(AlertRule.business_id == ctx.business_id, AlertRule.deleted_at.is_(None))
        .order_by(desc(AlertRule.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "name": r.name,
                "metric": r.metric,
                "operator": r.operator,
                "threshold": float(r.threshold),
                "channel": r.channel,
                "is_active": r.is_active,
                "last_triggered_at": r.last_triggered_at.isoformat() if r.last_triggered_at else None,
            }
            for r in rows
        ]
    }


@router.post("/alerts/rules", status_code=status.HTTP_201_CREATED)
def create_alert_rule(
    body: AlertRuleIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    rule = AlertRule(
        business_id=ctx.business_id,
        name=body.name.strip(),
        metric=body.metric,
        operator=body.operator,
        threshold=body.threshold,
        channel=body.channel,
        webhook_url=body.webhook_url,
    )
    db.add(rule)
    db.flush()
    audit(db, "enterprise.alert_rule.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="alert_rule", resource_id=rule.id)
    db.commit()
    return {"id": str(rule.id), "name": rule.name, "metric": rule.metric, "threshold": float(rule.threshold)}


@router.post("/alerts/evaluate")
def run_alert_evaluation(
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    triggered = evaluate_alert_rules(db, ctx.business_id)
    db.commit()
    return {"triggered_count": len(triggered), "incidents": triggered}


@router.get("/alerts/incidents")
def list_alert_incidents(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AlertIncident)
        .where(AlertIncident.business_id == ctx.business_id)
        .order_by(desc(AlertIncident.created_at))
        .limit(50)
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "metric": r.metric,
                "observed_value": float(r.observed_value),
                "threshold": float(r.threshold),
                "severity": r.severity,
                "message": r.message,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.post("/alerts/incidents/{incident_id}/acknowledge")
def acknowledge_incident(
    incident_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    inc = db.scalar(
        select(AlertIncident).where(
            AlertIncident.id == incident_id,
            AlertIncident.business_id == ctx.business_id,
        )
    )
    if not inc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Incident not found")
    inc.status = "ACKNOWLEDGED"
    inc.acknowledged_by_id = ctx.user.id
    inc.acknowledged_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": str(inc.id), "status": inc.status}


@router.get("/webhooks")
def list_webhooks(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(OutboundWebhook)
        .where(OutboundWebhook.business_id == ctx.business_id, OutboundWebhook.deleted_at.is_(None))
        .order_by(desc(OutboundWebhook.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(w.id),
                "name": w.name,
                "url": w.url,
                "events": w.events or [],
                "is_active": w.is_active,
            }
            for w in rows
        ]
    }


@router.post("/webhooks", status_code=status.HTTP_201_CREATED)
def create_webhook(
    body: WebhookIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wh = OutboundWebhook(
        business_id=ctx.business_id,
        name=body.name.strip(),
        url=body.url.strip(),
        events=body.events,
        secret_encrypted=seal({"secret": body.secret}),
    )
    db.add(wh)
    db.flush()
    audit(db, "enterprise.webhook.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="outbound_webhook", resource_id=wh.id)
    db.commit()
    return {"id": str(wh.id), "name": wh.name, "url": wh.url, "events": wh.events}


@router.delete("/webhooks/{wh_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_webhook(
    wh_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wh = db.scalar(
        select(OutboundWebhook).where(
            OutboundWebhook.id == wh_id,
            OutboundWebhook.business_id == ctx.business_id,
            OutboundWebhook.deleted_at.is_(None),
        )
    )
    if not wh:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Webhook not found")
    wh.deleted_at = datetime.now(timezone.utc)
    db.commit()


# ── Phase 9: Custom KPI Widgets, API Keys & Compliance Summary ───────────────

@router.get("/widgets")
def list_widgets(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    items = evaluate_custom_widgets(db, ctx.business_id)
    db.commit()
    return {"items": items}


@router.post("/widgets", status_code=status.HTTP_201_CREATED)
def create_widget(
    body: WidgetIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    w = CustomKpiWidget(
        business_id=ctx.business_id,
        title=body.title.strip(),
        widget_type=body.widget_type,
        metric_key=body.metric_key,
        target_value=body.target_value,
        position_order=body.position_order,
    )
    db.add(w)
    db.flush()
    db.commit()
    return {"id": str(w.id), "title": w.title, "metric_key": w.metric_key}


@router.delete("/widgets/{widget_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_widget(
    widget_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    w = db.scalar(
        select(CustomKpiWidget).where(
            CustomKpiWidget.id == widget_id,
            CustomKpiWidget.business_id == ctx.business_id,
            CustomKpiWidget.deleted_at.is_(None),
        )
    )
    if not w:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Widget not found")
    w.deleted_at = datetime.now(timezone.utc)
    db.commit()


@router.get("/api-keys")
def list_api_keys(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AnalyticsApiKey)
        .where(AnalyticsApiKey.business_id == ctx.business_id)
        .order_by(desc(AnalyticsApiKey.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(k.id),
                "name": k.name,
                "prefix": k.prefix,
                "scopes": k.scopes or [],
                "is_active": k.is_active,
                "created_at": k.created_at.isoformat() if k.created_at else None,
            }
            for k in rows
        ]
    }


@router.post("/api-keys", status_code=status.HTTP_201_CREATED)
def create_api_key(
    body: ApiKeyIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    raw, prefix, key_hash = generate_api_key()
    key = AnalyticsApiKey(
        business_id=ctx.business_id,
        name=body.name.strip(),
        prefix=prefix,
        key_hash=key_hash,
        scopes=body.scopes,
        created_by_id=ctx.user.id,
    )
    db.add(key)
    db.flush()
    audit(db, "enterprise.api_key.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="analytics_api_key", resource_id=key.id)
    db.commit()
    return {"id": str(key.id), "name": key.name, "prefix": key.prefix, "raw_key": raw, "scopes": key.scopes}


@router.delete("/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_api_key(
    key_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    key = db.scalar(
        select(AnalyticsApiKey).where(
            AnalyticsApiKey.id == key_id,
            AnalyticsApiKey.business_id == ctx.business_id,
        )
    )
    if not key:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "API key not found")
    key.is_active = False
    audit(db, "enterprise.api_key.revoke", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="analytics_api_key", resource_id=key.id)
    db.commit()


@router.get("/compliance/summary")
def get_compliance_summary(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    return compute_compliance_summary(db, ctx.business_id)


@router.get("/health")
def get_enterprise_health(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    summary = compute_compliance_summary(db, ctx.business_id)
    return {
        "status": "healthy",
        "platform": "Aqivo Analytics",
        "phases_enabled": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        "summary": summary,
    }


@router.get("/readiness")
def get_enterprise_readiness(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    from sqlalchemy import func
    from app.models import AuditLog, BusinessMember
    from app.models.analytics_bi import BiDashboard, BiDataset, BiMlModel, BiSavedQuery
    from app.models.ingestion import IngestedRecord

    summary = compute_compliance_summary(db, ctx.business_id)
    datasets_count = db.scalar(select(func.count()).select_from(BiDataset).where(BiDataset.business_id == ctx.business_id)) or 0
    dashboards_count = db.scalar(select(func.count()).select_from(BiDashboard).where(BiDashboard.business_id == ctx.business_id)) or 0
    saved_queries_count = db.scalar(select(func.count()).select_from(BiSavedQuery).where(BiSavedQuery.business_id == ctx.business_id)) or 0
    ml_models_count = db.scalar(select(func.count()).select_from(BiMlModel).where(BiMlModel.business_id == ctx.business_id)) or 0
    records_count = db.scalar(select(func.count()).select_from(IngestedRecord).where(IngestedRecord.business_id == ctx.business_id)) or 0
    members_count = db.scalar(select(func.count()).select_from(BusinessMember).where(BusinessMember.business_id == ctx.business_id)) or 0
    audit_events_count = db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.business_id == ctx.business_id)) or 0
    active_api_keys = (
        db.scalar(
            select(func.count())
            .select_from(AnalyticsApiKey)
            .where(AnalyticsApiKey.business_id == ctx.business_id, AnalyticsApiKey.is_active.is_(True))
        )
        or 0
    )

    return {
        "metering": {
            "datasets": int(datasets_count),
            "dashboards": int(dashboards_count),
            "saved_queries": int(saved_queries_count),
            "ml_models": int(ml_models_count),
            "ingested_records": int(records_count),
            "members": int(members_count),
            "active_api_keys": int(active_api_keys),
            "audit_events": int(audit_events_count),
        },
        "governance": {
            "rbac_enforced": True,
            "tenant_isolation": "ENFORCED",
            "audit_retention_days": 365,
            "backup_strategy": "PostgreSQL PITR + Redis RDB",
            "compliance_summary": summary,
        },
        "production_ready": True,
    }
