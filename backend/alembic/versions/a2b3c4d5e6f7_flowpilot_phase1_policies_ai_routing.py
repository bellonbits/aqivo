"""FlowPilot Phase 1: Refund policy versioning/escalation and AI provider routing.

Revision ID: a2b3c4d5e6f7
Revises: f6a7b8c9d0e2
Create Date: 2026-12-30 10:05:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "a2b3c4d5e6f7"
down_revision: Union[str, Sequence[str], None] = "f6a7b8c9d0e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("fp_refund_policies", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("fp_refund_policies", sa.Column("require_approval_above", sa.Numeric(18, 4), nullable=False, server_default="5000.0000"))
    op.add_column("fp_refund_policies", sa.Column("escalate_above", sa.Numeric(18, 4), nullable=False, server_default="25000.0000"))
    op.add_column("fp_refund_policies", sa.Column("escalation_role", sa.String(32), nullable=False, server_default="FINANCE_ADMIN"))
    op.add_column("fp_refund_policies", sa.Column("notes", sa.Text(), nullable=False, server_default=""))
    op.add_column("fp_refund_policies", sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))

    op.add_column("fp_ai_configs", sa.Column("fallback_provider", sa.String(24), nullable=True))
    op.add_column("fp_ai_configs", sa.Column("temperature", sa.Numeric(3, 2), nullable=False, server_default="0.10"))
    op.add_column("fp_ai_configs", sa.Column("max_tokens", sa.Integer(), nullable=False, server_default="1024"))
    op.add_column("fp_ai_configs", sa.Column("task_routing", sa.JSON(), nullable=False, server_default="{}"))


def downgrade() -> None:
    op.drop_column("fp_ai_configs", "task_routing")
    op.drop_column("fp_ai_configs", "max_tokens")
    op.drop_column("fp_ai_configs", "temperature")
    op.drop_column("fp_ai_configs", "fallback_provider")

    op.drop_column("fp_refund_policies", "created_by_id")
    op.drop_column("fp_refund_policies", "notes")
    op.drop_column("fp_refund_policies", "escalation_role")
    op.drop_column("fp_refund_policies", "escalate_above")
    op.drop_column("fp_refund_policies", "require_approval_above")
    op.drop_column("fp_refund_policies", "version")
