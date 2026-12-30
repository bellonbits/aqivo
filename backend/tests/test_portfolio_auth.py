"""Tests for Aqivo Product Portfolio Registry, Independent Product Auth & Fault-Isolated Cross-Product Integrations."""
from __future__ import annotations


def test_portfolio_registry_separates_commercial_and_roadmap(client):
    r = client.get("/api/v1/portfolio/registry")
    assert r.status_code == 200
    data = r.json()
    commercial_codes = {p["code"] for p in data["commercial_products"]}
    roadmap_codes = {p["code"] for p in data["future_roadmap"]}
    assert commercial_codes == {"aqivo-store", "unitflow", "aqivo-analytics", "flowpilot-ai", "aqivo-voice"}
    assert roadmap_codes == {"aqivo-ai", "aqivo-cloud", "aqivo-teams"}


def test_independent_product_auth_isolation_and_recovery(client):
    # Register on Unitflow
    r_reg = client.post(
        "/api/v1/portfolio/auth/unitflow/register",
        json={
            "email": "landlord@unitflow.test",
            "password": "securePassword1",
            "full_name": "Mary Landlord",
            "organization_name": "Nairobi Rentals",
        },
    )
    assert r_reg.status_code == 201, r_reg.text
    uf_token = r_reg.json()["access_token"]
    verify_tok = r_reg.json()["verification_token"]

    # Token works on Unitflow
    assert client.get("/api/v1/portfolio/auth/unitflow/me", headers={"Authorization": f"Bearer {uf_token}"}).status_code == 200

    # Strict product isolation: Unitflow token MUST be rejected by Aqivo Voice & Aqivo Store
    assert client.get("/api/v1/portfolio/auth/aqivo-voice/me", headers={"Authorization": f"Bearer {uf_token}"}).status_code == 403
    assert client.get("/api/v1/portfolio/auth/aqivo-store/me", headers={"Authorization": f"Bearer {uf_token}"}).status_code == 403

    # Email verification on Unitflow
    r_ver = client.post("/api/v1/portfolio/auth/unitflow/verify-email", json={"token": verify_tok})
    assert r_ver.status_code == 200
    assert r_ver.json()["verified"] is True

    # Password recovery on Unitflow
    r_fg = client.post("/api/v1/portfolio/auth/unitflow/forgot-password", json={"email": "landlord@unitflow.test"})
    assert r_fg.status_code == 200
    reset_tok = r_fg.json()["reset_token"]
    r_rst = client.post("/api/v1/portfolio/auth/unitflow/reset-password", json={"token": reset_tok, "new_password": "newPassword2"})
    assert r_rst.status_code == 200

    # Old password fails, new password succeeds
    assert client.post("/api/v1/portfolio/auth/unitflow/login", json={"email": "landlord@unitflow.test", "password": "securePassword1"}).status_code == 401
    assert client.post("/api/v1/portfolio/auth/unitflow/login", json={"email": "landlord@unitflow.test", "password": "newPassword2"}).status_code == 200

    # Guest login per product
    r_guest = client.post("/api/v1/portfolio/auth/aqivo-voice/guest")
    assert r_guest.status_code == 200
    assert r_guest.json()["account"]["role"] == "GUEST"
    g_tok = r_guest.json()["access_token"]
    assert client.get("/api/v1/portfolio/auth/aqivo-voice/me", headers={"Authorization": f"Bearer {g_tok}"}).status_code == 200
    assert client.get("/api/v1/portfolio/auth/unitflow/me", headers={"Authorization": f"Bearer {g_tok}"}).status_code == 403


def test_cross_product_integration_fault_isolation(client):
    r_c = client.post(
        "/api/v1/portfolio/integrations/contracts",
        json={
            "source_product": "aqivo-store",
            "target_product": "flowpilot-ai",
            "event_type": "order.complaint_opened",
            "webhook_url": "",
        },
    )
    assert r_c.status_code == 201
    r_d = client.post(
        "/api/v1/portfolio/integrations/dispatch",
        json={
            "source_product": "aqivo-store",
            "target_product": "flowpilot-ai",
            "event_type": "order.complaint_opened",
            "payload": {"order_id": "ORD-99"},
        },
    )
    assert r_d.status_code == 200
    assert r_d.json()["isolated"] is True
