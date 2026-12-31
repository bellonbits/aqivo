"""End-to-end tests for Enterprise Usage & Billing (/api/v1/billing/*)."""


def test_billing_overview_subscription_usage_invoices_and_isolation(client, make_owner):
    owner = make_owner("bill_admin@aqivo.shop", "Billing Admin", "Billing Ops Ltd")
    other = make_owner("bill_other@aqivo.shop", "Other Admin", "Other Billing Ltd")

    # 1. Overview, Subscription, Plans, Entitlements, Usage
    ov = client.get("/api/v1/billing/overview", headers=owner.h)
    assert ov.status_code == 200
    assert ov.json()["plan_name"] == "Growth"
    assert ov.json()["current_period_charges_kes"] == 15000.0

    assert client.get("/api/v1/billing/subscription", headers=owner.h).status_code == 200
    assert len(client.get("/api/v1/billing/plans", headers=owner.h).json()["items"]) == 4
    assert len(client.get("/api/v1/billing/entitlements", headers=owner.h).json()["items"]) >= 5
    assert client.get("/api/v1/billing/usage", headers=owner.h).status_code == 200
    assert client.get("/api/v1/billing/usage/breakdown", headers=owner.h).status_code == 200

    # 2. Plan Upgrade, Downgrade, Cancel, Reactivate, Unknown Plan
    assert client.post("/api/v1/billing/subscription/upgrade", headers=owner.h, json={"plan_tier": "NonExistent"}).status_code == 400
    up = client.post("/api/v1/billing/subscription/upgrade", headers=owner.h, json={"plan_tier": "Business"})
    assert up.status_code == 200
    assert up.json()["monthly_price"] == 45000.0

    dn = client.post("/api/v1/billing/subscription/downgrade", headers=owner.h, json={"plan_tier": "Starter"})
    assert dn.status_code == 200
    assert dn.json()["monthly_price"] == 5000.0

    assert client.post("/api/v1/billing/subscription/cancel", headers=owner.h).json()["status"] == "CANCELLED"
    assert client.post("/api/v1/billing/subscription/reactivate", headers=owner.h).json()["status"] == "ACTIVE"

    # 3. Invoices, Payment Methods, Settings, History
    invs = client.get("/api/v1/billing/invoices", headers=owner.h).json()["items"]
    assert len(invs) >= 2
    assert client.get(f"/api/v1/billing/invoices/{invs[0]['id']}", headers=owner.h).status_code == 200

    assert client.get("/api/v1/billing/payment-methods", headers=owner.h).status_code == 200
    assert client.post("/api/v1/billing/payment-methods/setup", headers=owner.h).status_code == 200
    assert client.patch("/api/v1/billing/settings", headers=owner.h, json={"billing_email": "ap@billingops.com", "alert_threshold_pct": 85}).status_code == 200
    assert len(client.get("/api/v1/billing/history", headers=owner.h).json()["items"]) >= 3

    # 4. Cross-tenant isolation -> 403
    assert client.get("/api/v1/billing/overview", headers={**other.h, "X-Business-Id": owner.id}).status_code == 403
