"""Central Data Synchronisation, Cache Invalidation, and Governed Metric Extraction Service."""
from __future__ import annotations

import uuid
from collections import deque
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models import AuditLog, BiDataset, ImportJob, IngestedRecord
from app.services.audit import audit

# Tenant-scoped in-memory cache + recent sync event ring buffer (per worker process)
_CACHE: dict[str, tuple[float, Any]] = {}
_SYNC_EVENTS: dict[str, deque[dict[str, Any]]] = {}

CONNECTED_MODULES = [
    "Executive Overview",
    "Business Intelligence",
    "Financial Intelligence",
    "Commercial Intelligence",
    "Advanced Analytics",
    "Predictive ML",
    "AI Analyst",
    "Data Governance",
]

EXCLUDED_ORDER_STATUSES = {"cancelled", "canceled", "returned", "refunded", "void"}
PENDING_ORDER_STATUSES = {"pending", "processing", "on_hold"}


def _safe_decimal(val: Any) -> Decimal | None:
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, Decimal):
        return val
    if isinstance(val, (int, float)):
        return Decimal(str(val))
    s = str(val).strip().replace(",", "")
    for prefix in ("KES", "KSh", "USD", "$", "€", "£"):
        if s.upper().startswith(prefix.upper()):
            s = s[len(prefix) :].strip()
    if not s:
        return None
    try:
        return Decimal(s)
    except Exception:
        return None


def _first_decimal(p: dict[str, Any], *keys: str) -> Decimal | None:
    for k in keys:
        if k in p and p[k] is not None and str(p[k]).strip() != "":
            val = _safe_decimal(p[k])
            if val is not None:
                return val
    return None


def extract_record_financials(rec: IngestedRecord) -> dict[str, Any]:
    """Governed single source of truth for extracting financial & commercial values from an IngestedRecord.

    Respects order_status (never counts Cancelled/Returned as recognized revenue) and reads
    individual measures from normalized_payload when r.amount is unmapped (None).
    """
    p = rec.normalized_payload or {}
    rt = (rec.record_type or "").upper()
    status_raw = str(p.get("order_status") or p.get("status") or "").strip()
    status_low = status_raw.lower()
    is_excluded = status_low in EXCLUDED_ORDER_STATUSES
    is_pending = status_low in PENDING_ORDER_STATUSES

    gross_sales = _first_decimal(p, "gross_sales", "gross_sales_kes", "gross_sales_usd", "gross_amount")
    net_order_value = _first_decimal(p, "net_order_value", "net_order_value_kes", "net_sales", "net_amount")
    recognized_rev = _first_decimal(p, "recognized_revenue", "recognized_revenue_kes", "recognized_revenue_usd")
    total_cost = _first_decimal(p, "total_cost_kes", "total_cost", "cogs")
    gross_profit = _first_decimal(p, "gross_profit", "gross_profit_kes")
    discount_amt = _first_decimal(p, "discount_kes", "discount_amount", "discount")
    quantity = _first_decimal(p, "quantity", "qty", "units_sold")
    rec_amt = _safe_decimal(rec.amount)

    # Determine governed primary revenue/expense contribution
    revenue = Decimal("0")
    expense = Decimal("0")

    if rt == "EXPENSE":
        expense = rec_amt if rec_amt is not None else (_safe_decimal(p.get("amount")) or total_cost or Decimal("0"))
    elif rt in ("ORDER", "SALE", "SALES", "REVENUE", "INVOICE", "TRANSACTION"):
        if not is_excluded and not is_pending:
            if recognized_rev is not None:
                revenue = recognized_rev
            elif net_order_value is not None:
                revenue = net_order_value
            elif gross_sales is not None:
                revenue = gross_sales
            elif rec_amt is not None:
                revenue = rec_amt

    return {
        "record_type": rt,
        "order_status": status_raw or "Unspecified",
        "is_excluded": is_excluded,
        "is_pending": is_pending,
        "revenue": revenue,
        "expense": expense,
        "gross_sales": gross_sales if gross_sales is not None else (rec_amt if rt != "EXPENSE" else None),
        "net_order_value": net_order_value,
        "recognized_revenue": recognized_rev,
        "total_cost": total_cost,
        "gross_profit": gross_profit,
        "discount_amount": discount_amt,
        "quantity": quantity,
        "product": str(p.get("product") or p.get("product_name") or "").strip() or None,
        "category": str(p.get("category") or rec.category or "General").strip(),
        "region": str(p.get("region") or p.get("country") or p.get("location") or "").strip() or None,
        "channel": str(p.get("sales_channel") or p.get("channel") or "").strip() or None,
        "segment": str(p.get("customer_segment") or p.get("segment") or "").strip() or None,
        "customer_id": str(p.get("customer_id") or "").strip() or None,
    }


