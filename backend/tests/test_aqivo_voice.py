"""Integration & unit tests for Aqivo Voice: Agent Studio, Africa's Talking VXML, Campaigns, Tenant Isolation, VAD & HF Governance."""
from __future__ import annotations

import asyncio
import struct

from app.services.voice_engine import VoiceOrchestrationEngine
from app.services.voice_providers import EnergySileroVADAdapter, validate_hf_model


def test_hf_model_governance_blocks_non_commercial():
    bad = validate_hf_model("facebook/mms-tts-swh", require_commercial=True)
    assert bad["approved"] is False
    assert "commercial" in bad["reason"].lower()

    good = validate_hf_model("meta-llama/Llama-3.3-70B-Instruct", require_commercial=True)
    assert good["approved"] is True


def test_vad_and_interruption_cancellation():
    vad = EnergySileroVADAdapter()
    silence = struct.pack("<10h", *([0] * 10))
    speech = struct.pack("<10h", *([8000] * 10))
    assert vad.detect_speech(silence) is False
    assert vad.detect_speech(speech) is True

    eng = VoiceOrchestrationEngine()

    async def _run():
        async def _slow():
            await asyncio.sleep(5)

        t = asyncio.create_task(_slow())
        eng._active_tasks["sess-1"] = t
        assert eng.cancel_active_turn("sess-1") is True
        await asyncio.sleep(0)
        assert t.cancelled() is True

    asyncio.run(_run())


def test_voice_end_to_end_at_webhook_and_tenant_isolation(make_owner, client):
    owner_a = make_owner("voice_a@example.com", "Alice Voice", "Voice Alpha")
    owner_b = make_owner("voice_b@example.com", "Bob Voice", "Voice Beta")

    # 1. Create & publish agent
    r_ag = owner_a.post(
        "/api/v1/voice/agents",
        json={
            "name": "Nairobi Support Agent",
            "language": "en-KE",
            "greeting_message": "Welcome to Voice Alpha. How can I help?",
            "escalation_number": "+254700111222",
        },
    )
    assert r_ag.status_code == 201, r_ag.text
    agent_id = r_ag.json()["id"]

    r_pub = owner_a.post(f"/api/v1/voice/agents/{agent_id}/publish")
    assert r_pub.status_code == 200, r_pub.text
    assert r_pub.json()["version_number"] == 1

    # 2. Assign phone number to agent
    r_num = owner_a.post(
        "/api/v1/voice/phone-numbers",
        json={"phone_number": "+254711000999", "country_code": "KE", "assigned_agent_id": agent_id},
    )
    assert r_num.status_code == 201, r_num.text

    # 3. Test agent turn directly via Studio simulator
    r_test = owner_a.post(
        f"/api/v1/voice/agents/{agent_id}/test",
        json={"utterance": "I need to check my invoice balance"},
    )
    assert r_test.status_code == 200, r_test.text
    assert "agent_reply" in r_test.json()

    # 4. Africa's Talking VXML inbound call lifecycle (Greet -> Speech Turn -> Escalation <Dial> -> Hangup)
    r_wh1 = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-SESS-001",
            "direction": "Inbound",
            "callerNumber": "+254722123456",
            "destinationNumber": "+254711000999",
        },
    )
    assert r_wh1.status_code == 200
    assert "<Record" in r_wh1.text and "Welcome to Voice Alpha" in r_wh1.text

    r_wh2 = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-SESS-001",
            "direction": "Inbound",
            "callerNumber": "+254722123456",
            "destinationNumber": "+254711000999",
            "speechText": "Please transfer me to a human representative",
        },
    )
    assert r_wh2.status_code == 200
    assert "<Dial" in r_wh2.text and "+254700111222" in r_wh2.text

    r_wh3 = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "0",
            "sessionId": "AT-SESS-001",
            "durationInSeconds": "42",
        },
    )
    assert r_wh3.status_code == 200

    # 5. Tenant isolation: Owner B cannot see Owner A's agents or calls
    assert len(owner_b.get("/api/v1/voice/agents").json()["items"]) == 0
    assert len(owner_b.get("/api/v1/voice/calls").json()["items"]) == 0

    # 6. Outbound campaign consent & idempotency
    c_ok = owner_a.post(
        "/api/v1/voice/contacts",
        json={"full_name": "Consented Caller", "phone_number": "+254701000001", "consent_granted": True},
    ).json()["id"]
    c_no = owner_a.post(
        "/api/v1/voice/contacts",
        json={"full_name": "Opted Out", "phone_number": "+254701000002", "consent_granted": False, "opted_out": True},
    ).json()["id"]

    camp_payload = {
        "name": "Q1 Renewal Reminders",
        "agent_id": agent_id,
        "contact_ids": [c_ok, c_no],
        "idempotency_key": "camp-key-001",
    }
    r_camp1 = owner_a.post("/api/v1/voice/campaigns", json=camp_payload)
    assert r_camp1.status_code == 201
    assert r_camp1.json()["queued"] == 1
    assert r_camp1.json()["suppressed"] == 1

    r_camp2 = owner_a.post("/api/v1/voice/campaigns", json=camp_payload)
    assert r_camp2.status_code == 201
    assert r_camp2.json()["deduplicated"] is True
