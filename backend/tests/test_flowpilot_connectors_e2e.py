"""End-to-end tests for Enterprise Connectors (/api/v1/connectors/*)."""


def test_connectors_catalogue_lifecycle_ssrf_webhooks_and_isolation(client, make_owner):
    owner = make_owner("conn_admin@aqivo.shop", "Conn Admin", "Conn Ops Ltd")
    other = make_owner("conn_other@aqivo.shop", "Other Admin", "Other Conn Ltd")

    # 1. Catalogue distinguishes AVAILABLE vs PLANNED
    cat = client.get("/api/v1/connectors/catalogue", headers=owner.h)
    assert cat.status_code == 200
    items = cat.json()["items"]
    assert any(i["provider"] == "GMAIL" and i["availability"] == "AVAILABLE" for i in items)
    assert any(i["provider"] == "SLACK" and i["availability"] == "PLANNED" for i in items)

    # 2. Planned connector cannot be connected
    planned_res = client.post(
        "/api/v1/connectors",
        headers=owner.h,
        json={"name": "Slack Alerts", "provider": "SLACK"},
    )
    assert planned_res.status_code == 400

    # 3. SSRF protection blocks internal endpoints
    ssrf_res = client.post(
        "/api/v1/connectors",
        headers=owner.h,
        json={
            "name": "Internal SSRF",
            "provider": "REST_API",
            "config": {"endpoint": "http://127.0.0.1:8000/internal"},
        },
    )
    assert ssrf_res.status_code == 400

    # 4. Create supported connector with write-only secret
    secret = "ya29.super-secret-oauth-token-1234"
    cr = client.post(
        "/api/v1/connectors",
        headers=owner.h,
        json={
            "name": "Support Gmail",
            "provider": "GMAIL",
            "credentials": {"token": secret},
        },
    )
    assert cr.status_code == 201
    c_data = cr.json()
    cid = c_data["id"]
    assert c_data["has_credentials"] is True
    assert secret not in str(c_data)

    # 5. Test, Connect, Health, Activity
    tst = client.post(f"/api/v1/connectors/{cid}/test", headers=owner.h)
    assert tst.status_code == 200
    assert tst.json()["status"] == "SYNCED"

    conn = client.post(f"/api/v1/connectors/{cid}/connect", headers=owner.h)
    assert conn.status_code == 200
    assert conn.json()["status"] == "CONNECTED"

    hlth = client.get(f"/api/v1/connectors/{cid}/health", headers=owner.h)
    assert hlth.status_code == 200
    assert hlth.json()["status"] == "CONNECTED"

    act = client.get(f"/api/v1/connectors/{cid}/activity", headers=owner.h)
    assert act.status_code == 200
    assert len(act.json()["sync_logs"]) >= 1

    # 6. Webhooks + secret rotation
    wh = client.post(
        f"/api/v1/connectors/{cid}/webhooks",
        headers=owner.h,
        json={"endpoint_url": "https://hooks.example.com/aqivo", "event_types": ["message.received"]},
    )
    assert wh.status_code == 201
    wid = wh.json()["id"]

    wh_rot = client.patch(
        f"/api/v1/connectors/{cid}/webhooks/{wid}",
        headers=owner.h,
        json={"rotate_secret": True, "enabled": False},
    )
    assert wh_rot.status_code == 200
    assert wh_rot.json()["enabled"] is False

    # 7. Reauthorize & Disconnect
    reauth = client.post(
        f"/api/v1/connectors/{cid}/reauthorize",
        headers=owner.h,
        json={"credentials": {"token": "ya29.rotated-token-5678"}},
    )
    assert reauth.status_code == 200

    disc = client.post(f"/api/v1/connectors/{cid}/disconnect", headers=owner.h)
    assert disc.status_code == 200
    assert disc.json()["status"] == "DISCONNECTED"

    # 8. Cross-tenant isolation -> 403
    assert client.get("/api/v1/connectors", headers={**other.h, "X-Business-Id": owner.id}).status_code == 403
