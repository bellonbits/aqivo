"""FlowPilot Phase 5: Evidence-Based Operational Analytics with Documented Metric Definitions."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.flowpilot import (
    FpAiExecutionLog,
    FpCustomerCase,
    FpSupplierInvoice,
    FpUsageMeterRecord,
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
