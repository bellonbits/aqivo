"""Phase 5 Commercial Intelligence: Sales Intelligence, Expense Intelligence, and Anomaly Detection."""
from __future__ import annotations

import math
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.commerce import Order
from app.models.ingestion import IngestedRecord
from app.models.org_intel import Branch, Department


def compute_sales_intelligence(
    db: Session,
    business_id: uuid.UUID,
    *,
    days: int = 90,
    branch_id: uuid.UUID | None = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)
    prev_cutoff = cutoff - timedelta(days=days)

    rec_q = select(IngestedRecord).where(
        IngestedRecord.business_id == business_id,
        IngestedRecord.validation_status == "VALID",
        IngestedRecord.record_type.in_(["REVENUE", "INVOICE", "TRANSACTION"]),
        IngestedRecord.occurred_at >= prev_cutoff,
    )
    if branch_id:
        rec_q = rec_q.where(IngestedRecord.branch_id == branch_id)
    records = list(db.scalars(rec_q).all())

    # Also include platform commerce Orders (non-cancelled)
    orders = list(
        db.scalars(
            select(Order).where(
                Order.business_id == business_id,
                Order.created_at >= prev_cutoff,
                Order.status != "CANCELLED",
            )
        ).all()
    )

    branches = {
        b.id: b.name
        for b in db.scalars(select(Branch).where(Branch.business_id == business_id, Branch.deleted_at.is_(None))).all()
    }

    current_total = Decimal("0")
    previous_total = Decimal("0")
    by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_channel: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_branch: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    monthly: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    tx_count = 0

    for r in records:
        if r.occurred_at >= cutoff:
            current_total += r.amount
            tx_count += 1
            by_category[r.category or "General"] += r.amount
            channel = str((r.normalized_payload or {}).get("channel") or "Ingested Data")
            by_channel[channel] += r.amount
            b_name = branches.get(r.branch_id, "Unassigned") if r.branch_id else "Headquarters"
            by_branch[b_name] += r.amount
            monthly[r.occurred_at.strftime("%Y-%m")] += r.amount
        else:
            previous_total += r.amount

    for o in orders:
        amt = Decimal(str(o.total or 0))
        if o.created_at >= cutoff:
            current_total += amt
            tx_count += 1
            by_category["Storefront Orders"] += amt
            by_channel[str(getattr(o, "source", None) or "Direct Storefront")] += amt
            by_branch["Online Storefront"] += amt
            monthly[o.created_at.strftime("%Y-%m")] += amt
        else:
            previous_total += amt

    growth_pct = (
        round(((float(current_total) - float(previous_total)) / float(previous_total)) * 100, 2)
        if previous_total > 0
        else (100.0 if current_total > 0 else 0.0)
    )
    avg_order_value = round(float(current_total) / tx_count, 2) if tx_count > 0 else 0.0

    return {
        "window_days": days,
        "total_sales": float(current_total),
        "previous_period_sales": float(previous_total),
        "growth_pct": growth_pct,
        "transaction_count": tx_count,
        "average_ticket": avg_order_value,
        "by_category": [
            {"category": k, "amount": float(v)}
            for k, v in sorted(by_category.items(), key=lambda x: -x[1])
        ],
        "by_channel": [
            {"channel": k, "amount": float(v)}
            for k, v in sorted(by_channel.items(), key=lambda x: -x[1])
        ],
        "by_branch": [
            {"branch": k, "amount": float(v)}
            for k, v in sorted(by_branch.items(), key=lambda x: -x[1])
        ],
        "monthly_trend": [
            {"period": k, "amount": float(v)}
            for k, v in sorted(monthly.items())
        ],
    }


def compute_expense_intelligence(
    db: Session,
    business_id: uuid.UUID,
    *,
    days: int = 90,
    branch_id: uuid.UUID | None = None,
    department_id: uuid.UUID | None = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)

    q = select(IngestedRecord).where(
        IngestedRecord.business_id == business_id,
        IngestedRecord.validation_status == "VALID",
        IngestedRecord.record_type == "EXPENSE",
        IngestedRecord.occurred_at >= cutoff,
    )
    if branch_id:
        q = q.where(IngestedRecord.branch_id == branch_id)
    if department_id:
        q = q.where(IngestedRecord.department_id == department_id)
    records = list(db.scalars(q).all())

    depts = {
        d.id: d.name
        for d in db.scalars(select(Department).where(Department.business_id == business_id, Department.deleted_at.is_(None))).all()
    }

    total_expenses = Decimal("0")
    by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_department: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    monthly: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    category_months: dict[str, set[str]] = defaultdict(set)
    amounts: list[tuple[IngestedRecord, float]] = []

    for r in records:
        total_expenses += r.amount
        cat = r.category or "General"
        by_category[cat] += r.amount
        d_name = depts.get(r.department_id, "Unassigned") if r.department_id else "General Operations"
        by_department[d_name] += r.amount
        pk = r.occurred_at.strftime("%Y-%m")
        monthly[pk] += r.amount
        category_months[cat].add(pk)
        amounts.append((r, float(r.amount)))

    recurring_categories = [
        {"category": cat, "months_active": len(months), "total_spend": float(by_category[cat])}
        for cat, months in category_months.items()
        if len(months) >= 2
    ]

    # Z-score anomaly detection on expense records
    anomalies: list[dict[str, Any]] = []
    if len(amounts) >= 3:
        vals = [v for _, v in amounts]
        mean = sum(vals) / len(vals)
        variance = sum((v - mean) ** 2 for v in vals) / len(vals)
        std = math.sqrt(variance)
        if std > 0:
            for rec, val in amounts:
                z = (val - mean) / std
                if z >= 1.8:
                    anomalies.append(
                        {
                            "record_id": str(rec.id),
                            "occurred_at": rec.occurred_at.isoformat(),
                            "category": rec.category,
                            "description": rec.description,
                            "amount": val,
                            "baseline_mean": round(mean, 2),
                            "z_score": round(z, 2),
                            "severity": "HIGH" if z >= 2.5 else "MEDIUM",
                        }
                    )

    return {
        "window_days": days,
        "total_expenses": float(total_expenses),
        "expense_count": len(records),
        "by_category": [
            {"category": k, "amount": float(v)}
            for k, v in sorted(by_category.items(), key=lambda x: -x[1])
        ],
        "by_department": [
            {"department": k, "amount": float(v)}
            for k, v in sorted(by_department.items(), key=lambda x: -x[1])
        ],
        "monthly_trend": [
            {"period": k, "amount": float(v)}
            for k, v in sorted(monthly.items())
        ],
        "recurring_expenses": sorted(recurring_categories, key=lambda x: -x["total_spend"]),
        "anomalies": sorted(anomalies, key=lambda x: -x["z_score"]),
    }
