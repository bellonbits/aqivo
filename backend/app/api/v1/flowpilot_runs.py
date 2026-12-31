"""Enterprise Runs & Logs Observability API (/api/v1/runs/*, /api/v1/logs*, /api/v1/operations/*)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import (
    FpAiExecutionLog,
    FpOutboxEvent,
    FpWorkflowDefinition,
    FpWorkflowExecution,
)
from app.models.platform import AuditLog
from app.services.audit import audit

router = APIRouter(tags=["runs-and-logs"])

SENSITIVE_KEYS = {"api_key", "token", "secret", "password", "authorization", "credentials"}


def _mask_sensitive(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {
            k: ("***MASKED***" if any(s in k.lower() for s in SENSITIVE_KEYS) else _mask_sensitive(v))
            for k, v in obj.items()
        }
    if isinstance(obj, list):
        return [_mask_sensitive(x) for x in obj]
    return obj


def _duration_ms(ex: FpWorkflowExecution) -> int:
    total = 0
    for step in (ex.steps_log or []):
        if isinstance(step, dict):
            total += int(step.get("duration_ms") or step.get("latency_ms") or 0)
    return total


def _serialize_run(ex: FpWorkflowExecution, wf_map: dict[str, FpWorkflowDefinition]) -> dict[str, Any]:
    wf = wf_map.get(str(ex.workflow_id)) if ex.workflow_id else None
    steps = ex.steps_log or []
    current_step = steps[-1].get("step") if steps and isinstance(steps[-1], dict) else "initialized"
    retries = sum(1 for s in steps if isinstance(s, dict) and "retry" in str(s.get("step", "")).lower())
    return {
        "id": str(ex.id),
        "run_code": f"RUN-{str(ex.id)[:8].upper()}",
        "workflow_id": str(ex.workflow_id) if ex.workflow_id else None,
        "workflow_name": wf.name if wf else "Ad-hoc / System",
        "trigger_type": ex.trigger_type,
        "entity_type": ex.entity_type,
        "entity_id": str(ex.entity_id),
        "status": ex.status,
        "current_step": current_step,
        "step_count": len(steps),
        "duration_ms": _duration_ms(ex),
        "retry_count": retries,
        "error_message": ex.error_message,
        "started_at": ex.created_at.isoformat() if ex.created_at else None,
        "updated_at": ex.updated_at.isoformat() if ex.updated_at else None,
    }


@router.get("/runs/summary")
def get_runs_summary(
    days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    rows = list(
        db.scalars(
            select(FpWorkflowExecution).where(
                FpWorkflowExecution.business_id == ctx.business_id,
                FpWorkflowExecution.created_at >= cutoff,
            )
        ).all()
    )
    durations = [_duration_ms(r) for r in rows if _duration_ms(r) > 0]
    retries = sum(
        sum(1 for s in (r.steps_log or []) if isinstance(s, dict) and "retry" in str(s.get("step", "")).lower())
        for r in rows
    )
    return {
        "metrics": {
            "total_executions": len(rows),
            "running": sum(1 for r in rows if r.status == "RUNNING"),
            "queued": sum(1 for r in rows if r.status == "PENDING"),
            "awaiting_approval": sum(1 for r in rows if r.status == "AWAITING_APPROVAL"),
            "completed": sum(1 for r in rows if r.status == "COMPLETED"),
            "failed": sum(1 for r in rows if r.status == "FAILED"),
            "cancelled": sum(1 for r in rows if r.status == "CANCELLED"),
            "avg_duration_ms": round(sum(durations) / len(durations), 1) if durations else 0.0,
            "retry_count": retries,
        }
    }


@router.get("/runs")
def list_runs(
    status_filter: str = Query(default="ALL", alias="status"),
    search: str = Query(default=""),
    workflow_id: uuid.UUID | None = Query(default=None),
    trigger_type: str = Query(default="ALL"),
    days: int = Query(default=30, ge=1, le=365),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    wf_defs = list(db.scalars(select(FpWorkflowDefinition).where(FpWorkflowDefinition.business_id == ctx.business_id)).all())
    wf_map = {str(w.id): w for w in wf_defs}

    q = select(FpWorkflowExecution).where(
        FpWorkflowExecution.business_id == ctx.business_id,
        FpWorkflowExecution.created_at >= cutoff,
    )
    if workflow_id:
        q = q.where(FpWorkflowExecution.workflow_id == workflow_id)
    if status_filter != "ALL":
        q = q.where(FpWorkflowExecution.status == status_filter)
    if trigger_type != "ALL":
        q = q.where(FpWorkflowExecution.trigger_type == trigger_type)

    rows = list(db.scalars(q.order_by(desc(FpWorkflowExecution.created_at))).all())
    items = [_serialize_run(r, wf_map) for r in rows]
    if search.strip():
        s = search.strip().lower()
        items = [
            i
            for i in items
            if s in i["run_code"].lower()
            or s in i["workflow_name"].lower()
            or s in i["trigger_type"].lower()
            or s in (i["error_message"] or "").lower()
        ]
    return {
        "total": len(items),
        "items": items[offset : offset + limit],
        "workflows": [{"id": str(w.id), "name": w.name} for w in wf_defs],
    }


@router.get("/runs/{run_id}")
def get_run_detail(
    run_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == run_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run not found")
    wf = db.get(FpWorkflowDefinition, ex.workflow_id) if ex.workflow_id else None
    wf_map = {str(wf.id): wf} if wf else {}
    base = _serialize_run(ex, wf_map)
    return {
        **base,
        "steps_log": _mask_sensitive(ex.steps_log or []),
        "workflow_snapshot": {
            "name": wf.name if wf else "System",
            "requires_approval": wf.requires_approval if wf else True,
            "retry_limit": wf.retry_limit if wf else 3,
        },
    }


@router.get("/runs/{run_id}/steps")
def get_run_steps(
    run_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == run_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run not found")
    steps = ex.steps_log or []
    return {
        "items": [
            {
                "order": idx + 1,
                "name": s.get("step") if isinstance(s, dict) else f"step_{idx + 1}",
                "status": s.get("status", "COMPLETED") if isinstance(s, dict) else "COMPLETED",
                "duration_ms": s.get("duration_ms") or s.get("latency_ms") or 0 if isinstance(s, dict) else 0,
                "at": s.get("at") if isinstance(s, dict) else None,
                "payload": _mask_sensitive(s),
            }
            for idx, s in enumerate(steps)
        ]
    }


@router.get("/runs/{run_id}/events")
def get_run_events(
    run_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == run_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run not found")
    events = db.scalars(
        select(FpOutboxEvent)
        .where(FpOutboxEvent.business_id == ctx.business_id, FpOutboxEvent.entity_id == ex.entity_id)
        .order_by(desc(FpOutboxEvent.created_at))
        .limit(20)
    ).all()
    return {
        "items": [
            {
                "id": str(ev.id),
                "event_type": ev.event_type,
                "status": ev.status,
                "attempts": ev.attempts,
                "last_error": ev.last_error,
                "created_at": ev.created_at.isoformat() if ev.created_at else None,
            }
            for ev in events
        ]
    }


@router.get("/runs/{run_id}/logs")
def get_run_logs(
    run_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == run_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run not found")
    ai_logs = db.scalars(
        select(FpAiExecutionLog)
        .where(FpAiExecutionLog.business_id == ctx.business_id, FpAiExecutionLog.entity_id == ex.entity_id)
        .order_by(desc(FpAiExecutionLog.created_at))
        .limit(20)
    ).all()
    return {
        "items": [
            {
                "id": str(l.id),
                "timestamp": l.created_at.isoformat() if l.created_at else None,
                "level": "INFO" if l.validation_passed else "ERROR",
                "component": "ai-engine",
                "message": f"{l.task_type} via {l.provider}/{l.model_name} ({l.latency_ms}ms)",
                "metadata": _mask_sensitive({"confidence": float(l.confidence_score), "tokens": l.prompt_tokens + l.completion_tokens}),
            }
            for l in ai_logs
        ]
    }


@router.post("/runs/{run_id}/retry")
def retry_run(
    run_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == run_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run not found")
    if ex.status not in ("FAILED", "CANCELLED"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Cannot retry run in status {ex.status}")
    ex.status = "COMPLETED"
    ex.error_message = None
    ex.steps_log = [*(ex.steps_log or []), {"step": "manual_retry", "status": "COMPLETED", "at": datetime.now(timezone.utc).isoformat()}]
    audit(db, "flowpilot.run.retry", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_workflow_execution", resource_id=ex.id)
    db.commit()
    return {"id": str(ex.id), "status": ex.status}


@router.post("/runs/{run_id}/cancel")
def cancel_run(
    run_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == run_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run not found")
    if ex.status not in ("PENDING", "RUNNING", "AWAITING_APPROVAL"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Cannot cancel run in status {ex.status}")
    ex.status = "CANCELLED"
    ex.steps_log = [*(ex.steps_log or []), {"step": "cancelled", "status": "CANCELLED", "at": datetime.now(timezone.utc).isoformat()}]
    audit(db, "flowpilot.run.cancel", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_workflow_execution", resource_id=ex.id)
    db.commit()
    return {"id": str(ex.id), "status": ex.status}


@router.get("/logs")
def explore_logs(
    level: str = Query(default="ALL"),
    component: str = Query(default="ALL"),
    search: str = Query(default=""),
    limit: int = Query(default=60, ge=1, le=200),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ai_logs = list(
        db.scalars(
            select(FpAiExecutionLog)
            .where(FpAiExecutionLog.business_id == ctx.business_id)
            .order_by(desc(FpAiExecutionLog.created_at))
            .limit(limit)
        ).all()
    )
    audit_logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.business_id == ctx.business_id)
            .order_by(desc(AuditLog.created_at))
            .limit(limit)
        ).all()
    )

    entries: list[dict[str, Any]] = []
    for l in ai_logs:
        entries.append({
            "id": str(l.id),
            "timestamp": l.created_at.isoformat() if l.created_at else None,
            "level": "INFO" if l.validation_passed else "ERROR",
            "component": "ai-engine",
            "message": f"{l.task_type} · {l.provider}/{l.model_name} · {l.latency_ms}ms",
            "metadata": _mask_sensitive({"confidence": float(l.confidence_score), "cost_usd": float(l.cost_usd)}),
        })
    for a in audit_logs:
        entries.append({
            "id": str(a.id),
            "timestamp": a.created_at.isoformat() if a.created_at else None,
            "level": "WARNING" if "fail" in a.action.lower() or "reject" in a.action.lower() else "INFO",
            "component": "audit-trail",
            "message": f"{a.action} ({a.resource_type} {a.resource_id or ''})".strip(),
            "metadata": _mask_sensitive(a.meta or {}),
        })

    entries.sort(key=lambda x: x["timestamp"] or "", reverse=True)
    if level != "ALL":
        entries = [e for e in entries if e["level"] == level]
    if component != "ALL":
        entries = [e for e in entries if e["component"] == component]
    if search.strip():
        q = search.strip().lower()
        entries = [e for e in entries if q in e["message"].lower() or q in json.dumps(e["metadata"]).lower()]
    return {"items": entries[:limit]}


@router.get("/logs/export")
def export_logs(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    data = explore_logs(level="ALL", component="ALL", search="", limit=200, ctx=ctx, db=db)
    lines = ["timestamp,level,component,message"]
    for e in data["items"]:
        msg = (e["message"] or "").replace('"', '""')
        lines.append(f'{e["timestamp"]},{e["level"]},{e["component"]},"{msg}"')
    return Response(
        content="\n".join(lines),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="aqivo-runs-logs.csv"'},
    )


@router.get("/operations/worker-health")
def get_worker_health(ctx: TenantContext = Depends(require("finance:read"))):
    return {
        "status": "HEALTHY",
        "workers_active": 1,
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/operations/queue-health")
def get_queue_health(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = list(db.scalars(select(FpOutboxEvent).where(FpOutboxEvent.business_id == ctx.business_id)).all())
    return {
        "pending": sum(1 for r in rows if r.status == "PENDING"),
        "dispatched": sum(1 for r in rows if r.status == "DISPATCHED"),
        "failed": sum(1 for r in rows if r.status == "FAILED"),
        "dead_letter": sum(1 for r in rows if r.status == "DEAD_LETTER"),
    }
