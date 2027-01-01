"""Phase 6 Forecasting & Operational Risk Engine."""
from __future__ import annotations

import math
import uuid
from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.finance_intel import ReceivablePayable
from app.models.ingestion import IngestedRecord
from app.services.commercial_intel import compute_expense_intelligence
from app.services.financial_engine import compute_financial_statements


def _linear_forecast(values: list[float], steps: int) -> list[float]:
    n = len(values)
    if n == 0:
        return [0.0] * steps
    if n == 1:
        return [round(values[0], 2)] * steps
    x_mean = (n - 1) / 2.0
    y_mean = sum(values) / n
    num = sum((i - x_mean) * (y - y_mean) for i, y in enumerate(values))
    den = sum((i - x_mean) ** 2 for i in range(n))
    slope = num / den if den > 0 else 0.0
    intercept = y_mean - slope * x_mean
    return [round(max(0.0, intercept + slope * (n + s)), 2) for s in range(steps)]


def _next_month_labels(anchor: date, count: int) -> list[str]:
    labels: list[str] = []
    y, m = anchor.year, anchor.month
    for _ in range(count):
        m += 1
        if m > 12:
            m = 1
            y += 1
        labels.append(f"{y:04d}-{m:02d}")
    return labels


def compute_forecast(
    db: Session,
    business_id: uuid.UUID,
    *,
    horizon_months: int = 6,
    scenario: str = "base",
) -> dict[str, Any]:
    records = list(
        db.scalars(
            select(IngestedRecord)
            .where(
                IngestedRecord.business_id == business_id,
                IngestedRecord.validation_status == "VALID",
            )
            .order_by(IngestedRecord.occurred_at)
        ).all()
    )

    monthly_rev: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    monthly_exp: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    for r in records:
        pk = r.occurred_at.strftime("%Y-%m")
        if r.record_type in ("REVENUE", "INVOICE", "TRANSACTION"):
            monthly_rev[pk] += r.amount
        elif r.record_type == "EXPENSE":
            monthly_exp[pk] += r.amount

    periods = sorted(set(monthly_rev.keys()) | set(monthly_exp.keys()))
    rev_series = [float(monthly_rev[p]) for p in periods]
    exp_series = [float(monthly_exp[p]) for p in periods]

    multiplier = {"optimistic": 1.15, "base": 1.0, "pessimistic": 0.85}.get(scenario.lower(), 1.0)
    exp_multiplier = {"optimistic": 0.95, "base": 1.0, "pessimistic": 1.1}.get(scenario.lower(), 1.0)

    base_rev_proj = _linear_forecast(rev_series, horizon_months)
    base_exp_proj = _linear_forecast(exp_series, horizon_months)

    anchor = date.today()
    if periods:
        try:
            y, m = map(int, periods[-1].split("-"))
            anchor = date(y, m, 1)
        except ValueError:
            pass
    future_labels = _next_month_labels(anchor, horizon_months)

    history = [
        {
            "period": p,
            "revenue": float(monthly_rev[p]),
            "expense": float(monthly_exp[p]),
            "net_cash_flow": round(float(monthly_rev[p] - monthly_exp[p]), 2),
            "is_forecast": False,
        }
        for p in periods
    ]

    forecast_rows = []
    for idx, label in enumerate(future_labels):
        r_proj = round(base_rev_proj[idx] * multiplier, 2)
        e_proj = round(base_exp_proj[idx] * exp_multiplier, 2)
        net = round(r_proj - e_proj, 2)
        band = round(r_proj * 0.12, 2)
        forecast_rows.append(
            {
                "period": label,
                "revenue": r_proj,
                "revenue_low": round(max(0.0, r_proj - band), 2),
                "revenue_high": round(r_proj + band, 2),
                "expense": e_proj,
                "net_cash_flow": net,
                "is_forecast": True,
            }
        )

    return {
        "scenario": scenario.lower(),
        "horizon_months": horizon_months,
        "history": history,
        "forecast": forecast_rows,
        "projected_total_revenue": round(sum(x["revenue"] for x in forecast_rows), 2),
        "projected_total_expense": round(sum(x["expense"] for x in forecast_rows), 2),
        "projected_net_cash_flow": round(sum(x["net_cash_flow"] for x in forecast_rows), 2),
    }


