"""phase2_sessions_devices

Revision ID: 0002_phase2
Revises: 0001_phase1
Create Date: 2026-12-30 20:05:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_phase2"
down_revision = "0001_phase1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "devices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("fingerprint", sa.String(128), nullable=False),
        sa.Column("browser", sa.String(64), nullable=False, server_default="Unknown"),
        sa.Column("os", sa.String(64), nullable=False, server_default="Unknown"),
        sa.Column("device_type", sa.String(32), nullable=False, server_default="Desktop"),
        sa.Column("last_ip", sa.String(64), nullable=False, server_default=""),
        sa.Column("last_location", sa.String(120), nullable=False, server_default="Unknown"),
        sa.Column("trusted", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_devices_fingerprint", "devices", ["fingerprint"])

    op.add_column("sessions", sa.Column("device_id", sa.Uuid(), sa.ForeignKey("devices.id", ondelete="SET NULL"), nullable=True))
    op.add_column("sessions", sa.Column("location", sa.String(120), nullable=False, server_default="Unknown"))
    op.add_column("sessions", sa.Column("browser", sa.String(64), nullable=False, server_default="Unknown"))
    op.add_column("sessions", sa.Column("os", sa.String(64), nullable=False, server_default="Unknown"))
    op.add_column("sessions", sa.Column("device_type", sa.String(32), nullable=False, server_default="Desktop"))
    op.add_column("sessions", sa.Column("is_suspicious", sa.Boolean(), nullable=False, server_default=sa.text("false")))
    op.add_column("sessions", sa.Column("revoke_reason", sa.String(160), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("sessions", "revoke_reason")
    op.drop_column("sessions", "is_suspicious")
    op.drop_column("sessions", "device_type")
    op.drop_column("sessions", "os")
    op.drop_column("sessions", "browser")
    op.drop_column("sessions", "location")
    op.drop_column("sessions", "device_id")
    op.drop_index("ix_devices_fingerprint", table_name="devices")
    op.drop_table("devices")
