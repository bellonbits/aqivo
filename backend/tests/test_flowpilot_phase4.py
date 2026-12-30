"""Phase 4 tests: Usage metering accuracy, duplicate prevention, KES cost calculation, plan entitlements, and tenant isolation."""
from decimal import Decimal
from app.services.flowpilot_billing import compute_token_cost_kes


def test_phase4_metering_dedup_cost_entitlements_and_isolation(make_owner):
    owner_a = make_owner("fp_p4_a@example.com", "Alice P4", "P4 Corp A")
    owner_b = make_owner("fp_p4_b@example.com", "Bob P4", "P4 Corp B")

    # 1. Cost calculation
    cost = compute_token_cost_kes("OPENAI", 1000, 500)
    assert cost == Decimal("0.059000")

    # 2. Meter an AI action & verify idempotent duplicate prevention
    m1 = owner_a.post(
        "/api/v1/flowpilot/billing/meter",
        json={
            "action_id": "act-p4-1",
            "action_type": "AI_CASE_CLASSIFY",
            "provider": "OPENAI",
            "model_name": "gpt-4o-mini",
            "input_tokens": 1000,
            "output_tokens": 500,
        },
    )
    assert m1.status_code == 201 or m1.status_code == 200
    assert m1.json()["duplicate_prevented"] is False
    assert m1.json()["currency"] == "KES"

    # Retried action with same action_id must not double-count
    m1_dup = owner_a.post(
        "/api/v1/flowpilot/billing/meter",
        json={
            "action_id": "act-p4-1",
            "action_type": "AI_CASE_CLASSIFY",
            "provider": "OPENAI",
            "model_name": "gpt-4o-mini",
            "input_tokens": 1000,
            "output_tokens": 500,
        },
    )
    assert m1_dup.status_code == 200
    assert m1_dup.json()["duplicate_prevented"] is True

    # 3. Rolling 30-day aggregation & subscription isolation
    bill_a = owner_a.get("/api/v1/flowpilot/billing").json()
    bill_b = owner_b.get("/api/v1/flowpilot/billing").json()
    assert bill_a["usage"]["ai_actions_30d"] == 1
    assert bill_a["usage"]["input_tokens_30d"] == 1000
    assert bill_a["usage"]["output_tokens_30d"] == 500
    assert len(bill_a["daily_series"]) == 30
    assert len(bill_a["provider_breakdown"]) == 1
    assert bill_b["usage"]["ai_actions_30d"] == 0

    # 4. Plan switching & billing history
    up = owner_a.post("/api/v1/flowpilot/billing/plan", json={"plan_tier": "Business"})
    assert up.status_code == 200
    assert up.json()["plan_name"] == "Business"
    assert up.json()["usage"]["ai_actions_limit"] == 2500
    assert any(e["event_type"] == "PLAN_UPGRADED" for e in up.json()["billing_events"])
    assert owner_b.get("/api/v1/flowpilot/billing").json()["plan_name"] == "Growth"
