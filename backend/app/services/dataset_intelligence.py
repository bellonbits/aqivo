"""Universal Dataset Intelligence, Profiling, Semantic Inference, Query & Statistics Engine."""
from __future__ import annotations

import math
import re
import statistics
import time
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BiDataset, IngestedRecord

_PREFIXED_ID_RE = re.compile(r"^[A-Za-z]{1,10}[-_][0-9A-Za-z]+$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_URL_RE = re.compile(r"^https?://", re.IGNORECASE)
_PHONE_RE = re.compile(r"^\+?[0-9\s\-().]{7,20}$")
_DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d/%m/%Y",
    "%m/%d/%Y",
    "%d-%m-%Y",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%dT%H:%M:%SZ",
    "%Y-%m-%dT%H:%M:%S%z",
)

_INTERNAL_KEYS = {"_source_columns", "_primary_measure", "dataset_domain", "source", "raw_row"}

_GEO_HINTS = {"region", "country", "city", "state", "province", "county", "location", "branch", "territory", "zone"}
_STATUS_HINTS = {"status", "order_status", "state", "stage", "lifecycle"}
_COST_HINTS = {"cost", "unit_cost", "total_cost", "cogs", "expense", "unit_cost_kes", "total_cost_kes"}
_PROFIT_HINTS = {"profit", "gross_profit", "net_profit", "margin", "ebitda"}
_REVENUE_HINTS = {"revenue", "recognized_revenue", "gross_sales", "net_order_value", "sales", "amount", "total", "price", "unit_price"}
_PERCENT_HINTS = {"pct", "percent", "percentage", "rate", "ratio", "discount_pct", "margin_pct"}
_CURRENCY_HINTS = {"kes", "usd", "eur", "gbp", "currency", "price", "amount", "sales", "revenue", "cost", "profit", "discount_kes"}
_DATE_HINTS = {"date", "order_date", "created_at", "updated_at", "occurred_at", "timestamp", "day", "month", "year"}
_ID_HINTS = {"id", "order_id", "customer_id", "product_id", "employee_id", "invoice_id", "external_id", "sku", "code"}


def _try_parse_date(val: str) -> datetime | None:
    s = val.strip()
    if not s or _PREFIXED_ID_RE.match(s):
        return None
    if re.fullmatch(r"-?\d+(\.\d+)?", s):
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        pass
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def _try_parse_number(val: Any) -> float | None:
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float, Decimal)):
        f = float(val)
        return None if (math.isnan(f) or math.isinf(f)) else f
    if isinstance(val, str):
        s = val.strip().replace(",", "")
        for prefix in ("KES", "KSh", "USD", "$", "€", "£"):
            if s.upper().startswith(prefix.upper()):
                s = s[len(prefix) :].strip()
        if s.endswith("%"):
            s = s[:-1].strip()
        if not s:
            return None
        try:
            f = float(s)
            return None if (math.isnan(f) or math.isinf(f)) else f
        except ValueError:
            return None
    return None


_UNIT_SUFFIXES: list[tuple[str, str, str | None, str | None]] = [
    ("_kes", "KES", "KES", "KES"),
    ("_usd", "USD", "USD", "USD"),
    ("_eur", "EUR", "EUR", "EUR"),
    ("_gbp", "GBP", "GBP", "GBP"),
    ("_pct", "%", "%", None),
    ("_kg", "kg", "kg", None),
    ("_units", "units", "units", None),
    ("_km", "km", "km", None),
    ("_hrs", "hrs", "hrs", None),
]


def format_display_name_and_unit(col_name: str) -> tuple[str, str | None, str | None]:
    """Preserve meaningful suffixes (_kes, _pct, _kg, _units) as readable unit/currency labels."""
    low = col_name.strip().lower()
    for suffix, label, unit, currency in _UNIT_SUFFIXES:
        if low.endswith(suffix):
            base = col_name[: -len(suffix)].replace("_", " ").strip().title()
            return (f"{base} ({label})", unit, currency)
    if "quantity" in low or low == "qty":
        return (col_name.replace("_", " ").strip().title(), "units", None)
    if "percent" in low:
        return (col_name.replace("_", " ").strip().title(), "%", None)
    return (col_name.replace("_", " ").strip().title(), None, None)


def extract_row_dict(rec: IngestedRecord) -> dict[str, Any]:
    """Return the richest flat dict representation of an IngestedRecord without mutating source values."""
    payload = dict(rec.normalized_payload or {})
    if payload:
        src_cols = payload.get("_source_columns")
        if isinstance(src_cols, list) and src_cols:
            # Preserve exact source columns (even if named currency, category, amount, record_type, etc.)
            return {str(k): payload.get(str(k)) for k in src_cols if str(k) not in _INTERNAL_KEYS}
        cleaned = {k: v for k, v in payload.items() if k not in _INTERNAL_KEYS and k != "record_type"}
        if cleaned:
            return cleaned
    return {
        "occurred_at": rec.occurred_at.isoformat() if rec.occurred_at else None,
        "record_type": rec.record_type,
        "external_id": rec.external_id,
        "category": rec.category,
        "amount": float(rec.amount) if rec.amount is not None else None,
        "currency": rec.currency,
        "description": rec.description,
    }


def _infer_column_type(col_name: str, values: list[Any], total_rows: int) -> str:
    low = col_name.strip().lower()
    non_null = [v for v in values if v is not None and str(v).strip() != ""]
    if not non_null:
        return "unknown"

    strs = [str(v).strip() for v in non_null]

    if all(_PREFIXED_ID_RE.match(s) for s in strs):
        return "identifier"
    if all(_EMAIL_RE.match(s) for s in strs):
        return "email"
    if all(_URL_RE.match(s) for s in strs):
        return "url"
    if any(k in low for k in ("phone", "mobile", "tel")) and all(_PHONE_RE.match(s) for s in strs):
        return "phone"
    if all(s.lower() in {"true", "false", "yes", "no", "0", "1"} for s in strs) and any(
        s.lower() in {"true", "false", "yes", "no"} for s in strs
    ):
        return "boolean"

    parsed_dates = [_try_parse_date(s) for s in strs]
    if all(d is not None for d in parsed_dates):
        has_time = any(d is not None and (d.hour != 0 or d.minute != 0 or d.second != 0) for d in parsed_dates)
        return "datetime" if has_time else "date"

    nums = [_try_parse_number(v) for v in non_null]
    if all(n is not None for n in nums):
        if any(k in low for k in _PERCENT_HINTS) or all(isinstance(v, str) and v.strip().endswith("%") for v in non_null):
            return "percentage"
        if any(k in low for k in _CURRENCY_HINTS):
            return "currency"
        if all(float(n).is_integer() for n in nums if n is not None) and not any(
            isinstance(v, str) and "." in v for v in non_null
        ):
            return "integer"
        return "decimal"

    distinct_count = len(set(strs))
    if any(k in low for k in _ID_HINTS) or low.endswith("_id"):
        return "identifier"
    if total_rows > 0 and distinct_count <= max(25, int(total_rows * 0.35)):
        return "categorical"
    return "string"


