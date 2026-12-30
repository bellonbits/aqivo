"""Phase 1 tests: Refund policy versioning/thresholds/escalation, AI adapters/routing, credential masking, and tenant isolation."""
from datetime import date, timedelta
from decimal import Decimal

from app.services.flowpilot_ai import (
    AnthropicAdapter,
    GroqAdapter,
    OpenAiAdapter,
    get_ai_provider_adapter,
    resolve_task_route,
)
from app.models.flowpilot import FpAiConfig


def test_phase1_policy_versioning_thresholds_escalation_and_isolation(make_owner):
    owner_a = make_owner("fp_p1_a@example.com", "Alice P1", "P1 Corp A")
    owner_b = make_owner("fp_p1_b@example.com", "Bob P1", "P1 Corp B")

    # 1. Seed delivered order for owner_a
    order_res = owner_a.post(
        "/api/v1/flowpilot/customer-ops/orders",
        json={
            "order_number": "ORD-P1-100",
            "customer_name": "Amina Mwangi",
            "customer_email": "amina@example.com",
            "order_date": (date.today() - timedelta(days=5)).isoformat(),
            "delivered_date": (date.today() - timedelta(days=2)).isoformat(),
            "currency": "KES",
            "total_amount": "30000.00",
            "status": "DELIVERED",
        },
    )
    assert order_res.status_code == 201

    # 2. Publish policy v1 (manual) then v2 with auto_resolve_enabled=True, max_auto_refund=3000, require_approval_above=2000, escalate_above=15000
    pol_v1 = owner_a.post(
        "/api/v1/flowpilot/customer-ops/policies",
        json={
            "name": "Initial Manual Policy",
            "return_window_days": 30,
            "max_auto_refund_amount": "1000.00",
            "require_approval_above": "1000.00",
            "escalate_above": "10000.00",
            "auto_resolve_enabled": False,
        },
    )
    assert pol_v1.status_code == 201
    pol_v2 = owner_a.post(
        "/api/v1/flowpilot/customer-ops/policies",
        json={
            "name": "Strict Escalation Policy",
            "return_window_days": 14,
            "max_auto_refund_amount": "3000.00",
            "require_approval_above": "2000.00",
            "escalate_above": "15000.00",
            "escalation_role": "FINANCE_ADMIN",
            "min_ai_confidence": "0.80",
            "auto_resolve_enabled": True,
            "notes": "Phase 1 threshold policy",
        },
    )
    assert pol_v2.status_code == 201
    assert pol_v2.json()["version"] >= 1

    # 3. Refund under approval threshold (1500 KES) -> auto-resolved
    c_low = owner_a.post(
        "/api/v1/flowpilot/customer-ops/cases",
        json={
            "customer_name": "Amina Mwangi",
            "customer_email": "amina@example.com",
            "subject": "Refund request for ORD-P1-100",
            "body": "Please refund KES 1500 for ORD-P1-100.",
            "external_message_id": "msg-p1-low",
        },
    )
    assert c_low.status_code == 201
    assert c_low.json()["status"] == "RESOLVED"
    assert c_low.json()["policy_evaluation"]["auto_resolve_permitted"] is True

    # 4. Refund above require_approval_above (2500 KES) -> AWAITING_APPROVAL
    c_mid = owner_a.post(
        "/api/v1/flowpilot/customer-ops/cases",
        json={
            "customer_name": "Amina Mwangi",
            "customer_email": "amina@example.com",
            "subject": "Partial refund ORD-P1-100",
            "body": "Please refund KSh 2500 for ORD-P1-100.",
            "external_message_id": "msg-p1-mid",
        },
    )
    assert c_mid.status_code == 201
    assert c_mid.json()["status"] == "AWAITING_APPROVAL"
    assert c_mid.json()["policy_evaluation"]["approval_required"] is True
    assert c_mid.json()["policy_evaluation"]["escalation_required"] is False

    # 5. Refund above escalate_above (20000 KES) -> ESCALATED
    c_high = owner_a.post(
        "/api/v1/flowpilot/customer-ops/cases",
        json={
            "customer_name": "Amina Mwangi",
            "customer_email": "amina@example.com",
            "subject": "Full refund ORD-P1-100",
            "body": "Please refund KES 20000 for ORD-P1-100.",
            "external_message_id": "msg-p1-high",
        },
    )
    assert c_high.status_code == 201
    assert c_high.json()["status"] == "ESCALATED"
    assert c_high.json()["policy_evaluation"]["escalation_required"] is True
    assert c_high.json()["policy_evaluation"]["escalation_role"] == "FINANCE_ADMIN"

    # 6. Policy history & tenant isolation
    pols_a = owner_a.get("/api/v1/flowpilot/customer-ops/policies").json()["items"]
    assert len(pols_a) >= 2
    inactive_pol = next(p for p in pols_a if not p["is_active"])
    # owner_b cannot activate owner_a's policy
    assert owner_b.post(f"/api/v1/flowpilot/customer-ops/policies/{inactive_pol['id']}/activate").status_code == 404
    # owner_a can roll back to inactive policy version
    act = owner_a.post(f"/api/v1/flowpilot/customer-ops/policies/{inactive_pol['id']}/activate")
    assert act.status_code == 200
    assert act.json()["is_active"] is True


