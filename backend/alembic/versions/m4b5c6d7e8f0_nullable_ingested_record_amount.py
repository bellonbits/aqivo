"""Make ingested_records.amount nullable so unmapped amounts are never silently coerced to zero.

Revision ID: m4b5c6d7e8f0
Revises: l3a4b5c6d7e9
Create Date: 2027-01-01 15:15:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "m4b5c6d7e8f0"
down_revision = "l3a4b5c6d7e9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "ingested_records",
        "amount",
        existing_type=sa.Numeric(18, 4),
        nullable=True,
    )


def downgrade() -> None:
    op.execute("UPDATE ingested_records SET amount = 0 WHERE amount IS NULL")
    op.alter_column(
        "ingested_records",
        "amount",
        existing_type=sa.Numeric(18, 4),
        nullable=False,
    )
