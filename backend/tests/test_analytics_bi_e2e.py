"""End-to-end integration tests for Aqivo Analytics BI Layer (Section 22 milestone)."""
from __future__ import annotations

import io


def test_aqivo_analytics_bi_end_to_end_milestone(make_owner):
    owner_a = make_owner("bi_a@example.com", "Alice BI", "BI Alpha")
    owner_b = make_owner("bi_b@example.com", "Bob BI", "BI Beta")

    # 1. Upload CSV into Ingestion Engine
    csv_bytes = b"record_type,category,amount,currency,occurred_at\nREVENUE,SaaS,1500.00,USD,2026-12-01\nEXPENSE,Cloud,300.00,USD,2026-12-02\n"
    r_up = owner_a.post(
        "/api/v1/ingestion/upload",
        files={"file": ("ledger.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert r_up.status_code == 201, r_up.text

    # 2. Register & Profile Dataset
    r_ds = owner_a.post(
        "/api/v1/analytics-bi/datasets",
        json={"name": "December Ledger", "description": "Verified ledger"},
    )
    assert r_ds.status_code == 201, r_ds.text
    ds = r_ds.json()
    assert ds["row_count"] >= 2
    assert ds["quality_score"] == 100.0

    # 3. Non-destructive transformation
    r_tr = owner_a.post(
        f"/api/v1/analytics-bi/datasets/{ds['id']}/transform",
        json={"name": "Normalize USD", "steps": [{"op": "filter", "field": "amount_usd", "gt": 0}]},
    )
    assert r_tr.status_code == 201
    assert r_tr.json()["output_schema"]["immutable_raw_preserved"] is True

    # 4. Semantic Metric Registry (unique key + approval)
    r_m1 = owner_a.post(
        "/api/v1/analytics-bi/metrics",
        json={"name": "Gross Revenue", "metric_key": "gross_revenue", "formula": "SUM(amount_usd)", "aggregation": "SUM"},
    )
    assert r_m1.status_code == 201
    m_id = r_m1.json()["id"]

    # Conflicting duplicate metric_key must be rejected
    r_dup = owner_a.post(
        "/api/v1/analytics-bi/metrics",
        json={"name": "Duplicate Revenue", "metric_key": "gross_revenue", "formula": "SUM(amount)", "aggregation": "SUM"},
    )
    assert r_dup.status_code == 409

    assert owner_a.post(f"/api/v1/analytics-bi/metrics/{m_id}/approve").status_code == 200

    # 5. Safe SQL Query Execution (blocks DDL/DML, executes SELECT)
    r_bad_sql = owner_a.post("/api/v1/analytics-bi/queries/execute", json={"sql": "DROP TABLE ingested_records"})
    assert r_bad_sql.status_code == 400

    r_sql = owner_a.post(
        "/api/v1/analytics-bi/queries/execute",
        json={"sql": "SELECT record_type, SUM(amount_usd) AS total_usd FROM tenant_records GROUP BY record_type", "save_name": "Revenue vs Expense"},
    )
    assert r_sql.status_code == 200, r_sql.text
    assert r_sql.json()["row_count"] >= 2

    # 6. Dashboard Builder: create, add widget, reload
    r_dash = owner_a.post("/api/v1/analytics-bi/dashboards", json={"name": "Executive BI"})
    assert r_dash.status_code == 201
    dash_id = r_dash.json()["id"]

    assert owner_a.post(
        f"/api/v1/analytics-bi/dashboards/{dash_id}/widgets",
        json={"title": "Revenue Trend", "chart_type": "BAR", "metric_key": "gross_revenue"},
    ).status_code == 201

    r_reload = owner_a.get(f"/api/v1/analytics-bi/dashboards/{dash_id}")
    assert r_reload.status_code == 200
    assert len(r_reload.json()["widgets"]) == 1

    # 7. Semantic AI Q&A grounded in actual records
    r_ai = owner_a.post("/api/v1/analytics-bi/ai/ask-semantic", json={"question": "What is our gross_revenue?"})
    assert r_ai.status_code == 200
    ai_json = r_ai.json()
    assert "1,500.00" in ai_json["factual_observation"]
    assert ai_json["query_trace"]["deterministic"] is True
    assert "SELECT" in ai_json["executed_sql"]
    assert len(ai_json["chart_rows"]) >= 1
    assert len(ai_json["recommendations"]) >= 1

    # 8. Strict cross-tenant isolation
    assert len(owner_b.get("/api/v1/analytics-bi/datasets").json()["items"]) == 0
    assert len(owner_b.get("/api/v1/analytics-bi/dashboards").json()["items"]) == 0

    # 9. Phase 5 Advanced Analytics & Phase 8 Lineage / DR / Embed Token + Dashboard Lifecycle
    r_adv = owner_a.get("/api/v1/analytics-bi/advanced/summary")
    assert r_adv.status_code == 200
    assert r_adv.json()["statistics"]["sample_size"] >= 1

    r_lin = owner_a.get("/api/v1/analytics-bi/enterprise/lineage-and-dr")
    assert r_lin.status_code == 200
    assert r_lin.json()["lineage_nodes"]["dashboards"] >= 1
    assert r_lin.json()["disaster_recovery"]["tenant_isolation"] == "ENFORCED"

    r_emb = owner_a.post("/api/v1/analytics-bi/enterprise/embed-token", json={"dashboard_id": dash_id, "ttl_minutes": 30})
    assert r_emb.status_code == 200
    assert r_emb.json()["embed_token"].startswith("aqv_emb_")
    assert owner_b.post("/api/v1/analytics-bi/enterprise/embed-token", json={"dashboard_id": dash_id}).status_code == 404

    r_patch = owner_a.patch(f"/api/v1/analytics-bi/dashboards/{dash_id}", json={"name": "Exec BI v2", "is_shared": True})
    assert r_patch.status_code == 200
    assert r_patch.json()["is_shared"] is True

    r_dup = owner_a.post(f"/api/v1/analytics-bi/dashboards/{dash_id}/duplicate")
    assert r_dup.status_code == 201
    dup_id = r_dup.json()["id"]
    assert owner_a.delete(f"/api/v1/analytics-bi/dashboards/{dup_id}").status_code == 204

    # Executive Overview endpoint: real KPIs + tenant isolation
    ov_a = owner_a.get("/api/v1/analytics-bi/executive-overview?days=0")
    assert ov_a.status_code == 200
    ov_a_json = ov_a.json()
    assert ov_a_json["kpis"]["total_revenue"]["current"] == 1500.0
    assert ov_a_json["kpis"]["total_expenses"]["current"] == 300.0
    assert ov_a_json["kpis"]["net_profit"]["current"] == 1200.0
    assert len(ov_a_json["top_categories"]) >= 1
    assert any(item["id"] == "obs-top-segment" for item in ov_a_json["intelligence_feed"])

    ov_b = owner_b.get("/api/v1/analytics-bi/executive-overview?days=0")
    assert ov_b.status_code == 200
    assert ov_b.json()["kpis"]["total_revenue"]["current"] == 0.0

    # Phase 2: Dataset preview, quality metrics & refresh + tenant isolation
    r_prev = owner_a.get(f"/api/v1/analytics-bi/datasets/{ds['id']}/preview?limit=10")
    assert r_prev.status_code == 200, r_prev.text
    prev = r_prev.json()
    assert len(prev["rows"]) >= 2
    assert prev["quality"]["completeness_pct"] == 100.0
    assert prev["quality"]["validity_pct"] == 100.0
    assert owner_b.get(f"/api/v1/analytics-bi/datasets/{ds['id']}/preview").status_code == 404

    r_ref = owner_a.post(f"/api/v1/analytics-bi/datasets/{ds['id']}/refresh")
    assert r_ref.status_code == 200
    assert r_ref.json()["refreshed"] is True
    assert owner_b.post(f"/api/v1/analytics-bi/datasets/{ds['id']}/refresh").status_code == 404

    # Phase 8: Enterprise Readiness (metering, governance, retention) + tenant isolation
    rd_a = owner_a.get("/api/v1/enterprise/readiness")
    assert rd_a.status_code == 200, rd_a.text
    rd_json = rd_a.json()
    assert rd_json["production_ready"] is True
    assert rd_json["metering"]["datasets"] >= 1
    assert rd_json["metering"]["ingested_records"] >= 2
    assert rd_json["governance"]["rbac_enforced"] is True

    rd_b = owner_b.get("/api/v1/enterprise/readiness")
    assert rd_b.status_code == 200
    assert rd_b.json()["metering"]["datasets"] == 0
