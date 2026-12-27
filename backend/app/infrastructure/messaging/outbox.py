"""Patterns #21 & #22: Transactional Outbox Processor & Message Queue with Dead-Letter Queue (DLQ)."""
from __future__ import annotations

import json
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from threading import Lock
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.cache import get_redis
from app.core.metrics import metrics_registry
from app.models.flowpilot import FpOutboxEvent


@dataclass
class QueueMessage:
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    topic: str = "default"
    payload: dict[str, Any] = field(default_factory=dict)
    attempts: int = 0
    max_attempts: int = 3
    error: str | None = None


class MessageQueue:
    """Pattern #22: Redis-backed queue (with thread-safe in-memory fallback) and Dead-Letter Queue."""

    def __init__(self, namespace: str = "aqivo:mq"):
        self.namespace = namespace
        self._lock = Lock()
        self._queues: dict[str, deque[QueueMessage]] = {}
        self._dlq: list[QueueMessage] = []

    def enqueue(self, topic: str, payload: dict[str, Any], max_attempts: int = 3) -> QueueMessage:
        msg = QueueMessage(topic=topic, payload=payload, max_attempts=max_attempts)
        r = get_redis()
        if r is not None:
            try:
                r.rpush(f"{self.namespace}:{topic}", json.dumps({"id": msg.id, "topic": topic, "payload": payload, "attempts": 0, "max_attempts": max_attempts}))
                return msg
            except Exception:
                pass
        with self._lock:
            self._queues.setdefault(topic, deque()).append(msg)
        return msg

    def consume_one(self, topic: str, handler: Callable[[dict[str, Any]], None]) -> str:
        msg: QueueMessage | None = None
        r = get_redis()
        if r is not None:
            try:
                raw = r.lpop(f"{self.namespace}:{topic}")
                if raw:
                    data = json.loads(raw)
                    msg = QueueMessage(**data)
            except Exception:
                msg = None
        if msg is None:
            with self._lock:
                q = self._queues.get(topic)
                if q:
                    msg = q.popleft()
        if msg is None:
            return "EMPTY"

        msg.attempts += 1
        try:
            handler(msg.payload)
            return "PROCESSED"
        except Exception as exc:
            msg.error = str(exc)
            if msg.attempts < msg.max_attempts:
                with self._lock:
                    self._queues.setdefault(topic, deque()).append(msg)
                return "RETRY_QUEUED"
            with self._lock:
                self._dlq.append(msg)
            metrics_registry.inc("aqivo_dlq_messages_total")
            return "DEAD_LETTERED"

    def dlq_items(self) -> list[QueueMessage]:
        with self._lock:
            return list(self._dlq)


class OutboxProcessor:
    """Pattern #21: Reliably publishes persisted FpOutboxEvent rows to handlers or the MessageQueue."""

    @staticmethod
    def dispatch_pending(
        db: Session,
        business_id: uuid.UUID,
        handler: Callable[[FpOutboxEvent], None],
        limit: int = 50,
    ) -> int:
        rows = list(
            db.scalars(
                select(FpOutboxEvent)
                .where(FpOutboxEvent.business_id == business_id, FpOutboxEvent.status == "PENDING")
                .order_by(FpOutboxEvent.created_at)
                .limit(limit)
            ).all()
        )
        sent = 0
        for row in rows:
            try:
                handler(row)
                row.status = "DISPATCHED"
                row.updated_at = datetime.now(timezone.utc)
                metrics_registry.inc("aqivo_outbox_dispatched_total")
                sent += 1
            except Exception:
                row.status = "FAILED"
        db.flush()
        return sent


message_queue = MessageQueue()
