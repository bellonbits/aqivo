"""Comprehensive verification suite for Aqivo's 25 Software Architecture & Design Patterns."""
from __future__ import annotations

import threading
import time
import uuid
from decimal import Decimal

import pytest

from app.adapters.providers import ProviderFactory
from app.core.cache import cache_delete, cache_get, cache_get_or_set, cache_set
from app.core.circuit_breaker import CircuitBreaker, CircuitBreakerOpenException, CircuitState
from app.core.decorators import time_execution
from app.core.singleton import ApplicationRuntimeRegistry, SystemMetricsCollector
from app.domain.builders import ExecutiveReportBuilder, NotificationBuilder
from app.domain.events.bus import OrderCompensatedEvent, OrderCreatedEvent, event_bus
from app.infrastructure.database.uow import UnitOfWork
from app.infrastructure.messaging.outbox import MessageQueue, OutboxProcessor
from app.infrastructure.resilience.resilience import Bulkhead, BulkheadFullError, retry_with_backoff
from app.strategies.commerce import (
    FlatRateShippingStrategy,
    FreeOverThresholdShippingStrategy,
    PercentageDiscountStrategy,
)
from app.workflows.sagas.order_saga import (
    CheckoutOrderSaga,
    CreateOrderCommand,
    OrderReadQuery,
    SagaCompensationError,
)


def test_singleton_factory_strategy_adapter_builder_and_decorator():
    # Singleton
    assert SystemMetricsCollector() is SystemMetricsCollector()
    assert ApplicationRuntimeRegistry() is ApplicationRuntimeRegistry()

    # Factory + Adapter
    manual_pg = ProviderFactory.payment_gateway("manual")
    res = manual_pg.authorize(amount=Decimal("100.00"), currency="KES", idempotency_key="idem-123456")
    assert res.status == "AUTHORIZED"
    stripe_no_key = ProviderFactory.payment_gateway("stripe")
    assert stripe_no_key.authorize(amount=Decimal("50.00"), currency="USD", idempotency_key="k2").status == "AWAITING_CREDENTIALS"
    s3 = ProviderFactory.storage("s3", bucket="prod-bucket")
    assert s3.build_object_key(uuid.uuid4(), "doc.pdf").startswith("s3://prod-bucket/")

    # Strategy
    pricing = PercentageDiscountStrategy(Decimal("10"))
    shipping = FreeOverThresholdShippingStrategy(Decimal("5.00"), Decimal("100.00"))
    discounted = pricing.calculate_total(Decimal("120.00"))
    assert discounted == Decimal("108.00")
    assert shipping.calculate_shipping(discounted) == Decimal("0.00")
    assert FlatRateShippingStrategy(Decimal("7.50")).calculate_shipping(discounted) == Decimal("7.50")

    # Builder
    notif = NotificationBuilder().channel("email").to("ops@aqivo.shop").subject("Alert").body("Ready").meta(priority="high").build()
    assert notif.channel == "EMAIL"
    assert notif.metadata["priority"] == "high"
    rep = ExecutiveReportBuilder("Q4 Board Pack").report_type("pnl").format("pdf").add_section("ratios").build()
    assert rep.sections == ["ratios"]

    # Decorator
    @time_execution("unit_test_fn")
    def _work(x: int) -> int:
        return x * 2

    assert _work(21) == 42


