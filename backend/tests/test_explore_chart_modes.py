"""Tests for BI Explore Phase 2 & 3 query modes (histogram, boxplot, scatter, pivot, median)."""
import io


def test_explore_histogram_boxplot_scatter_and_pivot(owner):
    csv_body = (
        "order_id,order_date,region,category,gross_sales_kes,quantity,gross_profit\n"
        "O-1,2026-10-01,Nairobi,Electronics,1000,2,300\n"
        "O-2,2026-10-05,Nairobi,Electronics,1500,3,450\n"
        "O-3,2026-10-10,Nairobi,Furniture,2000,4,600\n"
        "O-4,2026-10-15,Nakuru,Electronics,800,1,200\n"
        "O-5,2026-10-20,Nakuru,Furniture,1200,2,350\n"
        "O-6,2026-11-01,Kisumu,Electronics,5000,10,1500\n"
        "O-7,2026-11-05,Eldoret,Furniture,600,1,150\n"
    ).encode("utf-8")

    up = owner.post(
        "/api/v1/ingestion/upload",
        files={"file": ("explore_demo.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "SALE", "mapping_json": "{}"},
    )
    assert up.status_code == 201, up.text

    ds_list = owner.get("/api/v1/analytics-bi/datasets").json()["items"]
    if not ds_list:
        created = owner.post("/api/v1/analytics-bi/datasets", json={"name": "explore_demo"})
        assert created.status_code in (200, 201), created.text
        ds_id = created.json()["id"]
    else:
        ds_id = ds_list[0]["id"]

    # 1. Histogram
    hist = owner.post(
        f"/api/v1/analytics-bi/datasets/{ds_id}/query",
        json={
            "dimensions": [],
            "measures": [{"column": "gross_sales_kes", "aggregation": "sum", "alias": "m_0"}],
            "query_mode": "histogram",
            "bins": 5,
        },
    )
    assert hist.status_code == 200, hist.text
    h_data = hist.json()
    assert len(h_data["rows"]) == 5
    assert sum(r["count"] for r in h_data["rows"]) == 7
    assert "WIDTH_BUCKET" in (h_data["generated_sql"]["sql"] or "")

    # 2. Box Plot
    box = owner.post(
        f"/api/v1/analytics-bi/datasets/{ds_id}/query",
        json={
            "dimensions": ["region"],
            "measures": [{"column": "gross_sales_kes", "aggregation": "median", "alias": "m_0"}],
            "query_mode": "boxplot",
        },
    )
    assert box.status_code == 200, box.text
    b_rows = box.json()["rows"]
    assert len(b_rows) == 4
    nairobi = next(r for r in b_rows if r["region"] == "Nairobi")
    assert nairobi["min"] == 1000.0
    assert nairobi["median"] == 1500.0
    assert nairobi["max"] == 2000.0

    # 3. Scatter / Bubble (row-level & grouped)
    scat = owner.post(
        f"/api/v1/analytics-bi/datasets/{ds_id}/query",
        json={
            "dimensions": [],
            "measures": [
                {"column": "gross_sales_kes", "aggregation": "sum", "alias": "m_0"},
                {"column": "gross_profit", "aggregation": "sum", "alias": "m_1"},
                {"column": "quantity", "aggregation": "sum", "alias": "m_2"},
            ],
            "query_mode": "scatter",
            "group_level": "row",
            "limit": 300,
        },
    )
    assert scat.status_code == 200, scat.text
    assert len(scat.json()["rows"]) == 7

    # 4. Pivot Table (avg subtotals computed from underlying rows, NOT sum of cell avgs)
    piv = owner.post(
        f"/api/v1/analytics-bi/datasets/{ds_id}/query",
        json={
            "dimensions": ["region", "category"],
            "measures": [{"column": "gross_sales_kes", "aggregation": "avg", "alias": "m_0"}],
            "query_mode": "pivot",
        },
    )
    assert piv.status_code == 200, piv.text
    p = piv.json()["pivot"]
    assert p is not None
    # Nairobi has 3 rows: 1000, 1500, 2000 -> underlying avg = 1500.0 (NOT (1250 + 2000)/2 = 1625)
    assert p["row_totals"]["Nairobi"]["m_0"] == 1500.0
    assert round(p["grand_total"]["m_0"], 2) == round((1000 + 1500 + 2000 + 800 + 1200 + 5000 + 600) / 7, 2)

    # 5. Dashboard widget persistence & 90D vs ALL totals parity
    dash = owner.post("/api/v1/analytics-bi/dashboards", json={"name": "Kisumu"}).json()
    w = owner.post(
        f"/api/v1/analytics-bi/dashboards/{dash['id']}/widgets",
        json={
            "title": "Gross Sales (KES) (SUM)",
            "chart_type": "KPI",
            "dataset_id": ds_id,
            "dimension": "",
            "measure": "gross_sales_kes",
            "config_json": {
                "id": "w1",
                "datasetId": ds_id,
                "chartType": "KPI",
                "dimension": "",
                "measures": [{"field": "gross_sales_kes", "agg": "sum", "label": "Gross Sales (KES) (SUM)"}],
            },
        },
    )
    assert w.status_code == 201
    detail = owner.get(f"/api/v1/analytics-bi/dashboards/{dash['id']}").json()
    assert detail["widgets"][0]["dataset_id"] == ds_id

    for dr in ("90D", "ALL"):
        q_kpi = owner.post(
            f"/api/v1/analytics-bi/datasets/{ds_id}/query",
            json={
                "dimensions": [],
                "measures": [{"column": "gross_sales_kes", "aggregation": "sum", "alias": "m_0"}],
                "date_range": dr,
            },
        ).json()
        q_cat = owner.post(
            f"/api/v1/analytics-bi/datasets/{ds_id}/query",
            json={
                "dimensions": ["category"],
                "measures": [{"column": "gross_sales_kes", "aggregation": "sum", "alias": "m_0"}],
                "date_range": dr,
            },
        ).json()
        assert q_kpi["rows"][0]["m_0"] == 12100.0
        assert round(sum(r["m_0"] for r in q_cat["rows"]), 2) == 12100.0
