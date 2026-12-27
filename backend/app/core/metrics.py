"""Observability: Prometheus-compatible text exposition metrics for Aqivo."""
from __future__ import annotations

from threading import Lock

from app.core.cache import get_cache_stats
from app.core.singleton import SystemMetricsCollector


class PrometheusRegistry:
    """Thread-safe counter & gauge registry exported in Prometheus 0.0.4 text format."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._counters: dict[str, float] = {
            "aqivo_saga_success_total": 0.0,
            "aqivo_saga_compensated_total": 0.0,
            "aqivo_outbox_dispatched_total": 0.0,
            "aqivo_dlq_messages_total": 0.0,
        }

    def inc(self, name: str, amount: float = 1.0) -> None:
        with self._lock:
            self._counters[name] = self._counters.get(name, 0.0) + amount

    def render(self) -> str:
        sys_metrics = SystemMetricsCollector().snapshot()
        cache_stats = get_cache_stats()
        lines: list[str] = [
            "# HELP aqivo_uptime_seconds Process uptime in seconds",
            "# TYPE aqivo_uptime_seconds gauge",
            f"aqivo_uptime_seconds {sys_metrics.get('uptime_seconds', 0)}",
            "# HELP aqivo_cache_hits_total Cache hit count",
            "# TYPE aqivo_cache_hits_total counter",
            f"aqivo_cache_hits_total {cache_stats.get('hits', 0)}",
            "# HELP aqivo_cache_misses_total Cache miss count",
            "# TYPE aqivo_cache_misses_total counter",
            f"aqivo_cache_misses_total {cache_stats.get('misses', 0)}",
        ]
        with self._lock:
            for k, v in sorted(self._counters.items()):
                lines.append(f"# TYPE {k} counter")
                lines.append(f"{k} {v}")
        return "\n".join(lines) + "\n"


metrics_registry = PrometheusRegistry()
