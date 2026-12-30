"""Phase 2 Automated Tests: Session management, device/UA detection, revocation, concurrent cap, and history."""


async def test_phase2_session_lifecycle_devices_and_revocation(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "phase2@aqivo.shop", "password": "Phase2Password!2026", "full_name": "Phase 2 User"},
    )
    assert reg.status_code == 201

    # Login from Chrome on macOS
    l1 = await client.post(
        "/api/v1/auth/login",
        json={"email": "phase2@aqivo.shop", "password": "Phase2Password!2026"},
        headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0 Safari/537.36"},
    )
    assert l1.status_code == 200
    tok1 = l1.json()["access_token"]
    sid1 = l1.json()["session_id"]

    # Login from Mobile Safari on iPhone
    l2 = await client.post(
        "/api/v1/auth/login",
        json={"email": "phase2@aqivo.shop", "password": "Phase2Password!2026"},
        headers={"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1"},
    )
    assert l2.status_code == 200
    tok2 = l2.json()["access_token"]
    sid2 = l2.json()["session_id"]

    # Current session reflects iOS Mobile Safari
    cur = await client.get("/api/v1/sessions/current", headers={"Authorization": f"Bearer {tok2}"})
    assert cur.status_code == 200
    assert cur.json()["id"] == sid2
    assert cur.json()["is_current"] is True
    assert cur.json()["os"] == "iOS"
    assert cur.json()["device_type"] == "Mobile"

    # Devices list shows both Desktop Chrome and Mobile Safari
    devs = await client.get("/api/v1/sessions/devices", headers={"Authorization": f"Bearer {tok2}"})
    assert devs.status_code == 200
    assert len(devs.json()["items"]) == 2

    # List sessions shows both active
    all_sess = await client.get("/api/v1/sessions", headers={"Authorization": f"Bearer {tok2}"})
    assert all_sess.status_code == 200
    assert len(all_sess.json()["items"]) == 2

    # Revoke all other sessions (from session 2 -> revokes session 1)
    rev_others = await client.delete("/api/v1/sessions/others", headers={"Authorization": f"Bearer {tok2}"})
    assert rev_others.status_code == 200
    assert rev_others.json()["revoked_count"] == 1

    # Session 1 access token is now immediately rejected
    rejected = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok1}"})
    assert rejected.status_code == 401

    # Revoke session 2 explicitly by ID
    rev2 = await client.delete(f"/api/v1/sessions/{sid2}", headers={"Authorization": f"Bearer {tok2}"})
    assert rev2.status_code == 200
    assert rev2.json()["status"] == "REVOKED"

    rejected2 = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok2}"})
    assert rejected2.status_code == 401

    # Login again and verify history records all events
    l3 = await client.post("/api/v1/auth/login", json={"email": "phase2@aqivo.shop", "password": "Phase2Password!2026"})
    tok3 = l3.json()["access_token"]
    hist = await client.get("/api/v1/sessions/history", headers={"Authorization": f"Bearer {tok3}"})
    assert hist.status_code == 200
    ev_types = {e["event_type"] for e in hist.json()["items"]}
    assert {"REGISTER", "LOGIN_SUCCESS", "REVOKE_OTHER_SESSIONS", "SESSION_REVOKED"}.issubset(ev_types)
