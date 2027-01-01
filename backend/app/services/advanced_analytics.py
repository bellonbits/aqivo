"""Shared Advanced Analytics Engine: schema-aware extraction, distributions, correlation, regression, hypothesis tests, and anomaly detection."""
from __future__ import annotations

import math
import statistics
import uuid
from collections import Counter, defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.analytics_bi import BiDataset
from app.models.ingestion import IngestedRecord
from app.services.data_sync import extract_record_financials
from app.services.dataset_intelligence import _try_parse_number, extract_row_dict
from app.services.forecasting_engine import _fit_ridge, _solve_linear_system

_PREFERRED_MEASURE_ORDER = (
    "recognized_revenue",
    "gross_sales_kes",
    "gross_sales",
    "net_order_value",
    "gross_profit",
    "total_cost_kes",
    "unit_price_kes",
    "quantity",
    "amount",
)


def _load_records(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    record_type: str | None = None,
    limit: int = 3000,
) -> tuple[str, list[IngestedRecord]]:
    filter_type = record_type
    dataset_name = "All Tenant Records"
    import_job_id = None
    if dataset_id:
        ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == business_id))
        if ds:
            dataset_name = ds.name
            if ds.record_type_filter:
                filter_type = ds.record_type_filter
            import_job_id = (ds.profile_json or {}).get("import_job_id")

    q = select(IngestedRecord).where(
        IngestedRecord.business_id == business_id,
        IngestedRecord.validation_status == "VALID",
    )
    if filter_type:
        q = q.where(IngestedRecord.record_type == filter_type)
    if import_job_id:
        try:
            q = q.where(IngestedRecord.import_job_id == uuid.UUID(str(import_job_id)))
        except ValueError:
            pass
    rows = list(db.scalars(q.order_by(IngestedRecord.occurred_at).limit(limit)).all())
    return dataset_name, rows


def _discover_numeric_columns(raw_dicts: list[dict[str, Any]]) -> list[str]:
    """Return numeric columns ordered by business/analytical relevance, excluding all-zero/constant IDs."""
    if not raw_dicts:
        return []
    sample = raw_dicts[:200]
    counts: Counter[str] = Counter()
    non_zero: Counter[str] = Counter()
    for d in sample:
        for k, v in d.items():
            if k.startswith("_"):
                continue
            num = _try_parse_number(v)
            if num is not None:
                counts[k] += 1
                if num != 0.0:
                    non_zero[k] += 1

    min_hits = max(1, int(len(sample) * 0.25))
    candidates = [k for k, c in counts.items() if c >= min_hits]

    def _rank(col: str) -> tuple[int, int, str]:
        low = col.lower()
        pref = _PREFERRED_MEASURE_ORDER.index(low) if low in _PREFERRED_MEASURE_ORDER else 50
        has_nz = 0 if non_zero[col] > 0 else 1
        return (has_nz, pref, col)

    candidates.sort(key=_rank)
    return candidates


def _resolve_numeric_series(
    records: list[IngestedRecord],
    column: str | None = None,
) -> dict[str, Any]:
    raw_dicts = [extract_row_dict(r) for r in records]
    available_cols = _discover_numeric_columns(raw_dicts)

    chosen = column if (column and column in available_cols) else (available_cols[0] if available_cols else None)
    if not chosen:
        return {
            "column": None,
            "available_columns": available_cols,
            "values": [],
            "pairs": [],
            "raw_dicts": raw_dicts,
            "missing_count": len(records),
            "reason": "No numeric columns with valid values were found in the ingested records.",
        }

    pairs: list[tuple[IngestedRecord, dict[str, Any], float]] = []
    missing_count = 0
    for rec, d in zip(records, raw_dicts):
        num = _try_parse_number(d.get(chosen))
        if num is None:
            missing_count += 1
            continue
        pairs.append((rec, d, num))

    values = [p[2] for p in pairs]
    reason = None
    if not values:
        reason = f"Column '{chosen}' contains {missing_count} missing or non-numeric values and 0 valid numbers."
    return {
        "column": chosen,
        "available_columns": available_cols,
        "values": values,
        "pairs": pairs,
        "raw_dicts": raw_dicts,
        "missing_count": missing_count,
        "reason": reason,
    }


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _two_tailed_p_from_z(z: float) -> float:
    return round(max(0.0, min(1.0, 2.0 * (1.0 - _norm_cdf(abs(z))))), 6)


def _rank_list(vals: list[float]) -> list[float]:
    n = len(vals)
    indexed = sorted(enumerate(vals), key=lambda x: x[1])
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j + 1 < n and indexed[j + 1][1] == indexed[i][1]:
            j += 1
        avg_rank = (i + j) / 2.0 + 1.0
        for k in range(i, j + 1):
            ranks[indexed[k][0]] = avg_rank
        i = j + 1
    return ranks


def _pearson(xs: list[float], ys: list[float]) -> float:
    n = len(xs)
    if n < 2:
        return 0.0
    mx = sum(xs) / n
    my = sum(ys) / n
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    return round(num / (dx * dy), 4) if dx > 0 and dy > 0 else 0.0


def _spearman(xs: list[float], ys: list[float]) -> float:
    if len(xs) < 2:
        return 0.0
    return _pearson(_rank_list(xs), _rank_list(ys))