def test_phase1_ai_adapters_routing_credentials_and_health(make_owner):
    owner = make_owner("fp_p1_ai@example.com", "Carol P1", "P1 AI Corp")

    # 1. Adapter factory returns interchangeable implementations
    assert isinstance(get_ai_provider_adapter("OPENAI"), OpenAiAdapter)
    assert isinstance(get_ai_provider_adapter("ANTHROPIC"), AnthropicAdapter)
    assert isinstance(get_ai_provider_adapter("GROQ"), GroqAdapter)

    # 2. Task routing resolution
    cfg = FpAiConfig(
        provider="OPENAI",
        model_name="gpt-4o-mini",
        temperature=Decimal("0.20"),
        max_tokens=1024,
        task_routing={"INVOICE_EXTRACT": {"provider": "GROQ", "model_name": "llama-3.3-70b-versatile"}},
    )
    prov, model, temp, tokens = resolve_task_route(cfg, "INVOICE_EXTRACT")
    assert prov == "GROQ"
    assert model == "llama-3.3-70b-versatile"
    assert temp == 0.2
    assert tokens == 1024

    # 3. Credential masking (never leaks plaintext key)
    secret = "sk-test-super-secret-9876"
    put_res = owner.put(
        "/api/v1/flowpilot/ai/config",
        json={
            "provider": "ANTHROPIC",
            "model_name": "claude-3-5-haiku-latest",
            "fallback_provider": "GROQ",
            "prompt_version": "v2.0",
            "auto_resolve_confidence": "0.90",
            "temperature": "0.15",
            "max_tokens": 2048,
            "task_routing": {"CASE_CLASSIFY": {"provider": "ANTHROPIC", "model_name": "claude-3-5-haiku-latest"}},
            "api_key": secret,
        },
    )
    assert put_res.status_code == 200
    assert secret not in str(put_res.json())

    get_res = owner.get("/api/v1/flowpilot/ai/config")
    assert get_res.status_code == 200
    data = get_res.json()
    assert data["has_api_key"] is True
    assert data["key_hint"].endswith("9876")
    assert secret not in str(data)
    assert data["fallback_provider"] == "GROQ"

    # 4. Health check reports all 3 adapters without leaking credentials
    # Clear key first or check unconfigured adapters
    health_res = owner.post("/api/v1/flowpilot/ai/health")
    assert health_res.status_code == 200
    h = health_res.json()
    assert secret not in str(h)
    by_prov = {p["provider"]: p for p in h["providers"]}
    assert set(by_prov.keys()) == {"OPENAI", "ANTHROPIC", "GROQ"}
    assert by_prov["OPENAI"]["status"] == "UNCONFIGURED"
    assert by_prov["GROQ"]["status"] == "UNCONFIGURED"
