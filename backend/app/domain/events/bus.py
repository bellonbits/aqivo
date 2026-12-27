"""Patterns #10 & #19: Observer & Event-Driven Architecture — typed domain events and in-process EventBus."""
from __future__ import annotations

import logging
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal
from threading import Lock
from typing import Any, Callable

log = logging.getLogger("aqivo.events")


@dataclass(frozen=True)
class DomainEvent:
    event_id: uuid.UUID = field(default_factory=uuid.uuid4)
    occurred_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    business_id: uuid.UUID | None = None

    @property
    def event_type(self) -> str:
        return self.__class__.__name__


@dataclass(frozen=True)
class OrderCreatedEvent(DomainEvent):
    order_id: uuid.UUID = field(default_factory=uuid.uuid4)
    total_amount: Decimal = Decimal("0")
    currency: str = "KES"


@dataclass(frozen=True)
class OrderCompensatedEvent(DomainEvent):
    order_id: uuid.UUID = field(default_factory=uuid.uuid4)
    reason: str = ""


@dataclass(frozen=True)
class PaymentRecordedEvent(DomainEvent):
    payment_id: uuid.UUID = field(default_factory=uuid.uuid4)
    amount: Decimal = Decimal("0")
    provider: str = "manual"


EventHandler = Callable[[DomainEvent], None]


class DomainEventBus:
    """Thread-safe Observer bus for publishing typed domain events."""

    def __init__(self) -> None:
        self._subscribers: dict[str, list[EventHandler]] = defaultdict(list)
        self._lock = Lock()

    def subscribe(self, event_type: type[DomainEvent] | str, handler: EventHandler) -> None:
        key = event_type if isinstance(event_type, str) else event_type.__name__
        with self._lock:
            if handler not in self._subscribers[key]:
                self._subscribers[key].append(handler)

    def publish(self, event: DomainEvent) -> int:
        with self._lock:
            handlers = list(self._subscribers.get(event.event_type, [])) + list(self._subscribers.get("*", []))
        delivered = 0
        for h in handlers:
            try:
                h(event)
                delivered += 1
            except Exception as exc:  # isolate observer failures
                log.warning("Event handler failed for %s: %s", event.event_type, exc)
        return delivered

    def clear(self) -> None:
        with self._lock:
            self._subscribers.clear()


event_bus = DomainEventBus()