def _infer_semantic_type(col_name: str, data_type: str, unique_pct: float) -> tuple[str, str]:
    """Return (semantic_type, role: dimension|measure|date|identifier)."""
    low = col_name.strip().lower()

    if data_type in ("date", "datetime") or (any(k in low for k in _DATE_HINTS) and data_type != "identifier"):
        return ("date", "date")
    if data_type == "identifier" or low in _ID_HINTS or low.endswith("_id"):
        if unique_pct >= 99.0 and ("order" in low or low == "id"):
            return ("primary_key", "identifier")
        if low.endswith("_id"):
            return ("foreign_key", "identifier")
        return ("identifier", "identifier")
    if any(k in low for k in _GEO_HINTS):
        return ("geographic_dimension", "dimension")
    if any(k in low for k in _STATUS_HINTS):
        return ("status_dimension", "dimension")
    if "channel" in low:
        return ("channel_dimension", "dimension")
    if "segment" in low:
        return ("segment_dimension", "dimension")
    if "payment" in low:
        return ("payment_dimension", "dimension")
    if "product" in low or "item" in low:
        return ("product_dimension", "dimension")
    if "category" in low or "department" in low:
        return ("categorical_dimension", "dimension")

    if data_type in ("integer", "decimal", "float", "currency", "percentage"):
        if any(k in low for k in _PROFIT_HINTS):
            return ("profitability_measure", "measure")
        if any(k in low for k in _COST_HINTS):
            return ("cost_measure", "measure")
        if any(k in low for k in _REVENUE_HINTS):
            return ("financial_measure", "measure")
        if data_type == "percentage":
            return ("percentage_measure", "measure")
        if data_type == "currency":
            return ("currency_measure", "measure")
        return ("numeric_measure", "measure")

    if data_type in ("email", "phone", "url"):
        return ("contact_attribute", "dimension")
    if data_type in ("categorical", "boolean"):
        return ("categorical_dimension", "dimension")
    return ("text_attribute", "dimension")


def _classify_domains(col_names: list[str], record_type_filter: str | None) -> list[str]:
    joined = " ".join(c.lower() for c in col_names)
    rt = (record_type_filter or "").upper()
    domains: list[str] = []

    if any(k in joined for k in ("order", "product", "customer", "sales", "channel", "discount", "unit_price")) or rt in (
        "ORDER",
        "ORDERS",
        "SALES",
        "PRODUCT",
    ):
        domains.append("sales_commercial")
    if any(k in joined for k in ("revenue", "expense", "profit", "cost", "invoice", "payment", "budget", "amount")) or rt in (
        "REVENUE",
        "EXPENSE",
        "INVOICE",
        "TRANSACTION",
        "PAYMENT",
    ):
        domains.append("financial")
    if any(k in joined for k in ("campaign", "lead", "impression", "click", "conversion", "ad_spend")):
        domains.append("marketing")
    if any(k in joined for k in ("stock", "inventory", "warehouse", "supplier", "shipment", "delivery")):
        domains.append("operations")
    if any(k in joined for k in ("employee", "staff", "payroll", "salary", "department", "attendance")):
        domains.append("hr")
    if any(k in joined for k in ("customer", "churn", "ticket", "nps", "retention", "segment")):
        domains.append("customer_intelligence")

    if not domains:
        domains.append("custom")
    return domains


def infer_dataset_schema_and_profile(
    raw_dicts: list[dict[str, Any]],
    *,
    dataset_name: str = "Dataset",
    record_type_filter: str | None = None,
    schema_overrides: dict[str, dict[str, Any]] | None = None,
    validation_statuses: list[str] | None = None,
) -> dict[str, Any]:
    """Compute deep column-level schema, semantic types, quality metrics, capabilities, and chart recommendations."""
    total_rows = len(raw_dicts)
    overrides = schema_overrides or {}

    if total_rows == 0:
        return {
            "row_count": 0,
            "column_count": 0,
            "domains": _classify_domains([], record_type_filter),
            "columns": [],
            "quality": {
                "completeness_pct": 100.0,
                "validity_pct": 100.0,
                "uniqueness_pct": 100.0,
                "consistency_pct": 100.0,
                "overall_score": 100.0,
                "duplicate_rows": 0,
                "total_nulls": 0,
            },
            "capabilities": detect_capabilities([], 0),
            "recommended_charts": [],
            "financial_interpretation": None,
        }

    # Collect ordered column names across all rows so late-appearing fields are never missed
    col_names: list[str] = []
    seen_cols: set[str] = set()
    for row in raw_dicts:
        for k in row.keys():
            if k not in seen_cols:
                seen_cols.add(k)
                col_names.append(k)

    columns_meta: list[dict[str, Any]] = []
    total_cells = total_rows * max(1, len(col_names))
    total_nulls = 0

    for pos, col in enumerate(col_names):
        vals = [r.get(col) for r in raw_dicts]
        non_null = [v for v in vals if v is not None and str(v).strip() != ""]
        null_count = total_rows - len(non_null)
        total_nulls += null_count
        null_pct = round((null_count / total_rows) * 100.0, 2)
        distinct_strs = [str(v).strip() for v in non_null]
        distinct_count = len(set(distinct_strs))
        unique_pct = round((distinct_count / max(1, len(non_null))) * 100.0, 2)

        inferred_type = _infer_column_type(col, vals, total_rows)
        ov = overrides.get(col, {})
        data_type = str(ov.get("data_type") or inferred_type)
        default_sem, default_role = _infer_semantic_type(col, data_type, unique_pct)
        semantic_type = str(ov.get("semantic_type") or default_sem)
        role = str(ov.get("role") or default_role)
        display_name, unit, currency = format_display_name_and_unit(col)
        if data_type == "percentage" and not unit:
            unit = "%"
        if data_type == "currency" and not currency:
            currency = "KES"
            unit = unit or "KES"

        low = col.strip().lower()
        is_non_additive = (
            data_type == "percentage"
            or any(k in low for k in ("unit_price", "unit_cost", "rate", "ratio", "margin", "discount_pct"))
        )
        if role == "measure":
            if is_non_additive:
                allowed_aggs = ["avg", "min", "max", "median", "count", "distinct_count"]
                default_agg = "avg"
            else:
                allowed_aggs = ["sum", "avg", "min", "max", "median", "stddev", "variance", "count", "distinct_count"]
                default_agg = "sum"
        else:
            allowed_aggs = ["count", "distinct_count"]
            default_agg = "count"

        col_entry: dict[str, Any] = {
            "name": col,
            "original_name": col,
            "field_key": re.sub(r"[^a-z0-9]+", "_", col.strip().lower()).strip("_") or f"col_{pos}",
            "source_position": pos,
            "display_name": display_name,
            "data_type": data_type,
            "semantic_type": semantic_type,
            "role": role,
            "unit": unit,
            "currency": currency,
            "nullable": null_count > 0,
            "mapping_source": "manual" if ov else "inferred",
            "default_aggregation": default_agg,
            "allowed_aggregations": allowed_aggs,
            "business_definition": ov.get("business_definition", ""),
            "null_count": null_count,
            "null_pct": null_pct,
            "distinct_count": distinct_count,
            "unique_pct": unique_pct,
            "sample_values": list(dict.fromkeys(distinct_strs))[:5],
            "is_identifier": role == "identifier",
            "is_primary_key": semantic_type == "primary_key",
            "is_foreign_key": semantic_type == "foreign_key",
            "is_metric": role == "measure",
            "is_dimension": role == "dimension",
            "is_date": role == "date",
            "min": None,
            "max": None,
            "mean": None,
            "median": None,
            "stddev": None,
            "outlier_count": 0,
        }

        if data_type in ("integer", "decimal", "float", "currency", "percentage"):
            nums = sorted(n for n in (_try_parse_number(v) for v in non_null) if n is not None)
            if nums:
                col_entry["min"] = round(nums[0], 4)
                col_entry["max"] = round(nums[-1], 4)
                col_entry["mean"] = round(statistics.fmean(nums), 4)
                col_entry["median"] = round(statistics.median(nums), 4)
                col_entry["stddev"] = round(statistics.stdev(nums), 4) if len(nums) > 1 else 0.0
                if len(nums) >= 8:
                    q1 = statistics.quantiles(nums, n=4)[0]
                    q3 = statistics.quantiles(nums, n=4)[2]
                    iqr = q3 - q1
                    lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
                    col_entry["outlier_count"] = sum(1 for x in nums if x < lo or x > hi)
        elif data_type in ("date", "datetime"):
            dates = sorted(d for d in (_try_parse_date(str(v)) for v in non_null) if d is not None)
            if dates:
                col_entry["min"] = dates[0].date().isoformat()
                col_entry["max"] = dates[-1].date().isoformat()

        columns_meta.append(col_entry)

    # Duplicate row detection
    row_sigs = [tuple(sorted((k, str(r.get(k, ""))) for k in col_names)) for r in raw_dicts]
    dup_rows = len(row_sigs) - len(set(row_sigs))
    completeness_pct = round(((total_cells - total_nulls) / max(1, total_cells)) * 100.0, 2)
    uniqueness_pct = round(((total_rows - dup_rows) / max(1, total_rows)) * 100.0, 2)

    if validation_statuses:
        valid_cnt = sum(1 for s in validation_statuses if s == "VALID")
        validity_pct = round((valid_cnt / max(1, len(validation_statuses))) * 100.0, 2)
    else:
        validity_pct = 100.0

    overall_score = round((completeness_pct * 0.4 + validity_pct * 0.4 + uniqueness_pct * 0.2), 2)
    domains = _classify_domains(col_names, record_type_filter)
    capabilities = detect_capabilities(columns_meta, total_rows)
    charts = recommend_charts(columns_meta, capabilities)
    fin_interp = build_financial_interpretation(raw_dicts, columns_meta)

    return {
        "dataset_name": dataset_name,
        "row_count": total_rows,
        "column_count": len(columns_meta),
        "domains": domains,
        "columns": columns_meta,
        "quality": {
            "completeness_pct": completeness_pct,
            "validity_pct": validity_pct,
            "uniqueness_pct": uniqueness_pct,
            "consistency_pct": validity_pct,
            "overall_score": overall_score,
            "duplicate_rows": dup_rows,
            "total_nulls": total_nulls,
        },
        "capabilities": capabilities,
        "recommended_charts": charts,
        "financial_interpretation": fin_interp,
    }


