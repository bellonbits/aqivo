"""Tests for Aqivo Automate Consolidated Overview API (/api/v1/automate/overview)."""


def test_automate_overview_kpis_sections_and_tenant_isolation(client, make_owner):
    owner = make_owner("auto_ov@aqivo.shop", "Auto Owner", "Auto Ops Ltd")
    other = make_owner("auto_other@aqivo.shop", "Other Owner", "Other Auto Ltd")

    # 1. Empty state returns clean 200 with zeroed KPIs
    res0 = client.get("/api/v1/automate/overview?days=30", headers=owner.h)
    assert res0.status_code == 200
    b0 = res0.json()
    assert b0["kpis"]["total_executions"] == 0
    assert b0["execution_outcomes"]["definition"] == "current_states"

    # 2. Create & publish a workflow, then execute it
    wf = client.post(
        "/api/v1/flowpilot/workflows",
        headers=owner.h,
        json={
            "name": "Auto Invoice Gate",
            "category": "Invoice Processing",
            "trigger_type": "INVOICE_UPLOADED",
            "lifecycle_status": "ACTIVE",
            "requires_approval": False,
        },
    )
    assert wf.status_code == 201
    wf_id = wf.json()["id"]

    ex = client.post(
        f"/api/v1/flowpilot/workflows/{wf_id}/execute",
        headers=owner.h,
        json={"idempotency_key": "auto-ov-exec-1"},
    )
    assert ex.status_code == 201

    res = client.get("/api/v1/automate/overview?days=7&granularity=hourly&environment=production", headers=owner.h)
    assert res.status_code == 200
    data = res.json()
    assert data["kpis"]["total_executions"] == 1
    assert data["kpis"]["successful_executions"] == 1
    assert data["kpis"]["active_workflows"] == 1
    assert data["kpis"]["automation_success_rate"] == 100.0
    assert data["workflow_activity"]["granularity"] == "hourly"
    assert len(data["workflow_performance"]) == 1
    assert "provider_health" in data["ai_operations"]
    assert "measured_automated_ops" in data["automation_impact"]

    # 3. Tenant isolation -> 403
    assert (
        client.get(
            "/api/v1/automate/overview",
            headers={**owner.h, "X-Business-Id": other.id},
        ).status_code
        == 403
    )
