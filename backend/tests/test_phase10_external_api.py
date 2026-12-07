"""Integration tests for Aqivo Analytics Phase 10: External BI API Key Auth, Scopes, Revocation & Health."""
from __future__ import annotations

import io


def test_phase10_external_api_keys_scopes_revocation_and_health(client, make_owner):
    owner = make_owner("ext_owner@example.com", "Ext Owner", "External BI Corp")

    # Seed revenue via CSV upload
    csv_body = (
        "date,type,amount,currency,category,reference\n"
        "2026-12-03,REVENUE,2500,KES,API Licensing,EXT-1\n"
    ).encode("utf-8")
    assert (
        owner.post(
            "/api/v1/ingestion/upload",
            files={"file": ("ext.csv", io.BytesIO(csv_body), "text/csv")},
            data={"default_record_type": "REVENUE", "mapping_json": "{}"},
        ).status_code
        == 201
    )

    # Create a custom KPI widget
    assert (
        owner.post(
            "/api/v1/enterprise/widgets",
            json={"title": "External Revenue KPI", "metric_key": "TOTAL_REVENUE", "target_value": 5000},
        ).status_code
        == 201
    )

    # Missing API key -> 401
    assert client.get("/api/v1/external/statements").status_code == 401

    # Issue scoped API key (finance:read + reports:read)
    key_res = owner.post(
        "/api/v1/enterprise/api-keys",
        json={"name": "PowerBI Gateway", "scopes": ["finance:read", "reports:read"]},
    )
    assert key_res.status_code == 201, key_res.text
    key_id = key_res.json()["id"]
    raw_key = key_res.json()["raw_key"]
    headers = {"X-Aqivo-Api-Key": raw_key}

    # Authenticated external requests succeed and stay tenant-scoped
    stmts = client.get("/api/v1/external/statements", headers=headers)
    assert stmts.status_code == 200, stmts.text
    assert stmts.json()["business_id"] == owner.id
    assert stmts.json()["profit_and_loss"]["total_revenue"] == 2500.0

    cons = client.get("/api/v1/external/consolidation", headers=headers)
    assert cons.status_code == 200, cons.text
    assert cons.json()["consolidated_revenue"] == 2500.0

    kpis = client.get("/api/v1/external/kpis", headers=headers)
    assert kpis.status_code == 200, kpis.text
    assert kpis.json()["items"][0]["current_value"] == 2500.0

    # Issue a finance-only key -> 403 on /kpis (requires reports:read)
    fin_only = owner.post(
        "/api/v1/enterprise/api-keys",
        json={"name": "Finance Only", "scopes": ["finance:read"]},
    ).json()["raw_key"]
    assert client.get("/api/v1/external/kpis", headers={"X-Aqivo-Api-Key": fin_only}).status_code == 403

    # Revoke key -> 401 immediately
    assert owner.delete(f"/api/v1/enterprise/api-keys/{key_id}").status_code == 204
    assert client.get("/api/v1/external/statements", headers=headers).status_code == 401

    # Enterprise health check
    health = owner.get("/api/v1/enterprise/health")
    assert health.status_code == 200, health.text
    assert health.json()["status"] == "healthy"
    assert health.json()["phases_enabled"] == [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
