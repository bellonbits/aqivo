"""FlowPilot Phase 5 & 6: Outbox reliability fields (attempts, retry, dead-letter, processed_at).

Revision ID: e6f7a8b9c0d1
Revises: d5e6f7a8b9c0
Create Date: 2026-12-30 12:45:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "e6f7a8b9c0d1"
down_revision: Union[str, Sequence[str], None] = "d5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("fp_outbox_events", sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("fp_outbox_events", sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="5"))
    op.add_column("fp_outbox_events", sa.Column("next_retry_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("fp_outbox_events", sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("fp_outbox_events", sa.Column("last_error", sa.Text(), nullable=True))
    op.add_column("fp_outbox_events", sa.Column("idempotency_key", sa.String(128), nullable=True))


def downgrade() -> None:
    op.drop_column("fp_outbox_events", "idempotency_key")
    op.drop_column("fp_outbox_events", "last_error")
    op.drop_column("fp_outbox_events", "processed_at")
    op.drop_column("fp_outbox_events", "next_retry_at")
    op.drop_column("fp_outbox_events", "max_attempts")
    op.drop_column("fp_outbox_events", "attempts")
