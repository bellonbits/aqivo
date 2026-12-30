"""Aqivo Voice Phase 2: Call transfers and operational schedule rules.

Revision ID: f7a8b9c0d1e3
Revises: e6f7a8b9c0d1
Create Date: 2026-12-30 13:20:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "f7a8b9c0d1e3"
down_revision: Union[str, Sequence[str], None] = "e6f7a8b9c0d1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "voice_call_transfers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("call_session_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_call_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("from_agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("destination_number", sa.String(40), nullable=False),
        sa.Column("fallback_number", sa.String(40), nullable=False, server_default=""),
        sa.Column("reason", sa.String(255), nullable=False, server_default="Human handoff requested"),
        sa.Column("context_summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(24), nullable=False, server_default="TRANSFERRING"),
        sa.Column("initiated_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_voice_transfers_biz_created", "voice_call_transfers", ["business_id", "created_at"])

    op.create_table(
        "voice_schedule_rules",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("timezone", sa.String(64), nullable=False, server_default="Africa/Nairobi"),
        sa.Column("business_hours", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("holidays", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("after_hours_action", sa.String(32), nullable=False, server_default="VOICEMAIL"),
        sa.Column("after_hours_destination", sa.String(40), nullable=False, server_default=""),
        sa.Column("max_concurrent_calls", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("max_retries", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("voice_schedule_rules")
    op.drop_index("ix_voice_transfers_biz_created", table_name="voice_call_transfers")
    op.drop_table("voice_call_transfers")
