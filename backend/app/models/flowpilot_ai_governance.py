"""FlowPilot / Aqivo Automate: Enterprise AI Governance, Providers, Prompts, Policies & Evaluation Models."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, Index, Integer, JSON, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimestampMixin, fk


class FpAiProviderProfile(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_ai_provider_profiles"
    __table_args__ = (
        Index("ix_fp_ai_prov_biz", "business_id", "provider"),
    )

    provider: Mapped[str] = mapped_column(String(32))  # OPENAI | ANTHROPIC | GROQ | HUGGINGFACE | CUSTOM_OPENAI
    display_name: Mapped[str] = mapped_column(String(120))
    base_url: Mapped[str] = mapped_column(String(255), default="")
    default_model: Mapped[str] = mapped_column(String(100), default="")
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    api_key_encrypted: Mapped[str] = mapped_column(Text, default="")
    timeout_seconds: Mapped[int] = mapped_column(Integer, default=30)
    retry_count: Mapped[int] = mapped_column(Integer, default=2)
    rate_limit_rpm: Mapped[int] = mapped_column(Integer, default=60)
    last_health_status: Mapped[str] = mapped_column(String(32), default="UNTESTED")  # UNTESTED | HEALTHY | DEGRADED | UNCONFIGURED | ERROR
    last_health_latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_tested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FpAiPromptTemplate(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_ai_prompt_templates"
    __table_args__ = (
        Index("ix_fp_ai_prompts_biz_cat", "business_id", "category"),
    )

    name: Mapped[str] = mapped_column(String(140))
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(48))  # COMPLAINT_CLASSIFICATION | CUSTOMER_RESPONSE | INVOICE_EXTRACTION | DOCUMENT_CLASSIFICATION | SUPPLIER_MATCHING | WORKFLOW_SUMMARIZATION
    task_type: Mapped[str] = mapped_column(String(48))
    current_version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(24), default="DRAFT")  # DRAFT | TESTING | PUBLISHED | ARCHIVED


class FpAiPromptVersion(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_ai_prompt_versions"
    __table_args__ = (
        UniqueConstraint("prompt_id", "version", name="uq_fp_prompt_ver"),
    )

    prompt_id: Mapped[uuid.UUID] = fk("fp_ai_prompt_templates.id", ondelete="CASCADE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    system_instructions: Mapped[str] = mapped_column(Text, default="")
    user_template: Mapped[str] = mapped_column(Text, default="")
    variables: Mapped[list] = mapped_column(JSON, default=list)
    output_schema: Mapped[dict] = mapped_column(JSON, default=dict)
    model_config_json: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(24), default="DRAFT")
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FpAiDecisionPolicy(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_ai_decision_policies"
    __table_args__ = (
        Index("ix_fp_ai_dec_pol_biz", "business_id", "domain"),
    )

    domain: Mapped[str] = mapped_column(String(40))  # CUSTOMER_COMPLAINTS | SUPPLIER_INVOICES | GENERAL_WORKFLOWS
    name: Mapped[str] = mapped_column(String(140))
    description: Mapped[str] = mapped_column(Text, default="")
    rules: Mapped[list] = mapped_column(JSON, default=list)
    thresholds: Mapped[dict] = mapped_column(JSON, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    requires_approval: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class FpAiGuardrailConfig(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_ai_guardrail_configs"
    __table_args__ = (
        UniqueConstraint("business_id", name="uq_fp_ai_guardrails_biz"),
    )

    environment: Mapped[str] = mapped_column(String(24), default="production")
    confidence_thresholds: Mapped[dict] = mapped_column(JSON, default=dict)
    approval_matrix: Mapped[dict] = mapped_column(JSON, default=dict)
    guardrails: Mapped[dict] = mapped_column(JSON, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class FpAiEvaluationRun(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_ai_evaluation_runs"
    __table_args__ = (
        Index("ix_fp_ai_eval_biz", "business_id", "created_at"),
    )

    category: Mapped[str] = mapped_column(String(48))
    provider: Mapped[str] = mapped_column(String(32))
    model_name: Mapped[str] = mapped_column(String(100))
    prompt_id: Mapped[uuid.UUID | None] = fk("fp_ai_prompt_templates.id", nullable=True, ondelete="SET NULL")
    prompt_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sample_input: Mapped[str] = mapped_column(Text, default="")
    output_payload: Mapped[dict] = mapped_column(JSON, default=dict)
    validation_passed: Mapped[bool] = mapped_column(Boolean, default=True)
    policy_check_result: Mapped[dict] = mapped_column(JSON, default=dict)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(24), default="PASSED")
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class FpAiConfigRevision(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_ai_config_revisions"
    __table_args__ = (
        Index("ix_fp_ai_rev_biz", "business_id", "created_at"),
    )

    actor_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    config_type: Mapped[str] = mapped_column(String(32))  # PROVIDER | ROUTING | PROMPT | POLICY | THRESHOLDS | GUARDRAILS
    resource_id: Mapped[str] = mapped_column(String(80), default="")
    previous_version: Mapped[str] = mapped_column(String(32), default="")
    new_version: Mapped[str] = mapped_column(String(32), default="")
    change_description: Mapped[str] = mapped_column(String(255), default="")
    snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    approval_status: Mapped[str] = mapped_column(String(24), default="APPROVED")
    publication_status: Mapped[str] = mapped_column(String(24), default="PUBLISHED")
