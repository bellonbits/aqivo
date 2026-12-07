"""Phases 7–9: Multi-Entity Consolidation, Alert Governance, Webhooks, Custom KPI Widgets & API Keys."""
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Index, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimestampMixin, fk


class IntercompanyElimination(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "intercompany_eliminations"
    __table_args__ = (
        Index("ix_ic_elim_business_period", "business_id", "period_key"),
    )

    period_key: Mapped[str] = mapped_column(String(16))  # e.g. 2026-12
    from_branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    to_branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    elimination_type: Mapped[str] = mapped_column(String(32), default="REVENUE_EXPENSE")  # REVENUE_EXPENSE | RECEIVABLE_PAYABLE | TRANSFER
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    description: Mapped[str] = mapped_column(String(255), default="")
    status: Mapped[str] = mapped_column(String(16), default="ACTIVE")  # ACTIVE | REVERSED
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class ReportDeliveryLog(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "report_delivery_logs"

    report_definition_id: Mapped[uuid.UUID | None] = fk("report_definitions.id", nullable=True, ondelete="SET NULL")
    report_run_id: Mapped[uuid.UUID | None] = fk("report_runs.id", nullable=True, ondelete="SET NULL")
    recipient: Mapped[str] = mapped_column(String(200))
    delivery_channel: Mapped[str] = mapped_column(String(24), default="EMAIL")  # EMAIL | WEBHOOK
    status: Mapped[str] = mapped_column(String(20), default="SENT")  # QUEUED | SENT | FAILED
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AlertRule(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "alert_rules"

    name: Mapped[str] = mapped_column(String(120))
    metric: Mapped[str] = mapped_column(String(40))  # NET_MARGIN_PCT | CASH_BALANCE | EXPENSE_SPIKE | OVERDUE_AR
    operator: Mapped[str] = mapped_column(String(8), default="LT")  # LT | GT | LTE | GTE
    threshold: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    channel: Mapped[str] = mapped_column(String(24), default="IN_APP")  # IN_APP | EMAIL | WEBHOOK
    webhook_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_triggered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AlertIncident(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "alert_incidents"
    __table_args__ = (
        Index("ix_alert_incidents_business_status", "business_id", "status"),
    )

    rule_id: Mapped[uuid.UUID | None] = fk("alert_rules.id", nullable=True, ondelete="SET NULL")
    metric: Mapped[str] = mapped_column(String(40))
    observed_value: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    threshold: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    severity: Mapped[str] = mapped_column(String(16), default="MEDIUM")  # LOW | MEDIUM | HIGH
    message: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(20), default="OPEN")  # OPEN | ACKNOWLEDGED | RESOLVED
    acknowledged_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class OutboundWebhook(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "outbound_webhooks"

    name: Mapped[str] = mapped_column(String(120))
    url: Mapped[str] = mapped_column(String(300))
    events: Mapped[list] = mapped_column(JSON, default=list)
    secret_encrypted: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_delivery_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    last_delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CustomKpiWidget(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "custom_kpi_widgets"

    title: Mapped[str] = mapped_column(String(100))
    widget_type: Mapped[str] = mapped_column(String(24), default="KPI_CARD")  # KPI_CARD | TREND_CHART | RATIO_GAUGE
    metric_key: Mapped[str] = mapped_column(String(40))  # TOTAL_REVENUE | NET_PROFIT | CASH_BALANCE | GROSS_MARGIN_PCT | CURRENT_RATIO | OPEN_RECEIVABLES | PROJECTED_6M_NET
    target_value: Mapped[Decimal | None] = mapped_column(Numeric(18, 4), nullable=True)
    position_order: Mapped[int] = mapped_column(Integer, default=0)
    is_visible: Mapped[bool] = mapped_column(Boolean, default=True)


class AnalyticsApiKey(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "analytics_api_keys"

    name: Mapped[str] = mapped_column(String(100))
    prefix: Mapped[str] = mapped_column(String(16))
    key_hash: Mapped[str] = mapped_column(String(64), unique=True)
    scopes: Mapped[list] = mapped_column(JSON, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
