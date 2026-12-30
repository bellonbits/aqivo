"""FlowPilot Phase 2: Supplier verification, knowledge documents, and AI grounding sources.

Revision ID: b3c4d5e6f7a8
Revises: a2b3c4d5e6f7
Create Date: 2026-12-30 10:15:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "b3c4d5e6f7a8"
down_revision: Union[str, Sequence[str], None] = "a2b3c4d5e6f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("fp_suppliers", sa.Column("verification_status", sa.String(24), nullable=False, server_default="UNVERIFIED"))
    op.add_column("fp_suppliers", sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("fp_suppliers", sa.Column("verified_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("fp_suppliers", sa.Column("payment_terms_days", sa.Integer(), nullable=False, server_default="30"))
    op.add_column("fp_suppliers", sa.Column("notes", sa.Text(), nullable=False, server_default=""))

    op.add_column("fp_purchase_orders", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("fp_purchase_orders", sa.Column("verified", sa.Boolean(), nullable=False, server_default=sa.text("true")))

    op.add_column("fp_ai_execution_logs", sa.Column("grounding_sources", sa.JSON(), nullable=False, server_default="{}"))

    op.create_table(
        "fp_knowledge_documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("doc_type", sa.String(32), nullable=False, server_default="SOP"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("content_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("source_uri", sa.String(300), nullable=False, server_default=""),
        sa.Column("checksum", sa.String(64), nullable=False, server_default=""),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("metadata_json", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_fp_kdocs_biz_title", "fp_knowledge_documents", ["business_id", "title"])


def downgrade() -> None:
    op.drop_index("ix_fp_kdocs_biz_title", table_name="fp_knowledge_documents")
    op.drop_table("fp_knowledge_documents")
    op.drop_column("fp_ai_execution_logs", "grounding_sources")
    op.drop_column("fp_purchase_orders", "verified")
    op.drop_column("fp_purchase_orders", "version")
    op.drop_column("fp_suppliers", "notes")
    op.drop_column("fp_suppliers", "payment_terms_days")
    op.drop_column("fp_suppliers", "verified_by_id")
    op.drop_column("fp_suppliers", "verified_at")
    op.drop_column("fp_suppliers", "verification_status")