def detect_capabilities(columns: list[dict[str, Any]], row_count: int) -> dict[str, dict[str, Any]]:
    """Determine which analytical capabilities are supported by the actual schema."""
    measures = [c for c in columns if c["role"] == "measure"]
    dimensions = [c for c in columns if c["role"] == "dimension"]
    dates = [c for c in columns if c["role"] == "date"]
    fin_measures = [c for c in measures if c["semantic_type"] in ("financial_measure", "cost_measure", "profitability_measure", "currency_measure")]
    customer_cols = [c for c in columns if "customer" in c["name"].lower()]
    product_cols = [c for c in columns if any(k in c["name"].lower() for k in ("product", "category", "region", "channel", "segment"))]

    caps: dict[str, dict[str, Any]] = {}
    caps["descriptive"] = {
        "available": row_count > 0 and len(columns) > 0,
        "reason": "Dataset has rows and columns for summary profiling." if row_count > 0 else "No rows ingested yet.",
        "missing": [] if row_count > 0 else ["rows"],
    }
    caps["financial"] = {
        "available": row_count > 0 and len(fin_measures) > 0,
        "reason": (
            f"Found {len(fin_measures)} financial/currency measure(s): {', '.join(c['name'] for c in fin_measures[:4])}."
            if fin_measures
            else "No currency, revenue, cost, or profit columns detected in this dataset."
        ),
        "missing": [] if fin_measures else ["financial/currency measure column"],
    }
    caps["commercial"] = {
        "available": row_count > 0 and len(product_cols) > 0 and len(measures) > 0,
        "reason": (
            "Commercial dimensions and numeric measures are present."
            if (product_cols and measures)
            else "Requires at least one commercial dimension (product, category, region, channel) and a numeric measure."
        ),
        "missing": [m for m, ok in [("commercial dimension", bool(product_cols)), ("numeric measure", bool(measures))] if not ok],
    }
    has_ts_dates = any(c["distinct_count"] >= 2 for c in dates)
    caps["time_series"] = {
        "available": row_count >= 2 and len(dates) > 0 and len(measures) > 0 and has_ts_dates,
        "reason": (
            f"Date field '{dates[0]['name']}' with {dates[0]['distinct_count']} distinct periods supports trend analysis."
            if (dates and measures and has_ts_dates)
            else "Requires a date/datetime column with >= 2 distinct periods and at least one numeric measure."
        ),
        "missing": [m for m, ok in [("date column (>=2 periods)", bool(dates and has_ts_dates)), ("numeric measure", bool(measures))] if not ok],
    }
    caps["customer"] = {
        "available": row_count > 0 and len(customer_cols) > 0,
        "reason": (
            f"Customer field(s) detected: {', '.join(c['name'] for c in customer_cols[:3])}."
            if customer_cols
            else "No customer identifier or customer segment column detected."
        ),
        "missing": [] if customer_cols else ["customer_id or customer_segment"],
    }
    caps["statistical"] = {
        "available": row_count >= 3 and len(measures) >= 2,
        "reason": (
            f"{len(measures)} numeric measures available for correlation, distribution, and outlier analysis."
            if (row_count >= 3 and len(measures) >= 2)
            else "Requires at least 3 rows and 2 numeric measures for correlation and multi-variable statistics."
        ),
        "missing": [m for m, ok in [("at least 3 rows", row_count >= 3), ("at least 2 numeric measures", len(measures) >= 2)] if not ok],
    }
    return caps


