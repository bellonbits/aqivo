"""Aqivo Voice MVP Phase 1 tests: Agent edit/deactivate, Phone Number routing, KB upload/search, Provider test, Conversations."""
import io


def test_voice_mvp_full_lifecycle(make_owner, client):
    owner_a = make_owner("voice_mvp_a@example.com", "Alice Voice", "Voice MVP Alpha")
    owner_b = make_owner("voice_mvp_b@example.com", "Bob Voice", "Voice MVP Beta")

    # 1. Provider config & test
    prov = owner_a.post(
        "/api/v1/voice/providers",
        json={"name": "AT Kenya", "provider_type": "TELEPHONY", "provider_name": "africas_talking", "credentials": {"api_key": "at_key_1"}},
    )
    assert prov.status_code == 201
    prov_id = prov.json()["id"]
    t_res = owner_a.post(f"/api/v1/voice/providers/{prov_id}/test")
    assert t_res.status_code == 200
    assert t_res.json()["status"] == "CONNECTED"
    assert owner_b.post(f"/api/v1/voice/providers/{prov_id}/test").status_code == 404

    # 2. Agent create, edit, deactivate, publish
    ag = owner_a.post(
        "/api/v1/voice/agents",
        json={"name": "MVP Support", "language": "en-KE", "greeting_message": "Karibu to MVP Alpha."},
    )
    assert ag.status_code == 201
    ag_id = ag.json()["id"]

    upd = owner_a.patch(f"/api/v1/voice/agents/{ag_id}", json={"status": "PAUSED", "description": "Updated description"})
    assert upd.status_code == 200
    assert upd.json()["status"] == "PAUSED"

    pub = owner_a.post(f"/api/v1/voice/agents/{ag_id}/publish")
    assert pub.status_code == 200

    # 3. Knowledge base create, multipart upload, search, attach to agent
    kb = owner_a.post("/api/v1/voice/knowledge-bases", json={"name": "M-Pesa FAQ", "description": "Payment help"})
    assert kb.status_code == 201
    kb_id = kb.json()["id"]

    up = owner_a.post(
        f"/api/v1/voice/knowledge-bases/{kb_id}/upload",
        files={"file": ("mpesa_faq.txt", io.BytesIO(b"Paybill number is 123456 for M-Pesa."), "text/plain")},
    )
    assert up.status_code == 201
    assert up.json()["status"] == "INDEXED"

    docs = owner_a.get(f"/api/v1/voice/knowledge-bases/{kb_id}/documents?q=Paybill").json()["items"]
    assert len(docs) == 1

    att = owner_a.post(f"/api/v1/voice/agents/{ag_id}/knowledge", json={"knowledge_base_ids": [kb_id]})
    assert att.status_code == 200
    assert kb_id in att.json()["knowledge_base_ids"]

    # 4. Phone number connect & reassign
    num = owner_a.post(
        "/api/v1/voice/phone-numbers",
        json={"phone_number": "+254799111222", "country_code": "KE", "assigned_agent_id": ag_id},
    )
    assert num.status_code == 201
    num_id = num.json()["id"]
    assert owner_a.patch(f"/api/v1/voice/phone-numbers/{num_id}", json={"assigned_agent_id": ag_id}).status_code == 200

    # 5. Inbound Africa's Talking call -> recorded in Conversations
    wh = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-MVP-01",
            "direction": "Inbound",
            "callerNumber": "+254722000111",
            "destinationNumber": "+254799111222",
            "speechText": "How do I pay via Paybill?",
        },
    )
    assert wh.status_code == 200

    convs = owner_a.get("/api/v1/voice/conversations?q=Paybill").json()["items"]
    assert len(convs) == 1
    assert convs[0]["turn_count"] >= 1
    assert len(owner_b.get("/api/v1/voice/conversations").json()["items"]) == 0
