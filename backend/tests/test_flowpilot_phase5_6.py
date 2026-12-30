"""Phase 5 & 6 tests: Operational analytics aggregation, date filtering, CSV export, transactional outbox, retry/dead-letter, replay, and tenant isolation."""
import uuid
from app.core.db import SessionLocal
from app.models.business import Business
from app.services.flowpilot_outbox import dispatch_outbox_batch, enqueue_outbox_event


def test_phase5_operational_analytics_and_isolation(make_owner):
    owner_a = make_owner("fp_p5_a@example.com", "Alice P5", "P5 Corp A")
    owner_b = make_owner("fp_p5_b@example.com", "Bob P5", "P5 Corp B")

    # Seed case + invoice for owner_a
    c_res = owner_a.post(
        "/api/v1/flowpilot/customer-ops/cases",
        json={
            "customer_name": "Grace Wanjiku",
            "customer_email": "grace@example.com",
            "subject": "Order inquiry",
            "body": "Where is my order?",
            "external_message_id": "msg-p5-1",
        },
    )
    assert c_res.status_code == 201

    ana = owner_a.get("/api/v1/flowpilot/analytics?days=7")
    assert ana.status_code == 200
    data = ana.json()
    assert data["window_days"] == 7
    assert data["total_cases"] == 1
    assert "metric_definitions" in data
    assert data["metric_definitions"]["auto_resolution_rate_pct"]["kind"] == "MEASURED"

    # CSV export
    exp = owner_a.get("/api/v1/flowpilot/analytics/export?days=7")
    assert exp.status_code == 200
    assert "auto_resolution_rate_pct" in exp.text

    # Tenant isolation
    ana_b = owner_b.get("/api/v1/flowpilot/analytics?days=30").json()
    assert ana_b["total_cases"] == 0


def test_phase6_transactional_outbox_retry_deadletter_replay_and_isolation(make_owner):
    owner_a = make_owner("fp_p6_a@example.com", "Alice P6", "P6 Corp A")
    owner_b = make_owner("fp_p6_b@example.com", "Bob P6", "P6 Corp B")

    # Resolve owner_a business_id via DB
    with SessionLocal() as db:
        biz_a = db.query(Business).filter(Business.name == "P6 Corp A").first()
        assert biz_a is not None

        # 1. Enqueue event with idempotency key + duplicate check
        ev1, dup1 = enqueue_outbox_event(
            db,
            business_id=biz_a.id,
            event_type="WEBHOOK_DISPATCH",
            entity_type="ORDER",
            entity_id=uuid.uuid4(),
            payload={"order": "ORD-1"},
            idempotency_key="outbox-key-1",
        )
        assert dup1 is False
        ev1_dup, dup2 = enqueue_outbox_event(
            db,
            business_id=biz_a.id,
            event_type="WEBHOOK_DISPATCH",
            entity_type="ORDER",
            entity_id=uuid.uuid4(),
            payload={"order": "ORD-1"},
            idempotency_key="outbox-key-1",
        )
        assert dup2 is True
        assert ev1_dup.id == ev1.id

        # 2. Enqueue failing event with max_attempts=2 -> FAILED -> DEAD_LETTER
        ev_fail, _ = enqueue_outbox_event(
            db,
            business_id=biz_a.id,
            event_type="EMAIL_SEND",
            entity_type="CUSTOMER_CASE",
            entity_id=uuid.uuid4(),
            payload={"simulate_failure": True, "failure_reason": "SMTP timeout"},
            max_attempts=2,
        )
        fail_id = str(ev_fail.id)
        db.commit()

        # First dispatch: ev1 -> DISPATCHED, ev_fail -> FAILED (attempts=1)
        res1 = dispatch_outbox_batch(db, business_id=biz_a.id, ignore_backoff=True)
        db.commit()
        assert res1["dispatched"] == 1
        assert res1["failed"] == 1

        # Second dispatch: ev_fail -> DEAD_LETTER (attempts=2)
        res2 = dispatch_outbox_batch(db, business_id=biz_a.id, ignore_backoff=True)
        db.commit()
        assert res2["dead_lettered"] == 1

    # 3. Verify outbox summary API
    ob = owner_a.get("/api/v1/flowpilot/outbox").json()
    assert ob["counts"]["dispatched"] >= 1
    assert ob["counts"]["dead_letter"] >= 1

    # 4. Tenant isolation on replay: owner_b gets 404
    assert owner_b.post(f"/api/v1/flowpilot/outbox/{fail_id}/replay").status_code == 404

    # 5. Authorized replay recovers dead-lettered event -> DISPATCHED
    rep = owner_a.post(f"/api/v1/flowpilot/outbox/{fail_id}/replay")
    assert rep.status_code == 200
    assert rep.json()["status"] == "DISPATCHED"
