"""Aqivo Automate Consolidated Overview API (/api/v1/automate/overview)."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any
import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import (
    FpAiExecutionLog,
    FpApproval,
    FpCustomerCase,
    FpIntegrationConnection,
    FpIntegrationSyncLog,
    FpSupplier,
    FpSupplierInvoice,
    FpWorkflowDefinition,
    FpWorkflowExecution,
)
from app.models.platform import AuditLog
from app.services.flowpilot_ai import check_all_ai_providers, get_or_create_ai_config

router = APIRouter(prefix="/automate", tags=["Aqivo Automate"])


def _pct_delta(curr: float, prev: float) -> float | None:
    if prev <= 0:
        return None if curr <= 0 else 100.0
    return round(((curr - prev) / prev) * 100.0, 1)


@router.get("/overview")
def get_automate_overview(
    days: int = Query(default=30, ge=1, le=365),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    granularity: str = Query(default="daily", pattern="^(hourly|daily|weekly|monthly)$"),
    category: str | None = Query(default=None),
    workflow_id: uuid.UUID | None = Query(default=None),
    environment: str = Query(default="production", pattern="^(production|sandbox)$"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    if start_date and end_date:
        try:
            win_start = datetime.fromisoformat(start_date.replace("Z", "+00:00"))
            win_end = datetime.fromisoformat(end_date.replace("Z", "+00:00"))
            if win_start.tzinfo is None:
                win_start = win_start.replace(tzinfo=timezone.utc)
            if win_end.tzinfo is None:
                win_end = win_end.replace(tzinfo=timezone.utc)
            if win_end <= win_start:
                win_end = win_start + timedelta(days=1)
        except ValueError:
            win_end = now
            win_start = now - timedelta(days=days)
    else:
        win_end = now
        win_start = now - timedelta(days=days)

    prev_end = win_start
    prev_start = prev_end - (win_end - win_start)

    # Workflows (exclude template/favorites marker rows)
    all_wfs = [
        w
        for w in db.scalars(
            select(FpWorkflowDefinition).where(
                FpWorkflowDefinition.business_id == ctx.business_id,
                FpWorkflowDefinition.deleted_at.is_(None),
            )
        ).all()
        if not (w.conditions or {}).get("is_template") and not (w.conditions or {}).get("is_favorites_store")
    ]
    wf_map = {w.id: w for w in all_wfs}
    if category:
        allowed_wf_ids = {w.id for w in all_wfs if (w.conditions or {}).get("category", "Custom").lower() == category.lower()}
    else:
        allowed_wf_ids = set(wf_map.keys())

    # Executions in current + previous window
    exec_stmt = select(FpWorkflowExecution).where(
        FpWorkflowExecution.business_id == ctx.business_id,
        FpWorkflowExecution.created_at >= prev_start,
        FpWorkflowExecution.created_at <= win_end,
    )
    if workflow_id:
        exec_stmt = exec_stmt.where(FpWorkflowExecution.workflow_id == workflow_id)
    window_execs = list(db.scalars(exec_stmt.order_by(desc(FpWorkflowExecution.created_at))).all())
    if category:
        window_execs = [e for e in window_execs if e.workflow_id in allowed_wf_ids]

    curr_execs = [e for e in window_execs if (e.created_at or now) >= win_start]
    prev_execs = [e for e in window_execs if (e.created_at or now) < win_start]

    def _exec_stats(rows: list[FpWorkflowExecution]) -> dict[str, Any]:
        tot = len(rows)
        ok = sum(1 for e in rows if e.status == "COMPLETED")
        fail = sum(1 for e in rows if e.status == "FAILED")
        elig = ok + fail
        rate = round((ok / elig) * 100, 1) if elig else 0.0
        return {"total": tot, "ok": ok, "fail": fail, "rate": rate}

    cur_ex = _exec_stats(curr_execs)
    prv_ex = _exec_stats(prev_execs)

    # Customer cases, invoices, approvals, AI logs
    cases = list(
        db.scalars(
            select(FpCustomerCase).where(
                FpCustomerCase.business_id == ctx.business_id,
                FpCustomerCase.created_at >= prev_start,
                FpCustomerCase.created_at <= win_end,
            ).order_by(desc(FpCustomerCase.created_at))
        ).all()
    )
    curr_cases = [c for c in cases if (c.created_at or now) >= win_start]
    prev_cases = [c for c in cases if (c.created_at or now) < win_start]

    invoices = list(
        db.scalars(
            select(FpSupplierInvoice).where(
                FpSupplierInvoice.business_id == ctx.business_id,
                FpSupplierInvoice.created_at >= prev_start,
                FpSupplierInvoice.created_at <= win_end,
            ).order_by(desc(FpSupplierInvoice.created_at))
        ).all()
    )
    curr_invoices = [i for i in invoices if (i.created_at or now) >= win_start]
    prev_invoices = [i for i in invoices if (i.created_at or now) < win_start]

    approvals = list(
        db.scalars(
            select(FpApproval).where(
                FpApproval.business_id == ctx.business_id,
                FpApproval.status == "PENDING",
            ).order_by(desc(FpApproval.created_at))
        ).all()
    )

    ai_logs = list(
        db.scalars(
            select(FpAiExecutionLog).where(
                FpAiExecutionLog.business_id == ctx.business_id,
                FpAiExecutionLog.created_at >= prev_start,
                FpAiExecutionLog.created_at <= win_end,
            ).order_by(desc(FpAiExecutionLog.created_at))
        ).all()
    )
    curr_ai = [l for l in ai_logs if (l.created_at or now) >= win_start]
    prev_ai = [l for l in ai_logs if (l.created_at or now) < win_start]

    # Open exceptions: escalated cases + discrepant/failed invoices + failed executions
    open_exceptions_cases = [c for c in curr_cases if c.status == "ESCALATED"]
    open_exceptions_invoices = [i for i in curr_invoices if i.has_discrepancy or i.is_duplicate]
    open_exceptions_execs = [e for e in curr_execs if e.status == "FAILED"]
    open_exceptions_count = len(open_exceptions_cases) + len(open_exceptions_invoices) + len(open_exceptions_execs)
    prev_exceptions_count = (
        sum(1 for c in prev_cases if c.status == "ESCALATED")
        + sum(1 for i in prev_invoices if i.has_discrepancy or i.is_duplicate)
        + prv_ex["fail"]
    )

    active_workflows_count = sum(1 for w in all_wfs if w.is_active)

    # Workflow Activity Series
    act_buckets: dict[str, dict[str, Any]] = {}
    for e in curr_execs:
        ts = e.created_at or now
        if granularity == "hourly":
            key = ts.strftime("%Y-%m-%d %H:00")
            lbl = ts.strftime("%H:00")
        elif granularity == "weekly":
            iso = ts.isocalendar()
            key = f"{iso.year}-W{iso.week:02d}"
            lbl = f"W{iso.week:02d}"
        elif granularity == "monthly":
            key = ts.strftime("%Y-%m")
            lbl = ts.strftime("%b %Y")
        else:
            key = ts.strftime("%Y-%m-%d")
            lbl = ts.strftime("%b %d")
        b = act_buckets.setdefault(key, {"bucket": key, "label": lbl, "successful": 0, "failed": 0, "running": 0})
        if e.status == "COMPLETED":
            b["successful"] += 1
        elif e.status == "FAILED":
            b["failed"] += 1
        else:
            b["running"] += 1

    # Execution Outcomes (current states)
    outcome_keys = ["COMPLETED", "FAILED", "RUNNING", "QUEUED", "AWAITING_APPROVAL", "CANCELLED"]
    out_cnt: Counter[str] = Counter(e.status for e in curr_execs)
    total_curr_ex = len(curr_execs)
    outcome_dist = [
        {
            "status": sk,
            "label": sk.replace("_", " ").title(),
            "count": out_cnt.get(sk, 0),
            "percentage": round((out_cnt.get(sk, 0) / total_curr_ex) * 100, 1) if total_curr_ex else 0.0,
        }
        for sk in outcome_keys
    ]

    # Top Workflow Performance
    perf_rows = []
    for w in all_wfs:
        if w.id not in allowed_wf_ids:
            continue
        w_execs = [e for e in curr_execs if e.workflow_id == w.id]
        w_tot = len(w_execs)
        w_ok = sum(1 for e in w_execs if e.status == "COMPLETED")
        w_fail = sum(1 for e in w_execs if e.status == "FAILED")
        w_rate = round((w_ok / (w_ok + w_fail)) * 100, 1) if (w_ok + w_fail) else None
        last_at = max((e.created_at for e in w_execs if e.created_at), default=None)
        cond = dict(w.conditions or {})
        perf_rows.append({
            "id": str(w.id),
            "name": w.name,
            "category": cond.get("category", "Custom"),
            "status": cond.get("lifecycle_status") or ("ACTIVE" if w.is_active else "PAUSED"),
            "total_executions": w_tot,
            "successful_runs": w_ok,
            "failed_runs": w_fail,
            "success_rate": w_rate,
            "avg_duration_ms": 0,
            "last_execution_at": last_at.isoformat() if last_at else None,
        })
    perf_rows.sort(key=lambda r: (r["success_rate"] or 0, r["total_executions"]), reverse=True)

    # Live Executions
    live_execs = [
        {
            "id": str(e.id),
            "workflow_id": str(e.workflow_id) if e.workflow_id else None,
            "workflow_name": wf_map[e.workflow_id].name if e.workflow_id and e.workflow_id in wf_map else "Workflow",
            "current_step": (e.steps_log[-1].get("step") if e.steps_log and isinstance(e.steps_log[-1], dict) else e.status),
            "status": e.status,
            "trigger_type": e.trigger_type,
            "started_at": e.created_at.isoformat() if e.created_at else None,
        }
        for e in curr_execs
        if e.status in ("PENDING", "QUEUED", "RUNNING", "AWAITING_APPROVAL", "RETRYING")
    ][:15]

    # Customer Ops summary
    case_status_counts: Counter[str] = Counter(c.status for c in curr_cases)
    case_lat = [c.processing_ms for c in curr_cases if c.processing_ms > 0]
    customer_ops = {
        "incoming": len(curr_cases),
        "processed": sum(1 for c in curr_cases if c.status in ("RESOLVED", "REJECTED")),
        "pending": sum(1 for c in curr_cases if c.status in ("NEW", "AWAITING_APPROVAL")),
        "escalated": case_status_counts.get("ESCALATED", 0),
        "awaiting_approval": case_status_counts.get("AWAITING_APPROVAL", 0),
        "avg_resolution_ms": round(sum(case_lat) / len(case_lat)) if case_lat else 0,
        "status_distribution": [{"status": k, "count": v} for k, v in case_status_counts.items()],
        "recent": [
            {
                "id": str(c.id),
                "customer_ref": c.customer_name or c.customer_email,
                "category": c.category,
                "priority": c.priority,
                "status": c.status,
                "draft_only": c.status == "AWAITING_APPROVAL",
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in curr_cases[:6]
        ],
    }

    # Invoice Ops summary
    suppliers_map = {
        s.id: s.name
        for s in db.scalars(select(FpSupplier).where(FpSupplier.business_id == ctx.business_id)).all()
    }
    inv_status_counts: Counter[str] = Counter(i.status for i in curr_invoices)
    matched_count = sum(1 for i in curr_invoices if i.po_number and not i.has_discrepancy)
    invoice_ops = {
        "received": len(curr_invoices),
        "processed": sum(1 for i in curr_invoices if i.status in ("APPROVED", "SYNCED")),
        "awaiting_approval": inv_status_counts.get("AWAITING_APPROVAL", 0),
        "extracted": sum(1 for i in curr_invoices if float(i.total_amount or 0) > 0),
        "validation_failures": sum(1 for i in curr_invoices if i.has_discrepancy),
        "duplicates": sum(1 for i in curr_invoices if i.is_duplicate),
        "po_match_rate": round((matched_count / len(curr_invoices)) * 100, 1) if curr_invoices else 0.0,
        "status_distribution": [{"status": k, "count": v} for k, v in inv_status_counts.items()],
        "recent": [
            {
                "id": str(i.id),
                "invoice_number": i.invoice_number,
                "supplier": suppliers_map.get(i.supplier_id, "Unknown Supplier") if i.supplier_id else "Unmatched",
                "amount": float(i.total_amount or 0),
                "currency": i.currency or "KES",
                "matching_status": "DISCREPANCY" if i.has_discrepancy else ("MATCHED" if i.po_number else "UNMATCHED"),
                "approval_status": i.status,
                "received_at": i.created_at.isoformat() if i.created_at else None,
            }
            for i in curr_invoices[:6]
        ],
    }

    # Pending Reviews
    pending_reviews = {
        "pending_count": len(approvals),
        "high_priority": sum(1 for a in approvals if (a.priority or "").upper() == "HIGH"),
        "overdue": sum(1 for a in approvals if a.created_at and (now - a.created_at).total_seconds() > 86400),
        "assigned_to_me": len(approvals),
        "items": [
            {
                "id": str(a.id),
                "entity_type": a.entity_type,
                "entity_id": str(a.entity_id),
                "action": a.requested_action,
                "priority": a.priority,
                "status": a.status,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in approvals[:8]
        ],
    }

    # Exceptions list
    exc_items = [
        *[
            {
                "id": str(e.id),
                "workflow_name": wf_map[e.workflow_id].name if e.workflow_id and e.workflow_id in wf_map else "Workflow",
                "error_category": "EXECUTION_FAILURE",
                "severity": "CRITICAL",
                "status": e.status,
                "occurred_at": e.created_at.isoformat() if e.created_at else None,
                "route": "/automate/runs",
            }
            for e in open_exceptions_execs[:5]
        ],
        *[
            {
                "id": str(i.id),
                "workflow_name": "Invoice Ops",
                "error_category": "DUPLICATE_INVOICE" if i.is_duplicate else "PO_DISCREPANCY",
                "severity": "WARNING",
                "status": i.status,
                "occurred_at": i.created_at.isoformat() if i.created_at else None,
                "route": "/automate/invoice-ops",
            }
            for i in open_exceptions_invoices[:5]
        ],
    ]
    exceptions = {
        "open_count": open_exceptions_count,
        "critical_count": len(open_exceptions_execs),
        "awaiting_retry": len(open_exceptions_execs),
        "manual_intervention": len(open_exceptions_cases) + len(open_exceptions_invoices),
        "items": exc_items[:8],
    }

    # AI Operations & Provider Health
    ai_ok = sum(1 for l in curr_ai if bool(l.validation_passed))
    ai_fail = sum(1 for l in curr_ai if not l.validation_passed)
    ai_lat = [l.latency_ms for l in curr_ai if l.latency_ms and l.latency_ms > 0]
    ai_tokens = sum(int(l.prompt_tokens or 0) + int(l.completion_tokens or 0) for l in curr_ai)
    ai_cost = round(sum(float(l.cost_usd or 0) for l in curr_ai), 4)
    ai_cfg = get_or_create_ai_config(db, ctx.business_id)
    provider_health = check_all_ai_providers(ai_cfg)
    ai_operations = {
        "total_requests": len(curr_ai),
        "successful_requests": ai_ok,
        "failed_requests": ai_fail,
        "avg_latency_ms": round(sum(ai_lat) / len(ai_lat)) if ai_lat else 0,
        "fallback_events": 0,
        "total_tokens": ai_tokens,
        "estimated_cost_usd": ai_cost,
        "provider_health": provider_health,
    }

    # Integration & Data Source Health
    conns = list(
        db.scalars(
            select(FpIntegrationConnection).where(
                FpIntegrationConnection.business_id == ctx.business_id,
                FpIntegrationConnection.deleted_at.is_(None),
            )
        ).all()
    )
    sync_logs = list(
        db.scalars(
            select(FpIntegrationSyncLog)
            .where(FpIntegrationSyncLog.business_id == ctx.business_id)
            .order_by(desc(FpIntegrationSyncLog.created_at))
            .limit(20)
        ).all()
    )
    suppliers_count = db.query(FpSupplier).filter(FpSupplier.business_id == ctx.business_id).count()
    integration_health = {
        "connected_connectors": sum(1 for c in conns if c.status == "CONNECTED"),
        "disconnected_connectors": sum(1 for c in conns if c.status != "CONNECTED"),
        "failed_syncs": sum(1 for s in sync_logs if s.status == "FAILED"),
        "healthy_data_sources": suppliers_count,
        "failed_data_sources": 0,
        "connectors": [
            {
                "id": str(c.id),
                "name": c.name,
                "provider": c.provider,
                "category": c.category,
                "status": c.status,
            }
            for c in conns[:8]
        ],
    }

    # Automation Impact (strictly measured vs estimated)
    automated_ops = cur_ex["ok"] + customer_ops["processed"] + invoice_ops["processed"]
    avg_proc = round(sum(case_lat) / len(case_lat)) if case_lat else 0
    automation_impact = {
        "measured_automated_ops": automated_ops,
        "human_interventions": len(approvals) + len(open_exceptions_cases),
        "manual_review_volume": len(approvals),
        "avg_processing_ms": avg_proc,
        "estimated_ai_cost_usd": ai_cost,
        "cost_per_completed_workflow_usd": round(ai_cost / max(1, cur_ex["ok"]), 4) if cur_ex["ok"] else 0.0,
    }

    # Recent Activity Feed from AuditLog
    audits = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.business_id == ctx.business_id, AuditLog.action.like("flowpilot.%"))
            .order_by(desc(AuditLog.created_at))
            .limit(12)
        ).all()
    )
    recent_activity = [
        {
            "id": str(a.id),
            "event_type": a.action,
            "resource_type": a.resource_type,
            "resource_id": str(a.resource_id) if a.resource_id else None,
            "timestamp": a.created_at.isoformat() if a.created_at else None,
        }
        for a in audits
    ]

    # Grounded Operational Alerts
    alerts: list[dict[str, Any]] = []
    if open_exceptions_execs:
        alerts.append({
            "id": "wf-failures",
            "severity": "CRITICAL",
            "title": "Workflow execution failures detected",
            "description": f"{len(open_exceptions_execs)} workflow execution(s) failed in the selected period.",
            "timestamp": now.isoformat(),
            "route": "/automate/runs",
        })
    if integration_health["disconnected_connectors"] > 0:
        alerts.append({
            "id": "disconnected-connectors",
            "severity": "WARNING",
            "title": "Disconnected integration(s)",
            "description": f"{integration_health['disconnected_connectors']} connector(s) are not in CONNECTED state.",
            "timestamp": now.isoformat(),
            "route": "/automate/connectors",
        })
    if pending_reviews["overdue"] > 0:
        alerts.append({
            "id": "overdue-reviews",
            "severity": "WARNING",
            "title": "Pending approvals exceeding 24h SLA",
            "description": f"{pending_reviews['overdue']} approval(s) have waited more than 24 hours.",
            "timestamp": now.isoformat(),
            "route": "/automate/approvals",
        })

    return {
        "period": {
            "days": days,
            "environment": environment,
            "start_date": win_start.isoformat(),
            "end_date": win_end.isoformat(),
            "generated_at": now.isoformat(),
        },
        "permissions": {
            "can_create_workflow": ctx.can("org:write"),
            "can_manage_approvals": ctx.can("finance:write"),
            "can_configure_ai": ctx.can("org:write"),
            "can_view_billing": ctx.can("finance:read"),
        },
        "kpis": {
            "total_executions": cur_ex["total"],
            "prev_total_executions": prv_ex["total"],
            "total_executions_delta_pct": _pct_delta(cur_ex["total"], prv_ex["total"]),
            "successful_executions": cur_ex["ok"],
            "prev_successful_executions": prv_ex["ok"],
            "successful_executions_delta_pct": _pct_delta(cur_ex["ok"], prv_ex["ok"]),
            "failed_executions": cur_ex["fail"],
            "prev_failed_executions": prv_ex["fail"],
            "failed_executions_delta_pct": _pct_delta(cur_ex["fail"], prv_ex["fail"]),
            "active_workflows": active_workflows_count,
            "pending_approvals": len(approvals),
            "open_exceptions": open_exceptions_count,
            "prev_open_exceptions": prev_exceptions_count,
            "open_exceptions_delta_pct": _pct_delta(open_exceptions_count, prev_exceptions_count),
            "ai_operations": len(curr_ai),
            "prev_ai_operations": len(prev_ai),
            "ai_operations_delta_pct": _pct_delta(len(curr_ai), len(prev_ai)),
            "automation_success_rate": cur_ex["rate"],
            "prev_automation_success_rate": prv_ex["rate"],
            "automation_success_rate_delta_pct": _pct_delta(cur_ex["rate"], prv_ex["rate"]),
        },
        "workflow_activity": {
            "granularity": granularity,
            "series": [act_buckets[k] for k in sorted(act_buckets.keys())],
        },
        "execution_outcomes": {
            "definition": "current_states",
            "distribution": outcome_dist,
            "summary": {
                "total_processed": total_curr_ex,
                "completion_rate": cur_ex["rate"],
                "failure_rate": round((cur_ex["fail"] / total_curr_ex) * 100, 1) if total_curr_ex else 0.0,
                "avg_duration_ms": avg_proc,
                "retry_frequency": 0.0,
            },
        },
        "workflow_performance": perf_rows,
        "workflows_filter_options": [{"id": str(w.id), "name": w.name} for w in all_wfs],
        "live_executions": live_execs,
        "customer_ops": customer_ops,
        "invoice_ops": invoice_ops,
        "pending_reviews": pending_reviews,
        "exceptions": exceptions,
        "ai_operations": ai_operations,
        "automation_impact": automation_impact,
        "recent_activity": recent_activity,
        "integration_health": integration_health,
        "alerts": alerts,
    }
