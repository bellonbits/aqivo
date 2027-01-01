"""Phase 8 Predictive Analytics & ML Backend Services (Customers, Churn, CLV, Drift, Explainability)."""
from __future__ import annotations

import math
import statistics
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.analytics_bi import BiMlModel
from app.models.commerce import Order
from app.models.crm import Customer
from app.models.ingestion import IngestedRecord


def _load_customer_order_stats(db: Session, business_id: uuid.UUID) -> tuple[list[Customer], dict[uuid.UUID, list[Order]], datetime]:
    now = datetime.now(timezone.utc)
    customers = list(
        db.scalars(
            select(Customer)
            .where(Customer.business_id == business_id, Customer.deleted_at.is_(None))
            .order_by(desc(Customer.created_at))
            .limit(500)
        ).all()
    )
    orders = list(
        db.scalars(
            select(Order)
            .where(Order.business_id == business_id, Order.status != "CANCELLED")
            .order_by(desc(Order.created_at))
        ).all()
    )
    orders_by_cust: dict[uuid.UUID, list[Order]] = defaultdict(list)
    for o in orders:
        if o.customer_id:
            orders_by_cust[o.customer_id].append(o)
    return customers, orders_by_cust, now


def _days_since(dt: datetime | None, now: datetime) -> int | None:
    if not dt:
        return None
    aware = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return max(0, (now - aware).days)


