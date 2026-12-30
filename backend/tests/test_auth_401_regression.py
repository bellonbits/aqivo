"""Regression tests for post-login dashboard 401 fix, refresh lifecycle, 401 vs 403, and tenant isolation."""
from datetime import datetime, timedelta, timezone
import jwt


def test_post_login_dashboard_auth_refresh_and_rbac_regression(client, db, make_owner):
    # 6. Access protected endpoints without authentication -> 401
    assert client.get("/api/v1/flowpilot/overview").status_code == 401
    assert client.get("/api/v1/analytics-bi/datasets").status_code == 401
    assert client.get("/api/v1/businesses/me").status_code == 401

    # 1. Register & Login via product auth (FlowPilot AI) -> sets access_token AND bz_refresh cookie
    reg = client.post(
        "/api/v1/portfolio/auth/flowpilot-ai/register",
        json={
            "email": "fp_reg@aqivo.shop",
            "password": "StrongPassword!2026",
            "full_name": "FlowPilot Owner",
            "organization_name": "FlowPilot Ops Ltd",
        },
    )
    assert reg.status_code == 201
    tok = reg.json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}

    # 2. Access protected dashboard endpoints immediately with product token -> 200 (never 401)
    assert client.get("/api/v1/businesses/me", headers=h).status_code == 200
    assert client.get("/api/v1/flowpilot/overview", headers=h).status_code == 200
    assert client.get("/api/v1/analytics-bi/datasets", headers=h).status_code == 200
    assert client.get("/api/v1/ingestion/sources", headers=h).status_code == 200

    # 3. Access with expired token -> 401
    from app.core.config import get_settings
    s = get_settings()
    expired_tok = jwt.encode(
        {
            "sub": reg.json()["account"]["id"],
            "typ": "access",
            "tv": 0,
            "aud": "flowpilot-ai",
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        s.secret_key,
        algorithm="HS256",
    )
    assert client.get("/api/v1/flowpilot/overview", headers={"Authorization": f"Bearer {expired_tok}"}).status_code == 401

    # 4. Refresh access token using bz_refresh cookie set at register/login -> 200 + dashboard works
    ref = client.post("/api/v1/auth/refresh")
    assert ref.status_code == 200
    new_tok = ref.json()["access_token"]
    assert client.get("/api/v1/flowpilot/overview", headers={"Authorization": f"Bearer {new_tok}"}).status_code == 200

    # 5. Logout revokes token_version -> old token rejected with 401
    out = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {new_tok}"})
    assert out.status_code == 204
    assert client.get("/api/v1/flowpilot/overview", headers={"Authorization": f"Bearer {new_tok}"}).status_code == 401

    # 7 & 8. Tenant isolation & RBAC 403 (authenticated user without permission)
    owner_a = make_owner("tenant_a@aqivo.shop", "Owner A", "Org A")
    owner_b = make_owner("tenant_b@aqivo.shop", "Owner B", "Org B")
    # Cross-tenant business selector -> 403
    assert client.get("/api/v1/businesses/me", headers={**owner_a.h, "X-Business-Id": owner_b.id}).status_code == 403
