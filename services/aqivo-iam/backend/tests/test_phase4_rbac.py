"""Phase 4 Automated Tests: Permission Registry, Custom Roles, Inheritance, System Role Protection, Privilege Escalation Guards."""


async def test_phase4_rbac_permissions_custom_roles_and_escalation_guards(client):
    await client.post("/api/v1/auth/register", json={"email": "owner_r@aqivo.shop", "password": "OwnerRole!2026", "full_name": "Owner"})
    await client.post("/api/v1/auth/register", json={"email": "member_r@aqivo.shop", "password": "MemberRole!2026", "full_name": "Member"})

    tok_o = (await client.post("/api/v1/auth/login", json={"email": "owner_r@aqivo.shop", "password": "OwnerRole!2026"})).json()["access_token"]
    tok_m = (await client.post("/api/v1/auth/login", json={"email": "member_r@aqivo.shop", "password": "MemberRole!2026"})).json()["access_token"]
    h_o = {"Authorization": f"Bearer {tok_o}"}
    h_m = {"Authorization": f"Bearer {tok_m}"}

    org_r = await client.post("/api/v1/organizations", headers=h_o, json={"name": "RBAC Corp"})
    org_id = org_r.json()["organization"]["id"]

    # 1. Permission registry populated with metadata
    perms = (await client.get("/api/v1/permissions", headers=h_o)).json()["items"]
    keys = {p["key"] for p in perms}
    assert {"users.view", "roles.assign", "analytics.export", "billing.manage", "audit_logs.view"}.issubset(keys)
    assert all("risk_classification" in p and "product_namespace" in p for p in perms)

    # 2. System roles present (Viewer) & platform roles hidden from org scope
    roles = (await client.get(f"/api/v1/roles?organization_id={org_id}", headers=h_o)).json()["items"]
    assert not any(r["scope"] == "PLATFORM" for r in roles)
    viewer = next(r for r in roles if r["name"] == "Viewer")

    # Cannot modify or delete system role
    assert (await client.patch(f"/api/v1/roles/{viewer['id']}", headers=h_o, json={"name": "Hacked"})).status_code == 403
    assert (await client.delete(f"/api/v1/roles/{viewer['id']}", headers=h_o)).status_code == 403

    # 3. Privilege escalation blocked: cannot create PLATFORM role
    esc = await client.post(
        "/api/v1/roles",
        headers=h_o,
        json={"organization_id": org_id, "name": "Fake Super", "scope": "PLATFORM", "permissions": ["users.view"]},
    )
    assert esc.status_code == 403

    # 4. Create custom role inheriting from Viewer + analytics.export
    custom = await client.post(
        "/api/v1/roles",
        headers=h_o,
        json={
            "organization_id": org_id,
            "name": "BI Exporter",
            "scope": "ORGANIZATION",
            "parent_role_id": viewer["id"],
            "permissions": ["analytics.export"],
        },
    )
    assert custom.status_code == 201
    c_id = custom.json()["id"]
    assert "analytics.view" in custom.json()["permissions"]  # inherited from Viewer
    assert "analytics.export" in custom.json()["permissions"]

    # Update permissions via PUT /roles/{id}/permissions
    upd = await client.put(f"/api/v1/roles/{c_id}/permissions", headers=h_o, json={"permissions": ["analytics.export", "billing.view"]})
    assert upd.status_code == 200
    assert "billing.view" in upd.json()["permissions"]

    # Assign role to member
    me_m = (await client.get("/api/v1/auth/me", headers=h_m)).json()
    asgn = await client.post("/api/v1/roles/assign", headers=h_o, json={"organization_id": org_id, "user_id": me_m["id"], "role_id": c_id})
    assert asgn.status_code == 201
