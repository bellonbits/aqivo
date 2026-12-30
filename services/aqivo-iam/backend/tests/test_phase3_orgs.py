"""Phase 3 Automated Tests: Organizations, Workspaces, Products, Invitations, and Cross-Tenant Isolation."""


async def test_phase3_orgs_workspaces_products_and_isolation(client):
    # Register Alice & Bob
    await client.post("/api/v1/auth/register", json={"email": "alice_org@aqivo.shop", "password": "AliceOrgPass!2026", "full_name": "Alice"})
    await client.post("/api/v1/auth/register", json={"email": "bob_org@aqivo.shop", "password": "BobOrgPass!2026", "full_name": "Bob"})

    tok_a = (await client.post("/api/v1/auth/login", json={"email": "alice_org@aqivo.shop", "password": "AliceOrgPass!2026"})).json()["access_token"]
    tok_b = (await client.post("/api/v1/auth/login", json={"email": "bob_org@aqivo.shop", "password": "BobOrgPass!2026"})).json()["access_token"]
    h_a = {"Authorization": f"Bearer {tok_a}"}
    h_b = {"Authorization": f"Bearer {tok_b}"}

    # 1. Alice creates organization (gets Default Workspace + owner membership)
    org_r = await client.post("/api/v1/organizations", headers=h_a, json={"name": "Aqivo East Africa"})
    assert org_r.status_code == 201
    org_id = org_r.json()["organization"]["id"]

    # 2. Create additional workspace
    ws_r = await client.post(f"/api/v1/organizations/{org_id}/workspaces", headers=h_a, json={"name": "Finance Ops"})
    assert ws_r.status_code == 201
    ws_id = ws_r.json()["id"]

    # 3. Enable Aqivo Analytics product for org
    prods = await client.get("/api/v1/products", headers=h_a)
    assert any(p["code"] == "aqivo-analytics" for p in prods.json()["items"])
    en = await client.put(
        f"/api/v1/organizations/{org_id}/products/aqivo-analytics",
        headers=h_a,
        json={"is_enabled": True, "plan_tier": "ENTERPRISE"},
    )
    assert en.status_code == 200
    assert en.json()["is_enabled"] is True

    # 4. Cross-organization isolation: Bob cannot read Alice's org or workspaces
    assert (await client.get(f"/api/v1/organizations/{org_id}", headers=h_b)).status_code == 403
    assert (await client.get(f"/api/v1/organizations/{org_id}/workspaces", headers=h_b)).status_code == 403

    # 5. Alice invites Bob -> Bob accepts -> Bob can now view org & workspaces
    inv = await client.post(
        f"/api/v1/organizations/{org_id}/invitations",
        headers=h_a,
        json={"email": "bob_org@aqivo.shop", "workspace_id": ws_id},
    )
    assert inv.status_code == 201
    inv_tok = inv.json()["invite_token"]

    acc = await client.post("/api/v1/invitations/accept", headers=h_b, json={"token": inv_tok})
    assert acc.status_code == 200
    assert acc.json()["organization_id"] == org_id

    assert (await client.get(f"/api/v1/organizations/{org_id}", headers=h_b)).status_code == 200
    assert len((await client.get(f"/api/v1/organizations/{org_id}/members", headers=h_a)).json()["items"]) == 2