def invalidate_tenant_cache(business_id: uuid.UUID, dataset_id: uuid.UUID | None = None) -> int:
    """Targeted tenant-aware cache invalidation."""
    prefix = f"{business_id}:"
    ds_token = f":{dataset_id}:" if dataset_id else None
    keys_to_del = [
        k for k in list(_CACHE.keys())
        if k.startswith(prefix) and (ds_token is None or ds_token in k or ":overview:" in k)
    ]
    for k in keys_to_del:
        _CACHE.pop(k, None)
    return len(keys_to_del)


def emit_sync_event(
    db: Session,
    *,
    business_id: uuid.UUID,
    user_id: uuid.UUID | None,
    event_type: str,
    dataset_id: uuid.UUID | None = None,
    affected_modules: list[str] | None = None,
    details: dict[str, Any] | None = None,
    commit: bool = False,
) -> dict[str, Any]:
    """Record a platform-wide synchronisation event, invalidate stale caches, and write an audit log."""
    invalidated = invalidate_tenant_cache(business_id, dataset_id)
    evt = {
        "id": str(uuid.uuid4()),
        "event_type": event_type,
        "dataset_id": str(dataset_id) if dataset_id else None,
        "affected_modules": affected_modules or CONNECTED_MODULES,
        "invalidated_cache_entries": invalidated,
        "details": details or {},
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    biz_key = str(business_id)
    if biz_key not in _SYNC_EVENTS:
        _SYNC_EVENTS[biz_key] = deque(maxlen=50)
    _SYNC_EVENTS[biz_key].appendleft(evt)

    audit(
        db,
        f"sync.{event_type}",
        user_id=user_id,
        business_id=business_id,
        resource_type="bi_dataset" if dataset_id else "data_sync",
        resource_id=dataset_id,
        meta={"event_type": event_type, "affected_modules": evt["affected_modules"], **(details or {})},
    )
    if commit:
        db.commit()
    return evt


def get_sync_status(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
    """Return live synchronisation status across datasets, import jobs, and connected modules."""
    datasets = list(
        db.scalars(
            select(BiDataset)
            .where(BiDataset.business_id == business_id, BiDataset.is_archived.is_(False))
            .order_by(desc(BiDataset.updated_at))
        ).all()
    )
    jobs = list(
        db.scalars(
            select(ImportJob)
            .where(ImportJob.business_id == business_id)
            .order_by(desc(ImportJob.created_at))
            .limit(20)
        ).all()
    )
    sync_logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.business_id == business_id, AuditLog.action.like("sync.%"))
            .order_by(desc(AuditLog.created_at))
            .limit(25)
        ).all()
    )

    last_completed_job = next((j for j in jobs if j.status == "COMPLETED"), None)
    failed_jobs = [j for j in jobs if j.status == "FAILED"]
    in_mem_events = list(_SYNC_EVENTS.get(str(business_id), []))

    history = [
        {
            "id": str(log.id),
            "event_type": log.action.removeprefix("sync."),
            "resource_id": log.resource_id,
            "details": log.meta or {},
            "timestamp": log.created_at.isoformat() if log.created_at else None,
        }
        for log in sync_logs
    ] or in_mem_events

    return {
        "connected_modules": CONNECTED_MODULES,
        "last_successful_sync": (
            last_completed_job.finished_at.isoformat()
            if last_completed_job and last_completed_job.finished_at
            else (datasets[0].updated_at.isoformat() if datasets and datasets[0].updated_at else None)
        ),
        "last_attempted_sync": jobs[0].created_at.isoformat() if jobs and jobs[0].created_at else None,
        "status": "DEGRADED" if failed_jobs and not last_completed_job else ("ACTIVE" if datasets or last_completed_job else "IDLE"),
        "dataset_count": len(datasets),
        "failed_job_count": len(failed_jobs),
        "datasets": [
            {
                "id": str(d.id),
                "name": d.name,
                "version": d.version,
                "row_count": d.row_count,
                "column_count": d.column_count,
                "quality_score": float(d.quality_score or 0),
                "record_type_filter": d.record_type_filter,
                "domains": (d.profile_json or {}).get("domains") or [],
                "updated_at": d.updated_at.isoformat() if d.updated_at else None,
                "connected_modules": CONNECTED_MODULES,
            }
            for d in datasets
        ],
        "failed_jobs": [
            {
                "id": str(j.id),
                "filename": j.filename or j.connector_type,
                "error_rows": j.error_rows,
                "error": (j.error_summary[0].get("error") if j.error_summary else "Import failed"),
                "created_at": j.created_at.isoformat() if j.created_at else None,
            }
            for j in failed_jobs[:10]
        ],
        "history": history[:20],
    }
