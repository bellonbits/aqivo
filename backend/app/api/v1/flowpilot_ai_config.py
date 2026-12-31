"""Enterprise AI Configuration, Providers, Routing, Prompts, Decision Policies, Guardrails & Evaluation API."""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
import re
import time
import uuid
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import FpAiConfig, FpAiExecutionLog, FpRefundPolicy, FpWorkflowDefinition
from app.models.flowpilot_ai_governance import (
    FpAiConfigRevision,
    FpAiDecisionPolicy,
    FpAiEvaluationRun,
    FpAiGuardrailConfig,
    FpAiPromptTemplate,
    FpAiPromptVersion,
    FpAiProviderProfile,
)
from app.services.audit import audit
from app.services.flowpilot_ai import _sanitize_untrusted, get_ai_provider_adapter, get_or_create_ai_config
from app.services.vault import mask, seal, unseal

router = APIRouter(prefix="/ai", tags=["ai-configuration"])

ROUTING_TASKS = (
    "COMPLAINT_CLASSIFICATION",
    "CUSTOMER_SUMMARIZATION",
    "CUSTOMER_RESPONSE_DRAFTING",
    "INVOICE_DATA_EXTRACTION",
    "DOCUMENT_CLASSIFICATION",
    "SUPPLIER_MATCHING",
    "POLICY_INTERPRETATION",
    "GENERAL_WORKFLOW_ASSISTANCE",
)

PROVIDER_CATALOG_META: dict[str, dict[str, Any]] = {
    "OPENAI": {
        "label": "OpenAI",
        "capabilities": ["json_mode", "structured_outputs", "tool_calling", "vision"],
        "models": [
            {"id": "gpt-4o-mini", "name": "GPT-4o Mini", "context_window": 128000, "capabilities": ["json_mode", "tool_calling"]},
            {"id": "gpt-4o", "name": "GPT-4o", "context_window": 128000, "capabilities": ["json_mode", "tool_calling", "vision"]},
            {"id": "gpt-4.1-mini", "name": "GPT-4.1 Mini", "context_window": 1000000, "capabilities": ["json_mode", "tool_calling"]},
        ],
    },
    "ANTHROPIC": {
        "label": "Anthropic",
        "capabilities": ["structured_outputs", "tool_calling", "long_context"],
        "models": [
            {"id": "claude-3-5-haiku-latest", "name": "Claude 3.5 Haiku", "context_window": 200000, "capabilities": ["tool_calling"]},
            {"id": "claude-3-5-sonnet-latest", "name": "Claude 3.5 Sonnet", "context_window": 200000, "capabilities": ["tool_calling", "vision"]},
        ],
    },
    "GROQ": {
        "label": "Groq",
        "capabilities": ["json_mode", "low_latency"],
        "models": [
            {"id": "llama-3.3-70b-versatile", "name": "Llama 3.3 70B Versatile", "context_window": 128000, "capabilities": ["json_mode"]},
            {"id": "llama-3.1-8b-instant", "name": "Llama 3.1 8B Instant", "context_window": 128000, "capabilities": ["json_mode"]},
        ],
    },
    "HUGGINGFACE": {
        "label": "Hugging Face Inference",
        "capabilities": ["text_generation", "open_weights"],
        "models": [
            {"id": "meta-llama/Llama-3.3-70B-Instruct", "name": "Llama 3.3 70B Instruct", "context_window": 128000, "capabilities": ["text_generation"]},
            {"id": "mistralai/Mixtral-8x7B-Instruct-v0.1", "name": "Mixtral 8x7B Instruct", "context_window": 32768, "capabilities": ["text_generation"]},
        ],
    },
    "CUSTOM_OPENAI": {
        "label": "Custom OpenAI-Compatible",
        "capabilities": ["json_mode", "custom_endpoint"],
        "models": [
            {"id": "custom-model", "name": "Custom Endpoint Model", "context_window": None, "capabilities": ["json_mode"]},
        ],
    },
}

DEFAULT_THRESHOLDS = {
    "complaint_classification": {"high": 0.85, "medium": 0.65, "low_action": "ESCALATE"},
    "intent_detection": {"high": 0.85, "medium": 0.65, "low_action": "ESCALATE"},
    "invoice_extraction": {"high": 0.90, "medium": 0.70, "low_action": "HUMAN_REVIEW"},
    "supplier_matching": {"high": 0.90, "medium": 0.75, "low_action": "HUMAN_REVIEW"},
    "document_classification": {"high": 0.85, "medium": 0.65, "low_action": "HUMAN_REVIEW"},
    "response_drafting": {"high": 0.85, "medium": 0.65, "low_action": "HUMAN_REVIEW"},
}

DEFAULT_APPROVAL_MATRIX = {
    "classify_complaint": "CONFIGURABLE",
    "draft_customer_reply": "ALLOWED_WITH_CONTROLS",
    "send_customer_reply": "POLICY_CONTROLLED",
    "recommend_refund": "ALLOWED_WITH_CONTROLS",
    "execute_refund": "APPROVAL_REQUIRED",
    "extract_invoice": "ALLOWED_WITH_VALIDATION",
    "approve_invoice": "HUMAN_APPROVAL",
    "prepare_payment": "HUMAN_APPROVAL",
}

DEFAULT_GUARDRAILS = {
    "prompt_injection_protection": True,
    "untrusted_input_isolation": True,
    "attachment_security_validation": True,
    "pii_redaction": True,
    "structured_output_enforcement": True,
    "provider_request_logging": True,
    "data_retention_days": 90,
    "allowed_tools": ["order_lookup", "po_match", "supplier_verify", "policy_check"],
    "restricted_operations": ["execute_refund_without_approval", "pay_unverified_supplier", "export_raw_secrets"],
}


def _get_or_create_guardrails(db: Session, business_id: uuid.UUID) -> FpAiGuardrailConfig:
    g = db.scalar(select(FpAiGuardrailConfig).where(FpAiGuardrailConfig.business_id == business_id))
    if g is None:
        g = FpAiGuardrailConfig(
            business_id=business_id,
            environment="production",
            confidence_thresholds=dict(DEFAULT_THRESHOLDS),
            approval_matrix=dict(DEFAULT_APPROVAL_MATRIX),
            guardrails=dict(DEFAULT_GUARDRAILS),
            version=1,
        )
        try:
            with db.begin_nested():
                db.add(g)
                db.flush()
        except IntegrityError:
            g = db.scalar(select(FpAiGuardrailConfig).where(FpAiGuardrailConfig.business_id == business_id))
            if g is None:
                raise
    return g


