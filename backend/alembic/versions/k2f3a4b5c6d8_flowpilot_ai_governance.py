"""flowpilot_ai_governance

Revision ID: k2f3a4b5c6d8
Revises: j1e2f3a4b5c7
Create Date: 2026-12-31 11:05:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "k2f3a4b5c6d8"
down_revision = "j1e2f3a4b5c7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "fp_ai_provider_profiles",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("base_url", sa.String(255), nullable=False, server_default=""),
        sa.Column("default_model", sa.String(100), nullable=False, server_default=""),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("api_key_encrypted", sa.Text(), nullable=False, server_default=""),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("retry_count", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("rate_limit_rpm", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("last_health_status", sa.String(32), nullable=False, server_default="UNTESTED"),
        sa.Column("last_health_latency_ms", sa.Integer(), nullable=True),
        sa.Column("last_tested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_fp_ai_prov_biz", "fp_ai_provider_profiles", ["business_id", "provider"])

    op.create_table(
        "fp_ai_prompt_templates",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("category", sa.String(48), nullable=False),
        sa.Column("task_type", sa.String(48), nullable=False),
        sa.Column("current_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("status", sa.String(24), nullable=False, server_default="DRAFT"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_fp_ai_prompts_biz_cat", "fp_ai_prompt_templates", ["business_id", "category"])

    op.create_table(
        "fp_ai_prompt_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("prompt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("fp_ai_prompt_templates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("system_instructions", sa.Text(), nullable=False, server_default=""),
        sa.Column("user_template", sa.Text(), nullable=False, server_default=""),
        sa.Column("variables", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("output_schema", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("model_config_json", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("status", sa.String(24), nullable=False, server_default="DRAFT"),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("prompt_id", "version", name="uq_fp_prompt_ver"),
    )

    op.create_table(
        "fp_ai_decision_policies",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("domain", sa.String(40), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("rules", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("thresholds", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("requires_approval", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_fp_ai_dec_pol_biz", "fp_ai_decision_policies", ["business_id", "domain"])

    op.create_table(
        "fp_ai_guardrail_configs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("environment", sa.String(24), nullable=False, server_default="production"),
        sa.Column("confidence_thresholds", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("approval_matrix", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("guardrails", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("updated_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", name="uq_fp_ai_guardrails_biz"),
    )

    op.create_table(
        "fp_ai_evaluation_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("category", sa.String(48), nullable=False),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("model_name", sa.String(100), nullable=False),
        sa.Column("prompt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("fp_ai_prompt_templates.id", ondelete="SET NULL"), nullable=True),
        sa.Column("prompt_version", sa.Integer(), nullable=True),
        sa.Column("sample_input", sa.Text(), nullable=False, server_default=""),
        sa.Column("output_payload", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("validation_passed", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("policy_check_result", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completion_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(24), nullable=False, server_default="PASSED"),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_fp_ai_eval_biz", "fp_ai_evaluation_runs", ["business_id", "created_at"])

    op.create_table(
        "fp_ai_config_revisions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("config_type", sa.String(32), nullable=False),
        sa.Column("resource_id", sa.String(80), nullable=False, server_default=""),
        sa.Column("previous_version", sa.String(32), nullable=False, server_default=""),
        sa.Column("new_version", sa.String(32), nullable=False, server_default=""),
        sa.Column("change_description", sa.String(255), nullable=False, server_default=""),
        sa.Column("snapshot", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("approval_status", sa.String(24), nullable=False, server_default="APPROVED"),
        sa.Column("publication_status", sa.String(24), nullable=False, server_default="PUBLISHED"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_fp_ai_rev_biz", "fp_ai_config_revisions", ["business_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_fp_ai_rev_biz", table_name="fp_ai_config_revisions")
    op.drop_table("fp_ai_config_revisions")
    op.drop_index("ix_fp_ai_eval_biz", table_name="fp_ai_evaluation_runs")
    op.drop_table("fp_ai_evaluation_runs")
    op.drop_table("fp_ai_guardrail_configs")
    op.drop_index("ix_fp_ai_dec_pol_biz", table_name="fp_ai_decision_policies")
    op.drop_table("fp_ai_decision_policies")
    op.drop_table("fp_ai_prompt_versions")
    op.drop_index("ix_fp_ai_prompts_biz_cat", table_name="fp_ai_prompt_templates")
    op.drop_table("fp_ai_prompt_templates")
    op.drop_index("ix_fp_ai_prov_biz", table_name="fp_ai_provider_profiles")
    op.drop_table("fp_ai_provider_profiles")
