"""Patterns #6 & #9: Factory & Adapter Patterns for Payment Gateways and Object Storage."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol


@dataclass(frozen=True)
class ChargeResult:
    provider: str
    reference: str
    status: str  # AUTHORIZED | CAPTURED | AWAITING_CREDENTIALS | FAILED


class PaymentGatewayAdapter(Protocol):
    provider_name: str

    def authorize(self, *, amount: Decimal, currency: str, idempotency_key: str) -> ChargeResult: ...


class ManualPaymentAdapter:
    provider_name = "manual"

    def authorize(self, *, amount: Decimal, currency: str, idempotency_key: str) -> ChargeResult:
        return ChargeResult(provider="manual", reference=f"MAN-{idempotency_key[:12]}", status="AUTHORIZED")


class StripePaymentAdapter:
    provider_name = "stripe"

    def __init__(self, api_key: str = ""):
        self.api_key = api_key

    def authorize(self, *, amount: Decimal, currency: str, idempotency_key: str) -> ChargeResult:
        if not self.api_key:
            return ChargeResult(provider="stripe", reference="", status="AWAITING_CREDENTIALS")
        return ChargeResult(provider="stripe", reference=f"pi_{uuid.uuid4().hex[:16]}", status="AUTHORIZED")


class StorageAdapter(Protocol):
    backend_name: str

    def build_object_key(self, business_id: uuid.UUID, filename: str) -> str: ...


class LocalStorageAdapter:
    backend_name = "local"

    def build_object_key(self, business_id: uuid.UUID, filename: str) -> str:
        return f"local/{business_id}/{uuid.uuid4().hex}_{filename}"


class S3CompatibleStorageAdapter:
    backend_name = "s3"

    def __init__(self, bucket: str = "aqivo-media"):
        self.bucket = bucket

    def build_object_key(self, business_id: uuid.UUID, filename: str) -> str:
        return f"s3://{self.bucket}/{business_id}/{uuid.uuid4().hex}_{filename}"


class ProviderFactory:
    """Pattern #6: Dynamically instantiates payment and storage adapters."""

    @staticmethod
    def payment_gateway(provider: str, *, api_key: str = "") -> PaymentGatewayAdapter:
        key = provider.strip().lower()
        if key == "stripe":
            return StripePaymentAdapter(api_key=api_key)
        return ManualPaymentAdapter()

    @staticmethod
    def storage(backend: str, *, bucket: str = "aqivo-media") -> StorageAdapter:
        if backend.strip().lower() == "s3":
            return S3CompatibleStorageAdapter(bucket=bucket)
        return LocalStorageAdapter()
