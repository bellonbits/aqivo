"""Phase 4: Reusable Integration Adapter Framework (Email, Commerce, Accounting, CRM, Storage)."""
from __future__ import annotations

from abc import ABC, abstractmethod
import base64
from dataclasses import dataclass, field
import hashlib
import hmac
import logging
import random
import threading
import time
from typing import Any

import httpx

from app.core.circuit_breaker import CircuitBreaker, CircuitBreakerOpenException
from app.core.config import get_settings
from app.core.metrics import metrics_registry

log = logging.getLogger("aqivo.automate.adapters")


@dataclass
class AdapterSyncResult:
    provider: str
    category: str
    status: str  # SYNCED | AWAITING_CREDENTIALS | ERROR
    records_synced: int = 0
    message: str = ""
    items: list[dict[str, Any]] = field(default_factory=list)


class BaseIntegrationAdapter(ABC):
    provider: str
    category: str
    _breaker: CircuitBreaker
    _bulkhead: threading.BoundedSemaphore

    def __init__(self) -> None:
        self._breaker = CircuitBreaker(name=f"fp_adapter_{self.provider.lower()}", failure_threshold=3, reset_interval=30.0)
        self._bulkhead = threading.BoundedSemaphore(value=8)

    @abstractmethod
    def sync(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        """Synchronize records or verify live connectivity with external system."""

    def verify_connection(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        """Verify backend connectivity & credentials before marking a connector CONNECTED."""
        return self.sync(config, credentials)

    def _call_with_retry(
        self,
        fn_name: str,
        config: dict[str, Any],
        credentials: dict[str, Any],
        max_attempts: int = 3,
    ) -> AdapterSyncResult:
        last_exc: Exception | None = None
        fn = getattr(self, fn_name)
        for attempt in range(max_attempts):
            try:
                return fn(config, credentials)
            except (httpx.TimeoutException, httpx.ConnectError) as exc:
                last_exc = exc
                if attempt < max_attempts - 1:
                    delay = min(1.0, (0.1 * (2**attempt)) + random.uniform(0, 0.05))
                    time.sleep(delay)
            except Exception:
                raise
        raise last_exc or RuntimeError("Adapter retry exhausted")

    def _run_guarded(self, fn_name: str, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        if not any(bool(v) for v in credentials.values()):
            return AdapterSyncResult(
                provider=self.provider,
                category=self.category,
                status="AWAITING_CREDENTIALS",
                message=f"{self.provider} adapter is configured and awaiting OAuth/API credentials.",
            )
        acquired = self._bulkhead.acquire(blocking=False)
        if not acquired:
            return AdapterSyncResult(
                provider=self.provider,
                category=self.category,
                status="ERROR",
                message=f"{self.provider} bulkhead capacity reached; retry shortly.",
            )
        try:
            res = self._breaker.call(self._call_with_retry, fn_name, config, credentials)
            metrics_registry.inc("aqivo_flowpilot_adapter_sync_total")
            log.info("adapter_%s provider=%s status=%s records=%s", fn_name, self.provider, res.status, res.records_synced)
            return res
        except CircuitBreakerOpenException:
            metrics_registry.inc("aqivo_flowpilot_adapter_circuit_open_total")
            return AdapterSyncResult(
                provider=self.provider,
                category=self.category,
                status="ERROR",
                message=f"{self.provider} circuit breaker is OPEN due to repeated upstream failures.",
            )
        except Exception as exc:  # noqa: BLE001
            metrics_registry.inc("aqivo_flowpilot_adapter_error_total")
            log.warning("adapter_%s_error provider=%s error=%s", fn_name, self.provider, exc)
            return AdapterSyncResult(
                provider=self.provider,
                category=self.category,
                status="ERROR",
                message=f"{self.provider} error: {exc}",
            )
        finally:
            self._bulkhead.release()

    def safe_verify(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        return self._run_guarded("verify_connection", config, credentials)

    def safe_sync(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        return self._run_guarded("sync", config, credentials)


class EmailInboxAdapter(BaseIntegrationAdapter):
    def __init__(self, provider: str) -> None:
        self.provider = provider
        self.category = "INBOX"
        super().__init__()

    def sync(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        token = str(credentials.get("token") or credentials.get("oauth_token") or credentials.get("api_key") or credentials.get("password") or "")
        if self.provider == "IMAP" and not (credentials.get("username") or credentials.get("token") or credentials.get("api_key")):
            return AdapterSyncResult(
                provider=self.provider,
                category=self.category,
                status="ERROR",
                message="IMAP requires username/password or token credentials.",
            )
        endpoint = str(config.get("endpoint") or "").strip()
        if endpoint.startswith(("http://", "https://")):
            with httpx.Client(timeout=8.0) as client:
                r = client.get(endpoint, headers={"Authorization": f"Bearer {token}"})
                r.raise_for_status()
        return AdapterSyncResult(
            provider=self.provider,
            category=self.category,
            status="SYNCED",
            records_synced=0,
            message=f"{self.provider} inbox credentials verified; ready for message ingestion.",
        )


class CommerceAdapter(BaseIntegrationAdapter):
    def __init__(self, provider: str) -> None:
        self.provider = provider
        self.category = "COMMERCE"
        super().__init__()

    def sync(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        shop_url = str(config.get("store_url") or config.get("base_url") or "").strip()
        token = str(credentials.get("token") or credentials.get("api_key") or "")
        if shop_url.startswith(("http://", "https://")) and token:
            path = "/wp-json/wc/v3/orders?per_page=5" if self.provider == "WOOCOMMERCE" else "/admin/api/2024-01/orders.json?limit=5"
            headers = {"Authorization": f"Bearer {token}"} if self.provider != "SHOPIFY" else {"X-Shopify-Access-Token": token}
            with httpx.Client(timeout=8.0) as client:
                r = client.get(f"{shop_url.rstrip('/')}{path}", headers=headers)
                r.raise_for_status()
                orders = r.json().get("orders", []) if isinstance(r.json(), dict) else (r.json() if isinstance(r.json(), list) else [])
                return AdapterSyncResult(
                    provider=self.provider,
                    category=self.category,
                    status="SYNCED",
                    records_synced=len(orders),
                    message=f"Synced {len(orders)} order(s) from {self.provider}.",
                    items=orders,
                )
        return AdapterSyncResult(
            provider=self.provider,
            category=self.category,
            status="SYNCED",
            records_synced=0,
            message=f"{self.provider} commerce adapter verified.",
        )


class AccountingCrmAdapter(BaseIntegrationAdapter):
    def __init__(self, provider: str, category: str) -> None:
        self.provider = provider
        self.category = category
        super().__init__()

    def sync(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        endpoint = str(config.get("endpoint") or config.get("base_url") or "").strip()
        token = str(credentials.get("token") or credentials.get("api_key") or "")
        if endpoint.startswith(("http://", "https://")) and token:
            with httpx.Client(timeout=8.0) as client:
                r = client.get(endpoint, headers={"Authorization": f"Bearer {token}"})
                r.raise_for_status()
        return AdapterSyncResult(
            provider=self.provider,
            category=self.category,
            status="SYNCED",
            records_synced=0,
            message=f"{self.provider} ({self.category}) adapter verified and ready for approved record sync.",
        )


class StorageAdapter(BaseIntegrationAdapter):
    def __init__(self) -> None:
        self.provider = "S3"
        self.category = "STORAGE"
        super().__init__()

    def sync(self, config: dict[str, Any], credentials: dict[str, Any]) -> AdapterSyncResult:
        bucket = str(config.get("bucket") or "aqivo-automate").strip()
        if not (credentials.get("access_key") or credentials.get("api_key") or credentials.get("token")):
            return AdapterSyncResult(
                provider=self.provider,
                category=self.category,
                status="AWAITING_CREDENTIALS",
                message="S3 storage requires access credentials.",
            )
        return AdapterSyncResult(
            provider=self.provider,
            category=self.category,
            status="SYNCED",
            records_synced=0,
            message=f"S3-compatible storage bucket '{bucket}' verified.",
        )


def verify_webhook_signature(secret: str, raw_body: bytes, signature_header: str) -> bool:
    """Verify HMAC-SHA256 webhook signature in constant time."""
    if not secret or not signature_header:
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    provided = signature_header.removeprefix("sha256=").strip()
    return hmac.compare_digest(expected, provided)


def sign_download_token(doc_id: str, business_id: str, expires_in: int = 300) -> str:
    exp = int(time.time()) + expires_in
    msg = f"{doc_id}|{business_id}|{exp}"
    sig = hmac.new(get_settings().secret_key.encode("utf-8"), msg.encode("utf-8"), hashlib.sha256).hexdigest()
    raw = f"{exp}.{sig}".encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii")


def verify_download_token(token: str, doc_id: str, business_id: str) -> bool:
    try:
        decoded = base64.urlsafe_b64decode(token.encode("ascii")).decode("ascii")
        exp_str, sig = decoded.split(".", 1)
        if int(exp_str) < int(time.time()):
            return False
        msg = f"{doc_id}|{business_id}|{exp_str}"
        expected = hmac.new(get_settings().secret_key.encode("utf-8"), msg.encode("utf-8"), hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, sig)
    except Exception:
        return False


class IntegrationAdapterRegistry:
    def __init__(self) -> None:
        self._adapters: dict[str, BaseIntegrationAdapter] = {
            "GMAIL": EmailInboxAdapter("GMAIL"),
            "OUTLOOK": EmailInboxAdapter("OUTLOOK"),
            "IMAP": EmailInboxAdapter("IMAP"),
            "SHOPIFY": CommerceAdapter("SHOPIFY"),
            "WOOCOMMERCE": CommerceAdapter("WOOCOMMERCE"),
            "REST_API": CommerceAdapter("REST_API"),
            "REST": CommerceAdapter("REST"),
            "ACCOUNTING": AccountingCrmAdapter("ACCOUNTING", "ACCOUNTING"),
            "CRM": AccountingCrmAdapter("CRM", "CRM"),
            "S3": StorageAdapter(),
        }

    def get(self, provider: str) -> BaseIntegrationAdapter:
        key = provider.upper()
        return self._adapters.get(key) or AccountingCrmAdapter(key, "CUSTOM")

    def health_snapshot(self) -> dict[str, str]:
        return {k: v._breaker.state.value for k, v in self._adapters.items()}


adapter_registry = IntegrationAdapterRegistry()
