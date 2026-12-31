"""End-to-end tests for Enterprise Team Management (/api/v1/team/*)."""


def test_team_members_owner_guard_invitations_teams_roles_and_isolation(client, make_owner):
    owner = make_owner("team_admin@aqivo.shop", "Team Owner", "Team Ops Ltd")
    other = make_owner("team_other@aqivo.shop", "Other Owner", "Other Team Ltd")

    # 1. Members & Summary
    mem = client.get("/api/v1/team/members", headers=owner.h)
    assert mem.status_code == 200
    assert mem.json()["summary"]["total_members"] == 1
    owner_member_id = mem.json()["items"][0]["id"]

    # 2. Final owner protection (cannot demote, suspend, or remove)
    assert client.patch(f"/api/v1/team/members/{owner_member_id}", headers=owner.h, json={"role": "VIEWER"}).status_code == 400
    assert client.post(f"/api/v1/team/members/{owner_member_id}/suspend", headers=owner.h).status_code == 400
    assert client.delete(f"/api/v1/team/members/{owner_member_id}", headers=owner.h).status_code == 400

    # 3. Invitations lifecycle
    inv = client.post("/api/v1/team/invitations", headers=owner.h, json={"email": "analyst@teamops.com", "role_name": "FINANCE"})
    assert inv.status_code == 201
    inv_id = inv.json()["id"]
    assert client.post(f"/api/v1/team/invitations/{inv_id}/resend", headers=owner.h).status_code == 200
    assert client.delete(f"/api/v1/team/invitations/{inv_id}", headers=owner.h).json()["status"] == "REVOKED"

    # 4. Teams & Assignment
    tm = client.post("/api/v1/team/teams", headers=owner.h, json={"name": "Finance Operations", "description": "AP & Invoices"})
    assert tm.status_code == 201
    team_id = tm.json()["id"]

    assert client.patch(f"/api/v1/team/members/{owner_member_id}", headers=owner.h, json={"team_id": team_id}).status_code == 200
    teams_list = client.get("/api/v1/team/teams", headers=owner.h).json()["items"]
    assert teams_list[0]["member_count"] == 1

    # 5. Roles & Granular Permissions
    assert client.get("/api/v1/team/permissions", headers=owner.h).status_code == 200
    cr_role = client.post(
        "/api/v1/team/roles",
        headers=owner.h,
        json={"name": "AP_AUDITOR", "description": "Read invoices and audit", "permissions": ["invoice_ops:view", "audit_logs:view"]},
    )
    assert cr_role.status_code == 201
    role_id = cr_role.json()["id"]
    assert client.patch(f"/api/v1/team/roles/{role_id}", headers=owner.h, json={"permissions": ["invoice_ops:view", "invoice_ops:approve"]}).status_code == 200

    # 6. Member Detail & Access Activity
    assert client.get(f"/api/v1/team/members/{owner_member_id}", headers=owner.h).status_code == 200
    act = client.get("/api/v1/team/activity", headers=owner.h)
    assert act.status_code == 200
    assert len(act.json()["items"]) >= 3

    # 7. Cross-tenant isolation -> 403
    assert client.get("/api/v1/team/members", headers={**other.h, "X-Business-Id": owner.id}).status_code == 403
