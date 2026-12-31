"""analytics_ml_models

Revision ID: l3a4b5c6d7e9
Revises: k2f3a4b5c6d8
Create Date: 2026-12-31 19:00:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "l3a4b5c6d7e9"
down_revision = "k2f3a4b5c6d8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "bi_ml_models",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("model_type", sa.String(32), nullable=False, server_default="REGRESSION"),
        sa.Column("algorithm", sa.String(48), nullable=False, server_default="OLS_LINEAR"),
        sa.Column("dataset_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("bi_datasets.id", ondelete="SET NULL"), nullable=True),
        sa.Column("target_metric", sa.String(64), nullable=False, server_default="amount"),
        sa.Column("features_json", postgresql.JSON(), nullable=False, server_default="[]"),
        sa.Column("metrics_json", postgresql.JSON(), nullable=False, server_default="{}"),
        sa.Column("parameters_json", postgresql.JSON(), nullable=False, server_default="{}"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("status", sa.String(24), nullable=False, server_default="TRAINED"),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_bi_ml_models_business_id", "bi_ml_models", ["business_id"])


def downgrade() -> None:
    op.drop_index("ix_bi_ml_models_business_id", table_name="bi_ml_models")
    op.drop_table("bi_ml_models")
