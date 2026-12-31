"""Tests for FlowPilot Workflows Management, Visual Graph Validation, Dry-Run Test & Execution Lifecycle."""


def test_flowpilot_workflows_lifecycle_validation_and_isolation(client, make_owner):
    owner = make_owner("wf_owner@aqivo.shop", "WF Owner", "WF Ops Ltd")
    other = make_owner("wf_other@aqivo.shop", "Other Owner", "Other WF Ltd")

    # 1. Create Draft workflow without trigger node
    bad_graph = {
        "nodes": [
            {"id": "n1", "x": 50, "y": 50, "data": {"label": "Send Email", "category": "action", "nodeType": "ACT_SEND_EMAIL", "config": {}}},
        ],
        "edges": [],
    }
    created = client.post(
        "/api/v1/flowpilot/workflows",
        headers=owner.h,
        json={
            "name": "Invoice Triage Flow",
            "description": "Extract and approve supplier invoices",
            "category": "Invoice Processing",
            "trigger_type": "INVOICE_UPLOADED",
            "lifecycle_status": "DRAFT",
            "requires_approval": True,
            "graph": bad_graph,
        },
    )
    assert created.status_code == 201
    wf_id = created.json()["id"]
    assert created.json()["lifecycle_status"] == "DRAFT"

    # 2. Validation fails (no trigger node) and publish is blocked (400)
    val1 = client.post(f"/api/v1/flowpilot/workflows/{wf_id}/validate", headers=owner.h)
    assert val1.status_code == 200
    assert val1.json()["valid"] is False
    assert client.post(f"/api/v1/flowpilot/workflows/{wf_id}/publish", headers=owner.h).status_code == 400

    # 3. Update graph with valid Trigger -> Action connection (creates v2)
    good_graph = {
        "nodes": [
            {"id": "t1", "x": 50, "y": 50, "data": {"label": "Invoice Received", "category": "trigger", "nodeType": "INVOICE_UPLOADED", "config": {}}},
            {"id": "a1", "x": 300, "y": 50, "data": {"label": "Request Approval", "category": "action", "nodeType": "ACT_REQUEST_APPROVAL", "config": {}}},
        ],
        "edges": [{"id": "e1", "source": "t1", "target": "a1"}],
    }
    upd = client.patch(
        f"/api/v1/flowpilot/workflows/{wf_id}",
        headers=owner.h,
        json={"graph": good_graph, "change_summary": "Added trigger node"},
    )
    assert upd.status_code == 200
    assert len(upd.json()["versions"]) >= 2

    # 4. Dry-run test + Publish -> ACTIVE
    dry = client.post(f"/api/v1/flowpilot/workflows/{wf_id}/test", headers=owner.h)
    assert dry.status_code == 200
    assert dry.json()["mode"] == "TEST_DRY_RUN"
    assert dry.json()["validation"]["valid"] is True

    pub = client.post(f"/api/v1/flowpilot/workflows/{wf_id}/publish", headers=owner.h)
    assert pub.status_code == 200
    assert pub.json()["lifecycle_status"] == "ACTIVE"
    assert pub.json()["is_active"] is True

    # 5. Execute -> AWAITING_APPROVAL, then cancel
    ex = client.post(
        f"/api/v1/flowpilot/workflows/{wf_id}/execute",
        headers=owner.h,
        json={"idempotency_key": "wf-e2e-run-1"},
    )
    assert ex.status_code == 201
    ex_id = ex.json()["id"]
    assert client.post(f"/api/v1/flowpilot/workflow-executions/{ex_id}/cancel", headers=owner.h).status_code == 200

    # 6. Duplicate, Pause, Resume, List summary, Delete
    dup = client.post(f"/api/v1/flowpilot/workflows/{wf_id}/duplicate", headers=owner.h)
    assert dup.status_code == 201
    assert dup.json()["lifecycle_status"] == "DRAFT"

    assert client.post(f"/api/v1/flowpilot/workflows/{wf_id}/pause", headers=owner.h).json()["is_active"] is False
    assert client.post(f"/api/v1/flowpilot/workflows/{wf_id}/resume", headers=owner.h).json()["is_active"] is True

    lst = client.get("/api/v1/flowpilot/workflows", headers=owner.h)
    assert lst.status_code == 200
    assert lst.json()["summary"]["total_workflows"] >= 2

    assert client.delete(f"/api/v1/flowpilot/workflows/{dup.json()['id']}", headers=owner.h).status_code == 204

    # 7. Tenant isolation -> 403
    assert (
        client.get(
            f"/api/v1/flowpilot/workflows/{wf_id}",
            headers={**owner.h, "X-Business-Id": other.id},
        ).status_code
        == 403
    )
