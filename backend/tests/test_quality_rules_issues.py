"""Tests for /api/v1/ingestion/quality/rules and /api/v1/ingestion/quality/issues."""
import io


def test_quality_rules_evaluate_and_issue_workflow(owner):
    csv_body = (
        "order_id,order_date,region,gross_sales_kes\n"
        "O-1,2026-10-01,Nairobi,1000\n"
        "O-2,2026-10-05,Nakuru,-50\n"
        "O-3,2026-10-10,Kisumu,2500\n"
    ).encode("utf-8")

    up = owner.post(
        "/api/v1/ingestion/upload",
        files={"file": ("dq_test.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "SALE", "mapping_json": "{}"},
    )
    assert up.status_code == 201, up.text

    # 1. Create a NUMERIC_RANGE rule (>= 0) on gross_sales_kes
    r_res = owner.post(
        "/api/v1/ingestion/quality/rules",
        json={
            "name": "Non-negative Gross Sales",
            "column_name": "gross_sales_kes",
            "rule_type": "NUMERIC_RANGE",
            "params": {"min": 0},
            "severity": "HIGH",
        },
    )
    assert r_res.status_code == 201, r_res.text
    rule_id = r_res.json()["id"]

    # 2. List rules
    rules = owner.get("/api/v1/ingestion/quality/rules").json()["items"]
    assert any(r["id"] == rule_id for r in rules)

    # 3. Evaluate rule -> should catch the -50 row and open an issue
    ev = owner.post(f"/api/v1/ingestion/quality/rules/{rule_id}/evaluate", json={})
    assert ev.status_code == 200, ev.text
    ev_data = ev.json()
    assert ev_data["evaluated_rows"] == 3
    assert ev_data["violation_count"] == 1
    assert ev_data["issue"] is not None
    issue_id = ev_data["issue"]["id"]

    # 4. List issues & assign/resolve
    issues = owner.get("/api/v1/ingestion/quality/issues").json()["items"]
    assert any(i["id"] == issue_id for i in issues)

    upd = owner.patch(
        f"/api/v1/ingestion/quality/issues/{issue_id}",
        json={"status": "RESOLVED", "assignee_email": "steward@aqivo.shop", "resolution_note": "Verified credit note"},
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "RESOLVED"
    assert upd.json()["assignee_email"] == "steward@aqivo.shop"

    # 5. Cleanup
    assert owner.delete(f"/api/v1/ingestion/quality/issues/{issue_id}").status_code == 204
    assert owner.delete(f"/api/v1/ingestion/quality/rules/{rule_id}").status_code == 204
