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
from app.services.data_sync import extract_record_financials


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
        IngestedRecord.record_type.in_(["ORDER", "SALE", "SALES", "REVENUE", "INVOICE", "TRANSACTION"]),
    )
    if days > 0:
        rec_q = rec_q.where(IngestedRecord.occurred_at >= prev_cutoff)
    if branch_id:
        rec_q = rec_q.where(IngestedRecord.branch_id == branch_id)
    records = list(db.scalars(rec_q).all())

    # Also include platform commerce Orders (non-cancelled)
    ord_q = select(Order).where(
        Order.business_id == business_id,
        Order.status != "CANCELLED",
    )
    if days > 0:
        ord_q = ord_q.where(Order.created_at >= prev_cutoff)
    orders = list(db.scalars(ord_q).all())

    branches = {
        b.id: b.name
        for b in db.scalars(select(Branch).where(Branch.business_id == business_id, Branch.deleted_at.is_(None))).all()
    }

    current_total = Decimal("0")
    previous_total = Decimal("0")
    gross_sales_total = Decimal("0")
    net_order_total = Decimal("0")
    gross_profit_total = Decimal("0")
    by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_channel: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_branch: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_region: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_product: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    by_segment: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    monthly: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    tx_count = 0

    for r in records:
        fin = extract_record_financials(r)
        amt = fin["revenue"]
        if days == 0 or r.occurred_at >= cutoff:
            if fin["is_excluded"]:
                continue
            current_total += amt
            if fin["gross_sales"] is not None:
                gross_sales_total += fin["gross_sales"]
            if fin["net_order_value"] is not None:
                net_order_total += fin["net_order_value"]
            if fin["gross_profit"] is not None:
                gross_profit_total += fin["gross_profit"]
            tx_count += 1
            by_category[fin["category"] or "General"] += amt
            channel = fin["channel"] or "Ingested Data"
            by_channel[channel] += amt
            if fin["region"]:
                by_region[fin["region"]] += amt
            if fin["product"]:
                by_product[fin["product"]] += amt
            if fin["segment"]:
                by_segment[fin["segment"]] += amt
            b_name = branches.get(r.branch_id, "Unassigned") if r.branch_id else "Headquarters"
            by_branch[b_name] += amt
            monthly[r.occurred_at.strftime("%Y-%m")] += amt
        else:
            if not fin["is_excluded"]:
                previous_total += amt

    for o in orders:
        amt = Decimal(str(o.total or 0))
        if days == 0 or o.created_at >= cutoff:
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
        "gross_sales": float(gross_sales_total) if gross_sales_total > 0 else float(current_total),
        "net_order_value": float(net_order_total) if net_order_total > 0 else float(current_total),
        "recognized_revenue": float(current_total),
        "gross_profit": float(gross_profit_total),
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
        "by_region": [
            {"region": k, "amount": float(v)}
            for k, v in sorted(by_region.items(), key=lambda x: -x[1])
        ],
        "by_product": [
            {"product": k, "amount": float(v)}
            for k, v in sorted(by_product.items(), key=lambda x: -x[1])[:10]
        ],
        "by_segment": [
            {"segment": k, "amount": float(v)}
            for k, v in sorted(by_segment.items(), key=lambda x: -x[1])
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


def _to_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(str(val).replace(",", "").strip())
    except (ValueError, TypeError):
        return None


def compute_marketing_intelligence(
    db: Session,
    business_id: uuid.UUID,
    *,
    days: int = 90,
) -> dict[str, Any]:
    """Compute marketing campaign attribution, ad spend, CTR, CAC, and ROAS from ingested records and expenses."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)

    q = select(IngestedRecord).where(
        IngestedRecord.business_id == business_id,
        IngestedRecord.validation_status == "VALID",
    )
    if days > 0:
        q = q.where(IngestedRecord.occurred_at >= cutoff)
    records = list(db.scalars(q).all())

    ord_q = select(Order).where(
        Order.business_id == business_id,
        Order.status != "CANCELLED",
    )
    if days > 0:
        ord_q = ord_q.where(Order.created_at >= cutoff)
    orders = list(db.scalars(ord_q).all())

    campaigns: dict[str, dict[str, Any]] = {}
    channel_rev: dict[str, float] = defaultdict(float)
    total_marketing_expense = 0.0
    total_attributed_rev = 0.0
    acquired_customers: set[str] = set()

    def _ensure_campaign(name: str, channel: str) -> dict[str, Any]:
        if name not in campaigns:
            campaigns[name] = {
                "campaign": name,
                "channel": channel,
                "spend": 0.0,
                "impressions": 0,
                "clicks": 0,
                "conversions": 0,
                "revenue": 0.0,
            }
        return campaigns[name]

    for r in records:
        p = r.normalized_payload if isinstance(r.normalized_payload, dict) else {}
        rtype = (r.record_type or "").upper()
        cat_lower = (r.category or "").lower()

        camp_name = (
            p.get("campaign")
            or p.get("utm_campaign")
            or p.get("campaign_name")
            or p.get("ad_set")
        )
        channel = (
            p.get("utm_source")
            or p.get("sales_channel")
            or p.get("channel")
            or r.category
            or "Direct"
        )

        # Dedicated marketing / ad spend records
        if rtype in ("MARKETING", "CAMPAIGN", "AD_SPEND", "AD", "ADS"):
            spend = _to_float(p.get("ad_spend") or p.get("spend") or p.get("cost") or r.amount) or 0.0
            impr = int(_to_float(p.get("impressions")) or 0)
            clicks = int(_to_float(p.get("clicks")) or 0)
            convs = int(_to_float(p.get("conversions") or p.get("leads")) or 0)
            rev = _to_float(p.get("attributed_revenue") or p.get("revenue")) or 0.0

            c = _ensure_campaign(str(camp_name or r.description or r.category or "Campaign"), str(channel))
            c["spend"] += spend
            c["impressions"] += impr
            c["clicks"] += clicks
            c["conversions"] += convs
            c["revenue"] += rev
            total_marketing_expense += spend
            total_attributed_rev += rev
            continue

        # Marketing expenses categorized under Marketing / Ads
        if rtype == "EXPENSE" and any(k in cat_lower for k in ("market", "advert", "ads", "promo", "social")):
            spend = float(r.amount or 0)
            total_marketing_expense += spend
            if camp_name:
                c = _ensure_campaign(str(camp_name), str(channel))
                c["spend"] += spend
            continue

        # Revenue / Order records with UTM or channel attribution
        if rtype in ("ORDER", "SALE", "SALES", "REVENUE", "INVOICE", "TRANSACTION"):
            fin = extract_record_financials(r)
            if fin["is_excluded"]:
                continue
            rev = float(fin["revenue"])
            ch = str(fin["channel"] or channel)
            channel_rev[ch] += rev
            cust = p.get("customer_id") or p.get("customer_email") or p.get("customer_name")
            if cust:
                acquired_customers.add(str(cust))
            if camp_name:
                c = _ensure_campaign(str(camp_name), ch)
                c["revenue"] += rev
                c["conversions"] += 1
                total_attributed_rev += rev

    for o in orders:
        ch = str(getattr(o, "source", None) or "Direct Storefront")
        channel_rev[ch] += float(o.total or 0)
        if o.customer_phone or o.customer_name:
            acquired_customers.add(str(o.customer_phone or o.customer_name))

    campaign_list = []
    for c in campaigns.values():
        spend = round(c["spend"], 2)
        rev = round(c["revenue"], 2)
        impr = c["impressions"]
        clicks = c["clicks"]
        campaign_list.append(
            {
                "campaign": c["campaign"],
                "channel": c["channel"],
                "spend": spend,
                "impressions": impr,
                "clicks": clicks,
                "conversions": c["conversions"],
                "revenue": rev,
                "ctr_pct": round((clicks / impr) * 100, 2) if impr > 0 else None,
                "roas": round(rev / spend, 2) if spend > 0 else None,
            }
        )
    campaign_list.sort(key=lambda x: -(x["revenue"] or x["spend"]))

    total_impr = sum(c["impressions"] for c in campaign_list)
    total_clicks = sum(c["clicks"] for c in campaign_list)
    total_convs = sum(c["conversions"] for c in campaign_list)
    roas = round(total_attributed_rev / total_marketing_expense, 2) if total_marketing_expense > 0 and total_attributed_rev > 0 else None
    cac = round(total_marketing_expense / len(acquired_customers), 2) if total_marketing_expense > 0 and acquired_customers else None

    return {
        "window_days": days,
        "has_campaign_data": len(campaign_list) > 0 or total_marketing_expense > 0,
        "summary": {
            "total_spend": round(total_marketing_expense, 2),
            "attributed_revenue": round(total_attributed_rev, 2),
            "impressions": total_impr,
            "clicks": total_clicks,
            "conversions": total_convs,
            "ctr_pct": round((total_clicks / total_impr) * 100, 2) if total_impr > 0 else None,
            "roas": roas,
            "cac": cac,
            "campaigns_count": len(campaign_list),
        },
        "campaigns": campaign_list,
        "by_channel": [
            {"channel": k, "revenue": round(v, 2)}
            for k, v in sorted(channel_rev.items(), key=lambda x: -x[1])
        ],
    }


def compute_churn_intelligence(
    db: Session,
    business_id: uuid.UUID,
    *,
    days: int = 365,
) -> dict[str, Any]:
    """Compute customer logo churn, retention, and revenue contraction from customer transaction history."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)

    rec_q = select(IngestedRecord).where(
        IngestedRecord.business_id == business_id,
        IngestedRecord.validation_status == "VALID",
        IngestedRecord.record_type.in_(["ORDER", "SALE", "SALES", "REVENUE", "INVOICE", "TRANSACTION"]),
    )
    if days > 0:
        rec_q = rec_q.where(IngestedRecord.occurred_at >= cutoff)
    records = list(db.scalars(rec_q).all())

    ord_q = select(Order).where(
        Order.business_id == business_id,
        Order.status != "CANCELLED",
    )
    if days > 0:
        ord_q = ord_q.where(Order.created_at >= cutoff)
    orders = list(db.scalars(ord_q).all())

    # Map period -> customer_id -> revenue
    period_customers: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    customer_meta: dict[str, dict[str, Any]] = {}

    def _record_cust(cid: str, name: str, period: str, dt: datetime, amt: float) -> None:
        period_customers[period][cid] += amt
        if cid not in customer_meta:
            customer_meta[cid] = {
                "customer_id": cid,
                "customer_name": name,
                "last_seen": dt,
                "total_revenue": 0.0,
                "orders": 0,
            }
        meta = customer_meta[cid]
        meta["total_revenue"] += amt
        meta["orders"] += 1
        if dt > meta["last_seen"]:
            meta["last_seen"] = dt

    for r in records:
        fin = extract_record_financials(r)
        if fin["is_excluded"]:
            continue
        p = r.normalized_payload if isinstance(r.normalized_payload, dict) else {}
        cid = p.get("customer_id") or p.get("customer_email") or p.get("customer_name")
        if not cid:
            continue
        cname = str(p.get("customer_name") or p.get("customer_email") or cid)
        _record_cust(str(cid), cname, r.occurred_at.strftime("%Y-%m"), r.occurred_at, float(fin["revenue"]))

    for o in orders:
        cid = o.customer_phone or o.customer_name
        if not cid:
            continue
        cname = str(o.customer_name or o.customer_phone)
        _record_cust(str(cid), cname, o.created_at.strftime("%Y-%m"), o.created_at, float(o.total or 0))

    periods_sorted = sorted(period_customers.keys())
    period_rows: list[dict[str, Any]] = []

    for idx in range(1, len(periods_sorted)):
        prev_p = periods_sorted[idx - 1]
        curr_p = periods_sorted[idx]
        prev_map = period_customers[prev_p]
        curr_map = period_customers[curr_p]

        prev_ids = set(prev_map.keys())
        curr_ids = set(curr_map.keys())
        retained_ids = prev_ids & curr_ids
        churned_ids = prev_ids - curr_ids
        new_ids = curr_ids - prev_ids

        active_prev = len(prev_ids)
        retained_count = len(retained_ids)
        churned_count = len(churned_ids)
        logo_churn_pct = round((churned_count / active_prev) * 100, 2) if active_prev > 0 else 0.0
        retention_pct = round((retained_count / active_prev) * 100, 2) if active_prev > 0 else 0.0

        rev_prev = sum(prev_map.values())
        rev_from_retained_curr = sum(curr_map[cid] for cid in retained_ids)
        contraction = sum(prev_map[cid] for cid in churned_ids) + sum(
            max(0.0, prev_map[cid] - curr_map[cid]) for cid in retained_ids
        )
        nrr_pct = round((rev_from_retained_curr / rev_prev) * 100, 2) if rev_prev > 0 else 100.0

        period_rows.append(
            {
                "period": curr_p,
                "active_prev": active_prev,
                "retained": retained_count,
                "churned": churned_count,
                "new_customers": len(new_ids),
                "logo_churn_pct": logo_churn_pct,
                "retention_pct": retention_pct,
                "revenue_contraction": round(contraction, 2),
                "net_revenue_retention_pct": nrr_pct,
            }
        )

    latest_period = periods_sorted[-1] if periods_sorted else None
    latest_ids = set(period_customers[latest_period].keys()) if latest_period else set()
    at_risk = []
    if len(periods_sorted) >= 2:
        for cid, meta in customer_meta.items():
            if cid not in latest_ids:
                at_risk.append(
                    {
                        "customer_id": meta["customer_id"],
                        "customer_name": meta["customer_name"],
                        "last_active": meta["last_seen"].strftime("%Y-%m-%d"),
                        "orders": meta["orders"],
                        "lifetime_revenue": round(meta["total_revenue"], 2),
                    }
                )
    at_risk.sort(key=lambda x: -x["lifetime_revenue"])

    latest_row = period_rows[-1] if period_rows else None
    return {
        "window_days": days,
        "has_customer_data": len(customer_meta) > 0,
        "summary": {
            "total_customers": len(customer_meta),
            "periods_tracked": len(periods_sorted),
            "active_latest_period": len(latest_ids),
            "churned_latest_period": latest_row["churned"] if latest_row else 0,
            "logo_churn_pct": latest_row["logo_churn_pct"] if latest_row else 0.0,
            "retention_pct": latest_row["retention_pct"] if latest_row else 100.0,
            "net_revenue_retention_pct": latest_row["net_revenue_retention_pct"] if latest_row else 100.0,
            "revenue_contraction": latest_row["revenue_contraction"] if latest_row else 0.0,
            "at_risk_count": len(at_risk),
        },
        "periods": period_rows,
        "at_risk_customers": at_risk[:25],
    }


def compute_sales_team_intelligence(
    db: Session,
    business_id: uuid.UUID,
    *,
    days: int = 90,
) -> dict[str, Any]:
    """Compute sales representative attribution, deals, revenue share, and branch totals."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)

    rec_q = select(IngestedRecord).where(
        IngestedRecord.business_id == business_id,
        IngestedRecord.validation_status == "VALID",
        IngestedRecord.record_type.in_(["ORDER", "SALE", "SALES", "REVENUE", "INVOICE", "TRANSACTION"]),
    )
    if days > 0:
        rec_q = rec_q.where(IngestedRecord.occurred_at >= cutoff)
    records = list(db.scalars(rec_q).all())

    branches = {
        b.id: b.name
        for b in db.scalars(select(Branch).where(Branch.business_id == business_id, Branch.deleted_at.is_(None))).all()
    }

    reps: dict[str, dict[str, Any]] = {}
    branch_totals: dict[str, dict[str, Any]] = {}
    total_revenue = 0.0

    for r in records:
        fin = extract_record_financials(r)
        if fin["is_excluded"]:
            continue
        amt = float(fin["revenue"])
        total_revenue += amt

        b_name = branches.get(r.branch_id, "Headquarters") if r.branch_id else (fin["region"] or "Headquarters")
        if b_name not in branch_totals:
            branch_totals[b_name] = {"branch": b_name, "deals": 0, "revenue": 0.0}
        branch_totals[b_name]["deals"] += 1
        branch_totals[b_name]["revenue"] += amt

        p = r.normalized_payload if isinstance(r.normalized_payload, dict) else {}
        rep_name = (
            p.get("sales_rep")
            or p.get("owner")
            or p.get("rep_name")
            or p.get("salesperson")
            or p.get("account_executive")
            or p.get("agent")
        )
        if rep_name:
            key = str(rep_name).strip()
            if key not in reps:
                reps[key] = {
                    "rep": key,
                    "branch": b_name,
                    "deals": 0,
                    "revenue": 0.0,
                    "quota": _to_float(p.get("quota") or p.get("sales_quota")),
                }
            reps[key]["deals"] += 1
            reps[key]["revenue"] += amt
            if reps[key]["quota"] is None:
                q_val = _to_float(p.get("quota") or p.get("sales_quota"))
                if q_val is not None:
                    reps[key]["quota"] = q_val

    rep_rows = []
    for rep in reps.values():
        rev = round(rep["revenue"], 2)
        deals = rep["deals"]
        quota = rep["quota"]
        rep_rows.append(
            {
                "rep": rep["rep"],
                "branch": rep["branch"],
                "deals": deals,
                "revenue": rev,
                "avg_deal_size": round(rev / deals, 2) if deals > 0 else 0.0,
                "share_pct": round((rev / total_revenue) * 100, 1) if total_revenue > 0 else 0.0,
                "quota": quota,
                "attainment_pct": round((rev / quota) * 100, 1) if quota and quota > 0 else None,
            }
        )
    rep_rows.sort(key=lambda x: -x["revenue"])

    branch_rows = [
        {"branch": b["branch"], "deals": b["deals"], "revenue": round(b["revenue"], 2)}
        for b in sorted(branch_totals.values(), key=lambda x: -x["revenue"])
    ]

    return {
        "window_days": days,
        "has_rep_attribution": len(rep_rows) > 0,
        "total_revenue": round(total_revenue, 2),
        "reps_count": len(rep_rows),
        "reps": rep_rows,
        "branches": branch_rows,
    }
