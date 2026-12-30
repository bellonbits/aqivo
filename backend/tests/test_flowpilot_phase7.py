"""Phase 7 tests: End-to-End Customer & Invoice Workflows, RBAC, Security, Redis Fallback, and Circuit Breaker Reliability."""
from __future__ import annotations

import io
from datetime import date, timedelta
from unittest.mock import patch

import httpx

from app.services.flowpilot_adapters import BaseIntegrationAdapter, AdapterSyncResult


def test_phase7_e2e_customer_workflow(make_owner):
    owner = make_owner("fp_p7_cust@example.com", "Alice P7", "P7 Customer Corp")

    # 1. Email connector verified
    conn = owner.post(
        "/api/v1/flowpilot/integrations",
        json={"name": "Support Gmail", "provider": "GMAIL", "category": "INBOX", "credentials": {"token": "ya29.test"}},
    )
    assert conn.status_code == 201
    assert conn.json()["status"] == "CONNECTED"

    # 2. Knowledge document published & verified
    doc = owner.post(
        "/api/v1/flowpilot/knowledge/documents",
        json={"title": "Returns & Refunds SOP", "doc_type": "SOP", "content_text": "Refunds up to KSh 10,000 within 30 days.", "is_verified": True},
    )
    assert doc.status_code == 201

    # 3. AI Configuration updated (key masked)
    ai = owner.put(
        "/api/v1/flowpilot/ai/config",
        json={"provider": "OPENAI", "model_name": "gpt-4o-mini", "api_key": "sk-p7-secret-4321"},
    )
    assert ai.status_code == 200
    assert "sk-p7-secret-4321" not in str(owner.get("/api/v1/flowpilot/ai/config").json())

    # 4. Refund Policy v2 published
    pol = owner.post(
        "/api/v1/flowpilot/customer-ops/policies",
        json={
            "name": "Phase 7 Policy",
            "return_window_days": 30,
            "max_auto_refund_amount": "10000.00",
            "require_approval_above": "3000.00",
            "escalate_above": "25000.00",
            "auto_resolve_enabled": True,
        },
    )
    assert pol.status_code == 201

    # 5. Customer order & case -> AWAITING_APPROVAL (refund 5000 > require_approval_above 3000)
    owner.post(
        "/api/v1/flowpilot/customer-ops/orders",
        json={
            "order_number": "ORD-P7-10",
            "customer_name": "Wanjiku N",
            "customer_email": "wanjiku@example.com",
            "order_date": (date.today() - timedelta(days=4)).isoformat(),
            "delivered_date": date.today().isoformat(),
            "currency": "KES",
            "total_amount": "5000.00",
        },
    )
    case = owner.post(
        "/api/v1/flowpilot/customer-ops/cases",
        json={
            "customer_name": "Wanjiku N",
            "customer_email": "wanjiku@example.com",
            "subject": "Damaged item ORD-P7-10",
            "body": "Please refund KES 5000 for ORD-P7-10.",
            "external_message_id": "msg-p7-10",
        },
    )
    assert case.status_code == 201
    case_id = case.json()["id"]
    assert case.json()["status"] == "AWAITING_APPROVAL"

    # 6. Human approval -> RESOLVED + Outbox queued
    dec = owner.post(f"/api/v1/flowpilot/customer-ops/cases/{case_id}/decide", json={"decision": "APPROVE", "comments": "Verified"})
    assert dec.status_code == 200
    assert dec.json()["status"] == "RESOLVED"

    # 7. Outbox dispatch -> DISPATCHED
    disp = owner.post("/api/v1/flowpilot/outbox/dispatch")
    assert disp.status_code == 200
    assert disp.json()["dispatched"] >= 1

    # 8. Usage metered, Analytics updated, Audit Log recorded
    assert owner.get("/api/v1/flowpilot/billing").json()["usage"]["ai_actions_30d"] >= 1
    assert owner.get("/api/v1/flowpilot/analytics?days=30").json()["cases_resolved"] >= 1
    audits = owner.get("/api/v1/flowpilot/audit-logs").json()["items"]
    assert any("flowpilot" in a["action"] for a in audits)


