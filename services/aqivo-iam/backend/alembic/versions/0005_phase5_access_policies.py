"""phase5_access_policies

Revision ID: 0005_phase5
Revises: 0004_phase4
Create Date: 2026-12-30 20:12:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "0005_phase5"
down_revision = "0004_phase4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "access_policies",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("effect", sa.String(12), nullable=False, server_default="DENY"),
        sa.Column("action_pattern", sa.String(80), nullable=False, server_default="*"),
        sa.Column("resource_type", sa.String(64), nullable=False, server_default="*"),
        sa.Column("conditions", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_access_policies_org", "access_policies", ["organization_id"])


def downgrade() -> None:
    op.drop_index("ix_access_policies_org", table_name="access_policies")
    op.drop_table("access_policies")
