"""Phase 5 Automated Tests: Central Authorization Engine (Default Deny, Tenant/Workspace/Product Isolation & ABAC)."""


async def test_phase5_authorization_engine_and_isolation(client):
    await client.post("/api/v1/auth/register", json={"email": "owner_z@aqivo.shop", "password": "OwnerAuthz!2026", "full_name": "Owner Z"})
    await client.post("/api/v1/auth/register", json={"email": "analyst_z@aqivo.shop", "password": "AnalystAuthz!2026", "full_name": "Analyst Z"})

    tok_o = (await client.post("/api/v1/auth/login", json={"email": "owner_z@aqivo.shop", "password": "OwnerAuthz!2026"})).json()["access_token"]
    tok_a = (await client.post("/api/v1/auth/login", json={"email": "analyst_z@aqivo.shop", "password": "AnalystAuthz!2026"})).json()["access_token"]
    h_o = {"Authorization": f"Bearer {tok_o}"}
    h_a = {"Authorization": f"Bearer {tok_a}"}

    # Owner creates Org 1 + Org 2
    org1 = (await client.post("/api/v1/organizations", headers=h_o, json={"name": "Tenant One"})).json()
    org1_id = org1["organization"]["id"]
    ws1_id = org1["default_workspace"]["id"]
    org2 = (await client.post("/api/v1/organizations", headers=h_o, json={"name": "Tenant Two"})).json()
    org2_id = org2["organization"]["id"]

    # Default deny: Analyst (not a member) is denied
    deny1 = await client.post(
        "/api/v1/authorization/check",
        headers=h_a,
        json={"action": "analytics.view", "organization_id": org1_id},
    )
    assert deny1.status_code == 200
    assert deny1.json()["allowed"] is False

    # Invite Analyst to Org 1 + ws1, assign Viewer role
    inv = await client.post(f"/api/v1/organizations/{org1_id}/invitations", headers=h_o, json={"email": "analyst_z@aqivo.shop", "workspace_id": ws1_id})
    await client.post("/api/v1/invitations/accept", headers=h_a, json={"token": inv.json()["invite_token"]})
    roles = (await client.get(f"/api/v1/roles?organization_id={org1_id}", headers=h_o)).json()["items"]
    viewer = next(r for r in roles if r["name"] == "Viewer")
    me_a = (await client.get("/api/v1/auth/me", headers=h_a)).json()
    await client.post("/api/v1/roles/assign", headers=h_o, json={"organization_id": org1_id, "user_id": me_a["id"], "role_id": viewer["id"]})

    # Product gating: aqivo-analytics not enabled yet -> denied
    prod_deny = await client.post(
        "/api/v1/authorization/check",
        headers=h_a,
        json={"action": "analytics.view", "organization_id": org1_id, "workspace_id": ws1_id, "product_code": "aqivo-analytics"},
    )
    assert prod_deny.json()["allowed"] is False
    assert "not enabled" in prod_deny.json()["reason"]

    # Enable aqivo-analytics -> allowed
    await client.put(f"/api/v1/organizations/{org1_id}/products/aqivo-analytics", headers=h_o, json={"is_enabled": True, "plan_tier": "GROWTH"})
    prod_ok = await client.post(
        "/api/v1/authorization/check",
        headers=h_a,
        json={"action": "analytics.view", "organization_id": org1_id, "workspace_id": ws1_id, "product_code": "aqivo-analytics"},
    )
    assert prod_ok.json()["allowed"] is True

    # Cross-tenant resource access denied
    cross = await client.post(
        "/api/v1/authorization/check",
        headers=h_a,
        json={"action": "analytics.view", "organization_id": org1_id, "resource_organization_id": org2_id},
    )
    assert cross.json()["allowed"] is False
    assert "Tenant isolation" in cross.json()["reason"]

    # ABAC MFA DENY policy
    await client.post(
        "/api/v1/authorization/policies",
        headers=h_o,
        json={"organization_id": org1_id, "name": "Require MFA for Analytics", "effect": "DENY", "action_pattern": "analytics.*", "conditions": {"require_mfa": True}},
    )
    no_mfa = await client.post(
        "/api/v1/authorization/check",
        headers=h_a,
        json={"action": "analytics.view", "organization_id": org1_id, "context": {"mfa_verified": False}},
    )
    assert no_mfa.json()["allowed"] is False
    with_mfa = await client.post(
        "/api/v1/authorization/check",
        headers=h_a,
        json={"action": "analytics.view", "organization_id": org1_id, "context": {"mfa_verified": True}},
    )
    assert with_mfa.json()["allowed"] is True

    # my-permissions returns Viewer permissions
    myp = await client.get(f"/api/v1/authorization/my-permissions?organization_id={org1_id}", headers=h_a)
    assert myp.status_code == 200
    assert "analytics.view" in myp.json()["permissions"]
