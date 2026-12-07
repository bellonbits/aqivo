"""Phase 6: Reporting definitions and report execution history models."""
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimestampMixin, fk


class ReportDefinition(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "report_definitions"

    name: Mapped[str] = mapped_column(String(120))
    report_type: Mapped[str] = mapped_column(String(32))  # EXECUTIVE | PNL | BALANCE_SHEET | CASH_FLOW | SALES | EXPENSE
    export_format: Mapped[str] = mapped_column(String(10), default="PDF")  # PDF | XLSX | CSV
    schedule_cron: Mapped[str | None] = mapped_column(String(64), nullable=True)
    recipients: Mapped[list] = mapped_column(JSON, default=list)
    filters: Mapped[dict] = mapped_column(JSON, default=dict)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ReportRun(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "report_runs"

    report_definition_id: Mapped[uuid.UUID | None] = fk("report_definitions.id", nullable=True, ondelete="SET NULL")
    report_type: Mapped[str] = mapped_column(String(32))
    export_format: Mapped[str] = mapped_column(String(10))
    status: Mapped[str] = mapped_column(String(20), default="COMPLETED")
    row_count: Mapped[int] = mapped_column(Integer, default=0)
    summary: Mapped[dict] = mapped_column(JSON, default=dict)
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
