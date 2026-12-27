"""Pattern #8: Strategy Pattern — interchangeable pricing and shipping calculation strategies."""
from __future__ import annotations

from decimal import Decimal
from typing import Protocol


class PricingStrategy(Protocol):
    def calculate_total(self, subtotal: Decimal) -> Decimal: ...


class StandardPricingStrategy:
    def calculate_total(self, subtotal: Decimal) -> Decimal:
        return max(Decimal("0"), subtotal)


class PercentageDiscountStrategy:
    def __init__(self, discount_pct: Decimal):
        self.discount_pct = max(Decimal("0"), min(Decimal("100"), discount_pct))

    def calculate_total(self, subtotal: Decimal) -> Decimal:
        factor = Decimal("1") - (self.discount_pct / Decimal("100"))
        return (subtotal * factor).quantize(Decimal("0.01"))


class ShippingStrategy(Protocol):
    def calculate_shipping(self, order_total: Decimal) -> Decimal: ...


class FlatRateShippingStrategy:
    def __init__(self, fee: Decimal):
        self.fee = max(Decimal("0"), fee)

    def calculate_shipping(self, order_total: Decimal) -> Decimal:
        return self.fee


class FreeOverThresholdShippingStrategy:
    def __init__(self, fee: Decimal, threshold: Decimal):
        self.fee = max(Decimal("0"), fee)
        self.threshold = threshold

    def calculate_shipping(self, order_total: Decimal) -> Decimal:
        return Decimal("0.00") if order_total >= self.threshold else self.fee
