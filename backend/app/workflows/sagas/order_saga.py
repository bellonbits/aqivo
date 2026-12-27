"""Patterns #18 & #20: CQRS (Command/Query separation) & Saga Pattern with Compensating Actions."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.metrics import metrics_registry
from app.domain.events.bus import OrderCompensatedEvent, OrderCreatedEvent, event_bus
from app.infrastructure.database.uow import UnitOfWork
from app.models.commerce import Order
from app.models.flowpilot import FpIdempotencyRecord, FpOutboxEvent
from app.strategies.commerce import PricingStrategy, ShippingStrategy, StandardPricingStrategy, FlatRateShippingStrategy


class SagaCompensationError(RuntimeError):
    """Raised when a saga step fails and compensating actions have rolled back prior side effects."""


@dataclass(frozen=True)
class CreateOrderCommand:
    business_id: uuid.UUID
    customer_name: str
    customer_phone: str
    subtotal: Decimal
    currency: str = "KES"
    idempotency_key: str | None = None
    simulate_payment_failure: bool = False


class CheckoutOrderSaga:
    """Pattern #20: Multi-step checkout saga with automatic compensation & transactional outbox."""

    def __init__(
        self,
        pricing: PricingStrategy | None = None,
        shipping: ShippingStrategy | None = None,
    ) -> None:
        self.pricing = pricing or StandardPricingStrategy()
        self.shipping = shipping or FlatRateShippingStrategy(Decimal("0"))

    def execute(self, db: Session, cmd: CreateOrderCommand) -> dict[str, Any]:
        # Pattern #17: Idempotency check
        if cmd.idempotency_key:
            existing = db.scalar(
                select(FpIdempotencyRecord).where(
                    FpIdempotencyRecord.business_id == cmd.business_id,
                    FpIdempotencyRecord.idempotency_key == cmd.idempotency_key,
                )
            )
            if existing:
                return {**existing.response_payload, "idempotent_replay": True}

        discounted = self.pricing.calculate_total(cmd.subtotal)
        ship_fee = self.shipping.calculate_shipping(discounted)
        total = discounted + ship_fee

        order_id: uuid.UUID | None = None
        try:
            with UnitOfWork(db, cmd.business_id) as uow:
                # Step 1: Persist Order
                next_num = (
                    db.scalar(
                        select(func.coalesce(func.max(Order.number), 0)).where(Order.business_id == cmd.business_id)
                    )
                    or 0
                ) + 1
                order = Order(
                    business_id=cmd.business_id,
                    number=next_num,
                    token=uuid.uuid4().hex[:24],
                    customer_name=cmd.customer_name,
                    customer_phone=cmd.customer_phone,
                    subtotal=discounted,
                    delivery_fee=ship_fee,
                    total=total,
                    currency=cmd.currency,
                    status="CONFIRMED",
                )
                db.add(order)
                db.flush()
                order_id = order.id

                # Step 2: Simulate downstream payment/inventory failure -> triggers compensation!
                if cmd.simulate_payment_failure:
                    raise RuntimeError("Downstream payment authorization declined")

                # Step 3: Transactional Outbox event in same DB transaction
                db.add(
                    FpOutboxEvent(
                        business_id=cmd.business_id,
                        event_type="ORDER_CONFIRMED",
                        entity_type="ORDER",
                        entity_id=order.id,
                        payload={"order_number": order.number, "total": float(total)},
                    )
                )

                result_payload = {
                    "idempotent_replay": False,
                    "order_id": str(order.id),
                    "order_number": order.number,
                    "total": float(total),
                    "status": order.status,
                }
                if cmd.idempotency_key:
                    db.add(
                        FpIdempotencyRecord(
                            business_id=cmd.business_id,
                            idempotency_key=cmd.idempotency_key,
                            endpoint="CheckoutOrderSaga",
                            response_payload=result_payload,
                        )
                    )
                uow.commit()
        except Exception as exc:
            # Compensating event & metrics
            metrics_registry.inc("aqivo_saga_compensated_total")
            event_bus.publish(
                OrderCompensatedEvent(
                    business_id=cmd.business_id,
                    order_id=order_id or uuid.uuid4(),
                    reason=str(exc),
                )
            )
            raise SagaCompensationError(f"Order saga compensated: {exc}") from exc

        metrics_registry.inc("aqivo_saga_success_total")
        event_bus.publish(
            OrderCreatedEvent(
                business_id=cmd.business_id,
                order_id=order_id,
                total_amount=total,
                currency=cmd.currency,
            )
        )
        return result_payload


class OrderReadQuery:
    """Pattern #18: CQRS read-only projection for order summaries."""

    @staticmethod
    def get_summary(db: Session, business_id: uuid.UUID) -> dict[str, Any]:
        count = db.scalar(select(func.count()).select_from(Order).where(Order.business_id == business_id)) or 0
        total_val = db.scalar(select(func.coalesce(func.sum(Order.total), 0)).where(Order.business_id == business_id)) or Decimal("0")
        return {"order_count": int(count), "total_revenue": float(total_val)}
