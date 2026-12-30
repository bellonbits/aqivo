"""Phase 3 tests: Connector verification, failures, sync history, webhook HMAC & idempotency, S3 signed URLs, and tenant isolation."""
import hashlib
import hmac
import io


def test_phase3_connectors_verification_webhooks_storage_and_isolation(make_owner):
    owner_a = make_owner("fp_p3_a@example.com", "Alice P3", "P3 Corp A")
    owner_b = make_owner("fp_p3_b@example.com", "Bob P3", "P3 Corp B")

    # 1. Connection failure: IMAP with missing username -> ERROR (not CONNECTED)
    bad_imap = owner_a.post(
        "/api/v1/flowpilot/integrations",
        json={"name": "Broken IMAP", "provider": "IMAP", "category": "INBOX", "credentials": {"password": "only_pw"}},
    )
    assert bad_imap.status_code == 201
    assert bad_imap.json()["status"] == "ERROR"

    # Reconnect with valid username -> CONNECTED
    reconn = owner_a.post(
        f"/api/v1/flowpilot/integrations/{bad_imap.json()['id']}/reconnect",
        json={"credentials": {"username": "support@aqivo.shop", "password": "secret"}},
    )
    assert reconn.status_code == 200
    assert reconn.json()["status"] == "CONNECTED"

    # 2. Webhook HMAC verification & idempotency
    secret = "whsec_test_12345"
    shopify = owner_a.post(
        "/api/v1/flowpilot/integrations",
        json={"name": "Shopify Store", "provider": "SHOPIFY", "category": "COMMERCE", "credentials": {"token": "shpat_1", "webhook_secret": secret}},
    )
    assert shopify.status_code == 201
    assert shopify.json()["status"] == "CONNECTED"
    shop_id = shopify.json()["id"]

    # Ensure credentials never leak in list
    listed = owner_a.get("/api/v1/flowpilot/integrations").json()
    assert secret not in str(listed)
    assert "shpat_1" not in str(listed)

    payload = b'{"order_id":"ORD-999","total":"2500.00"}'
    bad_sig = owner_a.client.post(
        f"/api/v1/flowpilot/integrations/{shop_id}/webhook",
        content=payload,
        headers={"X-Aqivo-Signature": "bad_sig", "X-Event-Id": "evt-1"},
    )
    assert bad_sig.status_code == 401

    good_sig = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    ok_wh = owner_a.client.post(
        f"/api/v1/flowpilot/integrations/{shop_id}/webhook",
        content=payload,
        headers={"X-Aqivo-Signature": f"sha256={good_sig}", "X-Event-Id": "evt-1"},
    )
    assert ok_wh.status_code == 200
    assert ok_wh.json()["status"] == "PROCESSED"

    # Idempotent replay
    dup_wh = owner_a.client.post(
        f"/api/v1/flowpilot/integrations/{shop_id}/webhook",
        content=payload,
        headers={"X-Aqivo-Signature": f"sha256={good_sig}", "X-Event-Id": "evt-1"},
    )
    assert dup_wh.status_code == 200
    assert dup_wh.json()["status"] == "DUPLICATE_IGNORED"

    # History & tenant isolation
    assert owner_b.get(f"/api/v1/flowpilot/integrations/{shop_id}/history").status_code == 404
    hist = owner_a.get(f"/api/v1/flowpilot/integrations/{shop_id}/history")
    assert hist.status_code == 200
    assert any(h["action"] == "WEBHOOK" for h in hist.json()["history"])

    # 3. S3 Document storage upload, signed URL & tenant isolation
    up = owner_a.post(
        "/api/v1/flowpilot/storage/documents/upload",
        files={"file": ("contract.txt", io.BytesIO(b"Verified supplier contract"), "text/plain")},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]

    # owner_b cannot get signed URL for owner_a's document
    assert owner_b.get(f"/api/v1/flowpilot/storage/documents/{doc_id}/signed-url").status_code == 404

    signed = owner_a.get(f"/api/v1/flowpilot/storage/documents/{doc_id}/signed-url")
    assert signed.status_code == 200
    signed_url = signed.json()["signed_url"]

    # Invalid token rejected
    assert owner_a.get(f"/api/v1/flowpilot/storage/documents/{doc_id}/download?token=invalid").status_code == 403

    # Valid signed download succeeds
    dl = owner_a.get(signed_url)
    assert dl.status_code == 200
    assert dl.content == b"Verified supplier contract"