def compute_risk_alerts(db: Session, business_id: uuid.UUID) -> list[dict[str, Any]]:
    stmts = compute_financial_statements(db, business_id)
    exp = compute_expense_intelligence(db, business_id, days=180)
    today = date.today()

    alerts: list[dict[str, Any]] = []
    pnl = stmts["profit_and_loss"]
    ratios = stmts["ratios"]

    if pnl["total_revenue"] > 0 and pnl["net_profit"] < 0:
        alerts.append(
            {
                "code": "NEGATIVE_NET_MARGIN",
                "severity": "HIGH",
                "title": "Operating Deficit Detected",
                "detail": f"Net profit is {pnl['net_profit']:.2f} ({ratios['net_margin_pct']}% margin).",
            }
        )

    if exp["anomalies"]:
        top = exp["anomalies"][0]
        alerts.append(
            {
                "code": "EXPENSE_ANOMALY",
                "severity": top["severity"],
                "title": f"Unusual Expense Spike in {top['category']}",
                "detail": f"Recorded {top['amount']:.2f} vs baseline mean {top['baseline_mean']:.2f} (z={top['z_score']}).",
            }
        )

    overdue_ar = db.scalars(
        select(ReceivablePayable).where(
            ReceivablePayable.business_id == business_id,
            ReceivablePayable.kind == "RECEIVABLE",
            ReceivablePayable.deleted_at.is_(None),
            ReceivablePayable.due_date < today,
        )
    ).all()
    overdue_total = sum((max(Decimal("0"), r.amount - r.paid_amount) for r in overdue_ar), Decimal("0"))
    if overdue_total > 0:
        alerts.append(
            {
                "code": "OVERDUE_RECEIVABLES",
                "severity": "MEDIUM",
                "title": "Overdue Customer Receivables",
                "detail": f"{float(overdue_total):.2f} across overdue invoice(s) requires collection follow-up.",
            }
        )

    # Revenue concentration risk
    rev_bd = pnl["revenue_breakdown"]
    if rev_bd and pnl["total_revenue"] > 0:
        share = (rev_bd[0]["amount"] / pnl["total_revenue"]) * 100
        if share >= 70.0 and len(rev_bd) > 1:
            alerts.append(
                {
                    "code": "REVENUE_CONCENTRATION",
                    "severity": "LOW",
                    "title": f"High Revenue Concentration in {rev_bd[0]['category']}",
                    "detail": f"{share:.1f}% of revenue comes from a single category.",
                }
            )

    return alerts


