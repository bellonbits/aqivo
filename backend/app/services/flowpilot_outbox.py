"""FlowPilot Phase 6: Transactional Outbox Dispatcher, Idempotent Consumer, Exponential Backoff & Replay."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import random
import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.metrics import metrics_registry
from app.models.flowpilot import FpIdempotencyRecord, FpOutboxEvent
from app.services.audit import audit


def enqueue_outbox_event(
    db: Session,
    *,
    business_id: uuid.UUID,
    event_type: str,
    entity_type: str,
    entity_id: uuid.UUID,
    payload: dict[str, Any],
    idempotency_key: str | None = None,
    max_attempts: int = 5,
) -> tuple[FpOutboxEvent, bool]:
    """Create an outbox event inside the active transaction, deduplicating by idempotency_key if provided."""
    if idempotency_key:
        existing = db.scalar(
            select(FpOutboxEvent).where(
                FpOutboxEvent.business_id == business_id,
                FpOutboxEvent.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            return existing, True

    ev = FpOutboxEvent(
        business_id=business_id,
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        payload=payload,
        status="PENDING",
        attempts=0,
        max_attempts=max_attempts,
        idempotency_key=idempotency_key,
    )
    db.add(ev)
    db.flush()
    return ev, False


def _consume_idempotently(db: Session, ev: FpOutboxEvent) -> bool:
    """Ensure each outbox event is processed at most once by downstream consumers."""
    key = f"outbox_consume:{ev.idempotency_key or ev.id}"
    already = db.scalar(
        select(FpIdempotencyRecord).where(
            FpIdempotencyRecord.business_id == ev.business_id,
            FpIdempotencyRecord.idempotency_key == key,
        )
    )
    if already is not None:
        return True

    payload = ev.payload or {}
    if payload.get("simulate_failure"):
        raise RuntimeError(str(payload.get("failure_reason") or "Simulated downstream delivery failure"))

    db.add(
        FpIdempotencyRecord(
            business_id=ev.business_id,
            idempotency_key=key,
            endpoint=f"outbox:{ev.event_type}",
            response_payload={"event_id": str(ev.id), "status": "DISPATCHED"},
        )
    )
    return False


def dispatch_outbox_batch(
    db: Session,
    *,
    business_id: uuid.UUID,
    limit: int = 50,
    ignore_backoff: bool = False,
) -> dict[str, int]:
    """Dispatch due PENDING/FAILED outbox events with exponential backoff + jitter and dead-lettering."""
    now = datetime.now(timezone.utc)
    candidates = list(
        db.scalars(
            select(FpOutboxEvent)
            .where(
                FpOutboxEvent.business_id == business_id,
                FpOutboxEvent.status.in_(["PENDING", "FAILED"]),
            )
            .order_by(FpOutboxEvent.created_at)
            .limit(limit)
        ).all()
    )

    dispatched = 0
    failed = 0
    dead_lettered = 0

    for ev in candidates:
        if not ignore_backoff and ev.next_retry_at and ev.next_retry_at > now:
            continue
        ev.attempts += 1
        try:
            _consume_idempotently(db, ev)
            ev.status = "DISPATCHED"
            ev.processed_at = now
            ev.last_error = None
            ev.next_retry_at = None
            dispatched += 1
        except Exception as exc:  # noqa: BLE001
            ev.last_error = str(exc)[:500]
            if ev.attempts >= (ev.max_attempts or 5):
                ev.status = "DEAD_LETTER"
                ev.next_retry_at = None
                dead_lettered += 1
            else:
                ev.status = "FAILED"
                backoff_sec = min(300, (2 ** ev.attempts) + random.uniform(0.1, 1.0))
                ev.next_retry_at = now + timedelta(seconds=backoff_sec)
                failed += 1

    if dispatched:
        metrics_registry.inc("aqivo_outbox_dispatched_total", float(dispatched))
    if failed or dead_lettered:
        metrics_registry.inc("aqivo_outbox_failed_total", float(failed + dead_lettered))

    return {"dispatched": dispatched, "failed": failed, "dead_lettered": dead_lettered}


def replay_outbox_event(
    db: Session,
    *,
    business_id: uuid.UUID,
    event_id: uuid.UUID,
    user_id: uuid.UUID,
) -> FpOutboxEvent:
    ev = db.scalar(
        select(FpOutboxEvent).where(
            FpOutboxEvent.id == event_id,
            FpOutboxEvent.business_id == business_id,
        )
    )
    if ev is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Outbox event not found")
    if ev.status == "DISPATCHED":
        return ev

    # Clear simulation flag on manual replay if present, reset retry state
    if isinstance(ev.payload, dict) and ev.payload.get("simulate_failure"):
        cleaned = dict(ev.payload)
        cleaned.pop("simulate_failure", None)
        ev.payload = cleaned

    ev.status = "PENDING"
    ev.next_retry_at = None
    ev.last_error = None
    if ev.attempts >= (ev.max_attempts or 5):
        ev.max_attempts = ev.attempts + 1
    db.flush()

    dispatch_outbox_batch(db, business_id=business_id, limit=50, ignore_backoff=True)
    audit(
        db,
        "flowpilot.outbox.replay",
        user_id=user_id,
        business_id=business_id,
        resource_type="fp_outbox",
        resource_id=ev.id,
        meta={"status": ev.status, "attempts": ev.attempts},
    )
    return ev


def get_outbox_summary(db: Session, *, business_id: uuid.UUID, status_filter: str | None = None, limit: int = 50) -> dict[str, Any]:
    all_rows = list(
        db.scalars(
            select(FpOutboxEvent)
            .where(FpOutboxEvent.business_id == business_id)
            .order_by(desc(FpOutboxEvent.created_at))
            .limit(200)
        ).all()
    )
    latencies = [
        int((r.processed_at - r.created_at).total_seconds() * 1000)
        for r in all_rows
        if r.processed_at and r.created_at
    ]
    rows = [r for r in all_rows if not status_filter or r.status == status_filter][:limit]
    return {
        "counts": {
            "total": len(all_rows),
            "pending": sum(1 for r in all_rows if r.status == "PENDING"),
            "dispatched": sum(1 for r in all_rows if r.status == "DISPATCHED"),
            "failed": sum(1 for r in all_rows if r.status == "FAILED"),
            "dead_letter": sum(1 for r in all_rows if r.status == "DEAD_LETTER"),
            "avg_latency_ms": round(sum(latencies) / len(latencies), 1) if latencies else 0.0,
        },
        "items": [
            {
                "id": str(e.id),
                "business_id": str(e.business_id),
                "event_type": e.event_type,
                "entity_type": e.entity_type,
                "entity_id": str(e.entity_id),
                "payload": e.payload or {},
                "status": e.status,
                "attempts": e.attempts,
                "max_attempts": e.max_attempts,
                "last_error": e.last_error,
                "next_retry_at": e.next_retry_at.isoformat() if e.next_retry_at else None,
                "processed_at": e.processed_at.isoformat() if e.processed_at else None,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in rows
        ],
    }
