import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, Index, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimestampMixin, fk


class DataSource(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "data_sources"
    __table_args__ = (
        Index("ix_data_sources_business_type", "business_id", "connector_type"),
    )

    name: Mapped[str] = mapped_column(String(120))
    connector_type: Mapped[str] = mapped_column(String(32))  # CSV | EXCEL | REST_API | POSTGRESQL | MYSQL
    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    config_encrypted: Mapped[str] = mapped_column(Text, default="")
    mapping_schema: Mapped[dict] = mapped_column(JSON, default=dict)
    schedule_cron: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE")  # ACTIVE | PAUSED | ERROR
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)


class ImportJob(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "import_jobs"
    __table_args__ = (
        Index("ix_import_jobs_business_status", "business_id", "status"),
    )

    data_source_id: Mapped[uuid.UUID | None] = fk("data_sources.id", nullable=True, ondelete="SET NULL")
    connector_type: Mapped[str] = mapped_column(String(32))
    filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")  # PENDING | PROCESSING | COMPLETED | FAILED
    total_rows: Mapped[int] = mapped_column(Integer, default=0)
    valid_rows: Mapped[int] = mapped_column(Integer, default=0)
    duplicate_rows: Mapped[int] = mapped_column(Integer, default=0)
    error_rows: Mapped[int] = mapped_column(Integer, default=0)
    error_summary: Mapped[list] = mapped_column(JSON, default=list)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class IngestedRecord(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "ingested_records"
    __table_args__ = (
        Index("ix_ingested_records_fingerprint", "business_id", "fingerprint"),
        Index("ix_ingested_records_occurred", "business_id", "occurred_at"),
    )

    import_job_id: Mapped[uuid.UUID] = fk("import_jobs.id")
    data_source_id: Mapped[uuid.UUID | None] = fk("data_sources.id", nullable=True, ondelete="SET NULL")
    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    department_id: Mapped[uuid.UUID | None] = fk("departments.id", nullable=True, ondelete="SET NULL")
    record_type: Mapped[str] = mapped_column(String(24), default="REVENUE")  # REVENUE | EXPENSE | TRANSACTION | INVOICE | CUSTOMER
    external_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    amount: Mapped[Decimal | None] = mapped_column(Numeric(18, 4), nullable=True)
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    category: Mapped[str] = mapped_column(String(80), default="General")
    description: Mapped[str] = mapped_column(String(255), default="")
    raw_payload: Mapped[dict] = mapped_column(JSON, default=dict)
    normalized_payload: Mapped[dict] = mapped_column(JSON, default=dict)
    validation_status: Mapped[str] = mapped_column(String(16), default="VALID")  # VALID | DUPLICATE | INVALID
