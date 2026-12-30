"""aqivo_voice_phase7_platform

Revision ID: i0d1e2f3a4b6
Revises: h9c0d1e2f3a5
Create Date: 2026-12-30 15:45:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "i0d1e2f3a4b6"
down_revision = "h9c0d1e2f3a5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "voice_ivr_routes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("dtmf_digit", sa.String(8), nullable=False, server_default="1"),
        sa.Column("intent_match", sa.String(80), nullable=False, server_default=""),
        sa.Column("target_agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("fallback_number", sa.String(40), nullable=False, server_default=""),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_webhook_endpoints",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("url", sa.String(300), nullable=False),
        sa.Column("events", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default='["call.completed","call.transferred"]'),
        sa.Column("secret_prefix", sa.String(24), nullable=False, server_default="whsec_"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_qa_evaluations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("test_utterance", sa.Text(), nullable=False),
        sa.Column("expected_intent", sa.String(80), nullable=False, server_default="general_inquiry"),
        sa.Column("actual_reply", sa.Text(), nullable=False, server_default=""),
        sa.Column("score", sa.Integer(), nullable=False, server_default="90"),
        sa.Column("passed", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_platform_configs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("white_label_brand", sa.String(120), nullable=False, server_default="Aqivo Voice"),
        sa.Column("custom_domain", sa.String(180), nullable=False, server_default=""),
        sa.Column("primary_color", sa.String(24), nullable=False, server_default="#00BFFF"),
        sa.Column("embed_analytics_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("allowed_embed_origins", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("primary_region", sa.String(48), nullable=False, server_default="af-east-nairobi"),
        sa.Column("failover_region", sa.String(48), nullable=False, server_default="eu-west-frankfurt"),
        sa.Column("business_integrations", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("voice_platform_configs")
    op.drop_table("voice_qa_evaluations")
    op.drop_table("voice_webhook_endpoints")
    op.drop_table("voice_ivr_routes")
