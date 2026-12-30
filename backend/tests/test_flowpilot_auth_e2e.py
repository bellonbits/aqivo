"""End-to-end FlowPilot AI authentication, refresh, revocation, and tenant isolation tests."""
from datetime import datetime, timedelta, timezone
import logging
import jwt


def test_flowpilot_ai_10_case_auth_lifecycle(client, db, make_owner, caplog):
    caplog.set_level(logging.INFO, logger="bizora.request")

    # 1. Register and then login via FlowPilot AI product auth
    reg = client.post(
        "/api/v1/portfolio/auth/flowpilot-ai/register",
        json={
            "email": "fp_e2e@aqivo.shop",
            "password": "StrongPassword!2026",
            "full_name": "FlowPilot E2E Owner",
            "organization_name": "FlowPilot E2E Workspace",
        },
    )
    assert reg.status_code == 201

    login = client.post(
        "/api/v1/portfolio/auth/flowpilot-ai/login",
        json={"email": "fp_e2e@aqivo.shop", "password": "StrongPassword!2026"},
    )
    assert login.status_code == 200
    body = login.json()

    # 2. Access token issuance contract
    assert body["token_type"] == "bearer"
    assert isinstance(body["expires_in"], int) and body["expires_in"] > 0
    assert body["product_code"] == "flowpilot-ai"
    assert body["account"]["email"] == "fp_e2e@aqivo.shop"
    access_token = body["access_token"]
    assert access_token
    assert "bz_refresh" in client.cookies

    headers = {"Authorization": f"Bearer {access_token}"}

    # 3. Protected FlowPilot overview endpoint -> 200
    r_overview = client.get("/api/v1/flowpilot/overview?days=30", headers=headers)
    assert r_overview.status_code == 200

    # 4. Protected FlowPilot customer-ops cases endpoint -> 200
    r_cases = client.get("/api/v1/flowpilot/customer-ops/cases", headers=headers)
    assert r_cases.status_code == 200

    # 5. Protected FlowPilot invoice-ops invoices endpoint -> 200
    r_invoices = client.get("/api/v1/flowpilot/invoice-ops/invoices", headers=headers)
    assert r_invoices.status_code == 200

    # 6. Refresh access token using HttpOnly bz_refresh cookie -> 200
    r_refresh = client.post("/api/v1/auth/refresh")
    assert r_refresh.status_code == 200
    refreshed_token = r_refresh.json()["access_token"]
    assert refreshed_token
    assert client.get(
        "/api/v1/flowpilot/overview?days=30",
        headers={"Authorization": f"Bearer {refreshed_token}"},
    ).status_code == 200

    # 7. Expired access token -> 401
    from app.core.config import get_settings
    s = get_settings()
    expired_tok = jwt.encode(
        {
            "sub": body["account"]["id"],
            "typ": "access",
            "tv": 0,
            "aud": "flowpilot-ai",
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        s.secret_key,
        algorithm="HS256",
    )
    assert client.get(
        "/api/v1/flowpilot/overview",
        headers={"Authorization": f"Bearer {expired_tok}"},
    ).status_code == 401

    # 8. Revoked refresh token (stale tv) -> 401
    stale_refresh = jwt.encode(
        {
            "sub": body["account"]["id"],
            "typ": "refresh",
            "tv": 999,
            "exp": int((datetime.now(timezone.utc) + timedelta(days=1)).timestamp()),
        },
        s.secret_key,
        algorithm="HS256",
    )
    client.cookies.set("bz_refresh", stale_refresh)
    assert client.post("/api/v1/auth/refresh").status_code == 401

    # Restore valid login for logout & cross-workspace checks
    login2 = client.post(
        "/api/v1/portfolio/auth/flowpilot-ai/login",
        json={"email": "fp_e2e@aqivo.shop", "password": "StrongPassword!2026"},
    )
    assert login2.status_code == 200
    tok2 = login2.json()["access_token"]
    h2 = {"Authorization": f"Bearer {tok2}"}

    # 9. Logout revokes both access token (ProductSession + token_version) and refresh cookie -> 401
    assert client.post("/api/v1/auth/logout", headers=h2).status_code == 204
    assert client.get("/api/v1/flowpilot/overview", headers=h2).status_code == 401
    assert client.post("/api/v1/auth/refresh").status_code == 401

    # 10. Cross-workspace access prevention -> 403
    login3 = client.post(
        "/api/v1/portfolio/auth/flowpilot-ai/login",
        json={"email": "fp_e2e@aqivo.shop", "password": "StrongPassword!2026"},
    )
    assert login3.status_code == 200
    h3 = {"Authorization": f"Bearer {login3.json()['access_token']}"}
    other = make_owner("other_ws_owner@aqivo.shop", "Other Owner", "Other Workspace")
    cross = client.get(
        "/api/v1/flowpilot/overview",
        headers={**h3, "X-Business-Id": other.id},
    )
    assert cross.status_code == 403, cross.text

    # Verify structured request logs captured resolved user_ids for authenticated 200 requests
    request_records = [rec for rec in caplog.records if rec.name == "bizora.request"]
    assert any(
        getattr(rec, "path", None) == "/api/v1/flowpilot/overview"
        and getattr(rec, "status", None) == 200
        and getattr(rec, "user_id", None) is not None
        for rec in request_records
    )

    # 11. Legacy/unlinked ProductIdentityAccount (User has different id than acct.id) exercises get_auth fallback & ProductSession.revoked
    from app.core.security import create_access_token, hash_password
    from app.models.portfolio import ProductIdentityAccount, ProductSession
    legacy_owner = make_owner("legacy_fp@aqivo.shop", "Legacy FP", "Legacy Org")
    legacy_acct = ProductIdentityAccount(
        product_code="flowpilot-ai",
        email="legacy_fp@aqivo.shop",
        password_hash=hash_password("StrongPassword!2026"),
        full_name="Legacy FP",
        organization_name="Legacy Org",
        role="OWNER",
        email_verified=True,
    )
    db.add(legacy_acct)
    db.flush()
    legacy_sess = ProductSession(
        product_code="flowpilot-ai",
        account_id=legacy_acct.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(legacy_sess)
    db.commit()
    legacy_tok = create_access_token(
        str(legacy_acct.id),
        token_version=legacy_acct.token_version,
        extra={"aud": "flowpilot-ai", "sid": str(legacy_sess.id), "role": legacy_acct.role},
    )
    assert client.get(
        "/api/v1/flowpilot/overview",
        headers={"Authorization": f"Bearer {legacy_tok}"},
    ).status_code == 200
    assert client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {legacy_tok}"},
    ).status_code == 204
    assert client.get(
        "/api/v1/flowpilot/overview",
        headers={"Authorization": f"Bearer {legacy_tok}"},
    ).status_code == 401
