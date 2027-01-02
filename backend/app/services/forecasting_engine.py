"""Phase 6 Forecasting & Operational Risk Engine."""
from __future__ import annotations

import math
import uuid
from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, load_only

from app.models.finance_intel import ReceivablePayable
from app.models.ingestion import IngestedRecord
from app.services.commercial_intel import compute_expense_intelligence
from app.services.financial_engine import compute_financial_statements


METHOD_LABELS: dict[str, str] = {
    "linear": "Linear Trend (OLS)",
    "holt_winters": "Holt-Winters Exponential Smoothing",
    "arima": "ARIMA",
    "sarima": "SARIMA (Seasonal ARIMA)",
    "prophet": "Prophet (Trend + Fourier Seasonality)",
    "auto": "Auto-Selected Best Fit",
}


def _solve_linear_system(a: list[list[float]], b: list[float]) -> list[float]:
    """Solve Ax = b using Gaussian elimination with partial pivoting."""
    n = len(b)
    if n == 0:
        return []
    mat = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(mat[r][col]))
        if abs(mat[pivot_row][col]) < 1e-12:
            continue
        mat[col], mat[pivot_row] = mat[pivot_row], mat[col]
        pivot = mat[col][col]
        for j in range(col, n + 1):
            mat[col][j] /= pivot
        for r in range(n):
            if r == col:
                continue
            factor = mat[r][col]
            if factor != 0.0:
                for j in range(col, n + 1):
                    mat[r][j] -= factor * mat[col][j]
    return [mat[i][n] for i in range(n)]


def _fit_ridge(x_rows: list[list[float]], y: list[float], lambdas: list[float]) -> list[float]:
    """Fit weighted ridge regression (X^T X + diag(lambdas)) beta = X^T y."""
    if not x_rows or not y:
        return []
    p = len(x_rows[0])
    xtx = [[0.0] * p for _ in range(p)]
    xty = [0.0] * p
    for row, target in zip(x_rows, y):
        for i in range(p):
            xty[i] += row[i] * target
            ri = row[i]
            if ri == 0.0:
                continue
            for j in range(p):
                xtx[i][j] += ri * row[j]
    for i in range(p):
        xtx[i][i] += lambdas[i]
    return _solve_linear_system(xtx, xty)


def _error_metrics(actual: list[float], fitted: list[float]) -> dict[str, float | None]:
    pairs = [(a, f) for a, f in zip(actual, fitted)]
    if not pairs:
        return {"rmse": None, "mae": None, "mape": None}
    sq_err = sum((a - f) ** 2 for a, f in pairs)
    abs_err = sum(abs(a - f) for a, f in pairs)
    mape_vals = [abs(a - f) / abs(a) for a, f in pairs if abs(a) > 1e-6]
    return {
        "rmse": round(math.sqrt(sq_err / len(pairs)), 2),
        "mae": round(abs_err / len(pairs), 2),
        "mape": round((sum(mape_vals) / len(mape_vals)) * 100.0, 2) if mape_vals else None,
    }


def _linear_forecast_with_meta(values: list[float], steps: int) -> tuple[list[float], list[float], dict[str, Any]]:
    n = len(values)
    if n == 0:
        return [0.0] * steps, [0.0] * steps, {"model": "Linear(OLS)", "slope": 0.0, "intercept": 0.0}
    if n == 1:
        val = round(values[0], 2)
        return [val] * steps, [round(val * 0.12, 2)] * steps, {"model": "Constant(n=1)", "slope": 0.0, "intercept": val}
    x_mean = (n - 1) / 2.0
    y_mean = sum(values) / n
    num = sum((i - x_mean) * (y - y_mean) for i, y in enumerate(values))
    den = sum((i - x_mean) ** 2 for i in range(n))
    slope = num / den if den > 0 else 0.0
    intercept = y_mean - slope * x_mean
    fitted = [intercept + slope * i for i in range(n)]
    res_std = math.sqrt(sum((y - f) ** 2 for y, f in zip(values, fitted)) / max(1, n - 2))
    preds = [round(max(0.0, intercept + slope * (n + s)), 2) for s in range(steps)]
    bands = [
        round(
            max(
                preds[s] * 0.05,
                1.96 * res_std * math.sqrt(1.0 + 1.0 / n + ((n + s - x_mean) ** 2 / den if den > 0 else 0.0)),
            )
            if res_std > 0
            else preds[s] * 0.12,
            2,
        )
        for s in range(steps)
    ]
    return preds, bands, {
        "model": "Linear(OLS)",
        "slope": round(slope, 4),
        "intercept": round(intercept, 2),
        "metrics": _error_metrics(values, fitted),
    }


