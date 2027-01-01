"""Tests for Advanced Analytics shared extraction (non-zero payload measures) and 5 statistical endpoints."""
import io
import math
import statistics


def test_advanced_analytics_universal_payload_and_all_endpoints(owner):
    # Upload universal sales CSV where `amount` is 0 / absent and values live in `gross_sales_kes`, `gross_profit`, `quantity`
    csv_body = (
        "order_id,order_date,region,category,gross_sales_kes,quantity,gross_profit\n"
        "O-1,2026-10-01,Nairobi,Electronics,1000,2,300\n"
        "O-2,2026-10-05,Nairobi,Electronics,1500,3,450\n"
        "O-3,2026-10-10,Nairobi,Furniture,2000,4,600\n"
        "O-4,2026-10-15,Nakuru,Electronics,800,1,200\n"
        "O-5,2026-10-20,Nakuru,Furniture,1200,2,350\n"
        "O-6,2026-11-01,Kisumu,Electronics,15000,30,4500\n"
        "O-7,2026-11-05,Eldoret,Furniture,600,1,150\n"
        "O-8,2026-11-10,Eldoret,Furniture,900,2,250\n"
    ).encode("utf-8")

    up = owner.post(
        "/api/v1/ingestion/upload",
        files={"file": ("adv_demo.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "SALE", "mapping_json": "{}"},
    )
    assert up.status_code == 201, up.text

    vals = [1000.0, 1500.0, 2000.0, 800.0, 1200.0, 15000.0, 600.0, 900.0]
    exp_mean = round(statistics.fmean(vals), 2)
    exp_std = round(statistics.stdev(vals), 2)

    # 1. Summary must NOT return 0 when values are in normalized_payload
    s_res = owner.get("/api/v1/analytics-bi/advanced/summary")
    assert s_res.status_code == 200
    st = s_res.json()["statistics"]
    assert st["column"] == "gross_sales_kes"
    assert st["sample_size"] == 8
    assert st["mean"] == exp_mean
    assert st["std_dev"] == exp_std
    assert st["min"] == 600.0
    assert st["max"] == 15000.0
    assert len(s_res.json()["anomalies"]) >= 1

    # Selecting another column (quantity) updates stats
    q_res = owner.get("/api/v1/analytics-bi/advanced/summary", params={"column": "quantity"})
    assert q_res.status_code == 200
    assert q_res.json()["statistics"]["column"] == "quantity"
    assert q_res.json()["statistics"]["max"] == 30.0

    # 2. Analyze
    an = owner.post("/api/v1/analytics-bi/advanced/analyze", json={"column": "gross_sales_kes"})
    assert an.status_code == 200
    assert an.json()["descriptive"]["mean"] == exp_mean

    # 3. Distributions (KDE, skewness, kurtosis)
    dist = owner.post("/api/v1/analytics-bi/advanced/distributions", json={"column": "gross_sales_kes", "bins": 6})
    assert dist.status_code == 200
    assert len(dist.json()["kde"]) == 32
    assert dist.json()["skewness"] > 0

    # 4. Correlation (Pearson, Spearman, Kendall)
    for m in ("pearson", "spearman", "kendall"):
        corr = owner.post("/api/v1/analytics-bi/advanced/correlation", json={"method": m})
        assert corr.status_code == 200
        assert len(corr.json()["pairs"]) >= 1

    # 5. Regression (OLS, Polynomial, Ridge, Lasso, Logistic)
    for mt in ("ols", "polynomial", "ridge", "lasso", "logistic"):
        reg = owner.post(
            "/api/v1/analytics-bi/advanced/regression",
            json={"target_column": "gross_sales_kes", "feature_columns": ["quantity", "gross_profit"], "model_type": mt},
        )
        assert reg.status_code == 200, f"{mt}: {reg.text}"
        assert reg.json()["sample_size"] == 8

    # 6. Hypothesis tests
    for tt in ("anova", "welch_t", "chi_square", "mann_whitney", "wilcoxon", "kruskal_wallis"):
        hyp = owner.post(
            "/api/v1/analytics-bi/advanced/hypothesis-test",
            json={"test_type": tt, "value_column": "gross_sales_kes", "group_column": "category", "second_group_column": "region"},
        )
        assert hyp.status_code == 200, f"{tt}: {hyp.text}"
        assert "p_value" in hyp.json()

    # 7. Anomalies (zscore, mad, lof, isolation, seasonal)
    for am in ("zscore", "mad", "lof", "isolation", "seasonal"):
        anom = owner.post(
            "/api/v1/analytics-bi/advanced/anomalies",
            json={"column": "gross_sales_kes", "method": am},
        )
        assert anom.status_code == 200, f"{am}: {anom.text}"
        assert anom.json()["sample_size"] == 8
