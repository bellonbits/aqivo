"""End-to-end tests for Enterprise Data Sources (/api/v1/data-sources/*)."""


def test_data_sources_lifecycle_lineage_dependency_guard_and_isolation(client, make_owner):
    owner = make_owner("ds_admin@aqivo.shop", "DS Admin", "DS Ops Ltd")
    other = make_owner("ds_other@aqivo.shop", "Other Admin", "Other DS Ltd")

    # 1. SSRF protection blocks localhost URLs
    ssrf = client.post(
        "/api/v1/data-sources",
        headers=owner.h,
        json={"name": "Bad Local", "connector_type": "REST_API", "config": {"endpoint": "http://127.0.0.1:9000"}},
    )
    assert ssrf.status_code == 400

    # 2. Register a valid data source
    cr = client.post(
        "/api/v1/data-sources",
        headers=owner.h,
        json={
            "name": "Shopify Orders Feed",
            "connector_type": "SHOPIFY",
            "source_category": "Business Applications",
            "sync_strategy": "MANUAL",
            "expected_freshness_hours": 12,
        },
    )
    assert cr.status_code == 201
    ds_id = cr.json()["id"]

    # 3. Inventory & Summary
    lst = client.get("/api/v1/data-sources", headers=owner.h)
    assert lst.status_code == 200
    assert lst.json()["summary"]["total_sources"] == 1

    # 4. Detail, Schema, Preview, Sync, Pause, Resume, Records, Quality, Lineage, History, Activity
    assert client.get(f"/api/v1/data-sources/{ds_id}", headers=owner.h).status_code == 200
    assert client.get(f"/api/v1/data-sources/{ds_id}/schema", headers=owner.h).status_code == 200
    assert client.post(f"/api/v1/data-sources/{ds_id}/preview", headers=owner.h).status_code == 200

    sync_res = client.post(f"/api/v1/data-sources/{ds_id}/sync", headers=owner.h)
    assert sync_res.status_code == 200
    assert sync_res.json()["status"] == "COMPLETED"

    assert client.post(f"/api/v1/data-sources/{ds_id}/pause", headers=owner.h).json()["status"] == "PAUSED"
    assert client.post(f"/api/v1/data-sources/{ds_id}/resume", headers=owner.h).json()["status"] == "ACTIVE"
    assert client.get(f"/api/v1/data-sources/{ds_id}/records", headers=owner.h).status_code == 200
    assert client.get(f"/api/v1/data-sources/{ds_id}/quality", headers=owner.h).status_code == 200
    assert client.get(f"/api/v1/data-sources/{ds_id}/lineage", headers=owner.h).status_code == 200
    assert len(client.get(f"/api/v1/data-sources/{ds_id}/sync-history", headers=owner.h).json()["items"]) >= 1
    assert client.get(f"/api/v1/data-sources/{ds_id}/activity", headers=owner.h).status_code == 200
    assert len(client.get("/api/v1/data-sources/jobs/all", headers=owner.h).json()["items"]) >= 1

    # 5. Active workflow dependency blocks accidental delete without force=true
    wf = client.post(
        "/api/v1/flowpilot/workflows",
        headers=owner.h,
        json={"name": "Order Sync Consumer", "category": "E-commerce", "trigger_type": "INVOICE_UPLOADED", "lifecycle_status": "ACTIVE"},
    )
    assert wf.status_code == 201
    assert client.delete(f"/api/v1/data-sources/{ds_id}", headers=owner.h).status_code == 409
    assert client.delete(f"/api/v1/data-sources/{ds_id}?force=true", headers=owner.h).status_code == 200

    # 6. Cross-tenant isolation -> 403
    assert client.get("/api/v1/data-sources", headers={**other.h, "X-Business-Id": owner.id}).status_code == 403