def build_financial_interpretation(raw_dicts: list[dict[str, Any]], columns: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Respect order_status and distinguish gross_sales, net_order_value, recognized_revenue, cost, and gross_profit."""
    col_set = {c["name"].lower(): c["name"] for c in columns}
    fin_keys = [k for k in ("gross_sales", "gross_sales_kes", "discount_kes", "net_order_value", "recognized_revenue", "total_cost_kes", "gross_profit", "amount") if k in col_set]
    if not fin_keys:
        return None

    status_col = col_set.get("order_status") or col_set.get("status")
    by_status: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    status_counts: Counter[str] = Counter()

    for r in raw_dicts:
        st = str(r.get(status_col) or "Unspecified").strip() if status_col else "All"
        status_counts[st] += 1
        for fk in fin_keys:
            actual_key = col_set[fk]
            num = _try_parse_number(r.get(actual_key))
            if num is not None:
                by_status[st][fk] += num

    excluded_statuses = {"cancelled", "canceled", "returned", "refunded", "void"}
    pending_statuses = {"pending", "processing", "on_hold"}

    completed_recognized = 0.0
    pending_value = 0.0
    excluded_value = 0.0
    for st, sums in by_status.items():
        low_st = st.lower()
        val = sums.get("recognized_revenue") or sums.get("net_order_value") or sums.get("gross_sales") or sums.get("amount") or 0.0
        if low_st in excluded_statuses:
            excluded_value += val
        elif low_st in pending_statuses:
            pending_value += val
        else:
            completed_recognized += val

    assumptions: list[str] = []
    if status_col:
        assumptions.append(
            f"Order lifecycle column '{status_col}' is present: Cancelled/Returned orders are separated from recognized revenue."
        )
        if any(s.lower() in pending_statuses for s in status_counts):
            assumptions.append("Pending orders are tracked separately and not assumed to be recognized revenue.")
    else:
        assumptions.append("No order status column detected; totals reflect all valid rows without lifecycle filtering.")

    return {
        "status_column": status_col,
        "status_counts": dict(status_counts),
        "totals_by_status": {st: {k: round(v, 2) for k, v in vals.items()} for st, vals in by_status.items()},
        "completed_recognized_revenue": round(completed_recognized, 2),
        "pending_order_value": round(pending_value, 2),
        "cancelled_or_returned_value": round(excluded_value, 2),
        "assumptions": assumptions,
    }


def recommend_charts(columns: list[dict[str, Any]], capabilities: dict[str, Any]) -> list[dict[str, Any]]:
    """Recommend chart configurations grounded in the dataset's actual columns."""
    dates = [c for c in columns if c["role"] == "date"]
    measures = [c for c in columns if c["role"] == "measure"]
    dims = [c for c in columns if c["role"] == "dimension" and c["distinct_count"] <= 30]

    preferred_measure = next(
        (c for c in measures if c["name"].lower() in ("recognized_revenue", "net_order_value", "gross_sales", "gross_profit", "revenue", "amount", "salary")),
        measures[0] if measures else None,
    )
    recs: list[dict[str, Any]] = []

    if dates and preferred_measure:
        recs.append({
            "chart_type": "LINE",
            "title": f"{preferred_measure['display_name']} Over Time",
            "dimension": dates[0]["name"],
            "measure": preferred_measure["name"],
            "aggregation": "sum",
            "date_grain": "month",
            "reason": f"Time-series trend using date field '{dates[0]['name']}' and '{preferred_measure['name']}'.",
        })

    for dim_hint in ("product", "category", "region", "customer_segment", "sales_channel"):
        dim_col = next((d for d in dims if dim_hint in d["name"].lower()), None)
        if dim_col and preferred_measure:
            recs.append({
                "chart_type": "BAR",
                "title": f"{preferred_measure['display_name']} by {dim_col['display_name']}",
                "dimension": dim_col["name"],
                "measure": preferred_measure["name"],
                "aggregation": "sum",
                "reason": f"Compare '{preferred_measure['name']}' across '{dim_col['name']}'.",
            })

    status_col = next((d for d in dims if "status" in d["name"].lower()), None)
    if status_col:
        recs.append({
            "chart_type": "PIE",
            "title": f"Distribution by {status_col['display_name']}",
            "dimension": status_col["name"],
            "measure": preferred_measure["name"] if preferred_measure else status_col["name"],
            "aggregation": "count",
            "reason": f"Breakdown of record counts across '{status_col['name']}'.",
        })

    if not recs and dims and measures:
        recs.append({
            "chart_type": "BAR",
            "title": f"{measures[0]['display_name']} by {dims[0]['display_name']}",
            "dimension": dims[0]["name"],
            "measure": measures[0]["name"],
            "aggregation": "sum",
            "reason": "Default dimension vs measure comparison.",
        })
    elif not recs and dims:
        recs.append({
            "chart_type": "BAR",
            "title": f"Record Count by {dims[0]['display_name']}",
            "dimension": dims[0]["name"],
            "measure": dims[0]["name"],
            "aggregation": "count",
            "reason": "Categorical frequency distribution.",
        })

    if len(measures) >= 2:
        x_col = next((m for m in measures if "discount" in m["name"].lower() or "quantity" in m["name"].lower()), measures[0])
        y_col = next((m for m in measures if m["name"] != x_col["name"]), measures[1])
        recs.append({
            "chart_type": "SCATTER",
            "title": f"{x_col['display_name']} vs {y_col['display_name']}",
            "dimension": x_col["name"],
            "measure": y_col["name"],
            "aggregation": "raw",
            "reason": f"Explore relationship between '{x_col['name']}' and '{y_col['name']}'.",
        })

    return recs[:6]


def _bucket_date(dt: datetime, grain: str) -> str:
    g = (grain or "month").lower()
    if g == "day":
        return dt.strftime("%Y-%m-%d")
    if g == "week":
        iso = dt.isocalendar()
        return f"{iso.year}-W{iso.week:02d}"
    if g == "quarter":
        q = (dt.month - 1) // 3 + 1
        return f"{dt.year}-Q{q}"
    if g == "year":
        return f"{dt.year}"
    return dt.strftime("%Y-%m")


def _matches_filter(val: Any, op: str, target: Any) -> bool:
    op = (op or "eq").lower()
    if op == "is_null":
        return val is None or str(val).strip() == ""
    if op == "not_null":
        return val is not None and str(val).strip() != ""
    if val is None:
        return False

    s_val = str(val).strip()
    if op == "contains":
        return str(target or "").lower() in s_val.lower()
    if op == "starts_with":
        return s_val.lower().startswith(str(target or "").lower())
    if op == "in":
        items = target if isinstance(target, list) else [x.strip() for x in str(target or "").split(",")]
        return s_val in [str(x) for x in items]

    n_val = _try_parse_number(val)
    if op == "between" and isinstance(target, list) and len(target) == 2 and n_val is not None:
        lo, hi = _try_parse_number(target[0]), _try_parse_number(target[1])
        return lo is not None and hi is not None and lo <= n_val <= hi

    n_tgt = _try_parse_number(target)
    if n_val is not None and n_tgt is not None:
        if op == "eq":
            return n_val == n_tgt
        if op == "neq":
            return n_val != n_tgt
        if op == "gt":
            return n_val > n_tgt
        if op == "lt":
            return n_val < n_tgt

    if op == "eq":
        return s_val.lower() == str(target or "").strip().lower()
    if op == "neq":
        return s_val.lower() != str(target or "").strip().lower()
    return True


def _aggregate_values(vals: list[Any], agg: str) -> float | int:
    a = (agg or "sum").lower()
    if a == "count":
        return len(vals)
    if a == "distinct_count":
        return len({str(v) for v in vals if v is not None and str(v).strip() != ""})

    nums = [n for n in (_try_parse_number(v) for v in vals) if n is not None]
    if not nums:
        return 0.0
    if a == "sum":
        return round(sum(nums), 4)
    if a == "avg":
        return round(statistics.fmean(nums), 4)
    if a == "min":
        return round(min(nums), 4)
    if a == "max":
        return round(max(nums), 4)
    if a == "median":
        return round(statistics.median(nums), 4)
    if a == "stddev":
        return round(statistics.stdev(nums), 4) if len(nums) > 1 else 0.0
    if a == "variance":
        return round(statistics.variance(nums), 4) if len(nums) > 1 else 0.0
    return round(sum(nums), 4)


def build_parameterised_dataset_sql(allowed_columns: set[str], spec: dict[str, Any]) -> dict[str, Any]:
    """Generate safe, parameterised PostgreSQL JSONB query from a whitelisted schema."""
    def _safe_col(col: str) -> str:
        if col not in allowed_columns:
            raise ValueError(f"Column '{col}' is not in the dataset's whitelisted schema")
        return col.replace("'", "''")

    query_mode = (spec.get("query_mode") or "standard").lower()
    bins = max(3, min(int(spec.get("bins") or 10), 50))
    group_level = spec.get("group_level")
    dims = [_safe_col(d) for d in (spec.get("dimensions") or []) if d][:2]
    if query_mode == "scatter" and group_level and group_level != "row":
        dims = [_safe_col(group_level)]
    elif query_mode == "scatter" and group_level == "row":
        dims = []
    measures = spec.get("measures") or [{"column": "*", "aggregation": "count", "alias": "row_count"}]
    filters = spec.get("filters") or []
    date_grain = (spec.get("date_grain") or "month").lower()
    if date_grain not in ("day", "week", "month", "quarter", "year"):
        date_grain = "month"

    where_parts: list[str] = []
    params: dict[str, Any] = {}
    for idx, f in enumerate(filters):
        col = f.get("column")
        if not col:
            continue
        sc = _safe_col(col)
        op = (f.get("op") or "eq").lower()
        p_name = f"p_{idx}"
        if op == "is_null":
            where_parts.append(f"(normalized_payload->>'{sc}') IS NULL")
        elif op == "not_null":
            where_parts.append(f"(normalized_payload->>'{sc}') IS NOT NULL")
        elif op == "contains":
            where_parts.append(f"normalized_payload->>'{sc}' ILIKE :{p_name}")
            params[p_name] = f"%{f.get('value', '')}%"
        elif op in ("gt", "lt"):
            sym = ">" if op == "gt" else "<"
            where_parts.append(f"(normalized_payload->>'{sc}')::numeric {sym} :{p_name}")
            params[p_name] = f.get("value")
        elif op == "neq":
            where_parts.append(f"normalized_payload->>'{sc}' <> :{p_name}")
            params[p_name] = str(f.get("value", ""))
        else:
            where_parts.append(f"normalized_payload->>'{sc}' = :{p_name}")
            params[p_name] = str(f.get("value", ""))

    where_clause = f" WHERE {' AND '.join(where_parts)}" if where_parts else ""
    limit = max(1, min(int(spec.get("limit") or 100), 500))

    if query_mode == "histogram" and measures and measures[0].get("column") and measures[0].get("column") != "*":
        sc = _safe_col(measures[0]["column"])
        sql = (
            f"WITH stats AS (SELECT MIN((NULLIF(normalized_payload->>'{sc}', '')::numeric)) AS min_v, "
            f"MAX((NULLIF(normalized_payload->>'{sc}', '')::numeric)) AS max_v FROM tenant_records{where_clause}), "
            f"binned AS (SELECT WIDTH_BUCKET((NULLIF(normalized_payload->>'{sc}', '')::numeric), stats.min_v, stats.max_v + 0.0001, {bins}) AS bin_idx, "
            f"COUNT(*) AS count FROM tenant_records, stats{where_clause} GROUP BY bin_idx) "
            f"SELECT bin_idx, count FROM binned ORDER BY bin_idx LIMIT {bins + 2}"
        )
        return {"sql": sql, "params": params}

    if query_mode == "scatter" and not dims:
        raw_cols = []
        for m in measures:
            col = m.get("column") or "*"
            if col != "*":
                sc = _safe_col(col)
                alias = re.sub(r"[^a-zA-Z0-9_]", "_", str(m.get("alias") or col))
                raw_cols.append(f"NULLIF(normalized_payload->>'{sc}', '')::numeric AS \"{alias}\"")
        if not raw_cols:
            raw_cols.append("1 AS \"row_count\"")
        sql = f"SELECT {', '.join(raw_cols)} FROM tenant_records{where_clause} LIMIT {limit}"
        return {"sql": sql, "params": params}

    select_parts: list[str] = []
    group_parts: list[str] = []
    for i, d in enumerate(dims):
        alias = d
        if any(h in d.lower() for h in _DATE_HINTS):
            expr = f"DATE_TRUNC('{date_grain}', (normalized_payload->>'{d}')::timestamptz)"
        else:
            expr = f"normalized_payload->>'{d}'"
        select_parts.append(f"{expr} AS \"{alias}\"")
        group_parts.append(expr)

    agg_map = {"sum": "SUM", "avg": "AVG", "count": "COUNT", "distinct_count": "COUNT(DISTINCT ", "min": "MIN", "max": "MAX"}
    for m in measures:
        col = m.get("column") or "*"
        agg = (m.get("aggregation") or "count").lower()
        alias = re.sub(r"[^a-zA-Z0-9_]", "_", str(m.get("alias") or (f"{agg}_{col}" if col != "*" else "row_count")))
        if col == "*":
            select_parts.append(f"COUNT(*) AS \"{alias}\"")
        else:
            sc = _safe_col(col)
            if agg == "distinct_count":
                select_parts.append(f"COUNT(DISTINCT normalized_payload->>'{sc}') AS \"{alias}\"")
            elif agg == "median":
                select_parts.append(f"PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY NULLIF(normalized_payload->>'{sc}', '')::numeric) AS \"{alias}\"")
            elif agg in agg_map:
                select_parts.append(f"{agg_map[agg]}(NULLIF(normalized_payload->>'{sc}', '')::numeric) AS \"{alias}\"")
            else:
                select_parts.append(f"COUNT(normalized_payload->>'{sc}') AS \"{alias}\"")

    sql = f"SELECT {', '.join(select_parts)} FROM tenant_records{where_clause}"
    if group_parts:
        sql += f" GROUP BY {', '.join(group_parts)}"
    sql += f" LIMIT {limit}"
    return {"sql": sql, "params": params}


def execute_dataset_query(raw_dicts: list[dict[str, Any]], spec: dict[str, Any], *, allowed_columns: set[str] | None = None) -> dict[str, Any]:
    """Execute schema-aware filtering, grouping, date bucketing, aggregation, Top-N+Other, sorting, and pagination."""
    from datetime import timedelta

    t0 = time.perf_counter()
    filters = spec.get("filters") or []
    dimensions = [d for d in (spec.get("dimensions") or []) if d][:2]
    measures = spec.get("measures") or [{"column": "*", "aggregation": "count", "alias": "row_count"}]
    date_grain = spec.get("date_grain") or "month"
    date_range = (spec.get("date_range") or "ALL").upper()
    top_n = spec.get("top_n")
    include_other = bool(spec.get("include_other", False))
    compare_previous = bool(spec.get("compare_previous", False))
    sort_by = spec.get("sort_by")
    sort_dir = (spec.get("sort_dir") or "desc").lower()
    limit = max(1, min(int(spec.get("limit") or 100), 500))
    query_mode = (spec.get("query_mode") or "standard").lower()
    bins = max(3, min(int(spec.get("bins") or 10), 50))
    group_level = spec.get("group_level")

    filtered = [
        r for r in raw_dicts
        if all(_matches_filter(r.get(f.get("column")), f.get("op", "eq"), f.get("value")) for f in filters if f.get("column"))
    ]

    # Date range filtering anchored to dataset max date so historical datasets work cleanly
    prev_filtered: list[dict[str, Any]] = []
    if date_range in ("7D", "30D", "90D", "365D") and filtered:
        days_map = {"7D": 7, "30D": 30, "90D": 90, "365D": 365}
        win_days = days_map[date_range]
        date_col = next(
            (k for k in (filtered[0].keys() if filtered else []) if any(h in k.lower() for h in _DATE_HINTS) and _try_parse_date(str(filtered[0].get(k) or ""))),
            None,
        )
        if date_col:
            parsed_pairs = [(r, _try_parse_date(str(r.get(date_col) or ""))) for r in filtered]
            valid_dates = [d for _, d in parsed_pairs if d is not None]
            if valid_dates:
                max_dt = max(valid_dates)
                curr_start = max_dt - timedelta(days=win_days)
                prev_start = curr_start - timedelta(days=win_days)
                filtered = [r for r, d in parsed_pairs if d is not None and d >= curr_start]
                if compare_previous:
                    prev_filtered = [r for r, d in parsed_pairs if d is not None and prev_start <= d < curr_start]

    groups: dict[tuple[str, ...], list[dict[str, Any]]] = defaultdict(list)
    for r in filtered:
        key_parts: list[str] = []
        for dim in dimensions:
            val = r.get(dim)
            if val is None or str(val).strip() == "":
                key_parts.append("(Blank)")
            else:
                dt = _try_parse_date(str(val))
                key_parts.append(_bucket_date(dt, date_grain) if dt is not None else str(val))
        groups[tuple(key_parts)].append(r)

    def _compute_measure(grp_rows: list[dict[str, Any]], m: dict[str, Any]) -> float | int:
        col = m.get("column") or "*"
        agg = (m.get("aggregation") or "count").lower()
        if col == "*":
            return len(grp_rows)
        # Weighted discount_pct = sum(discount_kes) / sum(gross_sales) * 100 when available
        if col.lower() == "discount_pct" and agg == "avg" and grp_rows:
            has_disc = any("discount_kes" in gr or "discount" in gr for gr in grp_rows[:5])
            has_gross = any("gross_sales" in gr or "gross_sales_kes" in gr for gr in grp_rows[:5])
            if has_disc and has_gross:
                tot_disc = sum(_try_parse_number(gr.get("discount_kes") or gr.get("discount")) or 0.0 for gr in grp_rows)
                tot_gross = sum(_try_parse_number(gr.get("gross_sales") or gr.get("gross_sales_kes")) or 0.0 for gr in grp_rows)
                if tot_gross > 0:
                    return round((tot_disc / tot_gross) * 100.0, 2)
        return _aggregate_values([gr.get(col) for gr in grp_rows], agg)

    generated_sql_info = None
    if allowed_columns:
        try:
            generated_sql_info = build_parameterised_dataset_sql(allowed_columns, spec)
        except ValueError:
            generated_sql_info = None

    if query_mode == "histogram" and measures:
        col = measures[0].get("column") or "*"
        vals = [n for n in (_try_parse_number(r.get(col)) for r in filtered) if n is not None] if col != "*" else []
        hist_rows: list[dict[str, Any]] = []
        if vals:
            mn, mx = min(vals), max(vals)
            if mn == mx:
                hist_rows.append({"bin_label": f"{round(mn, 2)}", "bin_start": round(mn, 2), "bin_end": round(mx, 2), "count": len(vals), "pct": 100.0})
            else:
                width = (mx - mn) / bins
                counts = [0] * bins
                for v in vals:
                    idx_b = min(bins - 1, max(0, int((v - mn) / width)))
                    counts[idx_b] += 1
                total_v = len(vals)
                for b in range(bins):
                    b_start = mn + b * width
                    b_end = mn + (b + 1) * width
                    hist_rows.append({
                        "bin_label": f"{round(b_start, 1):g}–{round(b_end, 1):g}",
                        "bin_start": round(b_start, 2),
                        "bin_end": round(b_end, 2),
                        "count": counts[b],
                        "pct": round((counts[b] / total_v) * 100.0, 2),
                    })
        return {
            "columns": ["bin_label", "count", "pct"],
            "rows": hist_rows,
            "total_groups": len(hist_rows),
            "filtered_row_count": len(filtered),
            "comparison": None,
            "generated_sql": generated_sql_info,
            "execution_ms": max(1, int((time.perf_counter() - t0) * 1000)),
        }

    if query_mode == "boxplot" and measures:
        col = measures[0].get("column") or "*"
        dim_name = dimensions[0] if dimensions else "group"
        box_groups = groups if dimensions else {("All",): filtered}
        box_rows: list[dict[str, Any]] = []

        def _quantile(sorted_vals: list[float], q: float) -> float:
            if not sorted_vals:
                return 0.0
            pos = (len(sorted_vals) - 1) * q
            lo = int(math.floor(pos))
            hi = int(math.ceil(pos))
            if lo == hi:
                return sorted_vals[lo]
            return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (pos - lo)

        for key_tuple, grp_rows in box_groups.items():
            nums = sorted(n for n in (_try_parse_number(gr.get(col)) for gr in grp_rows) if n is not None) if col != "*" else []
            if not nums:
                continue
            q1 = _quantile(nums, 0.25)
            med = _quantile(nums, 0.50)
            q3 = _quantile(nums, 0.75)
            iqr = q3 - q1
            low_fence = q1 - 1.5 * iqr
            high_fence = q3 + 1.5 * iqr
            inliers = [x for x in nums if low_fence <= x <= high_fence]
            outliers = [round(x, 2) for x in nums if x < low_fence or x > high_fence]
            box_rows.append({
                dim_name: key_tuple[0],
                "min": round(nums[0], 2),
                "whisker_low": round(inliers[0] if inliers else nums[0], 2),
                "q1": round(q1, 2),
                "median": round(med, 2),
                "q3": round(q3, 2),
                "whisker_high": round(inliers[-1] if inliers else nums[-1], 2),
                "max": round(nums[-1], 2),
                "outliers": outliers[:20],
                "outlier_count": len(outliers),
                "count": len(nums),
            })
        box_rows.sort(key=lambda x: float(x.get("median") or 0), reverse=(sort_dir == "desc"))
        if top_n and isinstance(top_n, int) and top_n > 0:
            box_rows = box_rows[:top_n]
        return {
            "columns": [dim_name, "min", "q1", "median", "q3", "max", "outlier_count", "count"],
            "rows": box_rows[:limit],
            "total_groups": len(box_rows),
            "filtered_row_count": len(filtered),
            "comparison": None,
            "generated_sql": generated_sql_info,
            "execution_ms": max(1, int((time.perf_counter() - t0) * 1000)),
        }

    if query_mode == "scatter" and measures:
        eff_dim = group_level if (group_level and group_level != "row") else (dimensions[0] if (group_level != "row" and dimensions) else None)
        scatter_rows: list[dict[str, Any]] = []
        total_pts = 0
        sample_cap = min(limit, 300)
        if eff_dim:
            sc_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for r in filtered:
                val = r.get(eff_dim)
                lbl = "(Blank)" if val is None or str(val).strip() == "" else str(val)
                sc_groups[lbl].append(r)
            for lbl, grp_rows in sc_groups.items():
                row_out: dict[str, Any] = {eff_dim: lbl}
                for m in measures:
                    alias = m.get("alias") or (f"{m.get('aggregation', 'sum')}_{m.get('column', '*')}")
                    row_out[alias] = _compute_measure(grp_rows, m)
                scatter_rows.append(row_out)
            total_pts = len(scatter_rows)
            first_a = measures[0].get("alias") or "m_0"
            scatter_rows.sort(key=lambda x: float(x.get(first_a) or 0), reverse=True)
            scatter_rows = scatter_rows[:sample_cap]
        else:
            total_pts = len(filtered)
            step = max(1, len(filtered) // sample_cap) if len(filtered) > sample_cap else 1
            sampled_recs = filtered[::step][:sample_cap]
            for idx_r, r in enumerate(sampled_recs):
                row_out = {"_row": f"Row {idx_r + 1}"}
                for m in measures:
                    col = m.get("column") or "*"
                    alias = m.get("alias") or col
                    row_out[alias] = 1 if col == "*" else (_try_parse_number(r.get(col)) or 0.0)
                scatter_rows.append(row_out)
        return {
            "columns": ([eff_dim] if eff_dim else ["_row"]) + [m.get("alias") or "m_0" for m in measures],
            "rows": scatter_rows,
            "total_groups": total_pts,
            "sampled": total_pts > len(scatter_rows),
            "sample_limit": sample_cap,
            "filtered_row_count": len(filtered),
            "comparison": None,
            "generated_sql": generated_sql_info,
            "execution_ms": max(1, int((time.perf_counter() - t0) * 1000)),
        }

    pivot_payload: dict[str, Any] | None = None
    if query_mode == "pivot" and len(dimensions) >= 2:
        row_dim, col_dim = dimensions[0], dimensions[1]
        row_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
        col_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for key_tuple, grp_rows in groups.items():
            row_buckets[key_tuple[0]].extend(grp_rows)
            col_buckets[key_tuple[1]].extend(grp_rows)
        row_keys = sorted(row_buckets.keys())
        col_keys = sorted(col_buckets.keys())
        cells: dict[str, dict[str, dict[str, Any]]] = {}
        row_totals: dict[str, dict[str, Any]] = {}
        col_totals: dict[str, dict[str, Any]] = {}
        grand_total: dict[str, Any] = {}

        def _measure_dict(grp_rows: list[dict[str, Any]]) -> dict[str, Any]:
            out: dict[str, Any] = {}
            for m in measures:
                col = m.get("column") or "*"
                agg = m.get("aggregation") or "count"
                alias = m.get("alias") or (f"{agg}_{col}" if col != "*" else "row_count")
                out[alias] = _compute_measure(grp_rows, m)
            return out

        for rk in row_keys:
            cells[rk] = {}
            row_totals[rk] = _measure_dict(row_buckets[rk])
            for ck in col_keys:
                grp = groups.get((rk, ck), [])
                cells[rk][ck] = _measure_dict(grp) if grp else {}
        for ck in col_keys:
            col_totals[ck] = _measure_dict(col_buckets[ck])
        grand_total = _measure_dict(filtered)
        pivot_payload = {
            "row_dim": row_dim,
            "col_dim": col_dim,
            "row_keys": row_keys,
            "col_keys": col_keys,
            "cells": cells,
            "row_totals": row_totals,
            "col_totals": col_totals,
            "grand_total": grand_total,
        }

    result_rows: list[dict[str, Any]] = []
    for key_tuple, grp_rows in groups.items():
        row_out: dict[str, Any] = {}
        for idx, dim in enumerate(dimensions):
            row_out[dim] = key_tuple[idx]
        for m in measures:
            col = m.get("column") or "*"
            agg = m.get("aggregation") or "count"
            alias = m.get("alias") or (f"{agg}_{col}" if col != "*" else "row_count")
            row_out[alias] = _compute_measure(grp_rows, m)
        result_rows.append(row_out)

    first_alias = measures[0].get("alias") or (
        f"{measures[0].get('aggregation', 'count')}_{measures[0].get('column', '*')}"
        if measures[0].get("column", "*") != "*"
        else "row_count"
    )

    if sort_by and result_rows and sort_by in result_rows[0]:
        result_rows.sort(
            key=lambda x: (0, float(x[sort_by])) if isinstance(x[sort_by], (int, float)) else (1, str(x[sort_by])),
            reverse=(sort_dir == "desc"),
        )
    elif dimensions and result_rows:
        if any(k in dimensions[0].lower() for k in _DATE_HINTS):
            result_rows.sort(key=lambda x: str(x.get(dimensions[0], "")))
        elif first_alias in result_rows[0]:
            result_rows.sort(key=lambda x: float(x.get(first_alias) or 0), reverse=(sort_dir == "desc"))

    # Top N with "Other" group (only for additive primary measures: sum or count)
    primary_agg = (measures[0].get("aggregation") or "count").lower()
    if top_n and isinstance(top_n, int) and top_n > 0 and len(result_rows) > top_n and dimensions:
        top_slice = result_rows[:top_n]
        if include_other and primary_agg in ("sum", "count"):
            rest = result_rows[top_n:]
            other_row: dict[str, Any] = {d: "Other" for d in dimensions}
            for m in measures:
                col = m.get("column") or "*"
                agg = (m.get("aggregation") or "count").lower()
                alias = m.get("alias") or (f"{agg}_{col}" if col != "*" else "row_count")
                if agg in ("sum", "count"):
                    other_row[alias] = round(sum(float(r.get(alias) or 0) for r in rest), 4)
                else:
                    other_row[alias] = None
            top_slice.append(other_row)
        result_rows = top_slice

    out_cols = dimensions + [
        m.get("alias") or (f"{m.get('aggregation', 'count')}_{m.get('column', '*')}" if m.get("column", "*") != "*" else "row_count")
        for m in measures
    ]
    generated_sql_info = None
    if allowed_columns:
        try:
            generated_sql_info = build_parameterised_dataset_sql(allowed_columns, spec)
        except ValueError:
            generated_sql_info = None

    comparison: dict[str, Any] | None = None
    if compare_previous and prev_filtered:
        prev_val = _compute_measure(prev_filtered, measures[0])
        curr_val = _compute_measure(filtered, measures[0])
        delta_pct = round(((float(curr_val) - float(prev_val)) / float(prev_val)) * 100.0, 2) if prev_val else None
        comparison = {"previous_value": prev_val, "current_value": curr_val, "delta_pct": delta_pct}

    return {
        "columns": out_cols,
        "rows": result_rows[:limit],
        "total_groups": len(result_rows),
        "filtered_row_count": len(filtered),
        "comparison": comparison,
        "pivot": pivot_payload,
        "generated_sql": generated_sql_info,
        "execution_ms": max(1, int((time.perf_counter() - t0) * 1000)),
    }


def compute_dataset_statistics(raw_dicts: list[dict[str, Any]], columns: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute descriptive stats, categorical distributions, and Pearson correlations with sample-size validation."""
    numeric_cols = [c for c in columns if c["role"] == "measure"]
    cat_cols = [c for c in columns if c["role"] == "dimension" and 1 <= c["distinct_count"] <= 40]

    descriptive = [
        {
            "column": c["name"],
            "display_name": c["display_name"],
            "data_type": c["data_type"],
            "min": c["min"],
            "max": c["max"],
            "mean": c["mean"],
            "median": c["median"],
            "stddev": c["stddev"],
            "outlier_count": c["outlier_count"],
            "null_pct": c["null_pct"],
        }
        for c in numeric_cols
    ]

    distributions: list[dict[str, Any]] = []
    for c in cat_cols[:6]:
        counts = Counter(str(r.get(c["name"]) or "(Blank)") for r in raw_dicts)
        top = counts.most_common(10)
        total = max(1, len(raw_dicts))
        distributions.append({
            "column": c["name"],
            "display_name": c["display_name"],
            "buckets": [
                {"label": lbl, "count": cnt, "pct": round((cnt / total) * 100.0, 2)}
                for lbl, cnt in top
            ],
        })

    correlations: list[dict[str, Any]] = []
    if len(raw_dicts) >= 3 and len(numeric_cols) >= 2:
        num_names = [c["name"] for c in numeric_cols[:8]]
        for i in range(len(num_names)):
            for j in range(i + 1, len(num_names)):
                c1, c2 = num_names[i], num_names[j]
                pairs = [
                    (n1, n2)
                    for r in raw_dicts
                    if (n1 := _try_parse_number(r.get(c1))) is not None and (n2 := _try_parse_number(r.get(c2))) is not None
                ]
                if len(pairs) < 3:
                    continue
                xs = [p[0] for p in pairs]
                ys = [p[1] for p in pairs]
                mx, my = statistics.fmean(xs), statistics.fmean(ys)
                num = sum((x - mx) * (y - my) for x, y in pairs)
                den_x = math.sqrt(sum((x - mx) ** 2 for x in xs))
                den_y = math.sqrt(sum((y - my) ** 2 for y in ys))
                if den_x > 0 and den_y > 0:
                    r_val = round(num / (den_x * den_y), 4)
                    correlations.append({
                        "col_x": c1,
                        "col_y": c2,
                        "pearson_r": r_val,
                        "sample_size": len(pairs),
                        "strength": "strong" if abs(r_val) >= 0.7 else ("moderate" if abs(r_val) >= 0.4 else "weak"),
                    })
        correlations.sort(key=lambda c: abs(c["pearson_r"]), reverse=True)

    limitations: list[str] = [
        "Pearson correlation measures linear association only and does not imply causation.",
    ]
    if len(raw_dicts) < 30:
        limitations.append(f"Sample size is small (n={len(raw_dicts)}); statistical estimates may have high variance.")
    if len(numeric_cols) < 2:
        limitations.append("Correlation analysis requires at least two numeric measure columns.")

    return {
        "row_count": len(raw_dicts),
        "descriptive": descriptive,
        "distributions": distributions,
        "correlations": correlations[:12],
        "limitations": limitations,
    }


def detect_dataset_relationships(
    db: Session,
    business_id: Any,
    target_ds: BiDataset,
    target_columns: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Detect candidate join/foreign-key relationships between target_ds and other tenant datasets."""
    others = list(
        db.scalars(
            select(BiDataset).where(
                BiDataset.business_id == business_id,
                BiDataset.is_archived.is_(False),
                BiDataset.id != target_ds.id,
            )
        ).all()
    )
    if not others or not target_columns:
        return []

    target_by_name = {c["name"].lower(): c for c in target_columns}
    candidates: list[dict[str, Any]] = []

    for other in others:
        other_cols = (other.profile_json or {}).get("columns") or []
        for oc in other_cols:
            oname = str(oc.get("name") or "").lower()
            if not oname or oname not in target_by_name:
                continue
            tc = target_by_name[oname]
            if not (tc["is_identifier"] or oname.endswith("_id") or oname == "id"):
                continue
            t_samples = set(tc.get("sample_values") or [])
            o_samples = set(oc.get("sample_values") or [])
            overlap = len(t_samples & o_samples)
            confidence = 0.75 if overlap > 0 else 0.55
            if tc["data_type"] == oc.get("data_type"):
                confidence = min(0.95, confidence + 0.15)
            cardinality = "one_to_many" if (tc.get("unique_pct", 0) >= 98 or oc.get("unique_pct", 0) >= 98) else "many_to_many"
            candidates.append({
                "source_dataset_id": str(target_ds.id),
                "source_dataset_name": target_ds.name,
                "source_column": tc["name"],
                "target_dataset_id": str(other.id),
                "target_dataset_name": other.name,
                "target_column": oc.get("name"),
                "cardinality": cardinality,
                "confidence": round(confidence, 2),
                "sample_overlap_count": overlap,
            })

    return candidates


def analyze_dataset_with_ai(
    raw_dicts: list[dict[str, Any]],
    profile: dict[str, Any],
    question: str,
) -> dict[str, Any]:
    """Answer natural-language questions by planning a real query against the dataset schema and executing it."""
    cols = profile.get("columns") or []
    if not raw_dicts or not cols:
        return {
            "question": question,
            "answer": "This dataset has no ingested rows or columns available to analyze.",
            "cited_fields": [],
            "query_spec": None,
            "query_result": {"columns": [], "rows": [], "total_groups": 0},
            "limitations": ["No records available in dataset."],
        }

    col_names = [c["name"] for c in cols]
    measures = [c["name"] for c in cols if c["role"] == "measure"]
    dims = [c["name"] for c in cols if c["role"] == "dimension"]
    dates = [c["name"] for c in cols if c["role"] == "date"]

    # Deterministic query selection based on question keywords + actual schema
    q_low = question.lower()
    chosen_dim = next((d for d in dims if d.lower() in q_low or d.lower().replace("_", " ") in q_low), None)
    if not chosen_dim:
        if any(k in q_low for k in ("trend", "month", "daily", "weekly", "over time", "growth")) and dates:
            chosen_dim = dates[0]
        elif any(k in q_low for k in ("region", "location", "country")) and any("region" in d.lower() for d in dims):
            chosen_dim = next(d for d in dims if "region" in d.lower())
        elif any(k in q_low for k in ("product", "item")) and any("product" in d.lower() for d in dims):
            chosen_dim = next(d for d in dims if "product" in d.lower())
        elif any(k in q_low for k in ("segment", "customer")) and any("segment" in d.lower() for d in dims):
            chosen_dim = next(d for d in dims if "segment" in d.lower())
        elif any(k in q_low for k in ("channel",)) and any("channel" in d.lower() for d in dims):
            chosen_dim = next(d for d in dims if "channel" in d.lower())
        elif dims:
            chosen_dim = dims[0]
        elif dates:
            chosen_dim = dates[0]

    chosen_measure = next((m for m in measures if m.lower() in q_low or m.lower().replace("_", " ") in q_low), None)
    if not chosen_measure and measures:
        for pref in ("recognized_revenue", "gross_profit", "net_order_value", "gross_sales", "revenue", "amount", "salary"):
            if any(pref == m.lower() for m in measures):
                chosen_measure = next(m for m in measures if m.lower() == pref)
                break
        if not chosen_measure:
            chosen_measure = measures[0]

    query_spec: dict[str, Any] = {
        "dimensions": [chosen_dim] if chosen_dim else [],
        "measures": (
            [
                {"column": chosen_measure, "aggregation": "sum", "alias": f"sum_{chosen_measure}"},
                {"column": "*", "aggregation": "count", "alias": "record_count"},
            ]
            if chosen_measure
            else [{"column": "*", "aggregation": "count", "alias": "record_count"}]
        ),
        "date_grain": "day" if "daily" in q_low else ("week" if "weekly" in q_low else "month"),
        "limit": 15,
    }
    q_res = execute_dataset_query(raw_dicts, query_spec)

    # Optional LLM narrative strictly grounded in computed q_res (untrusted dataset strings are never executed)
    top_rows = q_res["rows"][:8]
    summary_text = (
        f"Analyzed {len(raw_dicts)} rows across {len(col_names)} columns"
        + (f" grouped by '{chosen_dim}'" if chosen_dim else "")
        + (f" measuring '{chosen_measure}'." if chosen_measure else ".")
    )
    if top_rows and chosen_dim:
        first = top_rows[0]
        val_key = f"sum_{chosen_measure}" if chosen_measure else "record_count"
        summary_text += f" Top group: '{first.get(chosen_dim)}' ({val_key} = {first.get(val_key)})."

    try:
        from app.services.llm import call_llm_json

        llm_out = call_llm_json(
            system=(
                "You are a grounded BI analyst. Summarize ONLY the computed query_result below. "
                "Do not invent any numbers. Cite the exact field names used. "
                "Return JSON: {\"answer\": string, \"observations\": [string]}."
            ),
            prompt=f"Question: {question}\nDataset: {profile.get('dataset_name')}\nQuery: {query_spec}\nComputed rows: {top_rows}",
            max_tokens=700,
        )
        if isinstance(llm_out, dict) and llm_out.get("answer"):
            summary_text = str(llm_out["answer"])
    except Exception:
        pass

    return {
        "question": question,
        "answer": summary_text,
        "cited_fields": [f for f in [chosen_dim, chosen_measure] if f],
        "query_spec": query_spec,
        "query_result": q_res,
        "limitations": [
            "Results are computed exclusively from verified tenant records in this dataset.",
        ],
    }