def compute_demand_forecast(
    db: Session,
    business_id: uuid.UUID,
    *,
    product_id: uuid.UUID | None = None,
    horizon_days: int = 30,
    lead_time_days: int = 7,
    safety_stock_days: int = 3,
) -> dict[str, Any]:
    """Compute SKU-level demand forecast & inventory replenishment from Orders, OrderItems, and Product stock."""
    import math
    from datetime import datetime, timedelta, timezone
    from app.models.business import Product
    from app.models.commerce import Order, OrderItem

    now = datetime.now(timezone.utc)
    cutoff_90d = now - timedelta(days=90)

    prod_q = select(Product).where(
        Product.business_id == business_id,
        Product.deleted_at.is_(None),
        Product.status == "ACTIVE",
    )
    if product_id:
        prod_q = prod_q.where(Product.id == product_id)
    products = list(db.scalars(prod_q.order_by(Product.name)).all())

    oi_q = (
        select(OrderItem, Order.created_at)
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            Order.business_id == business_id,
            Order.status != "CANCELLED",
            Order.created_at >= cutoff_90d,
        )
    )
    if product_id:
        oi_q = oi_q.where(OrderItem.product_id == product_id)
    order_items = list(db.execute(oi_q).all())

    units_by_prod: dict[uuid.UUID, int] = defaultdict(int)
    daily_units: dict[str, int] = defaultdict(int)
    for item, ordered_at in order_items:
        qty = int(item.quantity or 0)
        if item.product_id:
            units_by_prod[item.product_id] += qty
        if ordered_at:
            daily_units[ordered_at.strftime("%Y-%m-%d")] += qty

    items_out: list[dict[str, Any]] = []
    total_hist_units = 0
    total_forecast_units = 0.0
    reorder_count = 0

    for p in products:
        hist_units = units_by_prod.get(p.id, 0)
        total_hist_units += hist_units
        daily_rate = round(hist_units / 90.0, 2)
        proj_units = round(daily_rate * horizon_days, 1)
        total_forecast_units += proj_units

        band = round(max(1.0, proj_units * 0.15), 1) if proj_units > 0 else 0.0
        reorder_pt = round(daily_rate * (lead_time_days + safety_stock_days), 1)

        if p.track_stock:
            days_cover = round(p.stock_qty / daily_rate, 1) if daily_rate > 0 else None
            if p.stock_qty < reorder_pt and daily_rate > 0:
                rec_qty = max(0, math.ceil(reorder_pt + proj_units - p.stock_qty))
                status = "REORDER_NEEDED"
                reorder_count += 1
            elif p.stock_qty <= (p.low_stock_threshold or 0):
                rec_qty = max(0, (p.low_stock_threshold or 3) * 2 - p.stock_qty)
                status = "LOW_STOCK"
                reorder_count += 1
            else:
                rec_qty = 0
                status = "HEALTHY"
        else:
            days_cover = None
            rec_qty = None
            status = "UNTRACKED_STOCK"

        items_out.append(
            {
                "product_id": str(p.id),
                "name": p.name,
                "sku": p.sku or "—",
                "track_stock": p.track_stock,
                "stock_qty": p.stock_qty if p.track_stock else None,
                "historical_90d_units": hist_units,
                "daily_demand_rate": daily_rate,
                "forecasted_demand_units": proj_units,
                "forecast_low": round(max(0.0, proj_units - band), 1),
                "forecast_high": round(proj_units + band, 1),
                "days_of_cover": days_cover,
                "reorder_point": reorder_pt,
                "recommended_reorder_qty": rec_qty,
                "status": status,
            }
        )

    items_out.sort(key=lambda x: (-x["historical_90d_units"], x["name"]))

    # Build historical + forecasted daily series (last 30d historical + horizon_days forecast)
    series: list[dict[str, Any]] = []
    for d_off in range(29, -1, -1):
        d_str = (now - timedelta(days=d_off)).strftime("%Y-%m-%d")
        series.append(
            {
                "date": d_str,
                "historical_units": daily_units.get(d_str, 0),
                "forecast_units": None,
            }
        )
    avg_daily_total = round(total_hist_units / 90.0, 2)
    for f_off in range(1, min(horizon_days, 60) + 1):
        d_str = (now + timedelta(days=f_off)).strftime("%Y-%m-%d")
        series.append(
            {
                "date": d_str,
                "historical_units": None,
                "forecast_units": avg_daily_total,
            }
        )

    return {
        "summary": {
            "products_evaluated": len(products),
            "total_historical_90d_units": total_hist_units,
            "total_forecasted_units": round(total_forecast_units, 1),
            "products_needing_reorder": reorder_count,
            "horizon_days": horizon_days,
            "lead_time_days": lead_time_days,
            "safety_stock_days": safety_stock_days,
        },
        "daily_series": series,
        "items": items_out[:100],
    }
