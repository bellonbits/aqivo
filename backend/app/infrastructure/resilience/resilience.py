"""Patterns #14 & #15: Retry (Exponential Backoff + Jitter) & Bulkhead Isolation."""
from __future__ import annotations

import logging
import random
import threading
import time
from typing import Callable, Tuple, Type, TypeVar

log = logging.getLogger("aqivo.resilience")
T = TypeVar("T")


class BulkheadFullError(RuntimeError):
    """Raised when a bulkhead resource pool has no available concurrency slots."""


class Bulkhead:
    """Pattern #15: Isolates concurrency pools per external integration so one slow service cannot exhaust workers."""

    def __init__(self, name: str, max_concurrent: int = 8, acquire_timeout: float = 0.25):
        self.name = name
        self.max_concurrent = max_concurrent
        self.acquire_timeout = acquire_timeout
        self._sem = threading.BoundedSemaphore(max_concurrent)

    def execute(self, fn: Callable[[], T]) -> T:
        acquired = self._sem.acquire(timeout=self.acquire_timeout)
        if not acquired:
            raise BulkheadFullError(f"Bulkhead '{self.name}' saturated (max_concurrent={self.max_concurrent})")
        try:
            return fn()
        finally:
            self._sem.release()


def retry_with_backoff(
    fn: Callable[[], T],
    *,
    max_attempts: int = 3,
    base_delay: float = 0.05,
    max_delay: float = 2.0,
    retry_on: Tuple[Type[BaseException], ...] = (TransientError := (TimeoutError, ConnectionError, OSError)),
    is_financial_mutation: bool = False,
    idempotency_key: str | None = None,
) -> T:
    """Pattern #14: Exponential backoff with full jitter. Never retries financial mutations without an idempotency key."""
    if is_financial_mutation and not idempotency_key:
        return fn()

    last_exc: BaseException | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return fn()
        except retry_on as exc:
            last_exc = exc
            if attempt >= max_attempts:
                raise
            cap = min(max_delay, base_delay * (2 ** (attempt - 1)))
            sleep_for = random.uniform(0.0, cap)
            log.warning("Transient failure (attempt %d/%d): %s; retrying in %.3fs", attempt, max_attempts, exc, sleep_for)
            time.sleep(sleep_for)
    assert last_exc is not None
    raise last_exc
