"""Aqivo Product Portfolio independent auth & cross-product integration tables.

Revision ID: e5f6a7b8c9d1
Revises: d4e5f6a7b8d0
Create Date: 2026-12-29 14:45:00.000000
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "e5f6a7b8c9d1"
down_revision = "d4e5f6a7b8d0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "product_identity_accounts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("product_code", sa.String(40), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("full_name", sa.String(140), nullable=False, server_default=""),
        sa.Column("organization_name", sa.String(140), nullable=False, server_default=""),
        sa.Column("role", sa.String(32), nullable=False, server_default="OWNER"),
        sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("verification_token", sa.String(120), nullable=True),
        sa.Column("reset_token", sa.String(120), nullable=True),
        sa.Column("reset_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("product_code", "email", name="uq_product_identity_email"),
    )
    op.create_index("ix_product_identity_product", "product_identity_accounts", ["product_code"])

    op.create_table(
        "product_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("product_code", sa.String(40), nullable=False),
        sa.Column("account_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("product_identity_accounts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "cross_product_integrations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("source_product", sa.String(40), nullable=False),
        sa.Column("target_product", sa.String(40), nullable=False),
        sa.Column("event_type", sa.String(80), nullable=False),
        sa.Column("webhook_url", sa.String(500), nullable=False, server_default=""),
        sa.Column("secret_encrypted", sa.Text(), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("failure_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("circuit_state", sa.String(16), nullable=False, server_default="CLOSED"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_cross_prod_source_target", "cross_product_integrations", ["source_product", "target_product"])


def downgrade() -> None:
    op.drop_index("ix_cross_prod_source_target", table_name="cross_product_integrations")
    op.drop_table("cross_product_integrations")
    op.drop_table("product_sessions")
    op.drop_index("ix_product_identity_product", table_name="product_identity_accounts")
    op.drop_table("product_identity_accounts")
