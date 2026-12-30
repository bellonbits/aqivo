"""Complete End-to-End Aqivo Voice Demonstration:
Register -> Create Organization -> Create Voice Agent -> Configure AI -> Connect Phone Number ->
Receive Call -> AI Conversation -> Transfer to Human -> Complete Call -> Save Transcript -> View Call Analytics.
"""


def test_aqivo_voice_complete_e2e_demonstration(client):
    # 1. Register
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "e2e_voice@aqivo.shop", "password": "StrongPassword!2026", "full_name": "Nairobi Ops Lead"},
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 2. Create Organization
    org = client.post(
        "/api/v1/businesses",
        headers=headers,
        json={"name": "Aqivo Demo SACCO", "phone": "+254711000999"},
    )
    assert org.status_code == 201, org.text
    assert org.json()["name"] == "Aqivo Demo SACCO"

    # 3. Create Voice Agent
    agent = client.post(
        "/api/v1/voice/agents",
        headers=headers,
        json={
            "name": "SACCO Member Support",
            "language": "en-KE",
            "greeting_message": "Hello, welcome to Aqivo Demo SACCO. How can I help you today?",
            "system_instructions": "Assist members with loan balances, M-Pesa deposits, and escalate disputes to a human.",
            "llm_provider": "groq",
            "llm_model": "llama-3.3-70b-versatile",
            "escalation_number": "+254700888777",
        },
    )
    assert agent.status_code == 201, agent.text
    agent_id = agent.json()["id"]

    # 4. Configure AI (LLM/Telephony provider + publish agent)
    prov = client.post(
        "/api/v1/voice/providers",
        headers=headers,
        json={
            "name": "Groq Primary LLM",
            "provider_type": "LLM",
            "provider_name": "groq",
            "config": {"model": "llama-3.3-70b-versatile"},
            "credentials": {"api_key": "gsk_demo_test_key"},
        },
    )
    assert prov.status_code == 201, prov.text
    pub = client.post(f"/api/v1/voice/agents/{agent_id}/publish", headers=headers, json={})
    assert pub.status_code == 200, pub.text
    assert pub.json()["version_number"] >= 1

    # 5. Connect Phone Number
    num = client.post(
        "/api/v1/voice/phone-numbers",
        headers=headers,
        json={
            "phone_number": "+254711888999",
            "country_code": "KE",
            "provider_name": "africas_talking",
            "assigned_agent_id": agent_id,
        },
    )
    assert num.status_code == 201, num.text
    assert num.json()["phone_number"] == "+254711888999"

    # 6. Receive Call (inbound webhook ring/answer)
    wh_ring = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-E2E-DEMO-001",
            "direction": "Inbound",
            "callerNumber": "+254722555111",
            "destinationNumber": "+254711888999",
        },
    )
    assert wh_ring.status_code == 200
    assert "Aqivo Demo SACCO" in wh_ring.text or "How can I help" in wh_ring.text

    # 7. AI Conversation (caller speaks -> AI responds)
    wh_turn = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-E2E-DEMO-001",
            "direction": "Inbound",
            "callerNumber": "+254722555111",
            "destinationNumber": "+254711888999",
            "speechText": "I want to check my loan balance and speak to a supervisor.",
        },
    )
    assert wh_turn.status_code == 200
    assert "<Response>" in wh_turn.text

    calls = client.get("/api/v1/voice/calls", headers=headers)
    assert calls.status_code == 200
    assert len(calls.json()["items"]) >= 1
    call_id = calls.json()["items"][0]["id"]

    # 8. Transfer to Human
    tr = client.post(
        f"/api/v1/voice/calls/{call_id}/transfer",
        headers=headers,
        json={
            "destination_number": "+254700888777",
            "fallback_number": "+254700888778",
            "reason": "Member requested supervisor for loan balance",
        },
    )
    assert tr.status_code == 201, tr.text
    tr_id = tr.json()["id"]
    assert tr.json()["status"] == "TRANSFERRING"
    assert len(tr.json()["context_summary"]) > 0

    conn = client.patch(f"/api/v1/voice/transfers/{tr_id}", headers=headers, json={"status": "CONNECTED"})
    assert conn.status_code == 200
    assert conn.json()["status"] == "CONNECTED"

    # 9. Complete Call
    comp = client.post(
        f"/api/v1/voice/calls/{call_id}/state",
        headers=headers,
        json={"status": "COMPLETED", "note": "Supervisor resolved inquiry"},
    )
    assert comp.status_code == 200
    assert comp.json()["status"] == "COMPLETED"

    # 10. Save Transcript (verify persisted caller & AI turns + conversation summary)
    tr_resp = client.get(f"/api/v1/voice/calls/{call_id}/transcripts", headers=headers)
    assert tr_resp.status_code == 200
    turns = tr_resp.json()["transcripts"]
    assert len(turns) >= 2
    speakers = {t["speaker"] for t in turns}
    assert "CALLER" in speakers
    assert "AGENT" in speakers

    convs = client.get("/api/v1/voice/conversations", headers=headers)
    assert convs.status_code == 200
    assert len(convs.json()["items"]) >= 1

    # 11. View Call Analytics
    ana = client.get("/api/v1/voice/analytics?days=30", headers=headers)
    assert ana.status_code == 200
    kpis = ana.json()["kpis"]
    assert kpis["total_calls"] >= 1
    assert kpis["inbound_calls"] >= 1
    assert kpis["completed_calls"] >= 1
    assert kpis["transferred_calls"] >= 1
    assert kpis["active_agents"] == 1
    assert len(ana.json()["recent_calls"]) >= 1
