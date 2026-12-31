"""FlowPilot AI Workflow Templates API (/api/v1/workflow-templates/*)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import FpIntegrationConnection, FpWorkflowDefinition
from app.services.audit import audit
from app.services.flowpilot_templates import BUILTIN_TEMPLATES, TEMPLATE_CATEGORIES

router = APIRouter(prefix="/workflow-templates", tags=["FlowPilot Templates"])


class TemplateCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    business_problem: str = Field(default="", max_length=500)
    category: str = Field(default="Custom Automation", max_length=60)
    trigger_type: str = Field(default="EMAIL_RECEIVED", max_length=40)
    complexity: str = Field(default="Intermediate", pattern="^(Beginner|Intermediate|Advanced)$")
    visibility: str = Field(default="ORGANIZATION", pattern="^(PRIVATE|ORGANIZATION)$")
    requires_approval: bool = True
    required_integrations: list[str] = Field(default_factory=list)
    graph: dict[str, Any] = Field(default_factory=lambda: {"nodes": [], "edges": []})


class TemplatePatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = None
    category: str | None = None
    complexity: str | None = None
    visibility: str | None = None
    status: str | None = None
    graph: dict[str, Any] | None = None


class TemplateInstantiateIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    category: str = Field(default="Custom", max_length=60)
    selected_integrations: dict[str, str] = Field(default_factory=dict)
    business_rules: dict[str, Any] = Field(default_factory=dict)
    requires_approval: bool = True
    approval_settings: dict[str, Any] = Field(default_factory=dict)


def _custom_templates_for_business(db: Session, business_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(FpWorkflowDefinition)
        .where(
            FpWorkflowDefinition.business_id == business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
        .order_by(desc(FpWorkflowDefinition.created_at))
    ).all()
    out: list[dict[str, Any]] = []
    for r in rows:
        cond = dict(r.conditions or {})
        if not cond.get("is_template"):
            continue
        graph = cond.get("graph") or {"nodes": [], "edges": []}
        out.append({
            "id": str(r.id),
            "key": str(r.id),
            "name": r.name,
            "description": cond.get("description", ""),
            "business_problem": cond.get("business_problem", ""),
            "category": cond.get("category", "Custom Automation"),
            "trigger_type": r.trigger_type,
            "complexity": cond.get("complexity", "Intermediate"),
            "status": cond.get("template_status", "DRAFT"),
            "visibility": cond.get("visibility", "ORGANIZATION"),
            "version": cond.get("version", 1),
            "author": cond.get("author", "Organization"),
            "featured": False,
            "requires_approval": r.requires_approval,
            "required_integrations": cond.get("required_integrations", []),
            "required_data_sources": cond.get("required_data_sources", []),
            "required_permissions": ["org:write"],
            "steps_count": len(graph.get("nodes") or []),
            "steps": cond.get("steps", []),
            "graph": graph,
            "config_fields": cond.get("config_fields", []),
            "favorited_by": cond.get("favorited_by", []),
            "updated_at": r.updated_at.isoformat() if r.updated_at else None,
        })
    return out


def _get_favorite_keys(db: Session, business_id: uuid.UUID, user_id: uuid.UUID) -> set[str]:
    # Stored in a lightweight marker workflow/config record or custom templates' favorited_by
    marker = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.business_id == business_id,
            FpWorkflowDefinition.name == "__aqivo_template_favorites__",
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not marker:
        return set()
    by_user = dict((marker.conditions or {}).get("by_user") or {})
    return set(by_user.get(str(user_id), []))


def _save_favorite_keys(db: Session, business_id: uuid.UUID, user_id: uuid.UUID, favs: set[str]) -> None:
    marker = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.business_id == business_id,
            FpWorkflowDefinition.name == "__aqivo_template_favorites__",
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not marker:
        marker = FpWorkflowDefinition(
            business_id=business_id,
            name="__aqivo_template_favorites__",
            trigger_type="MANUAL",
            conditions={"is_favorites_store": True, "by_user": {str(user_id): sorted(favs)}},
            actions=[],
            requires_approval=False,
            is_active=False,
        )
        db.add(marker)
    else:
        cond = dict(marker.conditions or {})
        by_user = dict(cond.get("by_user") or {})
        by_user[str(user_id)] = sorted(favs)
        cond["by_user"] = by_user
        marker.conditions = cond
    db.commit()


def _all_templates(db: Session, ctx: TenantContext) -> list[dict[str, Any]]:
    favs = _get_favorite_keys(db, ctx.business_id, ctx.user.id)
    custom = _custom_templates_for_business(db, ctx.business_id)
    items = []
    for t in [*BUILTIN_TEMPLATES, *custom]:
        items.append({**t, "is_favorite": t["id"] in favs})
    return items


@router.get("")
def list_workflow_templates(
    category: str | None = Query(default=None),
    integration: str | None = Query(default=None),
    trigger_type: str | None = Query(default=None),
    complexity: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None),
    favorites_only: bool = Query(default=False),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    items = _all_templates(db, ctx)
    if category and category != "All":
        items = [t for t in items if t["category"].lower() == category.lower()]
    if integration:
        items = [t for t in items if integration.upper() in [x.upper() for x in t.get("required_integrations", [])]]
    if trigger_type:
        items = [t for t in items if t["trigger_type"].upper() == trigger_type.upper()]
    if complexity:
        items = [t for t in items if t["complexity"].lower() == complexity.lower()]
    if status_filter:
        items = [t for t in items if t["status"].upper() == status_filter.upper()]
    if favorites_only:
        items = [t for t in items if t["is_favorite"]]
    if q:
        ql = q.strip().lower()
        items = [
            t
            for t in items
            if ql in t["name"].lower()
            or ql in t["description"].lower()
            or ql in t["category"].lower()
            or any(ql in str(x).lower() for x in t.get("required_integrations", []))
            or any(ql in str((n.get("data") or {}).get("label", "")).lower() for n in (t.get("graph", {}).get("nodes") or []))
        ]
    return {"items": items, "total": len(items)}


@router.get("/categories")
def list_template_categories(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    items = _all_templates(db, ctx)
    return {
        "categories": [
            {"name": c, "count": sum(1 for t in items if t["category"] == c)}
            for c in TEMPLATE_CATEGORIES
        ]
    }


@router.get("/featured")
def list_featured_templates(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    items = [t for t in _all_templates(db, ctx) if t.get("featured")]
    return {"items": items}


@router.get("/favorites")
def list_favorite_templates(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    items = [t for t in _all_templates(db, ctx) if t.get("is_favorite")]
    return {"items": items}


@router.get("/{template_id}")
def get_workflow_template_detail(
    template_id: str,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    match = next((t for t in _all_templates(db, ctx) if t["id"] == template_id), None)
    if not match:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Template not found")

    # Check live integration connections without exposing secrets
    conns = list(
        db.scalars(select(FpIntegrationConnection).where(FpIntegrationConnection.business_id == ctx.business_id)).all()
    )
    connected_providers = {c.provider.upper(): {"id": str(c.id), "name": c.name, "status": c.status} for c in conns}
    req_status = [
        {
            "provider": req,
            "connected": req.upper() in connected_providers and connected_providers[req.upper()]["status"] == "CONNECTED",
            "connection": connected_providers.get(req.upper()),
        }
        for req in match.get("required_integrations", [])
    ]
    return {**match, "integration_readiness": req_status}


@router.post("/{template_id}/favorite")
def favorite_template(
    template_id: str,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    favs = _get_favorite_keys(db, ctx.business_id, ctx.user.id)
    favs.add(template_id)
    _save_favorite_keys(db, ctx.business_id, ctx.user.id, favs)
    return {"template_id": template_id, "is_favorite": True}


@router.delete("/{template_id}/favorite")
def unfavorite_template(
    template_id: str,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    favs = _get_favorite_keys(db, ctx.business_id, ctx.user.id)
    favs.discard(template_id)
    _save_favorite_keys(db, ctx.business_id, ctx.user.id, favs)
    return {"template_id": template_id, "is_favorite": False}


@router.post("/{template_id}/instantiate", status_code=status.HTTP_201_CREATED)
def instantiate_template(
    template_id: str,
    body: TemplateInstantiateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    tpl = next((t for t in _all_templates(db, ctx) if t["id"] == template_id), None)
    if not tpl:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Template not found")

    now_iso = datetime.now(timezone.utc).isoformat()
    cond = {
        "description": body.description.strip() or tpl["description"],
        "category": body.category.strip() or tpl["category"],
        "lifecycle_status": "DRAFT",
        "source_template_id": tpl["id"],
        "source_template_version": tpl["version"],
        "selected_integrations": body.selected_integrations,
        "business_rules": body.business_rules,
        "approval_settings": body.approval_settings,
        "owner_name": ctx.user.full_name or ctx.user.email,
        "graph": tpl["graph"],
        "versions": [
            {
                "version": 1,
                "author": ctx.user.full_name or ctx.user.email,
                "created_at": now_iso,
                "summary": f"Instantiated from template '{tpl['name']}' (v{tpl['version']})",
                "graph": tpl["graph"],
            }
        ],
    }
    wf = FpWorkflowDefinition(
        business_id=ctx.business_id,
        name=body.name.strip(),
        trigger_type=tpl["trigger_type"],
        conditions=cond,
        actions=[s["node_type"] for s in tpl.get("steps", [])],
        requires_approval=body.requires_approval,
        is_active=False,
    )
    db.add(wf)
    db.flush()
    audit(
        db,
        "flowpilot.template.instantiate",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="fp_workflow",
        resource_id=wf.id,
        meta={"template_id": tpl["id"], "template_version": tpl["version"]},
    )
    db.commit()
    return {"workflow_id": str(wf.id), "name": wf.name, "lifecycle_status": "DRAFT"}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_custom_template(
    body: TemplateCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    tpl_wf = FpWorkflowDefinition(
        business_id=ctx.business_id,
        name=body.name.strip(),
        trigger_type=body.trigger_type,
        conditions={
            "is_template": True,
            "description": body.description.strip(),
            "business_problem": body.business_problem.strip(),
            "category": body.category,
            "complexity": body.complexity,
            "visibility": body.visibility,
            "template_status": "DRAFT",
            "version": 1,
            "author": ctx.user.full_name or ctx.user.email,
            "required_integrations": body.required_integrations,
            "graph": body.graph,
        },
        actions=[],
        requires_approval=body.requires_approval,
        is_active=False,
    )
    db.add(tpl_wf)
    db.commit()
    return {"id": str(tpl_wf.id), "name": tpl_wf.name, "status": "DRAFT"}


@router.post("/{template_id}/publish")
def publish_custom_template(
    template_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == template_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf or not (wf.conditions or {}).get("is_template"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Custom template not found")
    cond = dict(wf.conditions or {})
    cond["template_status"] = "PUBLISHED"
    wf.conditions = cond
    db.commit()
    return {"id": str(wf.id), "status": "PUBLISHED"}


@router.post("/{template_id}/archive")
def archive_custom_template(
    template_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == template_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf or not (wf.conditions or {}).get("is_template"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Custom template not found")
    cond = dict(wf.conditions or {})
    cond["template_status"] = "ARCHIVED"
    wf.conditions = cond
    db.commit()
    return {"id": str(wf.id), "status": "ARCHIVED"}
