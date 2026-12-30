"""aqivo_voice_phase6_governance

Revision ID: h9c0d1e2f3a5
Revises: g8b9c0d1e2f4
Create Date: 2026-12-30 15:25:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "h9c0d1e2f3a5"
down_revision = "g8b9c0d1e2f4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "voice_team_members",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("email", sa.String(160), nullable=False),
        sa.Column("full_name", sa.String(120), nullable=False, server_default=""),
        sa.Column("role", sa.String(32), nullable=False, server_default="ANALYST"),
        sa.Column("custom_permissions", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("allowed_agent_ids", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("allowed_campaign_ids", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("status", sa.String(24), nullable=False, server_default="INVITED"),
        sa.Column("invite_token", sa.String(64), nullable=True),
        sa.Column("invited_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_voice_team_biz_email", "voice_team_members", ["business_id", "email"])

    op.create_table(
        "voice_api_keys",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("key_prefix", sa.String(24), nullable=False),
        sa.Column("key_hash", sa.String(128), nullable=False),
        sa.Column("scopes", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default='["voice:read","voice:write"]'),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_rotated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_governance_policies",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("mfa_required", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("session_timeout_minutes", sa.Integer(), nullable=False, server_default="480"),
        sa.Column("recording_retention_days", sa.Integer(), nullable=False, server_default="90"),
        sa.Column("transcript_retention_days", sa.Integer(), nullable=False, server_default="365"),
        sa.Column("encryption_at_rest", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("consent_banner_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("backup_frequency", sa.String(24), nullable=False, server_default="DAILY"),
        sa.Column("last_backup_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_billing_accounts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("plan_tier", sa.String(32), nullable=False, server_default="GROWTH"),
        sa.Column("included_minutes", sa.Integer(), nullable=False, server_default="2000"),
        sa.Column("monthly_spend_limit_usd", sa.Numeric(12, 2), nullable=False, server_default="500.00"),
        sa.Column("alert_threshold_pct", sa.Integer(), nullable=False, server_default="80"),
        sa.Column("currency", sa.String(8), nullable=False, server_default="KES"),
        sa.Column("storage_mb_used", sa.Numeric(12, 2), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_invoices",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("invoice_number", sa.String(48), nullable=False),
        sa.Column("period_label", sa.String(48), nullable=False),
        sa.Column("amount_usd", sa.Numeric(12, 2), nullable=False, server_default="0"),
        sa.Column("amount_kes", sa.Numeric(12, 2), nullable=False, server_default="0"),
        sa.Column("status", sa.String(24), nullable=False, server_default="PAID"),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_data_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("request_type", sa.String(24), nullable=False),
        sa.Column("subject_ref", sa.String(120), nullable=False, server_default="ALL_TENANT_RECORDS"),
        sa.Column("status", sa.String(24), nullable=False, server_default="COMPLETED"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("requested_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("voice_data_requests")
    op.drop_table("voice_invoices")
    op.drop_table("voice_billing_accounts")
    op.drop_table("voice_governance_policies")
    op.drop_table("voice_api_keys")
    op.drop_index("ix_voice_team_biz_email", table_name="voice_team_members")
    op.drop_table("voice_team_members")
