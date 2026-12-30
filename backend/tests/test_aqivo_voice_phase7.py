"""Aqivo Voice Phase 7 tests: Multilingual (EN/SW/FR/AR/SO), IVR, Webhooks, QA Evaluation, White-Label/Multi-Region & Tenant Isolation."""


def test_voice_phase7_advanced_platform_capabilities(make_owner):
    owner_a = make_owner("voice_p7_a@example.com", "Alice P7", "Voice P7 Alpha")
    owner_b = make_owner("voice_p7_b@example.com", "Bob P7", "Voice P7 Beta")

    # 1. Capabilities: EN, SW, FR, AR, SO + multi-provider catalog
    caps = owner_a.get("/api/v1/voice/platform/capabilities")
    assert caps.status_code == 200
    codes = {l["code"] for l in caps.json()["languages"]}
    assert {"en-KE", "sw-KE", "fr-FR", "ar-SA", "so-SO"}.issubset(codes)
    assert "twilio" in caps.json()["providers"]["telephony"]
    assert "deepgram" in caps.json()["providers"]["stt"]
    assert "cartesia" in caps.json()["providers"]["tts"]

    # 2. Multilingual agent + emotion/delivery rules
    ag = owner_a.post(
        "/api/v1/voice/agents",
        json={
            "name": "Horn Multilingual Agent",
            "language": "so-SO",
            "rules": {"emotion": "empathetic", "speaking_rate": 1.05, "pitch": 0, "pause_ms": 400},
        },
    )
    assert ag.status_code == 201
    ag_id = ag.json()["id"]

    # 3. IVR & Advanced Routing + tenant isolation
    ivr = owner_a.post(
        "/api/v1/voice/ivr",
        json={"name": "Press 1 Billing", "dtmf_digit": "1", "intent_match": "billing", "target_agent_id": ag_id, "priority": 1},
    )
    assert ivr.status_code == 201
    assert len(owner_a.get("/api/v1/voice/ivr").json()["items"]) == 1
    assert len(owner_b.get("/api/v1/voice/ivr").json()["items"]) == 0

    # 4. Enterprise Webhook Ecosystem
    wh = owner_a.post(
        "/api/v1/voice/webhooks/endpoints",
        json={"name": "CRM Sync Hook", "url": "https://crm.example.com/voice-hook", "events": ["call.completed"]},
    )
    assert wh.status_code == 201
    assert wh.json()["signing_secret"].startswith("whsec_")
    assert len(owner_a.get("/api/v1/voice/webhooks/endpoints").json()["items"]) == 1
    assert len(owner_b.get("/api/v1/voice/webhooks/endpoints").json()["items"]) == 0

    # 5. QA & Agent Evaluation
    qa = owner_a.post(
        "/api/v1/voice/qa/evaluate",
        json={"agent_id": ag_id, "test_utterance": "Salaam, I want to pay my invoice via M-Pesa", "expected_intent": "payment"},
    )
    assert qa.status_code == 201
    assert qa.json()["passed"] is True
    assert len(owner_a.get("/api/v1/voice/qa/evaluations").json()["items"]) == 1

    # 6. White-label, Embedded Analytics, Multi-region DR, Business Integrations
    cfg = owner_a.patch(
        "/api/v1/voice/platform/config",
        json={
            "white_label_brand": "Safaricom Enterprise Voice",
            "custom_domain": "voice.partner.co.ke",
            "embed_analytics_enabled": True,
            "allowed_embed_origins": ["https://portal.partner.co.ke"],
            "primary_region": "af-east-nairobi",
            "failover_region": "eu-west-frankfurt",
            "business_integrations": {"crm": "hubspot", "calendar": "google_calendar", "payment": "mpesa", "whatsapp": True},
        },
    )
    assert cfg.status_code == 200
    assert cfg.json()["white_label_brand"] == "Safaricom Enterprise Voice"

    # 7. Follow-up dispatch (WhatsApp/SMS/CRM/Calendar/Payment)
    fu = owner_a.post(
        "/api/v1/voice/followups/send",
        json={"channel": "WHATSAPP", "recipient": "+254711000222", "payload": {"template": "payment_receipt"}},
    )
    assert fu.status_code == 201
    assert fu.json()["status"] == "DISPATCHED"