def test_phase7_e2e_invoice_workflow(make_owner):
    owner = make_owner("fp_p7_inv@example.com", "Bob P7", "P7 Invoice Corp")

    # 1. Accounting connector verified
    acct = owner.post(
        "/api/v1/flowpilot/integrations",
        json={"name": "QuickBooks Online", "provider": "ACCOUNTING", "category": "ACCOUNTING", "credentials": {"api_key": "qb_key_1"}},
    )
    assert acct.status_code == 201
    assert acct.json()["status"] == "CONNECTED"

    # 2. Supplier created & verified + Purchase Order created
    sup = owner.post(
        "/api/v1/flowpilot/invoice-ops/suppliers",
        json={"name": "Savannah Logistics Ltd", "tax_id": "P051999888Z", "currency": "KES"},
    )
    assert sup.status_code == 201
    assert owner.post(f"/api/v1/flowpilot/invoice-ops/suppliers/{sup.json()['id']}/verify", json={"verification_status": "VERIFIED"}).status_code == 200

    po = owner.post(
        "/api/v1/flowpilot/invoice-ops/purchase-orders",
        json={"po_number": "PO-P7-77", "supplier_name": "Savannah Logistics Ltd", "currency": "KES", "total_amount": "11600.00"},
    )
    assert po.status_code == 201

    # 3. Upload invoice -> PO MATCHED -> Approval -> Outbox -> Analytics -> Audit
    inv_txt = (
        b"Supplier: Savannah Logistics Ltd\n"
        b"Tax ID: P051999888Z\n"
        b"Invoice Number: INV-P7-77\n"
        b"PO Number: PO-P7-77\n"
        b"Subtotal: 10000.00\n"
        b"VAT Rate: 16%\n"
        b"VAT Amount: 1600.00\n"
        b"Total Amount: 11600.00\n"
    )
    up = owner.post(
        "/api/v1/flowpilot/invoice-ops/invoices/upload",
        files={"file": ("inv_p7.txt", io.BytesIO(inv_txt), "text/plain")},
    )
    assert up.status_code == 201
    inv_id = up.json()["id"]
    assert up.json()["matching_result"]["matched"] is True

    dec = owner.post(f"/api/v1/flowpilot/invoice-ops/invoices/{inv_id}/decide", json={"decision": "APPROVE", "comments": "PO matched"})
    assert dec.status_code == 200
    assert dec.json()["status"] == "APPROVED"

    assert owner.post("/api/v1/flowpilot/outbox/dispatch").json()["dispatched"] >= 1
    ana = owner.get("/api/v1/flowpilot/analytics?days=30").json()
    assert ana["total_invoices"] >= 1
    assert ana["po_match_accuracy_pct"] == 100.0
    assert len(owner.get("/api/v1/flowpilot/audit-logs").json()["items"]) >= 1


def test_phase7_security_rbac_redis_fallback_and_circuit_breaker(make_owner, client):
    owner = make_owner("fp_p7_sec@example.com", "Sec P7", "P7 Security Corp")

    # 1. Unauthenticated requests rejected with 401
    for path in ("/api/v1/flowpilot/overview", "/api/v1/flowpilot/ai/config", "/api/v1/flowpilot/billing", "/api/v1/flowpilot/audit-logs"):
        assert client.get(path).status_code == 401

    # 2. RBAC: create a non-admin member without org:write / finance:write
    # Register second user & add as VIEWER/CASHIER if supported, or test unprivileged user has no tenant access (403/404)
    r_reg = client.post("/api/v1/auth/register", json={"email": "viewer_p7@example.com", "password": "correct-horse-1", "full_name": "Viewer"})
    assert r_reg.status_code == 201
    viewer_h = {"Authorization": f"Bearer {r_reg.json()['access_token']}", "X-Business-Id": owner.id}
    assert client.post("/api/v1/flowpilot/customer-ops/policies", headers=viewer_h, json={"name": "Hack"}).status_code in (403, 404)
    assert client.put("/api/v1/flowpilot/ai/config", headers=viewer_h, json={"provider": "OPENAI", "model_name": "gpt-4o-mini"}).status_code in (403, 404)

    # 3. Redis failure fallback: overview & analytics still work when Redis is unavailable
    with patch("app.core.cache.get_redis", return_value=None):
        assert owner.get("/api/v1/flowpilot/overview").status_code == 200
        assert owner.get("/api/v1/flowpilot/analytics").status_code == 200

    # 4. Adapter timeout + circuit breaker opening after repeated failures
    class TimeoutAdapter(BaseIntegrationAdapter):
        provider = "TIMEOUT_TEST"
        category = "CUSTOM"

        def sync(self, config, credentials):
            raise httpx.TimeoutException("Upstream timed out")

    ad = TimeoutAdapter()
    # 3 consecutive failures open the circuit breaker
    for _ in range(3):
        r = ad.safe_sync({}, {"token": "t"})
        assert r.status == "ERROR"
    r_open = ad.safe_sync({}, {"token": "t"})
    assert r_open.status == "ERROR"
    assert "OPEN" in r_open.message