def _linear_forecast(values: list[float], steps: int) -> list[float]:
    preds, _, _ = _linear_forecast_with_meta(values, steps)
    return preds


def _holt_winters_forecast(values: list[float], steps: int) -> tuple[list[float], list[float], dict[str, Any]]:
    n = len(values)
    if n < 3:
        preds, bands, meta = _linear_forecast_with_meta(values, steps)
        meta["fallback_from"] = "holt_winters"
        meta["note"] = "Fewer than 3 monthly periods; fell back to linear trend."
        return preds, bands, meta

    m = 12
    use_seasonal = n >= 2 * m

    if use_seasonal:
        best_sse = float("inf")
        best_params = (0.3, 0.1, 0.2)
        best_state: tuple[float, float, list[float], list[float]] | None = None

        init_level = sum(values[:m]) / m
        init_trend = ((sum(values[m : 2 * m]) / m) - init_level) / m
        init_season = [values[i] - init_level for i in range(m)]

        for alpha in (0.1, 0.3, 0.5, 0.7):
            for beta in (0.05, 0.15, 0.3):
                for gamma in (0.1, 0.3, 0.5):
                    level = init_level
                    trend = init_trend
                    season = init_season[:]
                    fitted = []
                    sse = 0.0
                    for t in range(n):
                        s_idx = t % m
                        y_hat = level + trend + season[s_idx]
                        fitted.append(y_hat)
                        err = values[t] - y_hat
                        sse += err * err
                        last_level = level
                        level = alpha * (values[t] - season[s_idx]) + (1.0 - alpha) * (level + trend)
                        trend = beta * (level - last_level) + (1.0 - beta) * trend
                        season[s_idx] = gamma * (values[t] - level) + (1.0 - gamma) * season[s_idx]
                    if sse < best_sse:
                        best_sse = sse
                        best_params = (alpha, beta, gamma)
                        best_state = (level, trend, season, fitted)

        assert best_state is not None
        level, trend, season, fitted = best_state
        preds = [round(max(0.0, level + (h + 1) * trend + season[(n + h) % m]), 2) for h in range(steps)]
        res_std = math.sqrt(best_sse / max(1, n - 3))
        bands = [round(max(preds[h] * 0.05, 1.96 * res_std * math.sqrt(h + 1)) if res_std > 0 else preds[h] * 0.12, 2) for h in range(steps)]
        return preds, bands, {
            "model": "HoltWinters(additive, m=12)",
            "seasonal_period": m,
            "alpha": best_params[0],
            "beta": best_params[1],
            "gamma": best_params[2],
            "metrics": _error_metrics(values, fitted),
        }

    # Double exponential smoothing (Holt's linear trend) when < 24 months
    best_sse = float("inf")
    best_params_2 = (0.3, 0.1)
    best_state_2: tuple[float, float, list[float]] | None = None
    for alpha in (0.15, 0.3, 0.5, 0.7):
        for beta in (0.05, 0.15, 0.3):
            level = values[0]
            trend = values[1] - values[0]
            fitted = []
            sse = 0.0
            for t in range(n):
                y_hat = level + trend
                fitted.append(y_hat)
                sse += (values[t] - y_hat) ** 2
                last_level = level
                level = alpha * values[t] + (1.0 - alpha) * (level + trend)
                trend = beta * (level - last_level) + (1.0 - beta) * trend
            if sse < best_sse:
                best_sse = sse
                best_params_2 = (alpha, beta)
                best_state_2 = (level, trend, fitted)

    assert best_state_2 is not None
    level, trend, fitted = best_state_2
    preds = [round(max(0.0, level + (h + 1) * trend), 2) for h in range(steps)]
    res_std = math.sqrt(best_sse / max(1, n - 2))
    bands = [round(max(preds[h] * 0.05, 1.96 * res_std * math.sqrt(h + 1)) if res_std > 0 else preds[h] * 0.12, 2) for h in range(steps)]
    return preds, bands, {
        "model": "HoltDoubleExponential(trend)",
        "alpha": best_params_2[0],
        "beta": best_params_2[1],
        "note": f"Only {n} monthly periods (< 24 needed for 12-month triple seasonality); using Holt's trend smoothing.",
        "metrics": _error_metrics(values, fitted),
    }


