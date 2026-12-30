"""FlowPilot Phase 4: Usage metering records, billing subscriptions, and billing events.

Revision ID: d5e6f7a8b9c0
Revises: c4d5e6f7a8b9
Create Date: 2026-12-30 10:35:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "d5e6f7a8b9c0"
down_revision: Union[str, Sequence[str], None] = "c4d5e6f7a8b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "fp_usage_meter_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("action_id", sa.String(128), nullable=False),
        sa.Column("action_type", sa.String(40), nullable=False),
        sa.Column("workflow_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("fp_workflow_definitions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("entity_type", sa.String(40), nullable=False, server_default=""),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("provider", sa.String(32), nullable=False, server_default="SYSTEM"),
        sa.Column("model_name", sa.String(80), nullable=False, server_default=""),
        sa.Column("input_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("output_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("execution_status", sa.String(24), nullable=False, server_default="SUCCESS"),
        sa.Column("cost_amount", sa.Numeric(14, 6), nullable=False, server_default="0"),
        sa.Column("currency", sa.String(8), nullable=False, server_default="KES"),
        sa.Column("recorded_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "action_id", name="uq_fp_usage_biz_action"),
    )
    op.create_index("ix_fp_usage_biz_recorded", "fp_usage_meter_records", ["business_id", "recorded_at"])

    op.create_table(
        "fp_billing_subscriptions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("plan_tier", sa.String(32), nullable=False, server_default="Growth"),
        sa.Column("status", sa.String(24), nullable=False, server_default="ACTIVE"),
        sa.Column("currency", sa.String(8), nullable=False, server_default="KES"),
        sa.Column("monthly_price", sa.Numeric(14, 2), nullable=False, server_default="15000.00"),
        sa.Column("ai_actions_limit", sa.Integer(), nullable=False, server_default="500"),
        sa.Column("workflow_runs_limit", sa.Integer(), nullable=False, server_default="1000"),
        sa.Column("monthly_spend_cap", sa.Numeric(14, 2), nullable=False, server_default="50000.00"),
        sa.Column("current_period_start", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", name="uq_fp_sub_biz"),
    )

    op.create_table(
        "fp_billing_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(40), nullable=False),
        sa.Column("description", sa.String(255), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("currency", sa.String(8), nullable=False, server_default="KES"),
        sa.Column("status", sa.String(24), nullable=False, server_default="RECORDED"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_fp_billing_events_biz", "fp_billing_events", ["business_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_fp_billing_events_biz", table_name="fp_billing_events")
    op.drop_table("fp_billing_events")
    op.drop_table("fp_billing_subscriptions")
    op.drop_index("ix_fp_usage_biz_recorded", table_name="fp_usage_meter_records")
    op.drop_table("fp_usage_meter_records")
