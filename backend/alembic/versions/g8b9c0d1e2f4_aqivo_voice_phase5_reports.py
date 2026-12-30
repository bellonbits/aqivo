"""aqivo_voice_phase5_reports

Revision ID: g8b9c0d1e2f4
Revises: f7a8b9c0d1e3
Create Date: 2026-12-30 14:05:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "g8b9c0d1e2f4"
down_revision = "f7a8b9c0d1e3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "voice_scheduled_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("report_type", sa.String(40), nullable=False, server_default="ANALYTICS_SUMMARY"),
        sa.Column("cadence", sa.String(24), nullable=False, server_default="WEEKLY"),
        sa.Column("delivery_channel", sa.String(24), nullable=False, server_default="EMAIL"),
        sa.Column("recipients", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("export_format", sa.String(16), nullable=False, server_default="PDF"),
        sa.Column("filters", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="{}"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("voice_scheduled_reports")