def _variance(vals: list[float]) -> float:
    if len(vals) < 2:
        return 0.0
    mean = sum(vals) / len(vals)
    return sum((v - mean) ** 2 for v in vals) / len(vals)


def _arima_forecast(values: list[float], steps: int) -> tuple[list[float], list[float], dict[str, Any]]:
    n = len(values)
    if n < 4:
        preds, bands, meta = _linear_forecast_with_meta(values, steps)
        meta["fallback_from"] = "arima"
        meta["note"] = "Fewer than 4 monthly periods; fell back to linear trend."
        return preds, bands, meta

    diff1 = [values[i] - values[i - 1] for i in range(1, n)]
    d = 1 if (n >= 6 and _variance(diff1) < 0.85 * _variance(values)) else 0
    series = diff1 if d == 1 else values[:]

    m_len = len(series)
    p = min(3, max(1, m_len // 4))
    x_rows = []
    y_targets = []
    for t in range(p, m_len):
        x_rows.append([1.0] + [series[t - lag] for lag in range(1, p + 1)])
        y_targets.append(series[t])

    lambdas = [1e-6] + [0.05] * p
    coeffs = _fit_ridge(x_rows, y_targets, lambdas)
    c = coeffs[0]
    ar_coeffs = coeffs[1:]

    ar_residuals = []
    for row, target in zip(x_rows, y_targets):
        pred = sum(w * x for w, x in zip(coeffs, row))
        ar_residuals.append(target - pred)

    # Fit MA(1) coefficient on AR residuals if enough points
    ma1 = 0.0
    q = 0
    if len(ar_residuals) >= 5:
        num = sum(ar_residuals[i] * ar_residuals[i - 1] for i in range(1, len(ar_residuals)))
        den = sum(ar_residuals[i - 1] ** 2 for i in range(1, len(ar_residuals)))
        if den > 1e-9:
            ma1 = max(-0.85, min(0.85, num / den))
            q = 1

    # Compute in-sample fitted values on original scale
    fitted_orig = values[: (p + d)]
    for idx in range(p, m_len):
        z_hat = c + sum(ar_coeffs[lag - 1] * series[idx - lag] for lag in range(1, p + 1))
        if q == 1 and (idx - p - 1) >= 0:
            z_hat += ma1 * ar_residuals[idx - p - 1]
        if d == 1:
            fitted_orig.append(values[idx] + z_hat)
        else:
            fitted_orig.append(z_hat)

    res_list = [values[i] - fitted_orig[i] for i in range(p + d, n)]
    res_std = math.sqrt(sum(r * r for r in res_list) / max(1, len(res_list)))

    # Forecast iteratively
    buf = series[:]
    last_err = ar_residuals[-1] if ar_residuals else 0.0
    z_preds: list[float] = []
    for h in range(steps):
        z_next = c + sum(ar_coeffs[lag - 1] * buf[-lag] for lag in range(1, p + 1))
        if h == 0 and q == 1:
            z_next += ma1 * last_err
        buf.append(z_next)
        z_preds.append(z_next)

    if d == 1:
        preds = []
        cur = values[-1]
        for z_val in z_preds:
            cur = cur + z_val
            preds.append(round(max(0.0, cur), 2))
    else:
        preds = [round(max(0.0, z_val), 2) for z_val in z_preds]

    bands = [round(max(preds[h] * 0.05, 1.96 * res_std * math.sqrt(h + 1)) if res_std > 0 else preds[h] * 0.12, 2) for h in range(steps)]
    return preds, bands, {
        "model": f"ARIMA({p},{d},{q})",
        "order": [p, d, q],
        "ar_coeffs": [round(x, 4) for x in ar_coeffs],
        "ma_coeff": round(ma1, 4) if q == 1 else 0.0,
        "metrics": _error_metrics(values, fitted_orig),
    }


def _sarima_forecast(values: list[float], steps: int) -> tuple[list[float], list[float], dict[str, Any]]:
    n = len(values)
    m = 12
    if n < m + 2:
        preds, bands, meta = _arima_forecast(values, steps)
        meta["fallback_from"] = "sarima"
        meta["note"] = f"Only {n} monthly periods (< {m + 2} needed for 12-month SARIMA); fell back to {meta['model']}."
        return preds, bands, meta

    use_seasonal_diff = n >= 2 * m
    D = 1 if use_seasonal_diff else 0
    s_series = [values[t] - values[t - m] for t in range(m, n)] if D == 1 else values[:]

    d = 1 if (len(s_series) >= 6 and _variance([s_series[i] - s_series[i - 1] for i in range(1, len(s_series))]) < 0.85 * _variance(s_series)) else 0
    work = [s_series[i] - s_series[i - 1] for i in range(1, len(s_series))] if d == 1 else s_series[:]

    p = min(2, max(1, len(work) // 6))
    start_idx = max(p, m if D == 0 else 1)
    if len(work) <= start_idx + 2:
        preds, bands, meta = _arima_forecast(values, steps)
        meta["fallback_from"] = "sarima"
        meta["note"] = "Insufficient observations after seasonal differencing; fell back to non-seasonal ARIMA."
        return preds, bands, meta

    x_rows = []
    y_targets = []
    for t in range(start_idx, len(work)):
        row = [1.0] + [work[t - lag] for lag in range(1, p + 1)]
        if D == 0:
            row.append(work[t - m])
        x_rows.append(row)
        y_targets.append(work[t])

    lambdas = [1e-6] + [0.1] * (len(x_rows[0]) - 1)
    coeffs = _fit_ridge(x_rows, y_targets, lambdas)
    c = coeffs[0]
    ar_coeffs = coeffs[1 : 1 + p]
    sar_coeff = coeffs[1 + p] if D == 0 else 0.0

    residuals = [t - sum(w * x for w, x in zip(coeffs, row)) for row, t in zip(x_rows, y_targets)]
    res_std = math.sqrt(sum(r * r for r in residuals) / max(1, len(residuals)))

    # Iterative forecast on `work` scale
    w_buf = work[:]
    w_preds: list[float] = []
    for _ in range(steps):
        nxt = c + sum(ar_coeffs[lag - 1] * w_buf[-lag] for lag in range(1, p + 1))
        if D == 0:
            nxt += sar_coeff * w_buf[-m]
        w_buf.append(nxt)
        w_preds.append(nxt)

    # Invert regular differencing
    if d == 1:
        s_buf = s_series[:]
        s_preds: list[float] = []
        for w_val in w_preds:
            nxt_s = s_buf[-1] + w_val
            s_buf.append(nxt_s)
            s_preds.append(nxt_s)
    else:
        s_preds = w_preds

    # Invert seasonal differencing
    if D == 1:
        y_buf = values[:]
        preds = []
        for s_val in s_preds:
            nxt_y = y_buf[-m] + s_val
            y_buf.append(nxt_y)
            preds.append(round(max(0.0, nxt_y), 2))
    else:
        preds = [round(max(0.0, v), 2) for v in s_preds]

    # Simple one-step fitted metrics on targets
    fitted_targets = [sum(w * x for w, x in zip(coeffs, row)) for row in x_rows]
    bands = [round(max(preds[h] * 0.05, 1.96 * res_std * math.sqrt(h + 1)) if res_std > 0 else preds[h] * 0.12, 2) for h in range(steps)]
    P_order = 1 if D == 0 else 0
    return preds, bands, {
        "model": f"SARIMA({p},{d},0)({P_order},{D},0)[{m}]",
        "order": [p, d, 0],
        "seasonal_order": [P_order, D, 0, m],
        "metrics": _error_metrics(y_targets, fitted_targets),
    }


def _prophet_forecast(values: list[float], steps: int) -> tuple[list[float], list[float], dict[str, Any]]:
    """Prophet-style additive piecewise-linear trend + Fourier seasonal decomposition."""
    n = len(values)
    if n < 4:
        preds, bands, meta = _linear_forecast_with_meta(values, steps)
        meta["fallback_from"] = "prophet"
        meta["note"] = "Fewer than 4 monthly periods; fell back to linear trend."
        return preds, bands, meta

    m = 12
    fourier_k = 3 if n >= 18 else (1 if n >= 8 else 0)
    if n >= 12:
        changepoints = [n * 0.25, n * 0.5, n * 0.75]
    elif n >= 6:
        changepoints = [n * 0.5]
    else:
        changepoints = []

    def _features(t: int) -> list[float]:
        row = [1.0, float(t)]
        for cp in changepoints:
            row.append(max(0.0, float(t) - cp))
        for k in range(1, fourier_k + 1):
            angle = 2.0 * math.pi * k * t / m
            row.append(math.cos(angle))
            row.append(math.sin(angle))
        return row

    x_rows = [_features(t) for t in range(n)]
    lambdas = [1e-6, 1e-4] + [2.5] * len(changepoints) + [0.5] * (2 * fourier_k)
    beta = _fit_ridge(x_rows, values, lambdas)

    fitted = [sum(w * x for w, x in zip(beta, row)) for row in x_rows]
    res_std = math.sqrt(sum((y - f) ** 2 for y, f in zip(values, fitted)) / max(1, n - min(len(beta), n - 1)))

    preds = []
    bands = []
    for h in range(steps):
        t = n + h
        row = _features(t)
        y_hat = max(0.0, sum(w * x for w, x in zip(beta, row)))
        preds.append(round(y_hat, 2))
        band = 1.96 * res_std * math.sqrt(1.0 + 0.1 * (h + 1)) if res_std > 0 else y_hat * 0.12
        bands.append(round(max(y_hat * 0.05, band), 2))

    return preds, bands, {
        "model": f"Prophet(changepoints={len(changepoints)}, fourier_k={fourier_k})",
        "changepoints": len(changepoints),
        "fourier_order": fourier_k,
        "seasonal_period": m if fourier_k > 0 else None,
        "metrics": _error_metrics(values, fitted),
    }


def _forecast_series(values: list[float], steps: int, method: str) -> tuple[list[float], list[float], dict[str, Any]]:
    dispatch = {
        "linear": _linear_forecast_with_meta,
        "holt_winters": _holt_winters_forecast,
        "arima": _arima_forecast,
        "sarima": _sarima_forecast,
        "prophet": _prophet_forecast,
    }
    if method == "auto":
        candidates: list[tuple[float, str, list[float], list[float], dict[str, Any]]] = []
        for cand_name, fn in dispatch.items():
            preds, bands, meta = fn(values, steps)
            rmse = (meta.get("metrics") or {}).get("rmse")
            score = float(rmse) if rmse is not None else float("inf")
            candidates.append((score, cand_name, preds, bands, meta))
        candidates.sort(key=lambda item: item[0])
        _, best_name, best_preds, best_bands, best_meta = candidates[0]
        best_meta = dict(best_meta)
        best_meta["selected_method"] = best_name
        best_meta["candidates"] = [
            {"method": name, "rmse": None if math.isinf(sc) else sc}
            for sc, name, _, _, _ in candidates
        ]
        return best_preds, best_bands, best_meta

    fn = dispatch.get(method, _linear_forecast_with_meta)
    return fn(values, steps)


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
    method: str = "linear",
) -> dict[str, Any]:
    records = list(
        db.scalars(
            select(IngestedRecord)
            .options(load_only(IngestedRecord.occurred_at, IngestedRecord.record_type, IngestedRecord.amount))
            .where(
                IngestedRecord.business_id == business_id,
                IngestedRecord.validation_status == "VALID",
            )
            .order_by(IngestedRecord.occurred_at)
            .limit(5000)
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

    normalized_method = method.lower() if method else "linear"
    base_rev_proj, rev_bands, rev_meta = _forecast_series(rev_series, horizon_months, normalized_method)
    exp_method = rev_meta.get("selected_method", normalized_method) if normalized_method == "auto" else normalized_method
    base_exp_proj, _, _ = _forecast_series(exp_series, horizon_months, exp_method)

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
        band = round(rev_bands[idx] * multiplier, 2) if idx < len(rev_bands) else round(r_proj * 0.12, 2)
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
        "method": normalized_method,
        "method_label": METHOD_LABELS.get(normalized_method, normalized_method),
        "model_info": rev_meta,
        "horizon_months": horizon_months,
        "history": history,
        "forecast": forecast_rows,
        "projected_total_revenue": round(sum(x["revenue"] for x in forecast_rows), 2),
        "projected_total_expense": round(sum(x["expense"] for x in forecast_rows), 2),
        "projected_net_cash_flow": round(sum(x["net_cash_flow"] for x in forecast_rows), 2),
    }


def compute_risk_alerts(
    db: Session,
    business_id: uuid.UUID,
    *,
    stmts: dict[str, Any] | None = None,
    exp: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    stmts = stmts or compute_financial_statements(db, business_id)
    exp = exp or compute_expense_intelligence(db, business_id, days=180)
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
