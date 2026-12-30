"""Phase 7 & 8 Automated Tests: MFA & Recovery Codes, OAuth2 Client Flow, API Key Rotation, and Immutable Audit Logs."""


async def test_phase7_8_mfa_oauth_apikeys_and_audit(client):
    await client.post("/api/v1/auth/register", json={"email": "sec_ops@aqivo.shop", "password": "SecOpsPass!2026", "full_name": "Sec Ops"})
    tok = (await client.post("/api/v1/auth/login", json={"email": "sec_ops@aqivo.shop", "password": "SecOpsPass!2026"})).json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}

    org_id = (await client.post("/api/v1/organizations", headers=h, json={"name": "Security Corp"})).json()["organization"]["id"]

    # 1. MFA enrollment + verification + single-use recovery code
    mfa = await client.post("/api/v1/mfa/enroll", headers=h, json={"method_type": "TOTP", "label": "Work Authenticator"})
    assert mfa.status_code == 201
    mid = mfa.json()["id"]
    rc = mfa.json()["recovery_codes"][0]

    assert (await client.post("/api/v1/mfa/verify", headers=h, json={"method_id": mid, "code": "123456"})).json()["is_verified"] is True
    assert (await client.post("/api/v1/mfa/recovery/verify", headers=h, json={"code": rc})).status_code == 200
    assert (await client.post("/api/v1/mfa/recovery/verify", headers=h, json={"code": rc})).status_code == 400  # Single-use

    # 2. OAuth2 Client + Authorization Code + Token Exchange
    oc = await client.post(
        "/api/v1/oauth/clients",
        headers=h,
        json={"organization_id": org_id, "name": "Aqivo Analytics SSO", "redirect_uris": ["https://analytics.aqivo.shop/cb"]},
    )
    assert oc.status_code == 201
    cid, csec = oc.json()["client_id"], oc.json()["client_secret"]

    authz = await client.post("/api/v1/oauth/authorize", headers=h, json={"client_id": cid, "redirect_uri": "https://analytics.aqivo.shop/cb"})
    assert authz.status_code == 200
    code = authz.json()["code"]

    exch = await client.post(
        "/api/v1/oauth/token",
        json={"client_id": cid, "client_secret": csec, "code": code, "redirect_uri": "https://analytics.aqivo.shop/cb"},
    )
    assert exch.status_code == 200
    assert "access_token" in exch.json()

    # 3. API Key create, rotate, revoke
    ak = await client.post("/api/v1/api-keys", headers=h, json={"organization_id": org_id, "name": "CI Key", "scopes": ["analytics.view"]})
    assert ak.status_code == 201
    kid = ak.json()["id"]
    first_key = ak.json()["plaintext_key"]

    rot = await client.post(f"/api/v1/api-keys/{kid}/rotate", headers=h)
    assert rot.status_code == 200
    assert rot.json()["plaintext_key"] != first_key
    assert (await client.delete(f"/api/v1/api-keys/{kid}", headers=h)).status_code == 204

    # 4. Immutable Audit Logs & Security Events
    audits = (await client.get(f"/api/v1/audit-logs?organization_id={org_id}", headers=h)).json()["items"]
    actions = {a["action"] for a in audits}
    assert {"oauth.client.create", "api_key.create", "api_key.rotate", "api_key.revoke"}.issubset(actions)
    assert len((await client.get("/api/v1/security/events", headers=h)).json()["items"]) >= 1