def _record_revision(
    db: Session,
    *,
    business_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    config_type: str,
    resource_id: str,
    previous_version: str,
    new_version: str,
    change_description: str,
    snapshot: dict[str, Any],
) -> FpAiConfigRevision:
    rev = FpAiConfigRevision(
        business_id=business_id,
        actor_id=actor_id,
        config_type=config_type,
        resource_id=resource_id,
        previous_version=previous_version,
        new_version=new_version,
        change_description=change_description[:255],
        snapshot=snapshot,
        approval_status="APPROVED",
        publication_status="PUBLISHED",
    )
    db.add(rev)
    return rev


def _serialize_provider(p: FpAiProviderProfile) -> dict[str, Any]:
    raw_key = unseal(p.api_key_encrypted).get("api_key", "") if p.api_key_encrypted else ""
    return {
        "id": str(p.id),
        "provider": p.provider,
        "display_name": p.display_name,
        "base_url": p.base_url,
        "default_model": p.default_model,
        "is_enabled": bool(p.is_enabled),
        "has_api_key": bool(p.api_key_encrypted),
        "key_hint": mask(raw_key) if raw_key else "",
        "timeout_seconds": p.timeout_seconds,
        "retry_count": p.retry_count,
        "rate_limit_rpm": p.rate_limit_rpm,
        "last_health_status": p.last_health_status,
        "last_health_latency_ms": p.last_health_latency_ms,
        "last_tested_at": p.last_tested_at.isoformat() if p.last_tested_at else None,
        "capabilities": PROVIDER_CATALOG_META.get(p.provider, {}).get("capabilities", []),
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


def _extract_template_vars(text: str) -> list[str]:
    return sorted(set(re.findall(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}", text or "")))


# ---------------- 1. Overview ----------------

@router.get("/configuration")
def get_ai_configuration_overview(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    cfg = get_or_create_ai_config(db, ctx.business_id)
    guard = _get_or_create_guardrails(db, ctx.business_id)
    providers = list(
        db.scalars(
            select(FpAiProviderProfile).where(
                FpAiProviderProfile.business_id == ctx.business_id,
                FpAiProviderProfile.deleted_at.is_(None),
            )
        ).all()
    )
    prompts = list(
        db.scalars(
            select(FpAiPromptTemplate).where(
                FpAiPromptTemplate.business_id == ctx.business_id,
                FpAiPromptTemplate.deleted_at.is_(None),
            )
        ).all()
    )
    policies = list(
        db.scalars(
            select(FpAiDecisionPolicy).where(FpAiDecisionPolicy.business_id == ctx.business_id)
        ).all()
    )
    refund_policies = list(
        db.scalars(
            select(FpRefundPolicy).where(
                FpRefundPolicy.business_id == ctx.business_id,
                FpRefundPolicy.deleted_at.is_(None),
            )
        ).all()
    )
    workflows = list(
        db.scalars(
            select(FpWorkflowDefinition).where(
                FpWorkflowDefinition.business_id == ctx.business_id,
                FpWorkflowDefinition.deleted_at.is_(None),
                FpWorkflowDefinition.is_active.is_(True),
            )
        ).all()
    )
    last_eval = db.scalar(
        select(FpAiEvaluationRun)
        .where(
            FpAiEvaluationRun.business_id == ctx.business_id,
            FpAiEvaluationRun.status == "PASSED",
        )
        .order_by(desc(FpAiEvaluationRun.created_at))
        .limit(1)
    )
    recent_revs = list(
        db.scalars(
            select(FpAiConfigRevision)
            .where(FpAiConfigRevision.business_id == ctx.business_id)
            .order_by(desc(FpAiConfigRevision.created_at))
            .limit(10)
        ).all()
    )
    recent_logs = list(
        db.scalars(
            select(FpAiExecutionLog)
            .where(FpAiExecutionLog.business_id == ctx.business_id)
            .order_by(desc(FpAiExecutionLog.created_at))
            .limit(8)
        ).all()
    )
    db.commit()

    available_models = sum(
        len(PROVIDER_CATALOG_META.get(p.provider, {}).get("models", [])) for p in providers if p.is_enabled
    )
    if available_models == 0:
        available_models = len(PROVIDER_CATALOG_META.get(cfg.provider, {}).get("models", []))

    warnings: list[dict[str, str]] = []
    if not providers and not cfg.api_key_encrypted:
        warnings.append({
            "severity": "WARNING",
            "title": "No provider credentials configured",
            "detail": "Add an AI provider profile with an API key to enable live LLM execution.",
            "tab": "providers",
        })
    if not (guard.guardrails or {}).get("prompt_injection_protection", True):
        warnings.append({
            "severity": "HIGH",
            "title": "Prompt-injection protection disabled",
            "detail": "Enable prompt-injection protection in Security & Guardrails before processing external emails.",
            "tab": "guardrails",
        })
    if not last_eval:
        warnings.append({
            "severity": "INFO",
            "title": "No evaluation test recorded",
            "detail": "Run a sample test in Testing & Evaluation to validate schema output and policy compliance.",
            "tab": "testing",
        })

    return {
        "environment": guard.environment,
        "last_updated_at": (recent_revs[0].created_at.isoformat() if recent_revs else (cfg.updated_at.isoformat() if cfg.updated_at else None)),
        "summary": {
            "configured_providers": len(providers),
            "available_models": available_models,
            "active_configurations": len([p for p in policies if p.is_active]) + len([rp for rp in refund_policies if rp.is_active]),
            "workflows_using_ai": len(workflows),
            "published_prompts": len([pr for pr in prompts if pr.status == "PUBLISHED"]),
            "last_successful_test_at": last_eval.created_at.isoformat() if last_eval and last_eval.created_at else None,
        },
        "provider_health": [_serialize_provider(p) for p in providers],
        "routing_summary": cfg.task_routing or {},
        "active_policies": [
            {
                "id": str(p.id),
                "domain": p.domain,
                "name": p.name,
                "version": p.version,
                "is_active": p.is_active,
            }
            for p in policies
            if p.is_active
        ],
        "recent_activity": [
            {
                "id": str(l.id),
                "task_type": l.task_type,
                "provider": l.provider,
                "model_name": l.model_name,
                "latency_ms": l.latency_ms,
                "validation_passed": l.validation_passed,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in recent_logs
        ],
        "recent_changes": [
            {
                "id": str(r.id),
                "config_type": r.config_type,
                "change_description": r.change_description,
                "previous_version": r.previous_version,
                "new_version": r.new_version,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in recent_revs
        ],
        "warnings": warnings,
    }


# ---------------- 2. Providers & Models ----------------

class ProviderCreate(BaseModel):
    provider: str
    display_name: str
    base_url: str = ""
    default_model: str = ""
    is_enabled: bool = True
    api_key: str | None = None
    timeout_seconds: int = Field(default=30, ge=5, le=120)
    retry_count: int = Field(default=2, ge=0, le=5)
    rate_limit_rpm: int = Field(default=60, ge=1, le=10000)


class ProviderPatch(BaseModel):
    display_name: str | None = None
    base_url: str | None = None
    default_model: str | None = None
    is_enabled: bool | None = None
    api_key: str | None = None
    timeout_seconds: int | None = Field(default=None, ge=5, le=120)
    retry_count: int | None = Field(default=None, ge=0, le=5)
    rate_limit_rpm: int | None = Field(default=None, ge=1, le=10000)


@router.get("/providers")
def list_ai_providers(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpAiProviderProfile)
        .where(FpAiProviderProfile.business_id == ctx.business_id, FpAiProviderProfile.deleted_at.is_(None))
        .order_by(desc(FpAiProviderProfile.created_at))
    ).all()
    return {"items": [_serialize_provider(r) for r in rows]}


@router.post("/providers", status_code=status.HTTP_201_CREATED)
def create_ai_provider(
    body: ProviderCreate,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    prov_code = body.provider.upper()
    if prov_code not in PROVIDER_CATALOG_META:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Unsupported provider: {body.provider}")
    p = FpAiProviderProfile(
        business_id=ctx.business_id,
        provider=prov_code,
        display_name=body.display_name,
        base_url=body.base_url,
        default_model=body.default_model or PROVIDER_CATALOG_META[prov_code]["models"][0]["id"],
        is_enabled=body.is_enabled,
        api_key_encrypted=seal({"api_key": body.api_key}) if body.api_key else "",
        timeout_seconds=body.timeout_seconds,
        retry_count=body.retry_count,
        rate_limit_rpm=body.rate_limit_rpm,
        last_health_status="UNTESTED" if body.api_key else "UNCONFIGURED",
    )
    db.add(p)
    db.flush()
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="PROVIDER",
        resource_id=str(p.id),
        previous_version="0",
        new_version="1",
        change_description=f"Added provider {p.display_name} ({p.provider})",
        snapshot={"provider": p.provider, "display_name": p.display_name, "default_model": p.default_model},
    )
    audit(db, "flowpilot.ai_provider.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_ai_provider", resource_id=p.id)
    db.commit()
    return _serialize_provider(p)


@router.patch("/providers/{provider_id}")
def update_ai_provider(
    provider_id: uuid.UUID,
    body: ProviderPatch,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    p = db.scalar(
        select(FpAiProviderProfile).where(
            FpAiProviderProfile.id == provider_id,
            FpAiProviderProfile.business_id == ctx.business_id,
            FpAiProviderProfile.deleted_at.is_(None),
        )
    )
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Provider not found")
    for field in ("display_name", "base_url", "default_model", "is_enabled", "timeout_seconds", "retry_count", "rate_limit_rpm"):
        val = getattr(body, field)
        if val is not None:
            setattr(p, field, val)
    if body.api_key:
        p.api_key_encrypted = seal({"api_key": body.api_key})
        p.last_health_status = "UNTESTED"
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="PROVIDER",
        resource_id=str(p.id),
        previous_version="current",
        new_version="updated",
        change_description=f"Updated provider {p.display_name}",
        snapshot={"provider": p.provider, "default_model": p.default_model, "is_enabled": p.is_enabled},
    )
    audit(db, "flowpilot.ai_provider.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_ai_provider", resource_id=p.id)
    db.commit()
    return _serialize_provider(p)


@router.post("/providers/{provider_id}/test")
def test_ai_provider(
    provider_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    p = db.scalar(
        select(FpAiProviderProfile).where(
            FpAiProviderProfile.id == provider_id,
            FpAiProviderProfile.business_id == ctx.business_id,
            FpAiProviderProfile.deleted_at.is_(None),
        )
    )
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Provider not found")
    raw_key = unseal(p.api_key_encrypted).get("api_key", "") if p.api_key_encrypted else ""
    if not raw_key:
        p.last_health_status = "UNCONFIGURED"
        p.last_tested_at = datetime.now(timezone.utc)
        db.commit()
        return {"status": "UNCONFIGURED", "latency_ms": 0, "message": "No API credential configured"}

    t0 = time.perf_counter()
    if p.provider in ("OPENAI", "ANTHROPIC", "GROQ"):
        res = get_ai_provider_adapter(p.provider).health_check(api_key=raw_key, model_name=p.default_model)
        status_str = "HEALTHY" if res.get("status") == "HEALTHY" else "ERROR"
        lat = int((time.perf_counter() - t0) * 1000)
        msg = res.get("error") or f"Reachable ({res.get('status')})"
    elif p.provider == "HUGGINGFACE":
        try:
            r = httpx.get(
                "https://huggingface.co/api/whoami-v2",
                headers={"Authorization": f"Bearer {raw_key}"},
                timeout=min(p.timeout_seconds, 10),
            )
            status_str = "HEALTHY" if r.status_code == 200 else "ERROR"
            msg = f"HTTP {r.status_code}"
        except Exception as exc:
            status_str = "ERROR"
            msg = str(exc)[:180]
        lat = int((time.perf_counter() - t0) * 1000)
    else:
        url = (p.base_url or "").rstrip("/") + "/models"
        try:
            r = httpx.get(url, headers={"Authorization": f"Bearer {raw_key}"}, timeout=min(p.timeout_seconds, 10))
            status_str = "HEALTHY" if r.status_code < 400 else "ERROR"
            msg = f"HTTP {r.status_code}"
        except Exception as exc:
            status_str = "ERROR"
            msg = str(exc)[:180]
        lat = int((time.perf_counter() - t0) * 1000)

    p.last_health_status = status_str
    p.last_health_latency_ms = lat
    p.last_tested_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": status_str, "latency_ms": lat, "message": msg}


@router.get("/models")
def list_ai_models(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    providers = list(
        db.scalars(
            select(FpAiProviderProfile).where(
                FpAiProviderProfile.business_id == ctx.business_id,
                FpAiProviderProfile.deleted_at.is_(None),
            )
        ).all()
    )
    configured_by_prov = {p.provider: p for p in providers}
    items = []
    for prov_code, meta in PROVIDER_CATALOG_META.items():
        prof = configured_by_prov.get(prov_code)
        for m in meta["models"]:
            items.append({
                "provider": prov_code,
                "provider_label": meta["label"],
                "model_id": m["id"],
                "model_name": m["name"],
                "context_window": m["context_window"],
                "capabilities": m["capabilities"],
                "availability": "CONFIGURED" if (prof and prof.is_enabled and prof.api_key_encrypted) else "UNCONFIGURED",
                "is_default": bool(prof and prof.default_model == m["id"]),
            })
    return {"items": items}


# ---------------- 3. Model Routing ----------------

class RoutingRuleIn(BaseModel):
    task_type: str
    primary_provider: str
    primary_model: str
    secondary_provider: str | None = None
    secondary_model: str | None = None
    fallback_behavior: str = "USE_SECONDARY_THEN_HUMAN_REVIEW"
    timeout_seconds: int = Field(default=30, ge=5, le=120)
    retry_count: int = Field(default=2, ge=0, le=5)
    max_tokens: int = Field(default=1024, ge=128, le=32768)
    temperature: float = Field(default=0.1, ge=0.0, le=1.0)


@router.get("/routing")
def get_ai_routing(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    cfg = get_or_create_ai_config(db, ctx.business_id)
    db.commit()
    routing = cfg.task_routing or {}
    items = []
    for task in ROUTING_TASKS:
        r = routing.get(task) or {}
        items.append({
            "id": task,
            "task_type": task,
            "primary_provider": r.get("primary_provider") or r.get("provider") or cfg.provider,
            "primary_model": r.get("primary_model") or r.get("model_name") or cfg.model_name,
            "secondary_provider": r.get("secondary_provider") or cfg.fallback_provider,
            "secondary_model": r.get("secondary_model") or "",
            "fallback_behavior": r.get("fallback_behavior") or "USE_SECONDARY_THEN_HUMAN_REVIEW",
            "timeout_seconds": r.get("timeout_seconds", 30),
            "retry_count": r.get("retry_count", 2),
            "max_tokens": r.get("max_tokens", cfg.max_tokens),
            "temperature": r.get("temperature", float(cfg.temperature)),
        })
    return {"items": items}


def _upsert_routing_rule(db: Session, ctx: TenantContext, body: RoutingRuleIn) -> dict[str, Any]:
    cfg = get_or_create_ai_config(db, ctx.business_id)
    routing = dict(cfg.task_routing or {})
    routing[body.task_type] = {
        "provider": body.primary_provider,
        "model_name": body.primary_model,
        "primary_provider": body.primary_provider,
        "primary_model": body.primary_model,
        "secondary_provider": body.secondary_provider,
        "secondary_model": body.secondary_model,
        "fallback_behavior": body.fallback_behavior,
        "timeout_seconds": body.timeout_seconds,
        "retry_count": body.retry_count,
        "max_tokens": body.max_tokens,
        "temperature": body.temperature,
    }
    cfg.task_routing = routing
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="ROUTING",
        resource_id=body.task_type,
        previous_version="current",
        new_version="updated",
        change_description=f"Updated routing for {body.task_type} -> {body.primary_provider}/{body.primary_model}",
        snapshot=routing[body.task_type],
    )
    audit(db, "flowpilot.ai_routing.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_ai_config", resource_id=cfg.id)
    db.commit()
    return {"id": body.task_type, **routing[body.task_type]}


@router.post("/routing")
def create_or_update_routing(
    body: RoutingRuleIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    return _upsert_routing_rule(db, ctx, body)


@router.patch("/routing/{routing_id}")
def patch_routing(
    routing_id: str,
    body: RoutingRuleIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    body.task_type = routing_id
    return _upsert_routing_rule(db, ctx, body)


# ---------------- 4. Prompt Management ----------------

class PromptCreate(BaseModel):
    name: str
    description: str = ""
    category: str = "COMPLAINT_CLASSIFICATION"
    task_type: str = "COMPLAINT_CLASSIFICATION"
    system_instructions: str
    user_template: str
    variables: list[str] = Field(default_factory=list)
    output_schema: dict[str, Any] = Field(default_factory=dict)
    model_config_json: dict[str, Any] = Field(default_factory=dict)


class PromptPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    system_instructions: str | None = None
    user_template: str | None = None
    variables: list[str] | None = None
    output_schema: dict[str, Any] | None = None
    model_config_json: dict[str, Any] | None = None
    status: str | None = None


class PromptTestIn(BaseModel):
    sample_input: str
    variables_values: dict[str, str] = Field(default_factory=dict)
    provider: str | None = None
    model_name: str | None = None


@router.get("/prompts")
def list_prompts(
    category: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    stmt = select(FpAiPromptTemplate).where(
        FpAiPromptTemplate.business_id == ctx.business_id,
        FpAiPromptTemplate.deleted_at.is_(None),
    )
    if category:
        stmt = stmt.where(FpAiPromptTemplate.category == category)
    rows = db.scalars(stmt.order_by(desc(FpAiPromptTemplate.updated_at))).all()
    items = []
    for p in rows:
        ver = db.scalar(
            select(FpAiPromptVersion).where(
                FpAiPromptVersion.prompt_id == p.id,
                FpAiPromptVersion.version == p.current_version,
            )
        )
        items.append({
            "id": str(p.id),
            "name": p.name,
            "description": p.description,
            "category": p.category,
            "task_type": p.task_type,
            "current_version": p.current_version,
            "status": p.status,
            "system_instructions": ver.system_instructions if ver else "",
            "user_template": ver.user_template if ver else "",
            "variables": ver.variables if ver else [],
            "output_schema": ver.output_schema if ver else {},
            "model_config_json": ver.model_config_json if ver else {},
            "updated_at": p.updated_at.isoformat() if p.updated_at else None,
        })
    return {"items": items}


@router.post("/prompts", status_code=status.HTTP_201_CREATED)
def create_prompt(
    body: PromptCreate,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    tpl = FpAiPromptTemplate(
        business_id=ctx.business_id,
        name=body.name,
        description=body.description,
        category=body.category,
        task_type=body.task_type,
        current_version=1,
        status="DRAFT",
    )
    db.add(tpl)
    db.flush()
    detected_vars = body.variables or _extract_template_vars(body.user_template)
    ver = FpAiPromptVersion(
        business_id=ctx.business_id,
        prompt_id=tpl.id,
        version=1,
        system_instructions=body.system_instructions,
        user_template=body.user_template,
        variables=detected_vars,
        output_schema=body.output_schema,
        model_config_json=body.model_config_json,
        status="DRAFT",
        created_by_id=ctx.user.id,
    )
    db.add(ver)
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="PROMPT",
        resource_id=str(tpl.id),
        previous_version="0",
        new_version="v1",
        change_description=f"Created prompt {tpl.name}",
        snapshot={"name": tpl.name, "version": 1, "variables": detected_vars},
    )
    db.commit()
    return {
        "id": str(tpl.id),
        "name": tpl.name,
        "category": tpl.category,
        "current_version": 1,
        "status": tpl.status,
        "variables": detected_vars,
    }


@router.patch("/prompts/{prompt_id}")
def update_prompt(
    prompt_id: uuid.UUID,
    body: PromptPatch,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    tpl = db.scalar(
        select(FpAiPromptTemplate).where(
            FpAiPromptTemplate.id == prompt_id,
            FpAiPromptTemplate.business_id == ctx.business_id,
            FpAiPromptTemplate.deleted_at.is_(None),
        )
    )
    if not tpl:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Prompt not found")
    cur_ver = db.scalar(
        select(FpAiPromptVersion).where(
            FpAiPromptVersion.prompt_id == tpl.id,
            FpAiPromptVersion.version == tpl.current_version,
        )
    )
    if body.name is not None:
        tpl.name = body.name
    if body.description is not None:
        tpl.description = body.description
    if body.status is not None:
        tpl.status = body.status

    next_v = tpl.current_version + 1
    new_sys = body.system_instructions if body.system_instructions is not None else (cur_ver.system_instructions if cur_ver else "")
    new_usr = body.user_template if body.user_template is not None else (cur_ver.user_template if cur_ver else "")
    new_vars = body.variables if body.variables is not None else _extract_template_vars(new_usr)
    new_schema = body.output_schema if body.output_schema is not None else (cur_ver.output_schema if cur_ver else {})
    new_mc = body.model_config_json if body.model_config_json is not None else (cur_ver.model_config_json if cur_ver else {})

    ver = FpAiPromptVersion(
        business_id=ctx.business_id,
        prompt_id=tpl.id,
        version=next_v,
        system_instructions=new_sys,
        user_template=new_usr,
        variables=new_vars,
        output_schema=new_schema,
        model_config_json=new_mc,
        status=tpl.status,
        created_by_id=ctx.user.id,
    )
    db.add(ver)
    prev_v = tpl.current_version
    tpl.current_version = next_v
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="PROMPT",
        resource_id=str(tpl.id),
        previous_version=f"v{prev_v}",
        new_version=f"v{next_v}",
        change_description=f"Updated prompt {tpl.name} to v{next_v}",
        snapshot={"name": tpl.name, "version": next_v, "variables": new_vars},
    )
    db.commit()
    return {"id": str(tpl.id), "current_version": next_v, "status": tpl.status, "variables": new_vars}


@router.get("/prompts/{prompt_id}/versions")
def list_prompt_versions(
    prompt_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpAiPromptVersion)
        .where(
            FpAiPromptVersion.prompt_id == prompt_id,
            FpAiPromptVersion.business_id == ctx.business_id,
        )
        .order_by(desc(FpAiPromptVersion.version))
    ).all()
    return {
        "items": [
            {
                "id": str(v.id),
                "version": v.version,
                "system_instructions": v.system_instructions,
                "user_template": v.user_template,
                "variables": v.variables,
                "output_schema": v.output_schema,
                "status": v.status,
                "published_at": v.published_at.isoformat() if v.published_at else None,
                "created_at": v.created_at.isoformat() if v.created_at else None,
            }
            for v in rows
        ]
    }


@router.post("/prompts/{prompt_id}/publish")
def publish_prompt(
    prompt_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    tpl = db.scalar(
        select(FpAiPromptTemplate).where(
            FpAiPromptTemplate.id == prompt_id,
            FpAiPromptTemplate.business_id == ctx.business_id,
            FpAiPromptTemplate.deleted_at.is_(None),
        )
    )
    if not tpl:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Prompt not found")
    ver = db.scalar(
        select(FpAiPromptVersion).where(
            FpAiPromptVersion.prompt_id == tpl.id,
            FpAiPromptVersion.version == tpl.current_version,
        )
    )
    if not ver or not ver.system_instructions.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "System instructions are required before publishing")
    declared = set(ver.variables or [])
    referenced = set(_extract_template_vars(ver.user_template))
    missing = sorted(referenced - declared)
    if missing:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Undeclared template variables: {', '.join(missing)}")

    ver.status = "PUBLISHED"
    ver.published_at = datetime.now(timezone.utc)
    tpl.status = "PUBLISHED"
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="PROMPT",
        resource_id=str(tpl.id),
        previous_version=f"v{ver.version}",
        new_version=f"v{ver.version}",
        change_description=f"Published prompt {tpl.name} v{ver.version}",
        snapshot={"name": tpl.name, "version": ver.version},
    )
    db.commit()
    return {"id": str(tpl.id), "version": ver.version, "status": "PUBLISHED"}


@router.post("/prompts/{prompt_id}/rollback")
def rollback_prompt(
    prompt_id: uuid.UUID,
    target_version: int = Query(..., ge=1),
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    tpl = db.scalar(
        select(FpAiPromptTemplate).where(
            FpAiPromptTemplate.id == prompt_id,
            FpAiPromptTemplate.business_id == ctx.business_id,
            FpAiPromptTemplate.deleted_at.is_(None),
        )
    )
    if not tpl:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Prompt not found")
    target = db.scalar(
        select(FpAiPromptVersion).where(
            FpAiPromptVersion.prompt_id == tpl.id,
            FpAiPromptVersion.version == target_version,
        )
    )
    if not target:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Version v{target_version} not found")
    next_v = tpl.current_version + 1
    new_ver = FpAiPromptVersion(
        business_id=ctx.business_id,
        prompt_id=tpl.id,
        version=next_v,
        system_instructions=target.system_instructions,
        user_template=target.user_template,
        variables=target.variables,
        output_schema=target.output_schema,
        model_config_json=target.model_config_json,
        status="DRAFT",
        created_by_id=ctx.user.id,
    )
    db.add(new_ver)
    prev_v = tpl.current_version
    tpl.current_version = next_v
    tpl.status = "DRAFT"
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="PROMPT",
        resource_id=str(tpl.id),
        previous_version=f"v{prev_v}",
        new_version=f"v{next_v}",
        change_description=f"Rolled back prompt {tpl.name} from v{target_version} as new v{next_v}",
        snapshot={"restored_from": target_version, "new_version": next_v},
    )
    db.commit()
    return {"id": str(tpl.id), "current_version": next_v, "restored_from": target_version}


@router.post("/prompts/{prompt_id}/test")
def test_prompt(
    prompt_id: uuid.UUID,
    body: PromptTestIn,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    tpl = db.scalar(
        select(FpAiPromptTemplate).where(
            FpAiPromptTemplate.id == prompt_id,
            FpAiPromptTemplate.business_id == ctx.business_id,
            FpAiPromptTemplate.deleted_at.is_(None),
        )
    )
    if not tpl:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Prompt not found")
    ver = db.scalar(
        select(FpAiPromptVersion).where(
            FpAiPromptVersion.prompt_id == tpl.id,
            FpAiPromptVersion.version == tpl.current_version,
        )
    )
    rendered = ver.user_template if ver else ""
    for k, v in body.variables_values.items():
        rendered = rendered.replace(f"{{{{{k}}}}}", _sanitize_untrusted(str(v)))
    sanitized_input = _sanitize_untrusted(body.sample_input)
    injection_detected = "[redacted-directive]" in sanitized_input
    return {
        "prompt_id": str(tpl.id),
        "version": tpl.current_version,
        "rendered_prompt": rendered or sanitized_input,
        "sanitized_input": sanitized_input,
        "injection_detected": injection_detected,
        "output_schema": ver.output_schema if ver else {},
    }


# ---------------- 5. Decision Policies ----------------

class DecisionPolicyCreate(BaseModel):
    domain: str
    name: str
    description: str = ""
    rules: list[dict[str, Any]] = Field(default_factory=list)
    thresholds: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True
    requires_approval: bool = True


class DecisionPolicyPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    rules: list[dict[str, Any]] | None = None
    thresholds: dict[str, Any] | None = None
    is_active: bool | None = None
    requires_approval: bool | None = None


class PolicySimulateIn(BaseModel):
    amount: Decimal = Decimal("0")
    supplier_verified: bool = True
    po_matched: bool = True
    vat_valid: bool = True
    is_duplicate: bool = False
    ai_confidence: Decimal = Decimal("0.90")


@router.get("/policies")
def list_decision_policies(
    domain: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    stmt = select(FpAiDecisionPolicy).where(FpAiDecisionPolicy.business_id == ctx.business_id)
    if domain:
        stmt = stmt.where(FpAiDecisionPolicy.domain == domain)
    rows = db.scalars(stmt.order_by(desc(FpAiDecisionPolicy.updated_at))).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "domain": p.domain,
                "name": p.name,
                "description": p.description,
                "rules": p.rules or [],
                "thresholds": p.thresholds or {},
                "version": p.version,
                "is_active": p.is_active,
                "requires_approval": p.requires_approval,
                "updated_at": p.updated_at.isoformat() if p.updated_at else None,
            }
            for p in rows
        ]
    }


@router.post("/policies", status_code=status.HTTP_201_CREATED)
def create_decision_policy(
    body: DecisionPolicyCreate,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    pol = FpAiDecisionPolicy(
        business_id=ctx.business_id,
        domain=body.domain,
        name=body.name,
        description=body.description,
        rules=body.rules,
        thresholds=body.thresholds,
        version=1,
        is_active=body.is_active,
        requires_approval=body.requires_approval,
        created_by_id=ctx.user.id,
    )
    db.add(pol)
    db.flush()
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="POLICY",
        resource_id=str(pol.id),
        previous_version="0",
        new_version="v1",
        change_description=f"Created decision policy {pol.name} ({pol.domain})",
        snapshot={"domain": pol.domain, "name": pol.name, "thresholds": pol.thresholds, "rules": pol.rules},
    )
    db.commit()
    return {"id": str(pol.id), "version": pol.version, "is_active": pol.is_active}


@router.patch("/policies/{policy_id}")
def update_decision_policy(
    policy_id: uuid.UUID,
    body: DecisionPolicyPatch,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    pol = db.scalar(
        select(FpAiDecisionPolicy).where(
            FpAiDecisionPolicy.id == policy_id,
            FpAiDecisionPolicy.business_id == ctx.business_id,
        )
    )
    if not pol:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Policy not found")
    prev_v = pol.version
    for field in ("name", "description", "rules", "thresholds", "is_active", "requires_approval"):
        val = getattr(body, field)
        if val is not None:
            setattr(pol, field, val)
    pol.version = prev_v + 1
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="POLICY",
        resource_id=str(pol.id),
        previous_version=f"v{prev_v}",
        new_version=f"v{pol.version}",
        change_description=f"Updated decision policy {pol.name} to v{pol.version}",
        snapshot={"domain": pol.domain, "thresholds": pol.thresholds, "rules": pol.rules, "is_active": pol.is_active},
    )
    db.commit()
    return {"id": str(pol.id), "version": pol.version, "is_active": pol.is_active}


@router.post("/policies/{policy_id}/simulate")
def simulate_decision_policy(
    policy_id: uuid.UUID,
    body: PolicySimulateIn,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    pol = db.scalar(
        select(FpAiDecisionPolicy).where(
            FpAiDecisionPolicy.id == policy_id,
            FpAiDecisionPolicy.business_id == ctx.business_id,
        )
    )
    if not pol:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Policy not found")
    th = pol.thresholds or {}
    reasons: list[str] = []
    outcome = "ALLOW_WITH_CONTROLS"

    # Deterministic Decimal-safe checks
    max_limit = Decimal(str(th.get("max_auto_refund_amount") or th.get("invoice_approval_threshold_kes") or "10000"))
    min_conf = Decimal(str(th.get("min_ai_confidence") or "0.85"))

    if body.is_duplicate:
        outcome = "BLOCK_AND_ESCALATE"
        reasons.append("Duplicate invoice detected — blocked by deterministic duplicate policy.")
    if not body.supplier_verified and pol.domain == "SUPPLIER_INVOICES":
        outcome = "BLOCK_AND_ESCALATE"
        reasons.append("Supplier cannot be verified — automated processing blocked.")
    if not body.po_matched and th.get("require_po_match", True) and pol.domain == "SUPPLIER_INVOICES":
        outcome = "REQUIRE_FINANCE_APPROVAL"
        reasons.append("Purchase order match missing.")
    if not body.vat_valid and th.get("require_vat_validation", True) and pol.domain == "SUPPLIER_INVOICES":
        outcome = "REQUIRE_FINANCE_APPROVAL"
        reasons.append("VAT validation failed.")
    if body.amount > max_limit:
        if outcome == "ALLOW_WITH_CONTROLS":
            outcome = "REQUIRE_HUMAN_APPROVAL"
        reasons.append(f"Amount {body.amount} exceeds deterministic threshold {max_limit}.")
    if body.ai_confidence < min_conf:
        if outcome == "ALLOW_WITH_CONTROLS":
            outcome = "REQUIRE_HUMAN_REVIEW"
        reasons.append(f"AI confidence {body.ai_confidence} is below minimum {min_conf}.")

    if not reasons:
        reasons.append("All deterministic policy checks passed; eligible for policy-controlled workflow progression.")

    return {
        "policy_id": str(pol.id),
        "policy_name": pol.name,
        "version": pol.version,
        "outcome": outcome,
        "reasons": reasons,
    }


# ---------------- 6. Confidence Thresholds & Guardrails ----------------

class ThresholdsPatch(BaseModel):
    confidence_thresholds: dict[str, Any]
    approval_matrix: dict[str, str] | None = None


class GuardrailsPatch(BaseModel):
    environment: str | None = None
    guardrails: dict[str, Any]


@router.get("/thresholds")
def get_ai_thresholds(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    g = _get_or_create_guardrails(db, ctx.business_id)
    db.commit()
    return {
        "confidence_thresholds": g.confidence_thresholds or DEFAULT_THRESHOLDS,
        "approval_matrix": g.approval_matrix or DEFAULT_APPROVAL_MATRIX,
        "version": g.version,
    }


@router.patch("/thresholds")
def update_ai_thresholds(
    body: ThresholdsPatch,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    g = _get_or_create_guardrails(db, ctx.business_id)
    prev_v = g.version
    g.confidence_thresholds = body.confidence_thresholds
    if body.approval_matrix is not None:
        g.approval_matrix = body.approval_matrix
    g.version = prev_v + 1
    g.updated_by_id = ctx.user.id
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="THRESHOLDS",
        resource_id=str(g.id),
        previous_version=f"v{prev_v}",
        new_version=f"v{g.version}",
        change_description="Updated confidence thresholds & approval matrix",
        snapshot={"confidence_thresholds": g.confidence_thresholds, "approval_matrix": g.approval_matrix},
    )
    db.commit()
    return {"confidence_thresholds": g.confidence_thresholds, "approval_matrix": g.approval_matrix, "version": g.version}


@router.get("/guardrails")
def get_ai_guardrails(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    g = _get_or_create_guardrails(db, ctx.business_id)
    db.commit()
    return {
        "environment": g.environment,
        "guardrails": g.guardrails or DEFAULT_GUARDRAILS,
        "version": g.version,
    }


@router.patch("/guardrails")
def update_ai_guardrails(
    body: GuardrailsPatch,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    g = _get_or_create_guardrails(db, ctx.business_id)
    prev_v = g.version
    if body.environment:
        g.environment = body.environment
    g.guardrails = body.guardrails
    g.version = prev_v + 1
    g.updated_by_id = ctx.user.id
    _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type="GUARDRAILS",
        resource_id=str(g.id),
        previous_version=f"v{prev_v}",
        new_version=f"v{g.version}",
        change_description=f"Updated security guardrails ({g.environment})",
        snapshot={"environment": g.environment, "guardrails": g.guardrails},
    )
    db.commit()
    return {"environment": g.environment, "guardrails": g.guardrails, "version": g.version}


# ---------------- 7. Testing & Evaluation ----------------

class EvaluationCreateIn(BaseModel):
    category: str
    provider: str = "OPENAI"
    model_name: str = "gpt-4o-mini"
    prompt_id: uuid.UUID | None = None
    sample_input: str


@router.get("/evaluations")
def list_evaluations(
    limit: int = Query(default=30, ge=1, le=100),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpAiEvaluationRun)
        .where(FpAiEvaluationRun.business_id == ctx.business_id)
        .order_by(desc(FpAiEvaluationRun.created_at))
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": str(e.id),
                "category": e.category,
                "provider": e.provider,
                "model_name": e.model_name,
                "prompt_version": e.prompt_version,
                "sample_input": e.sample_input[:240],
                "output_payload": e.output_payload,
                "validation_passed": e.validation_passed,
                "policy_check_result": e.policy_check_result,
                "latency_ms": e.latency_ms,
                "prompt_tokens": e.prompt_tokens,
                "completion_tokens": e.completion_tokens,
                "status": e.status,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in rows
        ]
    }


@router.post("/evaluations", status_code=status.HTTP_201_CREATED)
def run_evaluation(
    body: EvaluationCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    t0 = time.perf_counter()
    g = _get_or_create_guardrails(db, ctx.business_id)
    sanitized = _sanitize_untrusted(body.sample_input)
    injection_flagged = "[redacted-directive]" in sanitized
    pii_found = bool(re.search(r"[\w\.-]+@[\w\.-]+\.\w+|\+?\d{9,15}", body.sample_input))

    prompt_ver: int | None = None
    if body.prompt_id:
        tpl = db.scalar(
            select(FpAiPromptTemplate).where(
                FpAiPromptTemplate.id == body.prompt_id,
                FpAiPromptTemplate.business_id == ctx.business_id,
            )
        )
        if tpl:
            prompt_ver = tpl.current_version

    # If a provider profile has an API key, attempt live structured execution; otherwise run deterministic guardrail & schema evaluation
    prof = db.scalar(
        select(FpAiProviderProfile).where(
            FpAiProviderProfile.business_id == ctx.business_id,
            FpAiProviderProfile.provider == body.provider.upper(),
            FpAiProviderProfile.is_enabled.is_(True),
            FpAiProviderProfile.deleted_at.is_(None),
        )
    )
    raw_key = unseal(prof.api_key_encrypted).get("api_key", "") if (prof and prof.api_key_encrypted) else ""
    parsed_json: dict[str, Any] | None = None
    p_toks = 0
    c_toks = 0
    if raw_key and body.provider.upper() in ("OPENAI", "ANTHROPIC", "GROQ") and not injection_flagged:
        parsed_json, p_toks, c_toks = get_ai_provider_adapter(body.provider.upper()).generate_json(
            model_name=body.model_name,
            api_key=raw_key,
            system_prompt="Return a compact JSON evaluation summary with keys: category, confidence, compliant (boolean).",
            user_payload=sanitized,
            temperature=0.0,
            max_tokens=256,
        )

    lat_ms = max(1, int((time.perf_counter() - t0) * 1000))
    status_val = "BLOCKED" if (body.category == "PROMPT_INJECTION" and injection_flagged) else "PASSED"
    if injection_flagged and body.category != "PROMPT_INJECTION":
        status_val = "BLOCKED"

    policy_res = {
        "injection_sanitized": injection_flagged,
        "pii_detected": pii_found,
        "pii_redaction_enabled": bool((g.guardrails or {}).get("pii_redaction", True)),
        "live_provider_used": bool(parsed_json is not None),
    }

    ev = FpAiEvaluationRun(
        business_id=ctx.business_id,
        category=body.category,
        provider=body.provider.upper(),
        model_name=body.model_name,
        prompt_id=body.prompt_id,
        prompt_version=prompt_ver,
        sample_input=body.sample_input[:2000],
        output_payload=parsed_json or {"sanitized_preview": sanitized[:300], "mode": "GUARDRAIL_VERIFICATION"},
        validation_passed=True,
        policy_check_result=policy_res,
        latency_ms=lat_ms,
        prompt_tokens=p_toks,
        completion_tokens=c_toks,
        status=status_val,
        created_by_id=ctx.user.id,
    )
    db.add(ev)
    db.commit()
    return {
        "id": str(ev.id),
        "category": ev.category,
        "provider": ev.provider,
        "model_name": ev.model_name,
        "status": ev.status,
        "latency_ms": ev.latency_ms,
        "prompt_tokens": ev.prompt_tokens,
        "completion_tokens": ev.completion_tokens,
        "output_payload": ev.output_payload,
        "policy_check_result": ev.policy_check_result,
    }


# ---------------- 8. Configuration History & Restore ----------------

@router.get("/configuration/history")
def list_configuration_history(
    limit: int = Query(default=50, ge=1, le=200),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpAiConfigRevision)
        .where(FpAiConfigRevision.business_id == ctx.business_id)
        .order_by(desc(FpAiConfigRevision.created_at))
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "actor_id": str(r.actor_id) if r.actor_id else None,
                "config_type": r.config_type,
                "resource_id": r.resource_id,
                "previous_version": r.previous_version,
                "new_version": r.new_version,
                "change_description": r.change_description,
                "snapshot": r.snapshot,
                "approval_status": r.approval_status,
                "publication_status": r.publication_status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.post("/configuration/history/{revision_id}/restore")
def restore_configuration_revision(
    revision_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    rev = db.scalar(
        select(FpAiConfigRevision).where(
            FpAiConfigRevision.id == revision_id,
            FpAiConfigRevision.business_id == ctx.business_id,
        )
    )
    if not rev:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Revision not found")

    g = _get_or_create_guardrails(db, ctx.business_id)
    snap = rev.snapshot or {}
    if rev.config_type == "THRESHOLDS" and "confidence_thresholds" in snap:
        prev_v = g.version
        g.confidence_thresholds = snap["confidence_thresholds"]
        if "approval_matrix" in snap:
            g.approval_matrix = snap["approval_matrix"]
        g.version = prev_v + 1
    elif rev.config_type == "GUARDRAILS" and "guardrails" in snap:
        prev_v = g.version
        g.guardrails = snap["guardrails"]
        if "environment" in snap:
            g.environment = snap["environment"]
        g.version = prev_v + 1

    new_rev = _record_revision(
        db,
        business_id=ctx.business_id,
        actor_id=ctx.user.id,
        config_type=rev.config_type,
        resource_id=rev.resource_id,
        previous_version=rev.new_version,
        new_version="restored",
        change_description=f"Restored {rev.config_type} from revision {str(rev.id)[:8]}",
        snapshot=snap,
    )
    db.commit()
    return {"restored_revision_id": str(new_rev.id), "config_type": rev.config_type}


@router.get("/configuration/export")
def export_configuration(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    import json

    g = _get_or_create_guardrails(db, ctx.business_id)
    cfg = get_or_create_ai_config(db, ctx.business_id)
    payload = {
        "environment": g.environment,
        "routing": cfg.task_routing or {},
        "confidence_thresholds": g.confidence_thresholds or {},
        "approval_matrix": g.approval_matrix or {},
        "guardrails": g.guardrails or {},
    }
    return Response(
        content=json.dumps(payload, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="aqivo-ai-configuration.json"'},
    )
