"""Tests for Aqivo Voice Overview endpoint (/api/v1/voice/overview)."""


def test_voice_overview_kpis_health_masking_and_tenant_isolation(client, make_owner):
    owner = make_owner("voice_ov@aqivo.shop", "Voice Owner", "Voice Ops Ltd")
    other = make_owner("voice_ov_other@aqivo.shop", "Other Owner", "Other Voice Ltd")

    # 1. Empty state returns zeroed KPIs and real UNKNOWN provider health
    empty = client.get("/api/v1/voice/overview?days=30", headers=owner.h)
    assert empty.status_code == 200
    body0 = empty.json()
    assert body0["kpis"]["total_calls"] == 0
    assert body0["kpis"]["ai_resolution_rate_pct"] == 0.0
    assert any(p["status"] == "UNKNOWN" for p in body0["provider_health"])

    # 2. Create agent, provider, test provider, and create outbound call
    ag = client.post(
        "/api/v1/voice/agents",
        headers=owner.h,
        json={"name": "Nairobi Support Agent", "language": "en-KE"},
    )
    assert ag.status_code == 201
    agent_id = ag.json()["id"]

    prov = client.post(
        "/api/v1/voice/providers",
        headers=owner.h,
        json={
            "name": "AT Prod",
            "provider_type": "TELEPHONY",
            "provider_name": "africas_talking",
            "credentials": {"api_key": "at-secret-123"},
        },
    )
    assert prov.status_code == 201
    prov_id = prov.json()["id"]

    # Before test_provider, status is UNKNOWN (never OPERATIONAL just for having creds)
    ov_before = client.get("/api/v1/voice/overview", headers=owner.h).json()
    tel_before = next(p for p in ov_before["provider_health"] if p["component"] == "Telephony Provider")
    assert tel_before["status"] == "UNKNOWN"

    # After test_provider, status becomes OPERATIONAL
    assert client.post(f"/api/v1/voice/providers/{prov_id}/test", headers=owner.h).status_code == 200

    # Create outbound call and mark COMPLETED
    call = client.post(
        "/api/v1/voice/calls/outbound",
        headers=owner.h,
        json={"agent_id": agent_id, "from_number": "+254700000001", "to_number": "+254712345678"},
    )
    assert call.status_code == 201
    call_id = call.json()["call"]["id"]
    assert client.post(
        f"/api/v1/voice/calls/{call_id}/state",
        headers=owner.h,
        json={"status": "COMPLETED", "duration_seconds": 90},
    ).status_code == 200

    ov = client.get("/api/v1/voice/overview?days=7&granularity=hourly", headers=owner.h)
    assert ov.status_code == 200
    data = ov.json()
    assert data["kpis"]["total_calls"] == 1
    assert data["kpis"]["answered_calls"] == 1
    assert data["kpis"]["ai_resolution_rate_pct"] == 100.0
    assert data["kpis"]["avg_duration_sec"] >= 0
    assert data["call_activity"]["granularity"] == "hourly"
    assert len(data["agents"]["items"]) == 1
    assert data["agents"]["items"][0]["calls_handled"] == 1
    tel_after = next(p for p in data["provider_health"] if p["component"] == "Telephony Provider")
    assert tel_after["status"] == "OPERATIONAL"

    # 3. Tenant isolation -> 403
    cross = client.get(
        "/api/v1/voice/overview",
        headers={**owner.h, "X-Business-Id": other.id},
    )
    assert cross.status_code == 403
