"""Tests for AI Analyst semantic & financial endpoints on universal datasets."""
import io


def test_ai_analyst_handles_universal_dataset_and_typos(owner):
    csv_body = (
        "order_id,order_date,region,category,gross_sales_kes,recognized_revenue\n"
        "O-1,2026-10-01,Nairobi,Electronics,1000,1000\n"
        "O-2,2026-10-05,Nakuru,Furniture,2500,2500\n"
        "O-3,2026-10-10,Kisumu,Stationery,500,500\n"
    ).encode("utf-8")

    up = owner.post(
        "/api/v1/ingestion/upload",
        files={"file": ("ai_demo.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "SALE", "mapping_json": "{}"},
    )
    assert up.status_code == 201, up.text

    ds = owner.post(
        "/api/v1/analytics-bi/datasets",
        json={"name": "ai_demo", "record_type_filter": "SALES"},
    )
    assert ds.status_code in (200, 201)

    sem = owner.post("/api/v1/analytics-bi/ai/ask-semantic", json={"question": "reveue"})
    assert sem.status_code == 200, sem.text
    s_data = sem.json()
    assert s_data["query_trace"]["records_evaluated"] == 3
    assert sum(r["revenue"] for r in s_data["chart_rows"]) == 4000.0
    assert "SUM(amount) AS total_amount" not in s_data["executed_sql"]

    fin = owner.post("/api/v1/analytics-intel/ai/ask", json={"question": "reveue"})
    assert fin.status_code == 200, fin.text
    assert "3,000.00" in fin.json()["answer"]
