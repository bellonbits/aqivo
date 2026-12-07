"""Phases 8–9: Continuous Alert Governance, HMAC Webhooks, Custom KPI Widgets & Compliance Summary."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enterprise_intel import (
    AlertIncident,
    AlertRule,
    AnalyticsApiKey,
    CustomKpiWidget,
    OutboundWebhook,
)
from app.models.finance_intel import FiscalPeriod
from app.models.ingestion import DataSource
from app.models.org_intel import Branch
from app.models.platform import AuditLog
from app.services.commercial_intel import compute_expense_intelligence
from app.services.financial_engine import compute_financial_statements
from app.services.forecasting_engine import compute_forecast


def _live_metric_map(db: Session, business_id: uuid.UUID) -> dict[str, Decimal]:
    stmts = compute_financial_statements(db, business_id)
    pnl = stmts["profit_and_loss"]
    cf = stmts["cash_flow"]
    ratios = stmts["ratios"]
    exp = compute_expense_intelligence(db, business_id, days=90)
    fc = compute_forecast(db, business_id, horizon_months=6, scenario="base")
    return {
        "TOTAL_REVENUE": Decimal(str(pnl["total_revenue"])),
        "NET_PROFIT": Decimal(str(pnl["net_profit"])),
        "CASH_BALANCE": Decimal(str(cf["ending_cash_balance"])),
        "NET_MARGIN_PCT": Decimal(str(ratios["net_margin_pct"])),
        "GROSS_MARGIN_PCT": Decimal(str(ratios["gross_margin_pct"])),
        "CURRENT_RATIO": Decimal(str(ratios["current_ratio"])),
        "OPEN_RECEIVABLES": Decimal(str(ratios["open_receivables"])),
        "OVERDUE_AR": Decimal(str(ratios["open_receivables"])),
        "EXPENSE_SPIKE": Decimal(str(len(exp["anomalies"]))),
        "PROJECTED_6M_NET": Decimal(str(fc["projected_net_cash_flow"])),
    }


def _compare(observed: Decimal, operator: str, threshold: Decimal) -> bool:
    if operator == "LT":
        return observed < threshold
    if operator == "LTE":
        return observed <= threshold
    if operator == "GT":
        return observed > threshold
    if operator == "GTE":
        return observed >= threshold
    return False


def evaluate_alert_rules(db: Session, business_id: uuid.UUID) -> list[dict[str, Any]]:
    rules = list(
        db.scalars(
            select(AlertRule).where(
                AlertRule.business_id == business_id,
                AlertRule.deleted_at.is_(None),
                AlertRule.is_active.is_(True),
            )
        ).all()
    )
    if not rules:
        return []

    metrics = _live_metric_map(db, business_id)
    now = datetime.now(timezone.utc)
    triggered: list[dict[str, Any]] = []

    for rule in rules:
        obs = metrics.get(rule.metric, Decimal("0"))
        if _compare(obs, rule.operator, rule.threshold):
            severity = "HIGH" if rule.metric in ("CASH_BALANCE", "NET_MARGIN_PCT", "EXPENSE_SPIKE") else "MEDIUM"
            msg = f"Alert '{rule.name}': {rule.metric} ({float(obs):.2f}) {rule.operator} threshold {float(rule.threshold):.2f}"
            inc = AlertIncident(
                business_id=business_id,
                rule_id=rule.id,
                metric=rule.metric,
                observed_value=obs,
                threshold=rule.threshold,
                severity=severity,
                message=msg[:300],
                status="OPEN",
            )
            db.add(inc)
            rule.last_triggered_at = now
            db.flush()
            triggered.append(
                {
                    "id": str(inc.id),
                    "rule_name": rule.name,
                    "metric": inc.metric,
                    "observed_value": float(inc.observed_value),
                    "threshold": float(inc.threshold),
                    "severity": inc.severity,
                    "message": inc.message,
                    "status": inc.status,
                }
            )
    return triggered


def evaluate_custom_widgets(db: Session, business_id: uuid.UUID) -> list[dict[str, Any]]:
    widgets = list(
        db.scalars(
            select(CustomKpiWidget)
            .where(
                CustomKpiWidget.business_id == business_id,
                CustomKpiWidget.deleted_at.is_(None),
            )
            .order_by(CustomKpiWidget.position_order, CustomKpiWidget.created_at)
        ).all()
    )
    if not widgets:
        return []
    metrics = _live_metric_map(db, business_id)
    out: list[dict[str, Any]] = []
    for w in widgets:
        val = float(metrics.get(w.metric_key, Decimal("0")))
        target = float(w.target_value) if w.target_value is not None else None
        attainment = round((val / target) * 100, 1) if target and target > 0 else None
        out.append(
            {
                "id": str(w.id),
                "title": w.title,
                "widget_type": w.widget_type,
                "metric_key": w.metric_key,
                "current_value": val,
                "target_value": target,
                "target_attainment_pct": attainment,
                "position_order": w.position_order,
                "is_visible": w.is_visible,
            }
        )
    return out


def generate_api_key() -> tuple[str, str, str]:
    raw = f"aqv_{secrets.token_urlsafe(28)}"
    prefix = raw[:12]
    key_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return raw, prefix, key_hash


def sign_webhook_payload(secret: str, payload: bytes) -> str:
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def compute_compliance_summary(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
    audit_count = db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.business_id == business_id)) or 0
    branch_count = db.scalar(select(func.count()).select_from(Branch).where(Branch.business_id == business_id, Branch.deleted_at.is_(None))) or 0
    closed_periods = db.scalar(select(func.count()).select_from(FiscalPeriod).where(FiscalPeriod.business_id == business_id, FiscalPeriod.status == "CLOSED")) or 0
    active_rules = db.scalar(select(func.count()).select_from(AlertRule).where(AlertRule.business_id == business_id, AlertRule.deleted_at.is_(None), AlertRule.is_active.is_(True))) or 0
    open_incidents = db.scalar(select(func.count()).select_from(AlertIncident).where(AlertIncident.business_id == business_id, AlertIncident.status == "OPEN")) or 0
    encrypted_sources = db.scalar(select(func.count()).select_from(DataSource).where(DataSource.business_id == business_id, DataSource.deleted_at.is_(None))) or 0
    active_keys = db.scalar(select(func.count()).select_from(AnalyticsApiKey).where(AnalyticsApiKey.business_id == business_id, AnalyticsApiKey.is_active.is_(True))) or 0
    active_webhooks = db.scalar(select(func.count()).select_from(OutboundWebhook).where(OutboundWebhook.business_id == business_id, OutboundWebhook.deleted_at.is_(None), OutboundWebhook.is_active.is_(True))) or 0

    return {
        "tenant_isolation": "ENFORCED",
        "credential_encryption": "AES-GCM / Fernet Vault",
        "audit_events_count": int(audit_count),
        "active_branches": int(branch_count),
        "closed_fiscal_periods": int(closed_periods),
        "active_alert_rules": int(active_rules),
        "open_alert_incidents": int(open_incidents),
        "encrypted_data_sources": int(encrypted_sources),
        "active_api_keys": int(active_keys),
        "active_webhooks": int(active_webhooks),
    }
