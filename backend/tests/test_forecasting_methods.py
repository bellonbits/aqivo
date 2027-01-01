"""Tests for ARIMA, SARIMA, Prophet, Holt-Winters, Linear, and Auto forecasting methods."""
import math

from app.services.forecasting_engine import _forecast_series


def _seasonal_series(n: int = 30) -> list[float]:
    """Generate a synthetic monthly revenue series with trend + 12-month seasonality."""
    return [
        round(10000.0 + 250.0 * t + 2200.0 * math.sin(2.0 * math.pi * t / 12.0), 2)
        for t in range(n)
    ]


def test_all_forecast_methods_on_seasonal_series():
    series = _seasonal_series(30)
    for method in ("linear", "holt_winters", "arima", "sarima", "prophet", "auto"):
        preds, bands, meta = _forecast_series(series, steps=6, method=method)
        assert len(preds) == 6, f"{method} returned wrong horizon length"
        assert len(bands) == 6, f"{method} returned wrong band length"
        assert all(p >= 0.0 for p in preds), f"{method} produced negative forecast"
        assert all(b > 0.0 for b in bands), f"{method} produced non-positive prediction interval"
        assert "model" in meta
        assert meta.get("metrics", {}).get("rmse") is not None
        if method == "auto":
            assert meta.get("selected_method") in {"linear", "holt_winters", "arima", "sarima", "prophet"}
            assert len(meta.get("candidates", [])) == 5


def test_short_series_graceful_fallbacks():
    short = [1200.0, 1500.0, 1400.0, 1750.0, 1900.0]
    for method in ("linear", "holt_winters", "arima", "sarima", "prophet", "auto"):
        preds, bands, meta = _forecast_series(short, steps=4, method=method)
        assert len(preds) == 4
        assert len(bands) == 4
        assert all(p >= 0.0 for p in preds)
        assert "model" in meta


def test_forecast_endpoint_method_parameter(owner):
    for method in ("linear", "arima", "sarima", "prophet", "holt_winters", "auto"):
        res = owner.get(
            "/api/v1/analytics-intel/forecast",
            params={"horizon_months": 6, "scenario": "base", "method": method},
        )
        assert res.status_code == 200, f"{method} failed: {res.text}"
        body = res.json()
        assert body["method"] == method
        assert len(body["forecast"]) == 6
        assert "model_info" in body

    bad = owner.get(
        "/api/v1/analytics-intel/forecast",
        params={"horizon_months": 6, "scenario": "base", "method": "invalid_algo"},
    )
    assert bad.status_code == 422
