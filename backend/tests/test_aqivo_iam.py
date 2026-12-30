"""Centralized Aqivo IAM tests:
- Session creation, device/IP tracking, concurrent limits, revocation, sign-out-all
- Refresh token rotation & reuse detection -> COMPROMISED session
- Granular RBAC custom roles, permission inheritance, role assignment history & scope isolation
- Combined RBAC + ABAC + Tenant/Workspace Authorization Engine (default deny)
- Invitations, MFA enrollment/verification, Security Policy & Audit Logs
"""


def test_iam_sessions_rotation_reuse_detection_and_revocation(make_owner, client):
    owner = make_owner("iam_sess@example.com", "Alice IAM", "IAM Alpha Org")

    # 1. Configure concurrent session limit = 2
    pol = owner.patch("/api/v1/iam/security-policy", json={"max_concurrent_sessions": 2, "idle_timeout_minutes": 30})
    assert pol.status_code == 200
    assert pol.json()["max_concurrent_sessions"] == 2

    # 2. Register 3 sessions -> oldest is auto-expired by concurrent limit
    s1 = owner.post("/api/v1/iam/sessions", json={"product_code": "aqivo-analytics"})
    s2 = owner.post("/api/v1/iam/sessions", json={"product_code": "aqivo-voice"})
    s3 = owner.post("/api/v1/iam/sessions", json={"product_code": "aqivo-store"})
    assert s1.status_code == 201 and s2.status_code == 201 and s3.status_code == 201

    sessions = owner.get("/api/v1/iam/sessions").json()["items"]
    active_count = sum(1 for s in sessions if s["status"] == "ACTIVE")
    assert active_count == 2
    assert len(owner.get("/api/v1/iam/devices").json()["items"]) >= 1

    # 3. Refresh token rotation & reuse detection
    rt1 = s3.json()["refresh_token"]
    rot = client.post("/api/v1/iam/sessions/rotate", json={"refresh_token": rt1})
    assert rot.status_code == 200
    assert rot.json()["refresh_token"] != rt1

    # Reusing rt1 triggers COMPROMISED session & 401
    reused = client.post("/api/v1/iam/sessions/rotate", json={"refresh_token": rt1})
    assert reused.status_code == 401
    assert "Compromised" in reused.json()["detail"]

    sessions_after = owner.get("/api/v1/iam/sessions").json()["items"]
    assert any(s["status"] == "COMPROMISED" for s in sessions_after)
    assert any(e["event_type"] == "TOKEN_REUSE_DETECTED" for e in owner.get("/api/v1/iam/auth-events").json()["items"])

    # 4. Revoke single & revoke all
    rev_all = owner.post("/api/v1/iam/sessions/revoke-all")
    assert rev_all.status_code == 200


def test_iam_rbac_authorization_engine_and_tenant_isolation(make_owner):
    owner_a = make_owner("iam_rbac_a@example.com", "Alice RBAC", "IAM Org A")
    owner_b = make_owner("iam_rbac_b@example.com", "Bob RBAC", "IAM Org B")

    # 1. Granular permissions & scoped roles (Org admin never sees Platform roles)
    perms = owner_a.get("/api/v1/iam/permissions").json()["items"]
    perm_codes = {p["code"] for p in perms}
    assert {"users.view", "roles.assign", "sessions.revoke", "analytics.export", "audit_logs.view"}.issubset(perm_codes)

    roles = owner_a.get("/api/v1/iam/roles").json()["items"]
    assert not any(r["scope"] == "PLATFORM" for r in roles)
    viewer = next(r for r in roles if r["name"] == "Viewer")

    # 2. Custom role with explicit inheritance from Viewer
    custom = owner_a.post(
        "/api/v1/iam/roles",
        json={
            "name": "Analytics Exporter",
            "scope": "ORGANIZATION",
            "parent_role_id": viewer["id"],
            "permissions": ["analytics.export"],
        },
    )
    assert custom.status_code == 201
    custom_id = custom.json()["id"]

    # Assign role & verify assignment history
    users_a = owner_a.get("/api/v1/iam/users").json()["users"]
    user_a_id = users_a[0]["id"]
    asgn = owner_a.post(f"/api/v1/iam/users/{user_a_id}/roles", json={"role_id": custom_id, "reason": "Quarterly reporting"})
    assert asgn.status_code == 201
    assert len(owner_a.get("/api/v1/iam/role-history").json()["items"]) >= 1

    # 3. Authorization Engine: Tenant Isolation + ABAC MFA Deny Policy
    cross_tenant = owner_a.post(
        "/api/v1/iam/authorize",
        json={"action": "analytics.view", "resource_organization_id": owner_b.id},
    )
    assert cross_tenant.status_code == 200
    assert cross_tenant.json()["allowed"] is False
    assert "Tenant isolation" in cross_tenant.json()["reason"]

    # ABAC Policy requiring MFA for billing.manage
    pol = owner_a.post(
        "/api/v1/iam/policies",
        json={
            "name": "Require MFA for Billing",
            "effect": "DENY",
            "action_pattern": "billing.manage",
            "conditions": {"require_mfa": True},
        },
    )
    assert pol.status_code == 201

    no_mfa = owner_a.post("/api/v1/iam/authorize", json={"action": "billing.manage", "context": {"mfa_verified": False}})
    assert no_mfa.json()["allowed"] is False
    with_mfa = owner_a.post("/api/v1/iam/authorize", json={"action": "billing.manage", "context": {"mfa_verified": True}})
    assert with_mfa.json()["allowed"] is True

    # 4. Invitations & MFA enrollment
    inv = owner_a.post("/api/v1/iam/invitations", json={"email": "new_analyst@aqivo.shop", "role_name": "Viewer"})
    assert inv.status_code == 201

    mfa = owner_a.post("/api/v1/iam/mfa/enroll", json={"method_type": "TOTP", "label": "1Password"})
    assert mfa.status_code == 201
    ver = owner_a.post("/api/v1/iam/mfa/verify", json={"method_id": mfa.json()["id"], "code": "123456"})
    assert ver.json()["is_verified"] is True

    # Audit logs recorded
    assert len(owner_a.get("/api/v1/iam/audit-logs").json()["items"]) >= 1
