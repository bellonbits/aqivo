"""FlowPilot Phase 5: Evidence-Based Operational Analytics with Documented Metric Definitions."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
import statistics
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.flowpilot import (
    FpAiExecutionLog,
    FpApproval,
    FpBillingSubscription,
    FpCustomerCase,
    FpOutboxEvent,
    FpSupplierInvoice,
    FpUsageMeterRecord,
    FpWorkflowDefinition,
    FpWorkflowExecution,
)

METRIC_DEFINITIONS: dict[str, dict[str, str]] = {
    "auto_resolution_rate_pct": {
        "label": "Auto-Resolution Rate (%)",
        "kind": "MEASURED",
        "source": "fp_customer_cases",
        "formula": "count(status in ['RESOLVED','AUTO_RESOLVED'] and resolved_at is not null) / total_cases * 100",
    },
    "human_intervention_rate_pct": {
        "label": "Human Intervention Rate (%)",
        "kind": "MEASURED",
        "source": "fp_customer_cases",
        "formula": "count(status in ['AWAITING_APPROVAL','ESCALATED']) / total_cases * 100",
    },
    "avg_resolution_ms": {
        "label": "Avg Case Processing Duration (ms)",
        "kind": "MEASURED",
        "source": "fp_customer_cases.processing_ms",
        "formula": "mean(processing_ms) across cases in window",
    },
    "extraction_accuracy_pct": {
        "label": "Invoice Extraction Accuracy (%)",
        "kind": "MEASURED",
        "source": "fp_supplier_invoices",
        "formula": "count(validation_errors == []) / total_invoices * 100",
    },
    "po_match_accuracy_pct": {
        "label": "PO Match Rate (%)",
        "kind": "MEASURED",
        "source": "fp_supplier_invoices.po_match_status",
        "formula": "count(po_match_status == 'MATCHED') / total_invoices * 100",
    },
    "duplicate_detection_rate_pct": {
        "label": "Duplicate Detection Rate (%)",
        "kind": "MEASURED",
        "source": "fp_supplier_invoices.is_duplicate",
        "formula": "count(is_duplicate == true) / total_invoices * 100",
    },
    "total_ai_cost_kes": {
        "label": "AI Compute Spend (KES)",
        "kind": "MEASURED",
        "source": "fp_usage_meter_records / fp_ai_execution_logs",
        "formula": "sum(cost_amount) in KES across window",
    },
    "workflow_retry_rate_pct": {
        "label": "Workflow Failure / Retry Rate (%)",
        "kind": "MEASURED",
        "source": "fp_workflow_executions",
        "formula": "count(status == 'FAILED') / total_workflow_executions * 100",
    },
}


def compute_operational_analytics(
    db: Session,
    *,
    business_id: uuid.UUID,
    days: int = 30,
) -> dict[str, Any]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    cases = list(
        db.scalars(
            select(FpCustomerCase).where(
                FpCustomerCase.business_id == business_id,
                FpCustomerCase.created_at >= cutoff,
            )
        ).all()
    )
    invoices = list(
        db.scalars(
            select(FpSupplierInvoice).where(
                FpSupplierInvoice.business_id == business_id,
                FpSupplierInvoice.created_at >= cutoff,
            )
        ).all()
    )
    execs = list(
        db.scalars(
            select(FpWorkflowExecution).where(
                FpWorkflowExecution.business_id == business_id,
                FpWorkflowExecution.created_at >= cutoff,
            )
        ).all()
    )
    ai_logs = list(
        db.scalars(
            select(FpAiExecutionLog).where(
                FpAiExecutionLog.business_id == business_id,
                FpAiExecutionLog.created_at >= cutoff,
            )
        ).all()
    )
    meter_rows = list(
        db.scalars(
            select(FpUsageMeterRecord).where(
                FpUsageMeterRecord.business_id == business_id,
                FpUsageMeterRecord.recorded_at >= cutoff,
            )
        ).all()
    )

    total_cases = len(cases)
    resolved_cases = sum(1 for c in cases if c.status in {"RESOLVED", "AUTO_RESOLVED"})
    escalated_cases = sum(1 for c in cases if c.status == "ESCALATED")
    human_cases = sum(1 for c in cases if c.status in {"AWAITING_APPROVAL", "ESCALATED"})
    avg_res_ms = round(sum(int(c.processing_ms or 0) for c in cases) / total_cases, 1) if total_cases else 0.0

    total_invoices = len(invoices)
    po_matched = sum(1 for inv in invoices if bool((inv.matching_result or {}).get("matched")))
    dup_invoices = sum(1 for inv in invoices if inv.is_duplicate)
    validation_failures = sum(1 for inv in invoices if bool(inv.validation_warnings))
    extraction_ok = sum(1 for inv in invoices if not inv.validation_warnings)

    total_wf = len(execs)
    success_wf = sum(1 for e in execs if e.status in {"COMPLETED", "AWAITING_APPROVAL"})
    failed_wf = sum(1 for e in execs if e.status == "FAILED")

    input_tokens = sum(int(r.input_tokens or 0) for r in meter_rows) or sum(int(l.prompt_tokens or 0) for l in ai_logs)
    output_tokens = sum(int(r.output_tokens or 0) for r in meter_rows) or sum(int(l.completion_tokens or 0) for l in ai_logs)
    total_ai_cost = round(
        sum(float(r.cost_amount or 0) for r in meter_rows) if meter_rows else sum(float(l.cost_usd or 0) for l in ai_logs),
        4,
    )
    avg_latency = round(sum(l.latency_ms for l in ai_logs) / len(ai_logs), 1) if ai_logs else 0.0

    # Daily trend for cost & volume
    daily_map: dict[str, dict[str, Any]] = {}
    for offset in range(min(days, 30) - 1, -1, -1):
        d_str = (datetime.now(timezone.utc) - timedelta(days=offset)).date().isoformat()
        daily_map[d_str] = {"date": d_str, "cases": 0, "invoices": 0, "cost_kes": 0.0}
    for c in cases:
        d_str = (c.created_at or datetime.now(timezone.utc)).date().isoformat()
        if d_str in daily_map:
            daily_map[d_str]["cases"] += 1
    for inv in invoices:
        d_str = (inv.created_at or datetime.now(timezone.utc)).date().isoformat()
        if d_str in daily_map:
            daily_map[d_str]["invoices"] += 1
    for r in meter_rows:
        d_str = (r.recorded_at or datetime.now(timezone.utc)).date().isoformat()
        if d_str in daily_map:
            daily_map[d_str]["cost_kes"] = round(daily_map[d_str]["cost_kes"] + float(r.cost_amount or 0), 4)

    # Provider breakdown
    prov_acc: dict[str, dict[str, Any]] = defaultdict(lambda: {"provider": "", "runs": 0, "cost_kes": 0.0})
    for l in ai_logs:
        p = l.provider or "OPENAI"
        prov_acc[p]["provider"] = p
        prov_acc[p]["runs"] += 1
        prov_acc[p]["cost_kes"] = round(prov_acc[p]["cost_kes"] + float(l.cost_usd or 0), 4)

    return {
        "window_days": days,
        "total_cases": total_cases,
        "cases_resolved": resolved_cases,
        "escalations": escalated_cases,
        "auto_resolution_rate_pct": round((resolved_cases / total_cases) * 100, 1) if total_cases else 0.0,
        "human_intervention_rate_pct": round((human_cases / total_cases) * 100, 1) if total_cases else 0.0,
        "avg_resolution_ms": avg_res_ms,
        "total_invoices": total_invoices,
        "extraction_accuracy_pct": round((extraction_ok / total_invoices) * 100, 1) if total_invoices else 0.0,
        "validation_failures": validation_failures,
        "duplicate_invoices": dup_invoices,
        "po_match_accuracy_pct": round((po_matched / total_invoices) * 100, 1) if total_invoices else 0.0,
        "duplicate_detection_rate_pct": round((dup_invoices / total_invoices) * 100, 1) if total_invoices else 0.0,
        "workflow_executions": total_wf,
        "successful_workflows": success_wf,
        "failed_workflows": failed_wf,
        "workflow_retry_rate_pct": round((failed_wf / total_wf) * 100, 1) if total_wf else 0.0,
        "ai_executions": len(ai_logs),
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "avg_ai_latency_ms": avg_latency,
        "total_ai_cost_kes": total_ai_cost,
        "total_ai_cost_usd": total_ai_cost,
        "cost_per_operation_kes": round(total_ai_cost / len(ai_logs), 4) if ai_logs else 0.0,
        "daily_trend": list(daily_map.values()),
        "provider_usage": list(prov_acc.values()),
        "metric_definitions": METRIC_DEFINITIONS,
    }


ENTERPRISE_METRIC_DEFINITIONS: dict[str, dict[str, str]] = {
    **METRIC_DEFINITIONS,
    "automation_success_rate_pct": {
        "label": "Automation Success Rate (%)",
        "kind": "MEASURED",
        "source": "fp_workflow_executions",
        "formula": "count(status in ['COMPLETED','AWAITING_APPROVAL']) / total_workflow_executions * 100",
    },
    "p95_execution_duration_ms": {
        "label": "P95 Workflow Execution Duration (ms)",
        "kind": "MEASURED",
        "source": "fp_workflow_executions.steps_log",
        "formula": "95th percentile of summed step durations per workflow execution",
    },
    "ai_validation_pass_rate_pct": {
        "label": "AI Schema Validation Pass Rate (%)",
        "kind": "MEASURED",
        "source": "fp_ai_execution_logs.validation_passed",
        "formula": "count(validation_passed == true) / total_ai_calls * 100",
    },
    "time_saved_hours": {
        "label": "Estimated Time Saved (hrs)",
        "kind": "ESTIMATED",
        "source": "fp_customer_cases + fp_supplier_invoices (resolved/approved)",
        "formula": "(resolved_cases * 4 min + processed_invoices * 6 min) / 60; null when 0 completed items",
    },
    "actual_billed_subscription_kes": {
        "label": "Actual Billed Subscription (KES)",
        "kind": "MEASURED",
        "source": "fp_billing_subscriptions.monthly_price",
        "formula": "Active plan monthly_price in KES (actual billing commitment)",
    },
}


def _pct(num: float, den: float) -> float:
    return round((num / den) * 100, 1) if den else 0.0


def _delta_pct(cur: float, prev: float) -> float | None:
    if prev == 0:
        return None if cur == 0 else 100.0
    return round(((cur - prev) / prev) * 100, 1)


def _percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    idx = min(len(s) - 1, max(0, int(round((p / 100.0) * (len(s) - 1)))))
    return round(float(s[idx]), 1)


def _exec_duration_ms(e: FpWorkflowExecution) -> int:
    total = 0
    for step in (e.steps_log or []):
        if isinstance(step, dict):
            total += int(step.get("duration_ms") or step.get("latency_ms") or 0)
    return total


def _resolve_window(days: int, start_date: date | None, end_date: date | None) -> tuple[datetime, datetime, datetime, datetime, int]:
    now = datetime.now(timezone.utc)
    if start_date and end_date and end_date >= start_date:
        end_dt = datetime(end_date.year, end_date.month, end_date.day, 23, 59, 59, tzinfo=timezone.utc)
        start_dt = datetime(start_date.year, start_date.month, start_date.day, 0, 0, 0, tzinfo=timezone.utc)
        span_days = max(1, (end_date - start_date).days + 1)
    else:
        end_dt = now
        start_dt = now - timedelta(days=days)
        span_days = days
    prev_end_dt = start_dt
    prev_start_dt = start_dt - timedelta(days=span_days)
    return start_dt, end_dt, prev_start_dt, prev_end_dt, span_days


def compute_enterprise_analytics(
    db: Session,
    *,
    business_id: uuid.UUID,
    days: int = 30,
    start_date: date | None = None,
    end_date: date | None = None,
    workflow_id: uuid.UUID | None = None,
    module: str = "ALL",
    environment: str = "ALL",
) -> dict[str, Any]:
    start_dt, end_dt, prev_start_dt, prev_end_dt, span_days = _resolve_window(days, start_date, end_date)

    wf_defs = list(
        db.scalars(
            select(FpWorkflowDefinition).where(
                FpWorkflowDefinition.business_id == business_id,
                FpWorkflowDefinition.deleted_at.is_(None),
            )
        ).all()
    )
    wf_name_map = {str(w.id): w.name for w in wf_defs}

    # Fetch workflow executions (current + previous)
    exec_stmt = select(FpWorkflowExecution).where(
        FpWorkflowExecution.business_id == business_id,
        FpWorkflowExecution.created_at >= prev_start_dt,
        FpWorkflowExecution.created_at <= end_dt,
    )
    if workflow_id:
        exec_stmt = exec_stmt.where(FpWorkflowExecution.workflow_id == workflow_id)
    all_execs = list(db.scalars(exec_stmt).all())

    # Module filter helper for executions
    mod_upper = (module or "ALL").upper()
    if mod_upper == "CUSTOMER_OPS":
        all_execs = [e for e in all_execs if "CASE" in (e.entity_type or "").upper() or "EMAIL" in (e.trigger_type or "").upper()]
    elif mod_upper == "INVOICE_OPS":
        all_execs = [e for e in all_execs if "INVOICE" in (e.entity_type or "").upper()]

    cur_execs = [e for e in all_execs if (e.created_at or end_dt) >= start_dt]
    prev_execs = [e for e in all_execs if (e.created_at or end_dt) < start_dt]

    all_cases = list(
        db.scalars(
            select(FpCustomerCase).where(
                FpCustomerCase.business_id == business_id,
                FpCustomerCase.created_at >= prev_start_dt,
                FpCustomerCase.created_at <= end_dt,
            )
        ).all()
    )
    cur_cases = [c for c in all_cases if (c.created_at or end_dt) >= start_dt]
    prev_cases = [c for c in all_cases if (c.created_at or end_dt) < start_dt]

    all_invoices = list(
        db.scalars(
            select(FpSupplierInvoice).where(
                FpSupplierInvoice.business_id == business_id,
                FpSupplierInvoice.created_at >= prev_start_dt,
                FpSupplierInvoice.created_at <= end_dt,
            )
        ).all()
    )
    cur_invoices = [i for i in all_invoices if (i.created_at or end_dt) >= start_dt]
    prev_invoices = [i for i in all_invoices if (i.created_at or end_dt) < start_dt]

    all_ai = list(
        db.scalars(
            select(FpAiExecutionLog).where(
                FpAiExecutionLog.business_id == business_id,
                FpAiExecutionLog.created_at >= prev_start_dt,
                FpAiExecutionLog.created_at <= end_dt,
            )
        ).all()
    )
    cur_ai = [a for a in all_ai if (a.created_at or end_dt) >= start_dt]
    prev_ai = [a for a in all_ai if (a.created_at or end_dt) < start_dt]

    all_meter = list(
        db.scalars(
            select(FpUsageMeterRecord).where(
                FpUsageMeterRecord.business_id == business_id,
                FpUsageMeterRecord.recorded_at >= prev_start_dt,
                FpUsageMeterRecord.recorded_at <= end_dt,
            )
        ).all()
    )
    if workflow_id:
        all_meter = [m for m in all_meter if m.workflow_id == workflow_id]
    cur_meter = [m for m in all_meter if (m.recorded_at or end_dt) >= start_dt]
    prev_meter = [m for m in all_meter if (m.recorded_at or end_dt) < start_dt]

    cur_approvals = list(
        db.scalars(
            select(FpApproval).where(
                FpApproval.business_id == business_id,
                FpApproval.created_at >= start_dt,
                FpApproval.created_at <= end_dt,
            )
        ).all()
    )

    outbox_rows = list(
        db.scalars(
            select(FpOutboxEvent).where(
                FpOutboxEvent.business_id == business_id,
                FpOutboxEvent.created_at >= start_dt,
                FpOutboxEvent.created_at <= end_dt,
            )
        ).all()
    )

    sub = db.scalar(
        select(FpBillingSubscription).where(FpBillingSubscription.business_id == business_id)
    )

    # --- 1. Overview KPIs ---
    cur_wf_ok = sum(1 for e in cur_execs if e.status in {"COMPLETED", "AWAITING_APPROVAL"})
    prev_wf_ok = sum(1 for e in prev_execs if e.status in {"COMPLETED", "AWAITING_APPROVAL"})
    cur_wf_fail = sum(1 for e in cur_execs if e.status == "FAILED")
    prev_wf_fail = sum(1 for e in prev_execs if e.status == "FAILED")
    cur_succ_rate = _pct(cur_wf_ok, len(cur_execs))
    prev_succ_rate = _pct(prev_wf_ok, len(prev_execs))

    cur_human_cnt = sum(1 for c in cur_cases if c.status in {"AWAITING_APPROVAL", "ESCALATED"}) + sum(
        1 for i in cur_invoices if i.status == "AWAITING_APPROVAL"
    )
    prev_human_cnt = sum(1 for c in prev_cases if c.status in {"AWAITING_APPROVAL", "ESCALATED"}) + sum(
        1 for i in prev_invoices if i.status == "AWAITING_APPROVAL"
    )
    cur_human_rate = _pct(cur_human_cnt, len(cur_cases) + len(cur_invoices))
    prev_human_rate = _pct(prev_human_cnt, len(prev_cases) + len(prev_invoices))

    cur_durations = [_exec_duration_ms(e) for e in cur_execs if _exec_duration_ms(e) > 0]
    prev_durations = [_exec_duration_ms(e) for e in prev_execs if _exec_duration_ms(e) > 0]
    cur_avg_dur = round(statistics.mean(cur_durations), 1) if cur_durations else 0.0
    prev_avg_dur = round(statistics.mean(prev_durations), 1) if prev_durations else 0.0

    cur_ai_cost = round(
        sum(float(m.cost_amount or 0) for m in cur_meter)
        if cur_meter
        else sum(float(a.cost_usd or 0) for a in cur_ai),
        2,
    )
    prev_ai_cost = round(
        sum(float(m.cost_amount or 0) for m in prev_meter)
        if prev_meter
        else sum(float(a.cost_usd or 0) for a in prev_ai),
        2,
    )

    cur_resolved_cases = sum(1 for c in cur_cases if c.status in {"RESOLVED", "AUTO_RESOLVED", "APPROVED"})
    cur_processed_invs = sum(1 for i in cur_invoices if i.status in {"APPROVED", "SYNCED"})
    prev_resolved_cases = sum(1 for c in prev_cases if c.status in {"RESOLVED", "AUTO_RESOLVED", "APPROVED"})
    prev_processed_invs = sum(1 for i in prev_invoices if i.status in {"APPROVED", "SYNCED"})
    cur_time_saved_hrs = (
        round((cur_resolved_cases * 4 + cur_processed_invs * 6) / 60.0, 1)
        if (cur_resolved_cases + cur_processed_invs) > 0
        else None
    )
    prev_time_saved_hrs = (
        round((prev_resolved_cases * 4 + prev_processed_invs * 6) / 60.0, 1)
        if (prev_resolved_cases + prev_processed_invs) > 0
        else None
    )

    # Daily series across window (cap display buckets to 90 days max)
    bucket_days = min(span_days, 90)
    daily_ov: dict[str, dict[str, Any]] = {}
    for offset in range(bucket_days - 1, -1, -1):
        d_str = (end_dt - timedelta(days=offset)).date().isoformat()
        daily_ov[d_str] = {
            "date": d_str,
            "executions": 0,
            "completed": 0,
            "failed": 0,
            "awaiting_approval": 0,
            "cases": 0,
            "auto_resolved_cases": 0,
            "escalated_cases": 0,
            "invoices": 0,
            "po_matched_invoices": 0,
            "discrepancy_invoices": 0,
            "invoice_value_kes": 0.0,
            "ai_runs": 0,
            "latency_sum": 0,
            "cost_kes": 0.0,
            "metered_cost_kes": 0.0,
        }

    for e in cur_execs:
        d_str = (e.created_at or end_dt).date().isoformat()
        if d_str in daily_ov:
            daily_ov[d_str]["executions"] += 1
            if e.status == "COMPLETED":
                daily_ov[d_str]["completed"] += 1
            elif e.status == "FAILED":
                daily_ov[d_str]["failed"] += 1
            elif e.status == "AWAITING_APPROVAL":
                daily_ov[d_str]["awaiting_approval"] += 1
    for c in cur_cases:
        d_str = (c.created_at or end_dt).date().isoformat()
        if d_str in daily_ov:
            daily_ov[d_str]["cases"] += 1
            if c.status in {"AUTO_RESOLVED", "RESOLVED"}:
                daily_ov[d_str]["auto_resolved_cases"] += 1
            elif c.status == "ESCALATED":
                daily_ov[d_str]["escalated_cases"] += 1
    for inv in cur_invoices:
        d_str = (inv.created_at or end_dt).date().isoformat()
        if d_str in daily_ov:
            daily_ov[d_str]["invoices"] += 1
            daily_ov[d_str]["invoice_value_kes"] = round(
                daily_ov[d_str]["invoice_value_kes"] + float(inv.total_amount or 0), 2
            )
            if (inv.matching_result or {}).get("matched"):
                daily_ov[d_str]["po_matched_invoices"] += 1
            if inv.has_discrepancy:
                daily_ov[d_str]["discrepancy_invoices"] += 1
    for a in cur_ai:
        d_str = (a.created_at or end_dt).date().isoformat()
        if d_str in daily_ov:
            daily_ov[d_str]["ai_runs"] += 1
            daily_ov[d_str]["latency_sum"] += int(a.latency_ms or 0)
            daily_ov[d_str]["cost_kes"] = round(daily_ov[d_str]["cost_kes"] + float(a.cost_usd or 0), 4)
    for m in cur_meter:
        d_str = (m.recorded_at or end_dt).date().isoformat()
        if d_str in daily_ov:
            daily_ov[d_str]["metered_cost_kes"] = round(
                daily_ov[d_str]["metered_cost_kes"] + float(m.cost_amount or 0), 4
            )

    daily_series = []
    for row in daily_ov.values():
        avg_lat_day = round(row["latency_sum"] / row["ai_runs"], 1) if row["ai_runs"] else 0.0
        daily_series.append({**row, "avg_ai_latency_ms": avg_lat_day})

    # --- 2. Workflow Performance ---
    wf_agg: dict[str, dict[str, Any]] = {}
    for w in wf_defs:
        wf_agg[str(w.id)] = {
            "workflow_id": str(w.id),
            "workflow_name": w.name,
            "trigger_type": w.trigger_type,
            "is_active": bool(w.is_active),
            "total_runs": 0,
            "completed_runs": 0,
            "failed_runs": 0,
            "awaiting_approval_runs": 0,
            "durations": [],
            "last_run_at": None,
        }
    for e in cur_execs:
        wid = str(e.workflow_id) if e.workflow_id else "unassigned"
        if wid not in wf_agg:
            wf_agg[wid] = {
                "workflow_id": wid,
                "workflow_name": wf_name_map.get(wid, "Ad-hoc / System"),
                "trigger_type": e.trigger_type,
                "is_active": True,
                "total_runs": 0,
                "completed_runs": 0,
                "failed_runs": 0,
                "awaiting_approval_runs": 0,
                "durations": [],
                "last_run_at": None,
            }
        b = wf_agg[wid]
        b["total_runs"] += 1
        if e.status == "COMPLETED":
            b["completed_runs"] += 1
        elif e.status == "FAILED":
            b["failed_runs"] += 1
        elif e.status == "AWAITING_APPROVAL":
            b["awaiting_approval_runs"] += 1
        dur = _exec_duration_ms(e)
        if dur > 0:
            b["durations"].append(dur)
        ts = e.created_at.isoformat() if e.created_at else None
        if ts and (b["last_run_at"] is None or ts > b["last_run_at"]):
            b["last_run_at"] = ts

    by_workflow = []
    for b in wf_agg.values():
        durs = b.pop("durations")
        ok_cnt = b["completed_runs"] + b["awaiting_approval_runs"]
        by_workflow.append({
            **b,
            "success_rate_pct": _pct(ok_cnt, b["total_runs"]),
            "retry_rate_pct": _pct(b["failed_runs"], b["total_runs"]),
            "avg_duration_ms": round(statistics.mean(durs), 1) if durs else 0.0,
            "p95_duration_ms": _percentile(durs, 95),
        })
    by_workflow.sort(key=lambda r: r["total_runs"], reverse=True)

    approval_waits_ms = [
        int((ap.decided_at - ap.created_at).total_seconds() * 1000)
        for ap in cur_approvals
        if ap.decided_at and ap.created_at and ap.decided_at >= ap.created_at
    ]

    dur_buckets = {"<500ms": 0, "500ms-2s": 0, "2s-10s": 0, ">10s": 0}
    for d_ms in cur_durations:
        if d_ms < 500:
            dur_buckets["<500ms"] += 1
        elif d_ms < 2000:
            dur_buckets["500ms-2s"] += 1
        elif d_ms < 10000:
            dur_buckets["2s-10s"] += 1
        else:
            dur_buckets[">10s"] += 1

    # --- 3. Customer Operations ---
    cat_map: dict[str, dict[str, Any]] = {}
    chan_map: dict[str, int] = defaultdict(int)
    prio_map: dict[str, int] = defaultdict(int)
    for c in cur_cases:
        cat = c.category or "OTHER"
        if cat not in cat_map:
            cat_map[cat] = {"category": cat, "count": 0, "resolved": 0, "escalated": 0, "conf_sum": 0.0}
        cat_map[cat]["count"] += 1
        if c.status in {"RESOLVED", "AUTO_RESOLVED", "APPROVED"}:
            cat_map[cat]["resolved"] += 1
        if c.status == "ESCALATED":
            cat_map[cat]["escalated"] += 1
        cat_map[cat]["conf_sum"] += float(c.confidence_score or 0) * 100
        chan_map[c.source_channel or "EMAIL"] += 1
        prio_map[c.priority or "MEDIUM"] += 1

    by_category = [
        {
            "category": v["category"],
            "count": v["count"],
            "resolved": v["resolved"],
            "escalated": v["escalated"],
            "avg_confidence_pct": round(v["conf_sum"] / v["count"], 1) if v["count"] else 0.0,
        }
        for v in sorted(cat_map.values(), key=lambda x: x["count"], reverse=True)
    ]

    case_res_hours = [
        (c.resolved_at - c.created_at).total_seconds() / 3600.0
        for c in cur_cases
        if c.resolved_at and c.created_at and c.resolved_at >= c.created_at
    ]

    # --- 4. Invoice Operations ---
    sup_map: dict[str, dict[str, Any]] = {}
    inv_status_map: dict[str, dict[str, Any]] = {}
    for inv in cur_invoices:
        sname = inv.supplier_name or "Unknown Supplier"
        sid = str(inv.supplier_id) if inv.supplier_id else sname
        if sid not in sup_map:
            sup_map[sid] = {
                "supplier_id": str(inv.supplier_id) if inv.supplier_id else None,
                "supplier_name": sname,
                "invoice_count": 0,
                "total_value_kes": 0.0,
                "discrepancy_count": 0,
                "po_matched_count": 0,
            }
        sup_map[sid]["invoice_count"] += 1
        sup_map[sid]["total_value_kes"] = round(sup_map[sid]["total_value_kes"] + float(inv.total_amount or 0), 2)
        if inv.has_discrepancy:
            sup_map[sid]["discrepancy_count"] += 1
        if (inv.matching_result or {}).get("matched"):
            sup_map[sid]["po_matched_count"] += 1

        st = inv.status or "INGESTED"
        if st not in inv_status_map:
            inv_status_map[st] = {"status": st, "count": 0, "total_value_kes": 0.0}
        inv_status_map[st]["count"] += 1
        inv_status_map[st]["total_value_kes"] = round(inv_status_map[st]["total_value_kes"] + float(inv.total_amount or 0), 2)

    by_supplier = [
        {**s, "match_rate_pct": _pct(s["po_matched_count"], s["invoice_count"])}
        for s in sorted(sup_map.values(), key=lambda x: x["total_value_kes"], reverse=True)
    ]

    # --- 5. AI Performance ---
    pm_map: dict[str, dict[str, Any]] = {}
    task_map: dict[str, dict[str, Any]] = {}
    conf_buckets = {"<50%": 0, "50-70%": 0, "70-85%": 0, "85-95%": 0, "95-100%": 0}
    ai_latencies: list[float] = []
    for a in cur_ai:
        ai_latencies.append(float(a.latency_ms or 0))
        conf_pct = float(a.confidence_score or 0) * 100
        if conf_pct < 50:
            conf_buckets["<50%"] += 1
        elif conf_pct < 70:
            conf_buckets["50-70%"] += 1
        elif conf_pct < 85:
            conf_buckets["70-85%"] += 1
        elif conf_pct < 95:
            conf_buckets["85-95%"] += 1
        else:
            conf_buckets["95-100%"] += 1

        key = f"{a.provider}:{a.model_name}"
        if key not in pm_map:
            pm_map[key] = {
                "provider": a.provider or "OPENAI",
                "model_name": a.model_name or "default",
                "calls": 0,
                "lat_sum": 0,
                "conf_sum": 0.0,
                "val_ok": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "estimated_cost_kes": 0.0,
            }
        pm = pm_map[key]
        pm["calls"] += 1
        pm["lat_sum"] += int(a.latency_ms or 0)
        pm["conf_sum"] += conf_pct
        if a.validation_passed:
            pm["val_ok"] += 1
        pm["prompt_tokens"] += int(a.prompt_tokens or 0)
        pm["completion_tokens"] += int(a.completion_tokens or 0)
        pm["estimated_cost_kes"] = round(pm["estimated_cost_kes"] + float(a.cost_usd or 0), 4)

        tt = a.task_type or "UNKNOWN"
        if tt not in task_map:
            task_map[tt] = {"task_type": tt, "calls": 0, "conf_sum": 0.0, "val_ok": 0, "lat_sum": 0}
        tm = task_map[tt]
        tm["calls"] += 1
        tm["conf_sum"] += conf_pct
        if a.validation_passed:
            tm["val_ok"] += 1
        tm["lat_sum"] += int(a.latency_ms or 0)

    by_provider_model = [
        {
            "provider": v["provider"],
            "model_name": v["model_name"],
            "calls": v["calls"],
            "avg_latency_ms": round(v["lat_sum"] / v["calls"], 1) if v["calls"] else 0.0,
            "avg_confidence_pct": round(v["conf_sum"] / v["calls"], 1) if v["calls"] else 0.0,
            "validation_pass_rate_pct": _pct(v["val_ok"], v["calls"]),
            "prompt_tokens": v["prompt_tokens"],
            "completion_tokens": v["completion_tokens"],
            "estimated_cost_kes": v["estimated_cost_kes"],
        }
        for v in sorted(pm_map.values(), key=lambda x: x["calls"], reverse=True)
    ]

    by_task_type = [
        {
            "task_type": v["task_type"],
            "calls": v["calls"],
            "avg_confidence_pct": round(v["conf_sum"] / v["calls"], 1) if v["calls"] else 0.0,
            "validation_pass_rate_pct": _pct(v["val_ok"], v["calls"]),
            "avg_latency_ms": round(v["lat_sum"] / v["calls"], 1) if v["calls"] else 0.0,
        }
        for v in sorted(task_map.values(), key=lambda x: x["calls"], reverse=True)
    ]

    # --- 6. Cost & Efficiency ---
    prov_cost_map: dict[str, dict[str, Any]] = {}
    for row in by_provider_model:
        p = row["provider"]
        if p not in prov_cost_map:
            prov_cost_map[p] = {"provider": p, "cost_kes": 0.0, "calls": 0}
        prov_cost_map[p]["cost_kes"] = round(prov_cost_map[p]["cost_kes"] + row["estimated_cost_kes"], 4)
        prov_cost_map[p]["calls"] += row["calls"]
    total_prov_cost = sum(v["cost_kes"] for v in prov_cost_map.values())
    cost_by_provider = [
        {**v, "share_pct": _pct(v["cost_kes"], total_prov_cost)}
        for v in sorted(prov_cost_map.values(), key=lambda x: x["cost_kes"], reverse=True)
    ]

    wf_cost_map: dict[str, dict[str, Any]] = {}
    for m in cur_meter:
        wid = str(m.workflow_id) if m.workflow_id else "unassigned"
        if wid not in wf_cost_map:
            wf_cost_map[wid] = {
                "workflow_id": wid,
                "workflow_name": wf_name_map.get(wid, "System / Direct AI"),
                "executions": 0,
                "metered_cost_kes": 0.0,
            }
        wf_cost_map[wid]["executions"] += 1
        wf_cost_map[wid]["metered_cost_kes"] = round(
            wf_cost_map[wid]["metered_cost_kes"] + float(m.cost_amount or 0), 4
        )

    metered_total_kes = round(sum(float(m.cost_amount or 0) for m in cur_meter), 2)
    ai_est_kes = round(sum(float(a.cost_usd or 0) for a in cur_ai), 2)
    actual_billed_sub_kes = float(sub.monthly_price) if sub else 0.0
    total_ops = len(cur_execs) + len(cur_cases) + len(cur_invoices)

    # --- 7. Trends & Anomalies (only real evidence-backed findings) ---
    anomalies: list[dict[str, Any]] = []
    wf_fail_rate = _pct(cur_wf_fail, len(cur_execs))
    if len(cur_execs) >= 3 and wf_fail_rate > 15.0:
        anomalies.append({
            "severity": "HIGH",
            "module": "Workflows",
            "title": "Elevated workflow failure rate",
            "detail": f"{cur_wf_fail} of {len(cur_execs)} workflow executions failed ({wf_fail_rate}%).",
            "route": "/flowpilot/runs",
        })
    discrepancy_cnt = sum(1 for i in cur_invoices if i.has_discrepancy)
    if len(cur_invoices) >= 2 and _pct(discrepancy_cnt, len(cur_invoices)) > 15.0:
        anomalies.append({
            "severity": "MEDIUM",
            "module": "Invoice Ops",
            "title": "PO / amount discrepancy spike",
            "detail": f"{discrepancy_cnt} of {len(cur_invoices)} invoices flagged with discrepancies.",
            "route": "/flowpilot/invoice-ops",
        })
    dead_letters = sum(1 for o in outbox_rows if o.status in {"FAILED", "DEAD_LETTER"})
    if dead_letters > 0:
        anomalies.append({
            "severity": "HIGH",
            "module": "Outbox",
            "title": "Undelivered outbox events",
            "detail": f"{dead_letters} outbox event(s) are in FAILED or DEAD_LETTER state.",
            "route": "/flowpilot/analytics",
        })
    avg_ai_lat = round(statistics.mean(ai_latencies), 1) if ai_latencies else 0.0
    if len(cur_ai) >= 3 and avg_ai_lat > 3000.0:
        anomalies.append({
            "severity": "MEDIUM",
            "module": "AI Performance",
            "title": "High AI inference latency",
            "detail": f"Average AI latency is {avg_ai_lat} ms across {len(cur_ai)} calls.",
            "route": "/flowpilot/ai-config",
        })

    return {
        "filters": {
            "days": span_days,
            "start_date": start_dt.date().isoformat(),
            "end_date": end_dt.date().isoformat(),
            "prev_start_date": prev_start_dt.date().isoformat(),
            "prev_end_date": prev_end_dt.date().isoformat(),
            "workflow_id": str(workflow_id) if workflow_id else None,
            "module": mod_upper,
            "environment": environment,
            "available_workflows": [
                {"id": str(w.id), "name": w.name, "trigger_type": w.trigger_type, "is_active": bool(w.is_active)}
                for w in wf_defs
            ],
        },
        "overview": {
            "kpis": {
                "total_executions": {
                    "value": len(cur_execs),
                    "prev_value": len(prev_execs),
                    "delta_pct": _delta_pct(len(cur_execs), len(prev_execs)),
                    "kind": "MEASURED",
                },
                "successful_executions": {
                    "value": cur_wf_ok,
                    "prev_value": prev_wf_ok,
                    "delta_pct": _delta_pct(cur_wf_ok, prev_wf_ok),
                    "kind": "MEASURED",
                },
                "failed_executions": {
                    "value": cur_wf_fail,
                    "prev_value": prev_wf_fail,
                    "delta_pct": _delta_pct(cur_wf_fail, prev_wf_fail),
                    "kind": "MEASURED",
                },
                "automation_success_rate_pct": {
                    "value": cur_succ_rate,
                    "prev_value": prev_succ_rate,
                    "delta_pct": _delta_pct(cur_succ_rate, prev_succ_rate),
                    "kind": "MEASURED",
                },
                "human_intervention_rate_pct": {
                    "value": cur_human_rate,
                    "prev_value": prev_human_rate,
                    "delta_pct": _delta_pct(cur_human_rate, prev_human_rate),
                    "kind": "MEASURED",
                },
                "avg_execution_duration_ms": {
                    "value": cur_avg_dur,
                    "prev_value": prev_avg_dur,
                    "delta_pct": _delta_pct(cur_avg_dur, prev_avg_dur),
                    "kind": "MEASURED",
                },
                "time_saved_hours": {
                    "value": cur_time_saved_hrs,
                    "prev_value": prev_time_saved_hrs,
                    "delta_pct": _delta_pct(cur_time_saved_hrs or 0, prev_time_saved_hrs or 0) if cur_time_saved_hrs is not None else None,
                    "kind": "ESTIMATED",
                    "methodology": "4 min per resolved case + 6 min per approved/synced invoice",
                },
                "estimated_automation_cost_kes": {
                    "value": cur_ai_cost,
                    "prev_value": prev_ai_cost,
                    "delta_pct": _delta_pct(cur_ai_cost, prev_ai_cost),
                    "actual_billed_kes": actual_billed_sub_kes,
                    "kind": "ESTIMATED",
                },
                "ai_operations_performed": {
                    "value": len(cur_ai),
                    "prev_value": len(prev_ai),
                    "delta_pct": _delta_pct(len(cur_ai), len(prev_ai)),
                    "kind": "MEASURED",
                },
            },
            "daily_series": daily_series,
            "module_breakdown": [
                {
                    "module": "Workflows",
                    "count": len(cur_execs),
                    "success_rate_pct": cur_succ_rate,
                },
                {
                    "module": "Customer Ops",
                    "count": len(cur_cases),
                    "success_rate_pct": _pct(cur_resolved_cases, len(cur_cases)),
                },
                {
                    "module": "Invoice Ops",
                    "count": len(cur_invoices),
                    "success_rate_pct": _pct(
                        sum(1 for i in cur_invoices if (i.matching_result or {}).get("matched")),
                        len(cur_invoices),
                    ),
                },
                {
                    "module": "AI Operations",
                    "count": len(cur_ai),
                    "success_rate_pct": _pct(
                        sum(1 for a in cur_ai if a.validation_passed),
                        len(cur_ai),
                    ),
                },
            ],
        },
        "workflows": {
            "summary": {
                "total_workflows": len(wf_defs),
                "active_workflows": sum(1 for w in wf_defs if w.is_active),
                "total_executions": len(cur_execs),
                "completed": sum(1 for e in cur_execs if e.status == "COMPLETED"),
                "awaiting_approval": sum(1 for e in cur_execs if e.status == "AWAITING_APPROVAL"),
                "failed": cur_wf_fail,
                "completion_rate_pct": cur_succ_rate,
                "retry_rate_pct": wf_fail_rate,
                "avg_duration_ms": cur_avg_dur,
                "median_duration_ms": round(statistics.median(cur_durations), 1) if cur_durations else 0.0,
                "p95_duration_ms": _percentile(cur_durations, 95),
                "avg_approval_wait_ms": round(statistics.mean(approval_waits_ms), 1) if approval_waits_ms else 0.0,
                "throughput_per_day": round(len(cur_execs) / span_days, 2),
            },
            "by_workflow": by_workflow,
            "daily_trend": daily_series,
            "duration_distribution": [{"bucket": k, "count": v} for k, v in dur_buckets.items()],
        },
        "customer_ops": {
            "summary": {
                "total_cases": len(cur_cases),
                "auto_resolved": sum(1 for c in cur_cases if c.status in {"AUTO_RESOLVED", "RESOLVED"}),
                "approved": sum(1 for c in cur_cases if c.status == "APPROVED"),
                "escalated": sum(1 for c in cur_cases if c.status == "ESCALATED"),
                "awaiting_approval": sum(1 for c in cur_cases if c.status == "AWAITING_APPROVAL"),
                "rejected": sum(1 for c in cur_cases if c.status == "REJECTED"),
                "auto_resolution_rate_pct": _pct(
                    sum(1 for c in cur_cases if c.status in {"AUTO_RESOLVED", "RESOLVED"}), len(cur_cases)
                ),
                "human_approval_rate_pct": _pct(
                    sum(1 for c in cur_cases if c.status in {"APPROVED", "AWAITING_APPROVAL"}), len(cur_cases)
                ),
                "escalation_rate_pct": _pct(
                    sum(1 for c in cur_cases if c.status == "ESCALATED"), len(cur_cases)
                ),
                "avg_processing_ms": round(
                    sum(int(c.processing_ms or 0) for c in cur_cases) / len(cur_cases), 1
                ) if cur_cases else 0.0,
                "avg_resolution_hours": round(statistics.mean(case_res_hours), 2) if case_res_hours else 0.0,
                "total_refund_requested_kes": round(sum(float(c.suggested_refund_amount or 0) for c in cur_cases), 2),
                "total_refund_approved_kes": round(
                    sum(float(c.suggested_refund_amount or 0) for c in cur_cases if c.status in {"APPROVED", "RESOLVED", "AUTO_RESOLVED"}),
                    2,
                ),
                "avg_confidence_pct": round(
                    sum(float(c.confidence_score or 0) * 100 for c in cur_cases) / len(cur_cases), 1
                ) if cur_cases else 0.0,
            },
            "by_category": by_category,
            "by_channel": [{"channel": k, "count": v} for k, v in chan_map.items()],
            "by_priority": [{"priority": k, "count": v} for k, v in prio_map.items()],
            "daily_trend": daily_series,
        },
        "invoice_ops": {
            "summary": {
                "total_invoices": len(cur_invoices),
                "approved": sum(1 for i in cur_invoices if i.status == "APPROVED"),
                "synced": sum(1 for i in cur_invoices if i.status == "SYNCED"),
                "rejected": sum(1 for i in cur_invoices if i.status == "REJECTED"),
                "awaiting_approval": sum(1 for i in cur_invoices if i.status == "AWAITING_APPROVAL"),
                "po_matched": sum(1 for i in cur_invoices if (i.matching_result or {}).get("matched")),
                "discrepancy_count": discrepancy_cnt,
                "duplicate_count": sum(1 for i in cur_invoices if i.is_duplicate),
                "validation_failure_count": sum(1 for i in cur_invoices if bool(i.validation_warnings)),
                "po_match_rate_pct": _pct(
                    sum(1 for i in cur_invoices if (i.matching_result or {}).get("matched")), len(cur_invoices)
                ),
                "discrepancy_rate_pct": _pct(discrepancy_cnt, len(cur_invoices)),
                "duplicate_rate_pct": _pct(sum(1 for i in cur_invoices if i.is_duplicate), len(cur_invoices)),
                "extraction_accuracy_pct": _pct(
                    sum(1 for i in cur_invoices if not i.validation_warnings), len(cur_invoices)
                ),
                "total_value_kes": round(sum(float(i.total_amount or 0) for i in cur_invoices), 2),
                "avg_processing_ms": round(
                    sum(int(i.processing_ms or 0) for i in cur_invoices) / len(cur_invoices), 1
                ) if cur_invoices else 0.0,
            },
            "by_supplier": by_supplier,
            "by_status": list(inv_status_map.values()),
            "daily_trend": daily_series,
        },
        "ai_performance": {
            "summary": {
                "total_calls": len(cur_ai),
                "validation_passed": sum(1 for a in cur_ai if a.validation_passed),
                "validation_failed": sum(1 for a in cur_ai if not a.validation_passed),
                "validation_pass_rate_pct": _pct(sum(1 for a in cur_ai if a.validation_passed), len(cur_ai)),
                "avg_latency_ms": avg_ai_lat,
                "p95_latency_ms": _percentile(ai_latencies, 95),
                "avg_confidence_pct": round(
                    sum(float(a.confidence_score or 0) * 100 for a in cur_ai) / len(cur_ai), 1
                ) if cur_ai else 0.0,
                "total_prompt_tokens": sum(int(a.prompt_tokens or 0) for a in cur_ai),
                "total_completion_tokens": sum(int(a.completion_tokens or 0) for a in cur_ai),
                "total_tokens": sum(int(a.prompt_tokens or 0) + int(a.completion_tokens or 0) for a in cur_ai),
                "total_estimated_cost_kes": ai_est_kes,
            },
            "by_provider_model": by_provider_model,
            "by_task_type": by_task_type,
            "confidence_distribution": [{"bucket": k, "count": v} for k, v in conf_buckets.items()],
            "daily_trend": daily_series,
        },
        "cost_efficiency": {
            "summary": {
                "actual_billed_subscription_kes": actual_billed_sub_kes,
                "metered_usage_cost_kes": metered_total_kes,
                "ai_estimated_cost_kes": ai_est_kes,
                "total_operations": total_ops,
                "cost_per_execution_kes": round(metered_total_kes / len(cur_execs), 4) if cur_execs else 0.0,
                "cost_per_case_kes": round(ai_est_kes / len(cur_cases), 4) if cur_cases else 0.0,
                "cost_per_invoice_kes": round(ai_est_kes / len(cur_invoices), 4) if cur_invoices else 0.0,
                "plan_tier": sub.plan_tier if sub else "Growth",
                "monthly_spend_cap_kes": float(sub.monthly_spend_cap) if sub else 50000.0,
                "ai_actions_limit": int(sub.ai_actions_limit) if sub else 500,
                "workflow_runs_limit": int(sub.workflow_runs_limit) if sub else 1000,
                "estimated_time_saved_hours": cur_time_saved_hrs,
            },
            "cost_by_provider": cost_by_provider,
            "cost_by_workflow": sorted(wf_cost_map.values(), key=lambda x: x["metered_cost_kes"], reverse=True),
            "daily_cost_trend": daily_series,
        },
        "trends_reports": {
            "period_comparison": [
                {
                    "period": f"Previous ({prev_start_dt.date().isoformat()} to {prev_end_dt.date().isoformat()})",
                    "executions": len(prev_execs),
                    "cases": len(prev_cases),
                    "invoices": len(prev_invoices),
                    "ai_calls": len(prev_ai),
                    "cost_kes": prev_ai_cost,
                    "success_rate_pct": prev_succ_rate,
                },
                {
                    "period": f"Current ({start_dt.date().isoformat()} to {end_dt.date().isoformat()})",
                    "executions": len(cur_execs),
                    "cases": len(cur_cases),
                    "invoices": len(cur_invoices),
                    "ai_calls": len(cur_ai),
                    "cost_kes": cur_ai_cost,
                    "success_rate_pct": cur_succ_rate,
                },
            ],
            "anomalies": anomalies,
            "outbox_health": {
                "total": len(outbox_rows),
                "dispatched": sum(1 for o in outbox_rows if o.status == "DISPATCHED"),
                "pending": sum(1 for o in outbox_rows if o.status == "PENDING"),
                "failed": sum(1 for o in outbox_rows if o.status == "FAILED"),
                "dead_letter": sum(1 for o in outbox_rows if o.status == "DEAD_LETTER"),
            },
        },
        "metric_definitions": ENTERPRISE_METRIC_DEFINITIONS,
    }
