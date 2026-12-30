"""Phase 1 Automated Tests: Registration, Argon2, Email Verification, Login, Lockout, Refresh Rotation & Reuse, CSRF, Password Reset/Change, Logout."""


async def test_phase1_full_auth_lifecycle_and_security(client):
    # 1. Health check
    h = await client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    # 2. Register & Email Verification
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "alice@aqivo.shop", "password": "StrongPassword!2026", "full_name": "Alice Security"},
    )
    assert reg.status_code == 201
    assert reg.json()["email_verified"] is False
    vtok = reg.json()["verification_token"]

    ver = await client.post("/api/v1/auth/verify-email", json={"token": vtok})
    assert ver.status_code == 200
    assert ver.json()["email_verified"] is True

    # Duplicate registration rejected
    dup = await client.post(
        "/api/v1/auth/register",
        json={"email": "alice@aqivo.shop", "password": "StrongPassword!2026", "full_name": "Alice"},
    )
    assert dup.status_code == 409

    # 3. Login + Bearer /me
    login = await client.post("/api/v1/auth/login", json={"email": "alice@aqivo.shop", "password": "StrongPassword!2026"})
    assert login.status_code == 200
    data = login.json()
    access = data["access_token"]
    rt1 = data["refresh_token"]
    csrf = data["csrf_token"]

    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access}"})
    assert me.status_code == 200
    assert me.json()["email"] == "alice@aqivo.shop"

    # 4. Refresh rotation & reuse detection
    rot = await client.post("/api/v1/auth/refresh", json={"refresh_token": rt1})
    assert rot.status_code == 200
    rt2 = rot.json()["refresh_token"]
    assert rt2 != rt1

    reused = await client.post("/api/v1/auth/refresh", json={"refresh_token": rt1})
    assert reused.status_code == 401
    assert "Compromised" in reused.json()["detail"]

    # 5. Brute-force lockout after 5 failed logins
    for _ in range(5):
        bad = await client.post("/api/v1/auth/login", json={"email": "alice@aqivo.shop", "password": "WrongPassword!"})
        assert bad.status_code == 401
    locked = await client.post("/api/v1/auth/login", json={"email": "alice@aqivo.shop", "password": "StrongPassword!2026"})
    assert locked.status_code == 429

    # 6. Forgot & Reset Password (clears lockout on next login after window or register second user for password change)
    reg2 = await client.post(
        "/api/v1/auth/register",
        json={"email": "bob@aqivo.shop", "password": "BobPassword!2026", "full_name": "Bob Ops"},
    )
    assert reg2.status_code == 201
    l2 = await client.post("/api/v1/auth/login", json={"email": "bob@aqivo.shop", "password": "BobPassword!2026"})
    tok2 = l2.json()["access_token"]

    chg = await client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {tok2}"},
        json={"current_password": "BobPassword!2026", "new_password": "BobNewPassword!2026"},
    )
    assert chg.status_code == 200

    # Old token invalidated via token_version increment
    stale = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok2}"})
    assert stale.status_code == 401

    # Forgot + Reset password flow
    fp = await client.post("/api/v1/auth/forgot-password", json={"email": "bob@aqivo.shop"})
    assert fp.status_code == 200
    rtok = fp.json()["reset_token"]
    rp = await client.post("/api/v1/auth/reset-password", json={"token": rtok, "new_password": "BobResetPass!2026"})
    assert rp.status_code == 200

    # Login with reset password + CSRF-protected cookie logout
    l3 = await client.post("/api/v1/auth/login", json={"email": "bob@aqivo.shop", "password": "BobResetPass!2026"})
    assert l3.status_code == 200
    csrf3 = l3.json()["csrf_token"]
    out = await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf3})
    assert out.status_code == 204