def _kendall(xs: list[float], ys: list[float]) -> float:
    n = len(xs)
    if n < 2:
        return 0.0
    # Cap O(n^2) pairs for huge datasets via even striding
    if n > 400:
        step = max(1, n // 400)
        xs = xs[::step]
        ys = ys[::step]
        n = len(xs)
    concordant = 0
    discordant = 0
    for i in range(n):
        for j in range(i + 1, n):
            dx = xs[i] - xs[j]
            dy = ys[i] - ys[j]
            prod = dx * dy
            if prod > 0:
                concordant += 1
            elif prod < 0:
                discordant += 1
    denom = n * (n - 1) / 2.0
    return round((concordant - discordant) / denom, 4) if denom > 0 else 0.0


def compute_advanced_summary(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    column: str | None = None,
) -> dict[str, Any]:
    _, records = _load_records(db, business_id, dataset_id=dataset_id, limit=3000)
    total = len(records)
    valid_rows = [r for r in records if r.validation_status == "VALID"]
    rev_rows = [
        r for r in valid_rows
        if (r.record_type or "").upper() in ("REVENUE", "SALE", "SALES", "ORDER", "INVOICE", "TRANSACTION")
    ]
    rev_amounts = [(r, float(extract_record_financials(r)["revenue"])) for r in rev_rows]
    high_val = [r for r, amt in rev_amounts if amt >= 100.0]

    funnel = [
        {"stage": "1. Records Ingested", "count": total, "conversion_pct": 100.0 if total else 0.0},
        {"stage": "2. Validated & Clean", "count": len(valid_rows), "conversion_pct": round((len(valid_rows) / total) * 100, 1) if total else 0.0},
        {"stage": "3. Revenue Events", "count": len(rev_rows), "conversion_pct": round((len(rev_rows) / total) * 100, 1) if total else 0.0},
        {"stage": "4. High-Value (>= 100)", "count": len(high_val), "conversion_pct": round((len(high_val) / total) * 100, 1) if total else 0.0},
    ]

    by_cat: dict[str, float] = {}
    for r, amt in rev_amounts:
        fin = extract_record_financials(r)
        if fin["is_excluded"]:
            continue
        cat = fin["category"] or r.category or "General"
        by_cat[cat] = by_cat.get(cat, 0.0) + amt
    total_rev = sum(by_cat.values())
    segments = [
        {"segment": k, "revenue": round(v, 2), "share_pct": round((v / total_rev) * 100, 1) if total_rev > 0 else 0.0}
        for k, v in sorted(by_cat.items(), key=lambda kv: kv[1], reverse=True)
    ][:8]

    series = _resolve_numeric_series(valid_rows, column=column)
    amounts = series["values"]
    n = len(amounts)
    mean = statistics.fmean(amounts) if n else 0.0
    stddev = statistics.stdev(amounts) if n >= 2 else 0.0

    anomalies = []
    if stddev > 0:
        for r, d, val in series["pairs"]:
            z = (val - mean) / stddev
            if abs(z) >= 2.0:
                anomalies.append(
                    {
                        "id": str(r.id),
                        "category": d.get("category") or r.category,
                        "record_type": r.record_type,
                        "amount": round(val, 2),
                        "z_score": round(z, 2),
                        "severity": "HIGH" if abs(z) >= 3.0 else "MEDIUM",
                        "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                    }
                )
        anomalies.sort(key=lambda x: abs(x["z_score"]), reverse=True)

    by_month: dict[str, int] = {}
    for r in valid_rows:
        if r.occurred_at:
            mk = r.occurred_at.strftime("%Y-%m")
            by_month[mk] = by_month.get(mk, 0) + 1
    cohorts = [
        {
            "cohort": k,
            "records": v,
            "retention_pct": 100.0 if i == 0 else round(min(100.0, (v / max(1, list(by_month.values())[0])) * 100), 1),
        }
        for i, (k, v) in enumerate(sorted(by_month.items()))
    ]

    return {
        "funnel": funnel,
        "segments": segments,
        "cohorts": cohorts,
        "statistics": {
            "column": series["column"],
            "available_columns": series["available_columns"],
            "sample_size": n,
            "missing_count": series["missing_count"],
            "mean": round(mean, 2),
            "std_dev": round(stddev, 2),
            "min": round(min(amounts), 2) if amounts else 0.0,
            "max": round(max(amounts), 2) if amounts else 0.0,
            "reason": series["reason"],
            "note": "Statistical correlation and outlier Z-scores do not imply causation.",
        },
        "anomalies": anomalies[:25],
    }


def compute_advanced_analyze(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    record_type: str | None = None,
    column: str | None = None,
) -> dict[str, Any]:
    dataset_name, rows = _load_records(db, business_id, dataset_id=dataset_id, record_type=record_type, limit=3000)
    series = _resolve_numeric_series(rows, column=column)
    vals = series["values"]
    n = len(vals)
    if n == 0:
        return {
            "dataset_name": dataset_name,
            "column": series["column"],
            "available_columns": series["available_columns"],
            "sample_size": 0,
            "reason": series["reason"] or "No valid numeric records available.",
            "descriptive": {"mean": 0.0, "median": 0.0, "std_dev": 0.0, "variance": 0.0, "min": 0.0, "max": 0.0, "p25": 0.0, "p75": 0.0, "p95": 0.0},
            "regression": {"slope": 0.0, "intercept": 0.0, "r_squared": 0.0, "rmse": 0.0, "correlation_r": 0.0, "trend": "flat"},
            "hypothesis_test": {"group_a": "REVENUE", "group_b": "EXPENSE", "t_stat": 0.0, "significant_at_05": False, "note": series["reason"] or "Insufficient data"},
            "time_series": [],
        }

    sorted_vals = sorted(vals)
    def _pct(p: float) -> float:
        idx = min(n - 1, max(0, int(round((p / 100.0) * (n - 1)))))
        return round(sorted_vals[idx], 2)

    mean_v = statistics.fmean(vals)
    median_v = statistics.median(vals)
    std_v = statistics.stdev(vals) if n >= 2 else 0.0
    var_v = statistics.variance(vals) if n >= 2 else 0.0

    xs = list(range(n))
    mean_x = sum(xs) / n
    sxx = sum((x - mean_x) ** 2 for x in xs)
    sxy = sum((x - mean_x) * (y - mean_v) for x, y in zip(xs, vals))
    syy = sum((y - mean_v) ** 2 for y in vals)
    slope = (sxy / sxx) if sxx > 0 else 0.0
    intercept = mean_v - slope * mean_x
    preds = [slope * x + intercept for x in xs]
    sse = sum((y - yp) ** 2 for y, yp in zip(vals, preds))
    rmse = math.sqrt(sse / n)
    r_squared = (1.0 - (sse / syy)) if syy > 0 else 0.0
    corr_r = (sxy / math.sqrt(sxx * syy)) if (sxx > 0 and syy > 0) else 0.0

    rev_vals = [v for r, _, v in series["pairs"] if (r.record_type or "").upper() in ("REVENUE", "SALE", "SALES", "ORDER")]
    exp_vals = [v for r, _, v in series["pairs"] if (r.record_type or "").upper() == "EXPENSE"]
    if len(rev_vals) >= 2 and len(exp_vals) >= 2:
        ga, gb, la, lb = rev_vals, exp_vals, "REVENUE", "EXPENSE"
    else:
        mid = max(1, n // 2)
        ga, gb, la, lb = vals[:mid], vals[mid:], "Early Period", "Recent Period"

    ma = statistics.fmean(ga) if ga else 0.0
    mb = statistics.fmean(gb) if gb else 0.0
    va = statistics.variance(ga) if len(ga) >= 2 else 0.0
    vb = statistics.variance(gb) if len(gb) >= 2 else 0.0
    denom = math.sqrt((va / max(1, len(ga))) + (vb / max(1, len(gb))))
    t_stat = ((ma - mb) / denom) if denom > 0 else 0.0

    ts = []
    tail = series["pairs"][-60:]
    tail_vals = [p[2] for p in tail]
    for i, (r, _, v) in enumerate(tail):
        window = tail_vals[max(0, i - 2) : i + 1]
        ts.append(
            {
                "date": r.occurred_at.strftime("%Y-%m-%d") if r.occurred_at else f"T{i+1}",
                "actual": round(v, 2),
                "moving_avg_3": round(sum(window) / len(window), 2),
            }
        )

    return {
        "dataset_name": dataset_name,
        "column": series["column"],
        "available_columns": series["available_columns"],
        "sample_size": n,
        "missing_count": series["missing_count"],
        "descriptive": {
            "mean": round(mean_v, 2),
            "median": round(median_v, 2),
            "std_dev": round(std_v, 2),
            "variance": round(var_v, 2),
            "min": round(min(vals), 2),
            "max": round(max(vals), 2),
            "p25": _pct(25),
            "p75": _pct(75),
            "p95": _pct(95),
        },
        "regression": {
            "slope": round(slope, 4),
            "intercept": round(intercept, 2),
            "r_squared": round(max(0.0, min(1.0, r_squared)), 4),
            "rmse": round(rmse, 2),
            "correlation_r": round(corr_r, 4),
            "trend": "upward" if slope > 0.01 else ("downward" if slope < -0.01 else "flat"),
        },
        "hypothesis_test": {
            "group_a": la,
            "group_b": lb,
            "group_a_mean": round(ma, 2),
            "group_b_mean": round(mb, 2),
            "group_a_n": len(ga),
            "group_b_n": len(gb),
            "t_stat": round(t_stat, 4),
            "p_value": _two_tailed_p_from_z(t_stat),
            "significant_at_05": abs(t_stat) >= 1.96,
            "note": "Welch's two-sample t-test (|t| >= 1.96 threshold). Correlation and group differences do not imply causation.",
        },
        "time_series": ts,
    }


def compute_distributions(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    column: str | None = None,
    bins: int = 16,
) -> dict[str, Any]:
    _, records = _load_records(db, business_id, dataset_id=dataset_id, limit=3000)
    series = _resolve_numeric_series(records, column=column)
    vals = series["values"]
    n = len(vals)
    if n < 2:
        return {
            "column": series["column"],
            "available_columns": series["available_columns"],
            "sample_size": n,
            "reason": series["reason"] or "Need at least 2 numeric values for distribution analysis.",
            "kde": [],
            "histogram": [],
        }

    mean_v = statistics.fmean(vals)
    std_v = statistics.stdev(vals)
    sorted_v = sorted(vals)
    mn, mx = sorted_v[0], sorted_v[-1]

    # Sample skewness & excess kurtosis
    if std_v > 0 and n >= 3:
        m3 = sum(((v - mean_v) / std_v) ** 3 for v in vals) / n
        m4 = sum(((v - mean_v) / std_v) ** 4 for v in vals) / n
        skewness = round(m3, 4)
        excess_kurtosis = round(m4 - 3.0, 4)
    else:
        skewness = 0.0
        excess_kurtosis = 0.0

    # Gaussian KDE (Silverman's rule of thumb bandwidth)
    iqr = sorted_v[int(0.75 * (n - 1))] - sorted_v[int(0.25 * (n - 1))]
    scale = min(std_v, iqr / 1.34) if iqr > 0 else std_v
    bw = max(1e-6, 0.9 * (scale if scale > 0 else 1.0) * (n ** -0.2))
    sample_kde = vals if n <= 500 else vals[:: max(1, n // 500)]
    grid_pts = 32
    span = mx - mn if mx > mn else 1.0
    kde = []
    for i in range(grid_pts):
        x = mn + (i / (grid_pts - 1)) * span
        dens = sum(math.exp(-0.5 * ((x - xi) / bw) ** 2) for xi in sample_kde) / (len(sample_kde) * bw * math.sqrt(2.0 * math.pi))
        kde.append({"x": round(x, 2), "density": round(dens, 8)})

    # Histogram bins
    b_count = max(4, min(bins, 40))
    width = span / b_count
    counts = [0] * b_count
    for v in vals:
        idx = min(b_count - 1, max(0, int((v - mn) / width)))
        counts[idx] += 1
    histogram = [
        {
            "bin_label": f"{round(mn + b * width, 1):g}–{round(mn + (b + 1) * width, 1):g}",
            "count": counts[b],
            "pct": round((counts[b] / n) * 100.0, 2),
        }
        for b in range(b_count)
    ]

    def _q(p: float) -> float:
        return round(sorted_v[min(n - 1, max(0, int(round(p * (n - 1)))))], 2)

    return {
        "column": series["column"],
        "available_columns": series["available_columns"],
        "sample_size": n,
        "mean": round(mean_v, 2),
        "median": round(statistics.median(vals), 2),
        "std_dev": round(std_v, 2),
        "skewness": skewness,
        "excess_kurtosis": excess_kurtosis,
        "quantiles": {"min": _q(0.0), "p05": _q(0.05), "q1": _q(0.25), "median": _q(0.5), "q3": _q(0.75), "p95": _q(0.95), "max": _q(1.0)},
        "kde": kde,
        "histogram": histogram,
    }


def compute_correlation_matrix(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    columns: list[str] | None = None,
    method: str = "pearson",
) -> dict[str, Any]:
    _, records = _load_records(db, business_id, dataset_id=dataset_id, limit=3000)
    raw_dicts = [extract_row_dict(r) for r in records]
    available = _discover_numeric_columns(raw_dicts)
    selected = [c for c in (columns or available[:6]) if c in available][:8]
    if len(selected) < 2:
        return {
            "method": method,
            "columns": selected,
            "available_columns": available,
            "sample_size": len(raw_dicts),
            "matrix": [],
            "pairs": [],
            "reason": "Need at least 2 numeric columns to compute a correlation matrix.",
        }

    m_lower = method.lower()
    matrix: list[list[float]] = []
    pairs: list[dict[str, Any]] = []
    for i, c1 in enumerate(selected):
        row_vals: list[float] = []
        for j, c2 in enumerate(selected):
            if i == j:
                row_vals.append(1.0)
                continue
            xy = [
                (nx, ny)
                for d in raw_dicts
                if (nx := _try_parse_number(d.get(c1))) is not None and (ny := _try_parse_number(d.get(c2))) is not None
            ]
            xs = [p[0] for p in xy]
            ys = [p[1] for p in xy]
            pr = _pearson(xs, ys)
            sr = _spearman(xs, ys)
            kr = _kendall(xs, ys)
            val = sr if m_lower == "spearman" else (kr if m_lower == "kendall" else pr)
            row_vals.append(val)
            if j > i:
                pairs.append(
                    {
                        "col_x": c1,
                        "col_y": c2,
                        "pearson": pr,
                        "spearman": sr,
                        "kendall": kr,
                        "sample_size": len(xy),
                        "strength": "strong" if abs(val) >= 0.7 else ("moderate" if abs(val) >= 0.4 else "weak"),
                    }
                )
        matrix.append(row_vals)
    pairs.sort(key=lambda p: abs(p.get(m_lower, p["pearson"])), reverse=True)
    return {
        "method": m_lower,
        "columns": selected,
        "available_columns": available,
        "sample_size": len(raw_dicts),
        "matrix": matrix,
        "pairs": pairs,
    }


def compute_regression_model(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    target_column: str | None = None,
    feature_columns: list[str] | None = None,
    model_type: str = "ols",
    degree: int = 2,
    alpha: float = 1.0,
) -> dict[str, Any]:
    _, records = _load_records(db, business_id, dataset_id=dataset_id, limit=2500)
    raw_dicts = [extract_row_dict(r) for r in records]
    available = _discover_numeric_columns(raw_dicts)
    target = target_column if (target_column and target_column in available) else (available[0] if available else None)
    feats = [f for f in (feature_columns or [c for c in available if c != target][:3]) if f in available and f != target][:6]
    if not target or not feats:
        return {
            "model_type": model_type,
            "target_column": target,
            "feature_columns": feats,
            "available_columns": available,
            "sample_size": 0,
            "reason": "Select 1 target column and at least 1 feature column.",
        }

    # Build aligned matrix
    x_raw: list[list[float]] = []
    y_raw: list[float] = []
    for d in raw_dicts:
        yv = _try_parse_number(d.get(target))
        xv = [_try_parse_number(d.get(f)) for f in feats]
        if yv is not None and all(v is not None for v in xv):
            y_raw.append(yv)
            x_raw.append([float(v) for v in xv])

    n = len(y_raw)
    if n < len(feats) + 3:
        return {
            "model_type": model_type,
            "target_column": target,
            "feature_columns": feats,
            "available_columns": available,
            "sample_size": n,
            "reason": f"Only {n} complete rows available; need at least {len(feats) + 3}.",
        }

    mt = model_type.lower()
    # Build design matrix (with polynomial expansion if polynomial)
    feature_names = feats[:]
    x_mat: list[list[float]] = []
    if mt == "polynomial":
        deg = max(2, min(degree, 3))
        feature_names = []
        for f in feats:
            for d_pow in range(1, deg + 1):
                feature_names.append(f if d_pow == 1 else f"{f}^{d_pow}")
        for row in x_raw:
            exp_row = [1.0]
            for v in row:
                for d_pow in range(1, deg + 1):
                    exp_row.append(v ** d_pow)
            x_mat.append(exp_row)
    else:
        for row in x_raw:
            x_mat.append([1.0] + row)

    # Standardize features for numerical stability (especially Ridge / Lasso / Polynomial / Logistic)
    p_cols = len(x_mat[0]) - 1
    means = [statistics.fmean([r[j + 1] for r in x_mat]) for j in range(p_cols)]
    stds = [statistics.stdev([r[j + 1] for r in x_mat]) if n > 1 else 1.0 for j in range(p_cols)]
    stds = [s if s > 1e-9 else 1.0 for s in stds]
    x_std = [[1.0] + [(r[j + 1] - means[j]) / stds[j] for j in range(p_cols)] for r in x_mat]

    if mt == "logistic":
        # Binary target: >= median
        med_y = statistics.median(y_raw)
        y_bin = [1.0 if y >= med_y else 0.0 for y in y_raw]
        w = [0.0] * (p_cols + 1)
        lr = 0.25
        for _ in range(120):
            grads = [0.0] * (p_cols + 1)
            for row, yb in zip(x_std, y_bin):
                z = max(-20.0, min(20.0, sum(wi * xi for wi, xi in zip(w, row))))
                prob = 1.0 / (1.0 + math.exp(-z))
                err = prob - yb
                for j in range(p_cols + 1):
                    grads[j] += err * row[j]
            for j in range(p_cols + 1):
                reg = (alpha * 0.01 * w[j]) if j > 0 else 0.0
                w[j] -= lr * ((grads[j] / n) + reg)
        probs = [1.0 / (1.0 + math.exp(-max(-20.0, min(20.0, sum(wi * xi for wi, xi in zip(w, row)))))) for row in x_std]
        preds_bin = [1.0 if pr >= 0.5 else 0.0 for pr in probs]
        acc = round(sum(1 for pb, yb in zip(preds_bin, y_bin) if pb == yb) / n, 4)
        return {
            "model_type": mt,
            "target_column": target,
            "feature_columns": feature_names,
            "available_columns": available,
            "sample_size": n,
            "accuracy": acc,
            "r_squared": acc,
            "adj_r_squared": acc,
            "rmse": round(math.sqrt(sum((yb - pr) ** 2 for yb, pr in zip(y_bin, probs)) / n), 4),
            "intercept": round(w[0], 4),
            "coefficients": [{"feature": feature_names[j], "weight": round(w[j + 1], 4)} for j in range(p_cols)],
            "predictions_sample": [
                {"actual": y_bin[i], "predicted": round(probs[i], 3), "residual": round(y_bin[i] - probs[i], 3)}
                for i in range(min(40, n))
            ],
            "note": f"Binary classification target: {target} >= median ({round(med_y, 2)}).",
        }

    lam = alpha if mt in ("ridge", "lasso") else 1e-6
    lambdas = [1e-8] + [lam * n * 0.01 if mt in ("ridge", "lasso") else 1e-6] * p_cols
    w_std = _fit_ridge(x_std, y_raw, lambdas)
    if mt == "lasso":
        # Soft-threshold standardized coefficients for L1 sparsity
        thresh = alpha * 0.05 * (statistics.stdev(y_raw) if n > 1 else 1.0)
        for j in range(1, len(w_std)):
            if abs(w_std[j]) < thresh:
                w_std[j] = 0.0
            else:
                w_std[j] = math.copysign(abs(w_std[j]) - thresh * 0.5, w_std[j])

    preds = [sum(wi * xi for wi, xi in zip(w_std, row)) for row in x_std]
    mean_y = statistics.fmean(y_raw)
    sse = sum((y - yp) ** 2 for y, yp in zip(y_raw, preds))
    syy = sum((y - mean_y) ** 2 for y in y_raw)
    r2 = max(0.0, min(1.0, 1.0 - (sse / syy))) if syy > 0 else 0.0
    adj_r2 = max(0.0, 1.0 - (1.0 - r2) * (n - 1) / max(1, n - p_cols - 1))
    rmse = math.sqrt(sse / n)
    mae = sum(abs(y - yp) for y, yp in zip(y_raw, preds)) / n

    # Convert standardized weights back to original feature scale
    orig_weights = [w_std[j + 1] / stds[j] for j in range(p_cols)]
    orig_intercept = w_std[0] - sum(orig_weights[j] * means[j] for j in range(p_cols))

    return {
        "model_type": mt,
        "target_column": target,
        "feature_columns": feature_names,
        "available_columns": available,
        "sample_size": n,
        "r_squared": round(r2, 4),
        "adj_r_squared": round(adj_r2, 4),
        "rmse": round(rmse, 2),
        "mae": round(mae, 2),
        "intercept": round(orig_intercept, 4),
        "coefficients": [
            {"feature": feature_names[j], "weight": round(orig_weights[j], 4), "standardized_weight": round(w_std[j + 1], 4)}
            for j in range(p_cols)
        ],
        "predictions_sample": [
            {"actual": round(y_raw[i], 2), "predicted": round(preds[i], 2), "residual": round(y_raw[i] - preds[i], 2)}
            for i in range(min(40, n))
        ],
    }


def compute_hypothesis_test(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    test_type: str = "anova",
    value_column: str | None = None,
    group_column: str | None = None,
    second_group_column: str | None = None,
) -> dict[str, Any]:
    _, records = _load_records(db, business_id, dataset_id=dataset_id, limit=3000)
    raw_dicts = [extract_row_dict(r) for r in records]
    available_nums = _discover_numeric_columns(raw_dicts)
    val_col = value_column if (value_column and value_column in available_nums) else (available_nums[0] if available_nums else None)
    cat_cols = [
        k for k in (raw_dicts[0].keys() if raw_dicts else [])
        if not k.startswith("_") and k not in available_nums
    ]
    grp_col = group_column if (group_column and group_column in cat_cols) else (cat_cols[0] if cat_cols else None)

    tt = test_type.lower()
    if tt == "chi_square":
        c2 = second_group_column if (second_group_column and second_group_column in cat_cols and second_group_column != grp_col) else (
            next((c for c in cat_cols if c != grp_col), None)
        )
        if not grp_col or not c2:
            return {"test_type": tt, "test_name": "Chi-Square Test of Independence", "reason": "Need 2 categorical columns for Chi-Square.", "groups": []}
        contingency: dict[str, Counter[str]] = defaultdict(Counter)
        col2_keys: set[str] = set()
        total = 0
        for d in raw_dicts:
            v1 = str(d.get(grp_col) or "").strip()
            v2 = str(d.get(c2) or "").strip()
            if v1 and v2:
                contingency[v1][v2] += 1
                col2_keys.add(v2)
                total += 1
        row_keys = sorted(contingency.keys())[:15]
        c_keys = sorted(col2_keys)[:15]
        if len(row_keys) < 2 or len(c_keys) < 2 or total == 0:
            return {"test_type": tt, "test_name": "Chi-Square Test of Independence", "reason": "Need at least 2 distinct categories in both columns.", "groups": []}
        row_totals = {rk: sum(contingency[rk][ck] for ck in c_keys) for rk in row_keys}
        col_totals = {ck: sum(contingency[rk][ck] for rk in row_keys) for ck in c_keys}
        grand = sum(row_totals.values())
        chi2 = 0.0
        for rk in row_keys:
            for ck in c_keys:
                exp = (row_totals[rk] * col_totals[ck]) / max(1, grand)
                if exp > 0:
                    chi2 += ((contingency[rk][ck] - exp) ** 2) / exp
        df = (len(row_keys) - 1) * (len(c_keys) - 1)
        # Wilson-Hilferty chi-square normal approximation
        z = ((chi2 / max(1, df)) ** (1.0 / 3.0) - (1.0 - 2.0 / (9.0 * max(1, df)))) / math.sqrt(2.0 / (9.0 * max(1, df))) if chi2 > 0 else 0.0
        p_val = round(max(0.0, min(1.0, 1.0 - _norm_cdf(z))), 6)
        return {
            "test_type": tt,
            "test_name": f"Chi-Square ({grp_col} vs {c2})",
            "statistic": round(chi2, 4),
            "p_value": p_val,
            "df": df,
            "significant_at_05": p_val < 0.05,
            "groups": [{"name": rk, "n": row_totals[rk], "mean": 0.0, "median": 0.0, "std_dev": 0.0} for rk in row_keys],
            "conclusion": f"{'Statistically significant association' if p_val < 0.05 else 'No significant association'} between {grp_col} and {c2} (chi2={round(chi2, 2)}, df={df}, p={p_val}).",
        }

    if not val_col or not grp_col:
        return {"test_type": tt, "test_name": tt.upper(), "reason": "Need 1 numeric value column and 1 grouping column.", "groups": []}

    grouped: dict[str, list[float]] = defaultdict(list)
    for d in raw_dicts:
        g = str(d.get(grp_col) or "").strip()
        num = _try_parse_number(d.get(val_col))
        if g and num is not None:
            grouped[g].append(num)
    valid_groups = [(k, v) for k, v in sorted(grouped.items(), key=lambda x: -len(x[1])) if len(v) >= 2][:12]
    if len(valid_groups) < 2:
        return {"test_type": tt, "test_name": tt.upper(), "reason": f"Need at least 2 groups in '{grp_col}' with >= 2 numeric observations.", "groups": []}

    group_summaries = [
        {
            "name": k,
            "n": len(v),
            "mean": round(statistics.fmean(v), 2),
            "median": round(statistics.median(v), 2),
            "std_dev": round(statistics.stdev(v), 2) if len(v) >= 2 else 0.0,
        }
        for k, v in valid_groups
    ]

    if tt in ("welch_t", "mann_whitney", "wilcoxon"):
        (la, ga), (lb, gb) = valid_groups[0], valid_groups[1]
        if tt == "welch_t":
            ma, mb = statistics.fmean(ga), statistics.fmean(gb)
            va, vb = statistics.variance(ga), statistics.variance(gb)
            denom = math.sqrt((va / len(ga)) + (vb / len(gb)))
            stat = ((ma - mb) / denom) if denom > 0 else 0.0
            p_val = _two_tailed_p_from_z(stat)
            name = f"Welch's t-test ({la} vs {lb})"
        elif tt == "mann_whitney":
            combined = ga + gb
            ranks = _rank_list(combined)
            ra = sum(ranks[: len(ga)])
            na, nb = len(ga), len(gb)
            u1 = ra - (na * (na + 1)) / 2.0
            mu = na * nb / 2.0
            sigma = math.sqrt(na * nb * (na + nb + 1) / 12.0)
            stat = (u1 - mu) / sigma if sigma > 0 else 0.0
            p_val = _two_tailed_p_from_z(stat)
            name = f"Mann-Whitney U ({la} vs {lb})"
        else:
            m_len = min(len(ga), len(gb))
            diffs = [ga[i] - gb[i] for i in range(m_len) if ga[i] != gb[i]]
            if not diffs:
                stat, p_val = 0.0, 1.0
            else:
                abs_ranks = _rank_list([abs(d) for d in diffs])
                w_plus = sum(r for r, d in zip(abs_ranks, diffs) if d > 0)
                nd = len(diffs)
                mu = nd * (nd + 1) / 4.0
                sigma = math.sqrt(nd * (nd + 1) * (2 * nd + 1) / 24.0)
                stat = (w_plus - mu) / sigma if sigma > 0 else 0.0
                p_val = _two_tailed_p_from_z(stat)
            name = f"Wilcoxon Signed-Rank ({la} vs {lb}, paired n={m_len})"
        return {
            "test_type": tt,
            "test_name": name,
            "statistic": round(stat, 4),
            "p_value": p_val,
            "significant_at_05": p_val < 0.05,
            "groups": group_summaries[:2],
            "conclusion": f"{'Statistically significant difference' if p_val < 0.05 else 'No significant difference'} (stat={round(stat, 3)}, p={p_val}).",
        }

    if tt == "kruskal_wallis":
        all_vals = [x for _, v in valid_groups for x in v]
        n_tot = len(all_vals)
        ranks = _rank_list(all_vals)
        offset = 0
        h_sum = 0.0
        for _, v in valid_groups:
            g_ranks = ranks[offset : offset + len(v)]
            offset += len(v)
            r_bar = sum(g_ranks) / len(v)
            h_sum += len(v) * ((r_bar - (n_tot + 1) / 2.0) ** 2)
        h_stat = (12.0 / (n_tot * (n_tot + 1))) * h_sum
        df = len(valid_groups) - 1
        z = ((h_stat / max(1, df)) ** (1.0 / 3.0) - (1.0 - 2.0 / (9.0 * max(1, df)))) / math.sqrt(2.0 / (9.0 * max(1, df))) if h_stat > 0 else 0.0
        p_val = round(max(0.0, min(1.0, 1.0 - _norm_cdf(z))), 6)
        return {
            "test_type": tt,
            "test_name": f"Kruskal-Wallis H-test ({val_col} by {grp_col})",
            "statistic": round(h_stat, 4),
            "p_value": p_val,
            "df": df,
            "significant_at_05": p_val < 0.05,
            "groups": group_summaries,
            "conclusion": f"{'Significant rank difference across groups' if p_val < 0.05 else 'No significant rank difference across groups'} (H={round(h_stat, 2)}, df={df}, p={p_val}).",
        }

    # Default: One-Way ANOVA F-test
    all_vals = [x for _, v in valid_groups for x in v]
    grand_mean = statistics.fmean(all_vals)
    ss_between = sum(len(v) * ((statistics.fmean(v) - grand_mean) ** 2) for _, v in valid_groups)
    ss_within = sum(sum((x - statistics.fmean(v)) ** 2 for x in v) for _, v in valid_groups)
    df1 = len(valid_groups) - 1
    df2 = len(all_vals) - len(valid_groups)
    ms_between = ss_between / max(1, df1)
    ms_within = ss_within / max(1, df2)
    f_stat = (ms_between / ms_within) if ms_within > 0 else 0.0
    # Approximate p-value via F -> chi2(df1) * df1
    chi2_approx = f_stat * df1
    z = ((chi2_approx / max(1, df1)) ** (1.0 / 3.0) - (1.0 - 2.0 / (9.0 * max(1, df1)))) / math.sqrt(2.0 / (9.0 * max(1, df1))) if chi2_approx > 0 else 0.0
    p_val = round(max(0.0, min(1.0, 1.0 - _norm_cdf(z))), 6)
    return {
        "test_type": "anova",
        "test_name": f"One-Way ANOVA ({val_col} by {grp_col})",
        "statistic": round(f_stat, 4),
        "p_value": p_val,
        "df": f"{df1}, {df2}",
        "significant_at_05": p_val < 0.05,
        "groups": group_summaries,
        "conclusion": f"{'Significant difference between group means' if p_val < 0.05 else 'No significant difference between group means'} (F={round(f_stat, 2)}, p={p_val}).",
    }


def compute_advanced_anomalies(
    db: Session,
    business_id: uuid.UUID,
    *,
    dataset_id: uuid.UUID | None = None,
    column: str | None = None,
    method: str = "zscore",
    threshold: float = 2.0,
) -> dict[str, Any]:
    _, records = _load_records(db, business_id, dataset_id=dataset_id, limit=2000)
    series = _resolve_numeric_series(records, column=column)
    vals = series["values"]
    n = len(vals)
    if n < 3:
        return {
            "method": method,
            "column": series["column"],
            "available_columns": series["available_columns"],
            "sample_size": n,
            "anomaly_count": 0,
            "anomaly_rate_pct": 0.0,
            "items": [],
            "reason": series["reason"] or "Need at least 3 numeric observations for anomaly detection.",
        }

    mt = method.lower()
    items: list[dict[str, Any]] = []

    if mt == "mad":
        med = statistics.median(vals)
        abs_devs = [abs(v - med) for v in vals]
        mad = statistics.median(abs_devs) or 1e-9
        for r, d, v in series["pairs"]:
            mod_z = 0.6745 * (v - med) / mad
            if abs(mod_z) >= threshold:
                items.append({
                    "id": str(r.id),
                    "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                    "category": d.get("category") or r.category,
                    "value": round(v, 2),
                    "score": round(mod_z, 2),
                    "severity": "HIGH" if abs(mod_z) >= threshold * 1.4 else "MEDIUM",
                    "reason": f"Modified Z-score (MAD) {round(mod_z, 2)} vs median {round(med, 2)}",
                })
    elif mt == "lof":
        # 1D Local Outlier Factor (k=10 nearest neighbors) on value distribution
        k = min(10, max(2, n // 10))
        sorted_pairs = sorted(enumerate(vals), key=lambda x: x[1])
        k_dist = [0.0] * n
        for pos, (orig_idx, v) in enumerate(sorted_pairs):
            lo = max(0, pos - k)
            hi = min(n, pos + k + 1)
            dists = sorted(abs(v - sorted_pairs[p][1]) for p in range(lo, hi) if p != pos)
            k_dist[orig_idx] = max(1e-9, dists[min(k - 1, len(dists) - 1)] if dists else 1e-9)
        med_kd = statistics.median(k_dist) or 1e-9
        for idx, (r, d, v) in enumerate(series["pairs"]):
            lof_score = k_dist[idx] / med_kd
            if lof_score >= max(1.5, threshold):
                items.append({
                    "id": str(r.id),
                    "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                    "category": d.get("category") or r.category,
                    "value": round(v, 2),
                    "score": round(lof_score, 2),
                    "severity": "HIGH" if lof_score >= threshold * 1.5 else "MEDIUM",
                    "reason": f"Local density ratio {round(lof_score, 2)}x sparser than k={k} neighbors",
                })
    elif mt == "isolation":
        # Quantile-tail isolation score (extreme 1st/99th percentile + IQR fence)
        sv = sorted(vals)
        q1 = sv[int(0.25 * (n - 1))]
        q3 = sv[int(0.75 * (n - 1))]
        iqr = max(1e-9, q3 - q1)
        for r, d, v in series["pairs"]:
            dist = max(0.0, q1 - v, v - q3) / iqr
            if dist >= max(1.2, threshold * 0.6):
                items.append({
                    "id": str(r.id),
                    "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                    "category": d.get("category") or r.category,
                    "value": round(v, 2),
                    "score": round(dist, 2),
                    "severity": "HIGH" if dist >= 2.2 else "MEDIUM",
                    "reason": f"IQR isolation distance {round(dist, 2)}x outside [Q1, Q3]",
                })
    elif mt == "seasonal":
        # Seasonal residual anomaly (deviation from month-of-year baseline)
        by_mo: dict[int, list[float]] = defaultdict(list)
        for r, _, v in series["pairs"]:
            if r.occurred_at:
                by_mo[r.occurred_at.month].append(v)
        for r, d, v in series["pairs"]:
            mo = r.occurred_at.month if r.occurred_at else 1
            m_vals = by_mo.get(mo) or vals
            m_mean = statistics.fmean(m_vals)
            m_std = statistics.stdev(m_vals) if len(m_vals) >= 2 else (statistics.stdev(vals) or 1e-9)
            z = (v - m_mean) / max(1e-9, m_std)
            if abs(z) >= threshold:
                items.append({
                    "id": str(r.id),
                    "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                    "category": d.get("category") or r.category,
                    "value": round(v, 2),
                    "score": round(z, 2),
                    "severity": "HIGH" if abs(z) >= threshold * 1.4 else "MEDIUM",
                    "reason": f"Month {mo} seasonal Z-score {round(z, 2)} vs seasonal mean {round(m_mean, 2)}",
                })
    else:
        mean_v = statistics.fmean(vals)
        std_v = statistics.stdev(vals) if n >= 2 else 0.0
        if std_v > 0:
            for r, d, v in series["pairs"]:
                z = (v - mean_v) / std_v
                if abs(z) >= threshold:
                    items.append({
                        "id": str(r.id),
                        "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                        "category": d.get("category") or r.category,
                        "value": round(v, 2),
                        "score": round(z, 2),
                        "severity": "HIGH" if abs(z) >= threshold * 1.4 else "MEDIUM",
                        "reason": f"Z-score {round(z, 2)} vs mean {round(mean_v, 2)}",
                    })

    items.sort(key=lambda x: abs(x["score"]), reverse=True)
    return {
        "method": mt,
        "column": series["column"],
        "available_columns": series["available_columns"],
        "sample_size": n,
        "anomaly_count": len(items),
        "anomaly_rate_pct": round((len(items) / n) * 100.0, 2) if n else 0.0,
        "items": items[:50],
    }
