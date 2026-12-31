"""End-to-end tests for Review Queue (/api/v1/approvals/*) and Runs & Logs (/api/v1/runs/*, /api/v1/logs*)."""


def test_review_queue_and_runs_observability_e2e(client, make_owner):
    owner = make_owner("rq_runs@aqivo.shop", "Ops Lead", "Review Runs Ltd")
    other = make_owner("rq_other@aqivo.shop", "Other Lead", "Other Ops Ltd")

    # 1. Create a customer case that routes to approval
    case_res = client.post(
        "/api/v1/flowpilot/customer-ops/cases",
        headers=owner.h,
        json={
            "customer_name": "Jane Doe",
            "customer_email": "jane@example.com",
            "subject": "Damaged delivery refund request",
            "body": "My order arrived damaged and I request a refund of KES 12000.",
            "source_channel": "EMAIL",
        },
    )
    assert case_res.status_code == 201

    # 2. Review Queue summary & listing
    sum_res = client.get("/api/v1/approvals/summary", headers=owner.h)
    assert sum_res.status_code == 200
    assert sum_res.json()["metrics"]["pending_reviews"] >= 1

    list_res = client.get("/api/v1/approvals?tab=PENDING", headers=owner.h)
    assert list_res.status_code == 200
    items = list_res.json()["items"]
    assert len(items) >= 1
    rev_id = items[0]["id"]

    # 3. Detail, evidence, history, reviewers
    det = client.get(f"/api/v1/approvals/{rev_id}", headers=owner.h)
    assert det.status_code == 200
    assert "business_context" in det.json() and "ai_context" in det.json()

    ev = client.get(f"/api/v1/approvals/{rev_id}/evidence", headers=owner.h)
    assert ev.status_code == 200

    hist = client.get(f"/api/v1/approvals/{rev_id}/history", headers=owner.h)
    assert hist.status_code == 200
    assert len(hist.json()["items"]) >= 1

    revs = client.get("/api/v1/approvals/reviewers", headers=owner.h)
    assert revs.status_code == 200
    reviewer_id = revs.json()["items"][0]["id"]

    # 4. Assign, Request Info, Escalate, Approve & Duplicate Guard
    assert client.post(f"/api/v1/approvals/{rev_id}/assign", headers=owner.h, json={"assigned_to_id": reviewer_id}).status_code == 200
    assert client.post("/api/v1/approvals/bulk-assign", headers=owner.h, json={"review_ids": [rev_id], "assigned_to_id": reviewer_id}).status_code == 200
    assert client.post(f"/api/v1/approvals/{rev_id}/request-information", headers=owner.h, json={"missing_info": "Need delivery photo"}).status_code == 200
    assert client.post(f"/api/v1/approvals/{rev_id}/escalate", headers=owner.h, json={"reason": "POLICY_THRESHOLD"}).status_code == 200
    assert client.post(f"/api/v1/approvals/{rev_id}/approve", headers=owner.h, json={"comments": "Verified and approved"}).status_code == 200
    assert client.post(f"/api/v1/approvals/{rev_id}/approve", headers=owner.h, json={"comments": "Duplicate"}).status_code == 409

    # 5. Workflows + Runs & Logs
    wf = client.post(
        "/api/v1/flowpilot/workflows",
        headers=owner.h,
        json={
            "name": "Run Observability Flow",
            "category": "Invoice Processing",
            "trigger_type": "INVOICE_UPLOADED",
            "lifecycle_status": "ACTIVE",
            "requires_approval": True,
        },
    )
    assert wf.status_code == 201
    wf_id = wf.json()["id"]

    ex = client.post(
        f"/api/v1/flowpilot/workflows/{wf_id}/execute",
        headers=owner.h,
        json={"idempotency_key": "run-obs-1"},
    )
    assert ex.status_code == 201
    run_id = ex.json()["id"]

    runs_sum = client.get("/api/v1/runs/summary", headers=owner.h)
    assert runs_sum.status_code == 200
    assert runs_sum.json()["metrics"]["total_executions"] >= 1

    runs_list = client.get("/api/v1/runs", headers=owner.h)
    assert runs_list.status_code == 200
    assert any(r["id"] == run_id for r in runs_list.json()["items"])

    assert client.get(f"/api/v1/runs/{run_id}", headers=owner.h).status_code == 200
    assert client.get(f"/api/v1/runs/{run_id}/steps", headers=owner.h).status_code == 200
    assert client.get(f"/api/v1/runs/{run_id}/events", headers=owner.h).status_code == 200
    assert client.get(f"/api/v1/runs/{run_id}/logs", headers=owner.h).status_code == 200

    # Cancel -> Retry lifecycle
    assert client.post(f"/api/v1/runs/{run_id}/cancel", headers=owner.h).status_code == 200
    assert client.post(f"/api/v1/runs/{run_id}/retry", headers=owner.h).status_code == 200

    # Logs & Health
    assert client.get("/api/v1/logs", headers=owner.h).status_code == 200
    assert client.get("/api/v1/logs/export", headers=owner.h).status_code == 200
    assert client.get("/api/v1/operations/worker-health", headers=owner.h).status_code == 200
    assert client.get("/api/v1/operations/queue-health", headers=owner.h).status_code == 200

    # 6. Cross-tenant isolation -> 403
    assert client.get("/api/v1/approvals/summary", headers={**other.h, "X-Business-Id": owner.id}).status_code == 403
    assert client.get("/api/v1/runs/summary", headers={**other.h, "X-Business-Id": owner.id}).status_code == 403
