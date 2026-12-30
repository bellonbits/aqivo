"""Aqivo Voice Phase 5 tests: Business Intelligence, Analytics Filters, AI Observations vs Predictions, CSV/PDF Exports & Scheduled Reports."""


def test_voice_phase5_analytics_intelligence_exports_and_scheduled_reports(make_owner, client):
    owner_a = make_owner("voice_p5_a@example.com", "Alice P5", "Voice P5 Alpha")
    owner_b = make_owner("voice_p5_b@example.com", "Bob P5", "Voice P5 Beta")

    # Seed agent + phone number + calls + transcripts + campaign
    ag = owner_a.post("/api/v1/voice/agents", json={"name": "Support Pro", "language": "en-KE"})
    assert ag.status_code == 201
    ag_id = ag.json()["id"]

    assert owner_a.post(
        "/api/v1/voice/phone-numbers",
        json={"phone_number": "+254711444555", "country_code": "KE", "assigned_agent_id": ag_id},
    ).status_code == 201

    # Inbound call 1 (completed via state transition)
    wh1 = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-P5-1",
            "direction": "Inbound",
            "callerNumber": "+254722111000",
            "destinationNumber": "+254711444555",
            "speechText": "How do I reset my mobile banking PIN?",
        },
    )
    assert wh1.status_code == 200

    # Inbound call 2 (transferred)
    wh2 = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-P5-2",
            "direction": "Inbound",
            "callerNumber": "+255713000111",
            "destinationNumber": "+254711444555",
            "speechText": "Why was my M-Pesa payment declined?",
        },
    )
    assert wh2.status_code == 200

    calls_resp = owner_a.get("/api/v1/voice/calls").json()
    assert len(calls_resp["items"]) >= 2
    assert len(calls_resp["duration_distribution"]) == 5
    c1_id = calls_resp["items"][1]["id"]
    c2_id = calls_resp["items"][0]["id"]

    assert owner_a.post(f"/api/v1/voice/calls/{c1_id}/state", json={"status": "COMPLETED"}).status_code == 200
    assert owner_a.post(
        f"/api/v1/voice/calls/{c2_id}/transfer",
        json={"destination_number": "+254700111999", "reason": "Payment decline"},
    ).status_code == 201

    # Consent-gated campaign
    ct = owner_a.post("/api/v1/voice/contacts", json={"full_name": "Jane Doe", "phone_number": "+254733000111", "consent_granted": True})
    assert ct.status_code == 201
    camp = owner_a.post("/api/v1/voice/campaigns", json={"name": "Q4 Renewal", "agent_id": ag_id, "contact_ids": [ct.json()["id"]]})
    assert camp.status_code == 201
    camps_list = owner_a.get("/api/v1/voice/campaigns").json()["items"]
    assert len(camps_list) == 1
    assert camps_list[0]["total_contacts"] == 1

    # Analytics intelligence & filters
    ana = owner_a.get(f"/api/v1/voice/analytics?days=30&agent_id={ag_id}&direction=INBOUND")
    assert ana.status_code == 200
    data = ana.json()
    assert data["kpis"]["total_calls"] >= 2
    assert data["kpis"]["inbound_calls"] >= 2
    assert "ai_resolution_rate" in data["kpis"]
    assert "human_transfer_rate" in data["kpis"]
    assert "cost_per_call_usd" in data["kpis"]
    assert len(data["trends"]["by_day"]) >= 1
    assert len(data["trends"]["by_hour"]) == 24
    assert len(data["trends"]["by_location"]) >= 1
    assert len(data["agent_performance"]) >= 1
    assert len(data["provider_performance"]) >= 1
    assert len(data["faqs"]) >= 1
    assert len(data["ai_insights"]["observations"]) >= 1
    assert len(data["ai_insights"]["predictions"]) >= 1
    assert data["ai_insights"]["observations"][0]["kind"] == "OBSERVATION"
    assert data["ai_insights"]["predictions"][0]["kind"] == "PREDICTION"

    # Conversations quality summary
    convs = owner_a.get("/api/v1/voice/conversations?days=30").json()
    assert convs["quality_summary"]["total_conversations"] >= 2

    # CSV & PDF Exports
    csv_exp = owner_a.get("/api/v1/voice/reports/export?format=csv&report_type=calls&days=30")
    assert csv_exp.status_code == 200
    assert "text/csv" in csv_exp.headers["content-type"]
    assert "call_id,direction,status" in csv_exp.text

    pdf_exp = owner_a.get("/api/v1/voice/reports/export?format=pdf&report_type=analytics&days=30")
    assert pdf_exp.status_code == 200
    assert "application/pdf" in pdf_exp.headers["content-type"]
    assert pdf_exp.content.startswith(b"%PDF")

    # Scheduled Reports + Tenant Isolation
    sched = owner_a.post(
        "/api/v1/voice/reports/schedules",
        json={
            "name": "Weekly Ops Digest",
            "report_type": "ANALYTICS_SUMMARY",
            "cadence": "WEEKLY",
            "delivery_channel": "EMAIL",
            "recipients": ["ops@aqivo.shop"],
            "export_format": "PDF",
        },
    )
    assert sched.status_code == 201
    sched_id = sched.json()["id"]
    assert len(owner_a.get("/api/v1/voice/reports/schedules").json()["items"]) == 1
    assert len(owner_b.get("/api/v1/voice/reports/schedules").json()["items"]) == 0
    assert owner_a.post(f"/api/v1/voice/reports/schedules/{sched_id}/run").status_code == 200
    assert owner_b.post(f"/api/v1/voice/reports/schedules/{sched_id}/run").status_code == 404
