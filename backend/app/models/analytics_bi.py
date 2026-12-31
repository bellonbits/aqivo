"""Aqivo Analytics BI Layer models: Datasets, Transformations, Semantic Metrics, SQL Queries & Dashboards."""
import uuid
from decimal import Decimal

from sqlalchemy import Boolean, Index, Integer, JSON, Numeric, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TenantMixin, TimestampMixin, fk


class BiDataset(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "bi_datasets"
    __table_args__ = (
        Index("ix_bi_datasets_biz", "business_id", "created_at"),
    )

    name: Mapped[str] = mapped_column(String(140))
    description: Mapped[str] = mapped_column(Text, default="")
    source_type: Mapped[str] = mapped_column(String(32), default="INGESTED")  # INGESTED | SQL | TRANSFORMED
    record_type_filter: Mapped[str | None] = mapped_column(String(64))
    row_count: Mapped[int] = mapped_column(Integer, default=0)
    column_count: Mapped[int] = mapped_column(Integer, default=0)
    quality_score: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("100.00"))
    profile_json: Mapped[dict] = mapped_column(JSON, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    owner_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class BiTransformation(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "bi_transformations"

    dataset_id: Mapped[uuid.UUID] = fk("bi_datasets.id")
    name: Mapped[str] = mapped_column(String(140))
    steps_json: Mapped[list] = mapped_column(JSON, default=list)  # [{op: "filter"|"rename"|"calc", ...}]
    output_schema: Mapped[dict] = mapped_column(JSON, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(24), default="ACTIVE")


class BiSemanticMetric(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "bi_semantic_metrics"
    __table_args__ = (
        UniqueConstraint("business_id", "metric_key", name="uq_bi_metric_biz_key"),
    )

    name: Mapped[str] = mapped_column(String(140))
    metric_key: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(Text, default="")
    formula: Mapped[str] = mapped_column(String(500))
    aggregation: Mapped[str] = mapped_column(String(24), default="SUM")  # SUM | AVG | COUNT | RATIO
    unit: Mapped[str] = mapped_column(String(24), default="USD")
    time_grain: Mapped[str] = mapped_column(String(24), default="MONTH")
    source_fields: Mapped[list] = mapped_column(JSON, default=list)
    version: Mapped[int] = mapped_column(Integer, default=1)
    approval_status: Mapped[str] = mapped_column(String(24), default="DRAFT")  # DRAFT | APPROVED
    owner_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class BiSavedQuery(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "bi_saved_queries"

    name: Mapped[str] = mapped_column(String(140))
    sql_text: Mapped[str] = mapped_column(Text)
    dataset_id: Mapped[uuid.UUID | None] = fk("bi_datasets.id", nullable=True, ondelete="SET NULL")
    parameters: Mapped[dict] = mapped_column(JSON, default=dict)
    last_duration_ms: Mapped[int] = mapped_column(Integer, default=0)


class BiDashboard(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "bi_dashboards"

    name: Mapped[str] = mapped_column(String(140))
    description: Mapped[str] = mapped_column(Text, default="")
    filters_json: Mapped[dict] = mapped_column(JSON, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    is_shared: Mapped[bool] = mapped_column(Boolean, default=False)


class BiDashboardWidget(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "bi_dashboard_widgets"

    dashboard_id: Mapped[uuid.UUID] = fk("bi_dashboards.id")
    title: Mapped[str] = mapped_column(String(140))
    chart_type: Mapped[str] = mapped_column(String(24), default="BAR")  # BAR | LINE | AREA | PIE | KPI | TABLE
    metric_key: Mapped[str | None] = mapped_column(String(80))
    dataset_id: Mapped[uuid.UUID | None] = fk("bi_datasets.id", nullable=True, ondelete="SET NULL")
    dimension: Mapped[str] = mapped_column(String(80), default="month")
    measure: Mapped[str] = mapped_column(String(80), default="amount")
    config_json: Mapped[dict] = mapped_column(JSON, default=dict)
    position_order: Mapped[int] = mapped_column(Integer, default=0)


class BiMlModel(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "bi_ml_models"

    name: Mapped[str] = mapped_column(String(140))
    model_type: Mapped[str] = mapped_column(String(32), default="REGRESSION")  # REGRESSION | TIME_SERIES | CLASSIFICATION
    algorithm: Mapped[str] = mapped_column(String(48), default="OLS_LINEAR")
    dataset_id: Mapped[uuid.UUID | None] = fk("bi_datasets.id", nullable=True, ondelete="SET NULL")
    target_metric: Mapped[str] = mapped_column(String(64), default="amount")
    features_json: Mapped[list] = mapped_column(JSON, default=list)
    metrics_json: Mapped[dict] = mapped_column(JSON, default=dict)
    parameters_json: Mapped[dict] = mapped_column(JSON, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(24), default="TRAINED")  # TRAINED | DEPLOYED | ARCHIVED
    owner_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
