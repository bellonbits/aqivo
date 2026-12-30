"""Aqivo Voice Phase 2 tests: Live Monitor, SSE stream, Call State/Barge-In, Transfers, Call Logs, Schedules & Tenant Isolation."""


def test_voice_phase2_live_monitor_transfers_logs_and_schedules(make_owner, client):
    owner_a = make_owner("voice_p2_a@example.com", "Alice P2", "Voice P2 Alpha")
    owner_b = make_owner("voice_p2_b@example.com", "Bob P2", "Voice P2 Beta")

    # 1. Schedule & concurrency rule
    sched = owner_a.post(
        "/api/v1/voice/schedules",
        json={
            "name": "Nairobi Business Hours",
            "timezone": "Africa/Nairobi",
            "business_hours": {"mon_fri": "08:00-18:00"},
            "holidays": ["2026-12-25"],
            "after_hours_action": "TRANSFER",
            "after_hours_destination": "+254700999888",
            "max_concurrent_calls": 15,
            "timeout_seconds": 45,
            "max_retries": 3,
        },
    )
    assert sched.status_code == 201
    assert len(owner_a.get("/api/v1/voice/schedules").json()["items"]) == 1
    assert len(owner_b.get("/api/v1/voice/schedules").json()["items"]) == 0

    # 2. Seed agent + phone number + active inbound call
    ag = owner_a.post("/api/v1/voice/agents", json={"name": "Live Ops Agent", "language": "en-KE"})
    assert ag.status_code == 201
    ag_id = ag.json()["id"]
    assert owner_a.post(
        "/api/v1/voice/phone-numbers",
        json={"phone_number": "+254711222333", "country_code": "KE", "assigned_agent_id": ag_id},
    ).status_code == 201

    wh = client.post(
        "/api/v1/voice/webhooks/africastalking",
        data={
            "isActive": "1",
            "sessionId": "AT-P2-LIVE-1",
            "direction": "Inbound",
            "callerNumber": "+254722333444",
            "destinationNumber": "+254711222333",
            "speechText": "I need help with my loan application",
        },
    )
    assert wh.status_code == 200

    # 3. Live Monitor & SSE stream
    live = owner_a.get("/api/v1/voice/live")
    assert live.status_code == 200
    assert live.json()["concurrency"]["active_count"] >= 1
    assert live.json()["concurrency"]["max_concurrent_calls"] == 15
    call_id = live.json()["active_calls"][0]["id"]

    sse = owner_a.get("/api/v1/voice/live/stream")
    assert sse.status_code == 200
    assert "event: snapshot" in sse.text

    # 4. Call lifecycle state + barge-in
    st = owner_a.post(
        f"/api/v1/voice/calls/{call_id}/state",
        json={"status": "LISTENING", "barge_in": True, "note": "Caller interrupted"},
    )
    assert st.status_code == 200
    assert st.json()["status"] == "LISTENING"
    assert owner_b.post(f"/api/v1/voice/calls/{call_id}/state", json={"status": "COMPLETED"}).status_code == 404

    # 5. AI-to-Human Transfer with context summary & fallback
    tr = owner_a.post(
        f"/api/v1/voice/calls/{call_id}/transfer",
        json={
            "destination_number": "+254700111222",
            "fallback_number": "+254700111333",
            "reason": "Loan escalation",
        },
    )
    assert tr.status_code == 201
    tr_id = tr.json()["id"]
    assert tr.json()["status"] == "TRANSFERRING"
    assert len(tr.json()["context_summary"]) > 0

    upd_tr = owner_a.patch(f"/api/v1/voice/transfers/{tr_id}", json={"status": "CONNECTED"})
    assert upd_tr.status_code == 200
    assert upd_tr.json()["status"] == "CONNECTED"

    # 6. Call Logs diagnostic history + tenant isolation
    logs = owner_a.get("/api/v1/voice/logs").json()["items"]
    ev_types = {l["event_type"] for l in logs}
    assert "CALL_STATE_CHANGED" in ev_types
    assert "CALL_TRANSFER_INITIATED" in ev_types
    assert "CALL_TRANSFER_CONNECTED" in ev_types
    assert len(owner_b.get("/api/v1/voice/logs").json()["items"]) == 0