def compute_customer_predictions(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
    customers, orders_by_cust, now = _load_customer_order_stats(db, business_id)
    items: list[dict[str, Any]] = []
    for c in customers:
        cust_orders = orders_by_cust.get(c.id, [])
        order_count = len(cust_orders)
        total_spend = round(sum(float(o.total or 0) for o in cust_orders), 2)
        last_dt = cust_orders[0].created_at if cust_orders else c.last_contacted_at
        recency_days = _days_since(last_dt, now)

        # Deterministic repeat-purchase propensity based on frequency & recency
        freq_factor = min(1.0, order_count / 5.0)
        recency_factor = math.exp(-(recency_days or 90) / 45.0) if order_count > 0 else 0.12
        propensity = round(min(0.98, max(0.05, 0.55 * freq_factor + 0.45 * recency_factor)), 3)

        items.append(
            {
                "customer_id": str(c.id),
                "customer_name": c.name,
                "acquisition_source": c.acquisition_source or c.source or "DIRECT",
                "order_count": order_count,
                "historical_spend": total_spend,
                "days_since_last_activity": recency_days,
                "repeat_propensity": propensity,
                "predicted_segment": "HIGH_PROPENSITY" if propensity >= 0.65 else ("MODERATE" if propensity >= 0.35 else "LOW_PROPENSITY"),
                "model_version": "rfm-propensity-v1",
            }
        )

    items.sort(key=lambda x: (-x["repeat_propensity"], -x["historical_spend"]))
    return {
        "methodology": "Deterministic RFM propensity scoring (frequency + exponential recency decay).",
        "summary": {
            "customers_evaluated": len(items),
            "high_propensity_count": sum(1 for i in items if i["predicted_segment"] == "HIGH_PROPENSITY"),
            "avg_propensity": round(sum(i["repeat_propensity"] for i in items) / len(items), 3) if items else 0.0,
        },
        "items": items[:100],
    }


def compute_churn_predictions(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
    customers, orders_by_cust, now = _load_customer_order_stats(db, business_id)
    items: list[dict[str, Any]] = []
    by_tier: dict[str, int] = {"HIGH": 0, "MEDIUM": 0, "LOW": 0}
    by_channel: dict[str, list[float]] = defaultdict(list)

    for c in customers:
        cust_orders = orders_by_cust.get(c.id, [])
        order_count = len(cust_orders)
        last_dt = cust_orders[0].created_at if cust_orders else c.created_at
        recency_days = _days_since(last_dt, now) or 0

        # Churn risk increases with inactivity and single-order status
        inactivity_score = min(1.0, recency_days / 90.0)
        repeat_protection = min(0.45, order_count * 0.1)
        churn_prob = round(min(0.95, max(0.05, 0.25 + 0.70 * inactivity_score - repeat_protection)), 3)
        risk_tier = "HIGH" if churn_prob >= 0.65 else ("MEDIUM" if churn_prob >= 0.35 else "LOW")
        by_tier[risk_tier] += 1

        ch = c.acquisition_source or c.source or "DIRECT"
        by_channel[ch].append(churn_prob)

        factors = []
        if recency_days >= 60:
            factors.append(f"Inactive {recency_days}d")
        if order_count <= 1:
            factors.append("No repeat orders")
        if not factors:
            factors.append("Recent active engagement")

        items.append(
            {
                "customer_id": str(c.id),
                "customer_name": c.name,
                "channel": ch,
                "order_count": order_count,
                "days_inactive": recency_days,
                "churn_probability": churn_prob,
                "risk_tier": risk_tier,
                "contributing_factors": ", ".join(factors),
                "model_version": "rfm-churn-v1",
            }
        )

    items.sort(key=lambda x: -x["churn_probability"])
    return {
        "methodology": "Recency-frequency churn probability score; probability scores are estimates, not guarantees.",
        "summary": {
            "customers_evaluated": len(items),
            "high_risk_count": by_tier["HIGH"],
            "medium_risk_count": by_tier["MEDIUM"],
            "low_risk_count": by_tier["LOW"],
            "avg_churn_probability": round(sum(i["churn_probability"] for i in items) / len(items), 3) if items else 0.0,
        },
        "by_channel": [
            {"channel": ch, "avg_churn_prob": round(sum(vals) / len(vals), 3), "customers": len(vals)}
            for ch, vals in sorted(by_channel.items(), key=lambda kv: -len(kv[1]))
        ],
        "items": items[:100],
    }


def compute_clv_predictions(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
    customers, orders_by_cust, now = _load_customer_order_stats(db, business_id)
    items: list[dict[str, Any]] = []
    currency = "KES"

    for c in customers:
        cust_orders = orders_by_cust.get(c.id, [])
        if cust_orders:
            currency = cust_orders[0].currency or currency
        order_count = len(cust_orders)
        historical_val = round(sum(float(o.total or 0) for o in cust_orders), 2)
        aov = round(historical_val / order_count, 2) if order_count > 0 else 0.0

        tenure_days = max(30, _days_since(c.created_at, now) or 30)
        annual_freq = round((order_count / tenure_days) * 365.0, 2)
        recency_days = _days_since(cust_orders[0].created_at, now) if cust_orders else tenure_days
        retention_factor = math.exp(-recency_days / 120.0) if order_count > 0 else 0.15
        predicted_12m_clv = round(aov * annual_freq * retention_factor, 2)

        items.append(
            {
                "customer_id": str(c.id),
                "customer_name": c.name,
                "channel": c.acquisition_source or c.source or "DIRECT",
                "order_count": order_count,
                "historical_value": historical_val,
                "avg_order_value": aov,
                "annualized_frequency": annual_freq,
                "predicted_12m_clv": predicted_12m_clv,
                "currency": currency,
                "model_version": "rfm-clv-12m-v1",
            }
        )

    items.sort(key=lambda x: -x["predicted_12m_clv"])
    return {
        "methodology": "12-month projected CLV = AOV × annualized purchase frequency × exponential recency retention factor.",
        "currency": currency,
        "summary": {
            "customers_evaluated": len(items),
            "total_historical_value": round(sum(i["historical_value"] for i in items), 2),
            "total_predicted_12m_clv": round(sum(i["predicted_12m_clv"] for i in items), 2),
            "avg_predicted_12m_clv": round(sum(i["predicted_12m_clv"] for i in items) / len(items), 2) if items else 0.0,
        },
        "items": items[:100],
    }


def compute_model_monitoring_drift(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    cutoff_30 = now - timedelta(days=30)
    cutoff_90 = now - timedelta(days=90)

    recent = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.business_id == business_id,
                IngestedRecord.validation_status == "VALID",
                IngestedRecord.occurred_at >= cutoff_30,
            )
        ).all()
    )
    baseline = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.business_id == business_id,
                IngestedRecord.validation_status == "VALID",
                IngestedRecord.occurred_at >= cutoff_90,
                IngestedRecord.occurred_at < cutoff_30,
            )
        ).all()
    )

    rec_vals = [float(r.amount or 0) for r in recent]
    base_vals = [float(r.amount or 0) for r in baseline]

    rec_mean = statistics.mean(rec_vals) if rec_vals else 0.0
    base_mean = statistics.mean(base_vals) if base_vals else 0.0
    base_std = statistics.stdev(base_vals) if len(base_vals) >= 2 else 0.0
    mean_shift_z = round(abs(rec_mean - base_mean) / base_std, 3) if base_std > 0 and rec_vals else 0.0

    rec_missing_cat = round((sum(1 for r in recent if not r.category) / len(recent)) * 100, 1) if recent else 0.0
    drift_status = "DRIFT_DETECTED" if mean_shift_z >= 2.0 else ("WARNING" if mean_shift_z >= 1.0 else "STABLE")

    return {
        "drift_status": drift_status,
        "recent_window_days": 30,
        "baseline_window_days": 60,
        "recent_sample_size": len(rec_vals),
        "baseline_sample_size": len(base_vals),
        "recent_mean": round(rec_mean, 2),
        "baseline_mean": round(base_mean, 2),
        "baseline_std_dev": round(base_std, 2),
        "mean_shift_z": mean_shift_z,
        "missing_category_pct": rec_missing_cat,
        "note": "Data drift measures input feature distribution shifts (30d vs prior 60d). Concept drift requires ground-truth outcome feedback.",
    }


def compute_model_explainability(db: Session, business_id: uuid.UUID, model_id: uuid.UUID) -> dict[str, Any]:
    m = db.scalar(select(BiMlModel).where(BiMlModel.id == model_id, BiMlModel.business_id == business_id))
    if not m:
        return {}

    records = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.business_id == business_id,
                IngestedRecord.validation_status == "VALID",
            ).limit(1000)
        ).all()
    )

    by_cat: dict[str, list[float]] = defaultdict(list)
    for r in records:
        by_cat[r.category or "General"].append(float(r.amount or 0))

    overall_mean = statistics.mean([float(r.amount or 0) for r in records]) if records else 0.0
    feature_contributions = [
        {
            "feature": f"category={cat}",
            "sample_count": len(vals),
            "mean_value": round(statistics.mean(vals), 2),
            "delta_from_global_mean": round(statistics.mean(vals) - overall_mean, 2),
        }
        for cat, vals in sorted(by_cat.items(), key=lambda kv: -len(kv[1]))[:10]
    ]

    return {
        "model_id": str(m.id),
        "model_name": m.name,
        "algorithm": m.algorithm,
        "version": m.version,
        "parameters": m.parameters_json or {},
        "feature_contributions": feature_contributions,
        "limitations": "Parameter coefficients and category mean deltas reflect observed statistical associations, not causal effects.",
    }
