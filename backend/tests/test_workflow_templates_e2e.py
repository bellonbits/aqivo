"""Tests for FlowPilot Workflow Templates Library, Favorites, Instantiation & Tenant Isolation."""


def test_workflow_templates_catalog_favorites_instantiate_and_isolation(client, make_owner):
    owner = make_owner("tpl_owner@aqivo.shop", "Tpl Owner", "Tpl Ops Ltd")
    other = make_owner("tpl_other@aqivo.shop", "Other Owner", "Other Tpl Ltd")

    # 1. List all built-in templates & categories
    res = client.get("/api/v1/workflow-templates", headers=owner.h)
    assert res.status_code == 200
    items = res.json()["items"]
    assert len(items) >= 13

    cats = client.get("/api/v1/workflow-templates/categories", headers=owner.h)
    assert cats.status_code == 200
    assert len(cats.json()["categories"]) == 10

    feat = client.get("/api/v1/workflow-templates/featured", headers=owner.h)
    assert feat.status_code == 200
    assert len(feat.json()["items"]) >= 1

    # 2. Favorite & Unfavorite
    tpl_id = "customer-complaint-processing"
    assert client.post(f"/api/v1/workflow-templates/{tpl_id}/favorite", headers=owner.h).json()["is_favorite"] is True
    favs = client.get("/api/v1/workflow-templates/favorites", headers=owner.h).json()["items"]
    assert any(t["id"] == tpl_id for t in favs)
    assert client.delete(f"/api/v1/workflow-templates/{tpl_id}/favorite", headers=owner.h).json()["is_favorite"] is False

    # 3. Detail & Integration Readiness
    det = client.get(f"/api/v1/workflow-templates/{tpl_id}", headers=owner.h)
    assert det.status_code == 200
    assert "integration_readiness" in det.json()

    # 4. Instantiate -> creates DRAFT workflow (never auto-published)
    inst = client.post(
        f"/api/v1/workflow-templates/{tpl_id}/instantiate",
        headers=owner.h,
        json={
            "name": "Acme Complaint Flow",
            "description": "Configured from template",
            "category": "Customer Support",
            "business_rules": {"approval_threshold_kes": 30000, "confidence_min": 0.85},
            "requires_approval": True,
        },
    )
    assert inst.status_code == 201
    wf_id = inst.json()["workflow_id"]
    assert inst.json()["lifecycle_status"] == "DRAFT"

    wf_det = client.get(f"/api/v1/flowpilot/workflows/{wf_id}", headers=owner.h)
    assert wf_det.status_code == 200
    assert wf_det.json()["workflow"]["is_active"] is False
    assert wf_det.json()["workflow"]["conditions"]["source_template_id"] == tpl_id

    # 5. Custom org template + tenant isolation
    cust = client.post(
        "/api/v1/workflow-templates",
        headers=owner.h,
        json={"name": "Custom Org Flow", "category": "Custom Automation"},
    )
    assert cust.status_code == 201
    cid = cust.json()["id"]
    assert client.post(f"/api/v1/workflow-templates/{cid}/publish", headers=owner.h).json()["status"] == "PUBLISHED"
    assert client.post(f"/api/v1/workflow-templates/{cid}/archive", headers=owner.h).json()["status"] == "ARCHIVED"

    # Other tenant cannot see or access owner's custom template
    assert client.get(f"/api/v1/workflow-templates/{cid}", headers=other.h).status_code == 404
    assert client.get("/api/v1/workflow-templates", headers={**owner.h, "X-Business-Id": other.id}).status_code == 403
