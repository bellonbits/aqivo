"""End-to-end tests for FlowPilot / Aqivo Automate Enterprise Analytics Workspace."""


def test_flowpilot_analytics_workspace_sections_exports_and_isolation(client, make_owner):
    owner = make_owner("fp_ana@aqivo.shop", "Analytics Owner", "Analytics Ops Ltd")
    other = make_owner("fp_ana_other@aqivo.shop", "Other Owner", "Other Ops Ltd")

    # 1. Empty state returns 200 with zeroed KPIs and null time_saved_hours (never fabricated)
    r0 = client.get("/api/v1/flowpilot/analytics/workspace?days=30", headers=owner.h)
    assert r0.status_code == 200
    b0 = r0.json()
    assert b0["overview"]["kpis"]["total_executions"]["value"] == 0
    assert b0["overview"]["kpis"]["time_saved_hours"]["value"] is None
    assert "workflows" in b0
    assert "customer_ops" in b0
    assert "invoice_ops" in b0
    assert "ai_performance" in b0
    assert "cost_efficiency" in b0
    assert "trends_reports" in b0
    assert "metric_definitions" in b0

    # 2. Create & execute a workflow
    wf = client.post(
        "/api/v1/flowpilot/workflows",
        headers=owner.h,
        json={
            "name": "Analytics Refund Gate",
            "category": "Customer Support",
            "trigger_type": "EMAIL_RECEIVED",
            "lifecycle_status": "ACTIVE",
            "requires_approval": False,
        },
    )
    assert wf.status_code == 201
    wf_id = wf.json()["id"]

    ex = client.post(
        f"/api/v1/flowpilot/workflows/{wf_id}/execute",
        headers=owner.h,
        json={"idempotency_key": "fp-ana-exec-1"},
    )
    assert ex.status_code == 201

    # 3. Query workspace with workflow_id and module filters
    r1 = client.get(
        f"/api/v1/flowpilot/analytics/workspace?days=7&workflow_id={wf_id}&environment=production",
        headers=owner.h,
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["overview"]["kpis"]["total_executions"]["value"] == 1
    assert d1["overview"]["kpis"]["successful_executions"]["value"] == 1
    assert d1["overview"]["kpis"]["automation_success_rate_pct"]["value"] == 100.0
    assert len(d1["workflows"]["by_workflow"]) == 1
    assert d1["workflows"]["by_workflow"][0]["workflow_name"] == "Analytics Refund Gate"

    # 4. CSV & JSON exports
    csv_res = client.get("/api/v1/flowpilot/analytics/workspace/export?days=7&format=csv", headers=owner.h)
    assert csv_res.status_code == 200
    assert "section,metric,value" in csv_res.text

    json_res = client.get("/api/v1/flowpilot/analytics/workspace/export?days=7&format=json", headers=owner.h)
    assert json_res.status_code == 200
    assert json_res.json()["overview"]["kpis"]["total_executions"]["value"] == 1

    # 5. Legacy endpoint remains compatible
    leg = client.get("/api/v1/flowpilot/analytics?days=30", headers=owner.h)
    assert leg.status_code == 200
    assert leg.json()["workflow_executions"] == 1

    # 6. Tenant isolation: other tenant sees 0 executions and gets 403 on owner's business header
    r_other = client.get("/api/v1/flowpilot/analytics/workspace?days=30", headers=other.h)
    assert r_other.status_code == 200
    assert r_other.json()["overview"]["kpis"]["total_executions"]["value"] == 0

    r_forbidden = client.get(
        "/api/v1/flowpilot/analytics/workspace?days=30",
        headers={**other.h, "X-Business-Id": owner.id},
    )
    assert r_forbidden.status_code == 403
