"""Add data_quality_rules and data_quality_issues tables.

Revision ID: n5c6d7e8f9a1
Revises: m4b5c6d7e8f0
Create Date: 2027-01-02 12:55:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "n5c6d7e8f9a1"
down_revision = "m4b5c6d7e8f0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "data_quality_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("dataset_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("column_name", sa.String(100), nullable=False),
        sa.Column("rule_type", sa.String(32), nullable=False),
        sa.Column("params_json", sa.JSON(), nullable=False),
        sa.Column("severity", sa.String(16), nullable=False, server_default="MEDIUM"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_evaluated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_pass_rate", sa.Numeric(5, 2), nullable=True),
        sa.Column("last_violation_count", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["business_id"], ["businesses.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["dataset_id"], ["bi_datasets.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_dq_rules_business", "data_quality_rules", ["business_id"])

    op.create_table(
        "data_quality_issues",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("rule_id", sa.Uuid(), nullable=True),
        sa.Column("dataset_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("column_name", sa.String(100), nullable=False),
        sa.Column("severity", sa.String(16), nullable=False, server_default="MEDIUM"),
        sa.Column("status", sa.String(20), nullable=False, server_default="OPEN"),
        sa.Column("affected_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sample_values", sa.JSON(), nullable=False),
        sa.Column("assignee_email", sa.String(180), nullable=True),
        sa.Column("resolution_note", sa.Text(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["business_id"], ["businesses.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["rule_id"], ["data_quality_rules.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["dataset_id"], ["bi_datasets.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_dq_issues_business_status", "data_quality_issues", ["business_id", "status"])


def downgrade() -> None:
    op.drop_index("ix_dq_issues_business_status", table_name="data_quality_issues")
    op.drop_table("data_quality_issues")
    op.drop_index("ix_dq_rules_business", table_name="data_quality_rules")
    op.drop_table("data_quality_rules")
