"""Aqivo Voice Phase 6 tests: Team RBAC, Usage & Billing, Append-Only Audit Logs, API Key Rotation, Governance & Tenant Isolation."""


def test_voice_phase6_team_billing_audit_and_governance(make_owner):
    owner_a = make_owner("voice_p6_a@example.com", "Alice P6", "Voice P6 Alpha")
    owner_b = make_owner("voice_p6_b@example.com", "Bob P6", "Voice P6 Beta")

    # 1. Team invitation, role/permission & access restrictions, deactivation
    inv = owner_a.post(
        "/api/v1/voice/team/invite",
        json={
            "email": "supervisor@aqivo.shop",
            "full_name": "Grace Supervisor",
            "role": "SUPERVISOR",
            "custom_permissions": ["voice:export"],
            "allowed_agent_ids": ["agent-1"],
        },
    )
    assert inv.status_code == 201
    member_id = inv.json()["id"]
    assert inv.json()["role"] == "SUPERVISOR"
    assert len(owner_a.get("/api/v1/voice/team").json()["items"]) == 1
    assert len(owner_b.get("/api/v1/voice/team").json()["items"]) == 0

    upd_m = owner_a.patch(f"/api/v1/voice/team/{member_id}", json={"status": "ACTIVE", "role": "AGENT_MANAGER"})
    assert upd_m.status_code == 200
    assert upd_m.json()["status"] == "ACTIVE"
    assert upd_m.json()["role"] == "AGENT_MANAGER"
    assert owner_b.patch(f"/api/v1/voice/team/{member_id}", json={"status": "DEACTIVATED"}).status_code == 404

    # 2. Usage, Subscription & Invoice generation
    sub = owner_a.patch(
        "/api/v1/voice/billing/subscription",
        json={"plan_tier": "ENTERPRISE", "monthly_spend_limit_usd": 1200.0, "alert_threshold_pct": 85, "currency": "KES"},
    )
    assert sub.status_code == 200
    assert sub.json()["included_minutes"] == 10000

    gen_inv = owner_a.post("/api/v1/voice/billing/invoices")
    assert gen_inv.status_code == 201
    assert gen_inv.json()["invoice_number"].startswith("AQV-")

    usage = owner_a.get("/api/v1/voice/billing/usage")
    assert usage.status_code == 200
    assert usage.json()["subscription"]["plan_tier"] == "ENTERPRISE"
    assert len(usage.json()["invoices"]) == 1
    assert len(owner_b.get("/api/v1/voice/billing/usage").json()["invoices"]) == 0

    # 3. Governance Policy, API Keys & Rotation, Data Requests/Backup
    gov_upd = owner_a.patch(
        "/api/v1/voice/governance",
        json={"mfa_required": True, "recording_retention_days": 180, "transcript_retention_days": 730},
    )
    assert gov_upd.status_code == 200
    assert gov_upd.json()["mfa_required"] is True

    key_resp = owner_a.post("/api/v1/voice/api-keys", json={"name": "CI Telephony Key", "scopes": ["voice:read"]})
    assert key_resp.status_code == 201
    key_id = key_resp.json()["id"]
    first_secret = key_resp.json()["plaintext_key"]
    assert first_secret.startswith("aqv_live_")

    rot = owner_a.post(f"/api/v1/voice/api-keys/{key_id}/rotate")
    assert rot.status_code == 200
    assert rot.json()["plaintext_key"] != first_secret
    assert owner_b.post(f"/api/v1/voice/api-keys/{key_id}/rotate").status_code == 404

    dr = owner_a.post("/api/v1/voice/governance/data-requests", json={"request_type": "BACKUP", "notes": "Nightly DR snapshot"})
    assert dr.status_code == 201

    gov = owner_a.get("/api/v1/voice/governance").json()
    assert gov["policy"]["mfa_required"] is True
    assert gov["policy"]["recording_retention_days"] == 180
    assert gov["policy"]["last_backup_at"] is not None
    assert len(gov["api_keys"]) == 1
    assert len(gov["data_requests"]) == 1

    # 4. Append-only Audit Logs + Tenant Isolation
    logs_a = owner_a.get("/api/v1/voice/audit-logs").json()["items"]
    actions_a = {l["action"] for l in logs_a}
    assert "voice.team.invite" in actions_a
    assert "voice.api_key.rotate" in actions_a
    assert "voice.governance.update" in actions_a
    assert "voice.data_request.backup" in actions_a
    logs_b = owner_b.get("/api/v1/voice/audit-logs").json()["items"]
    assert "voice.api_key.rotate" not in {l["action"] for l in logs_b}