def test_circuit_breaker_retry_bulkhead_and_cache_aside():
    # Circuit Breaker
    cb = CircuitBreaker(name="test_ext", failure_threshold=2, reset_interval=0.05, half_open_success_threshold=1)
    assert cb.state == CircuitState.CLOSED
    for _ in range(2):
        with pytest.raises(RuntimeError):
            cb.call(lambda: (_ for _ in ()).throw(RuntimeError("down")))
    assert cb.state == CircuitState.OPEN
    with pytest.raises(CircuitBreakerOpenException):
        cb.call(lambda: "never")
    time.sleep(0.06)
    assert cb.state == CircuitState.HALF_OPEN
    assert cb.call(lambda: "ok") == "ok"
    assert cb.state == CircuitState.CLOSED

    # Retry (with idempotency safety)
    attempts = {"n": 0}

    def _flaky():
        attempts["n"] += 1
        if attempts["n"] < 3:
            raise TimeoutError("transient")
        return "recovered"

    assert retry_with_backoff(_flaky, max_attempts=3, base_delay=0.005) == "recovered"
    assert attempts["n"] == 3

    # Financial mutation without idempotency key is NOT retried blindly
    fin_attempts = {"n": 0}

    def _fin_fail():
        fin_attempts["n"] += 1
        raise TimeoutError("gateway timeout")

    with pytest.raises(TimeoutError):
        retry_with_backoff(_fin_fail, max_attempts=3, is_financial_mutation=True, idempotency_key=None)
    assert fin_attempts["n"] == 1

    # Bulkhead saturation
    bh = Bulkhead("ai_pool", max_concurrent=1, acquire_timeout=0.02)
    entered = threading.Event()
    release = threading.Event()

    def _holder():
        def _inner():
            entered.set()
            release.wait(timeout=1.0)
        bh.execute(_inner)

    t = threading.Thread(target=_holder)
    t.start()
    entered.wait(timeout=1.0)
    with pytest.raises(BulkheadFullError):
        bh.execute(lambda: "blocked")
    release.set()
    t.join()

    # Cache-Aside
    key = f"test:cache:{uuid.uuid4().hex}"
    assert cache_get(key) is None
    assert cache_get_or_set(key, lambda: {"v": 99}, ttl=60) == {"v": 99}
    assert cache_get(key) == {"v": 99}
    cache_delete(key)
    assert cache_get(key) is None


def test_uow_saga_compensation_cqrs_outbox_events_and_metrics(client, db, make_owner):
    owner = make_owner("patterns@example.com", "Pattern Owner", "Patterns Corp")
    biz_id = uuid.UUID(owner.id)

    events_seen: list[str] = []
    event_bus.subscribe(OrderCreatedEvent, lambda e: events_seen.append(e.event_type))
    event_bus.subscribe(OrderCompensatedEvent, lambda e: events_seen.append(e.event_type))

    saga = CheckoutOrderSaga(
        pricing=PercentageDiscountStrategy(Decimal("10")),
        shipping=FlatRateShippingStrategy(Decimal("15.00")),
    )

    # 1. Successful Saga + Idempotency + Outbox + CQRS Read Query
    cmd = CreateOrderCommand(
        business_id=biz_id,
        customer_name="Alice",
        customer_phone="+254700000001",
        subtotal=Decimal("200.00"),
        idempotency_key="saga-idem-1",
    )
    res1 = saga.execute(db, cmd)
    assert res1["idempotent_replay"] is False
    assert res1["total"] == 195.0  # (200 * 0.9) + 15

    res_replay = saga.execute(db, cmd)
    assert res_replay["idempotent_replay"] is True
    assert res_replay["order_id"] == res1["order_id"]

    summary = OrderReadQuery.get_summary(db, biz_id)
    assert summary["order_count"] == 1
    assert summary["total_revenue"] == 195.0

    # 2. Failed Saga triggers rollback & compensation (order_count remains 1!)
    fail_cmd = CreateOrderCommand(
        business_id=biz_id,
        customer_name="Bob",
        customer_phone="+254700000002",
        subtotal=Decimal("500.00"),
        simulate_payment_failure=True,
    )
    with pytest.raises(SagaCompensationError):
        saga.execute(db, fail_cmd)
    assert OrderReadQuery.get_summary(db, biz_id)["order_count"] == 1
    assert "OrderCreatedEvent" in events_seen
    assert "OrderCompensatedEvent" in events_seen

    # 3. Transactional Outbox dispatch
    dispatched_types: list[str] = []
    count = OutboxProcessor.dispatch_pending(db, biz_id, lambda evt: dispatched_types.append(evt.event_type))
    db.commit()
    assert count == 1
    assert dispatched_types == ["ORDER_CONFIRMED"]

    # 4. Message Queue & Dead-Letter Queue (DLQ)
    mq = MessageQueue("test_mq")
    mq.enqueue("emails", {"to": "a@b.com"}, max_attempts=2)
    assert mq.consume_one("emails", lambda _p: (_ for _ in ()).throw(RuntimeError("smtp down"))) == "RETRY_QUEUED"
    assert mq.consume_one("emails", lambda _p: (_ for _ in ()).throw(RuntimeError("smtp down"))) == "DEAD_LETTERED"
    assert len(mq.dlq_items()) == 1

    # 5. Prometheus /metrics endpoint
    m_res = client.get("/metrics")
    assert m_res.status_code == 200
    assert "aqivo_saga_success_total" in m_res.text
    assert "aqivo_saga_compensated_total" in m_res.text
