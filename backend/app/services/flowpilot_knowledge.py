"""FlowPilot Knowledge & Grounding Service: Retrieves verified business records and tracks AI source attribution."""
from __future__ import annotations

import hashlib
import uuid
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.flowpilot import (
    FpCustomerOrder,
    FpKnowledgeDocument,
    FpPurchaseOrder,
    FpRefundPolicy,
    FpSupplier,
)


def compute_checksum(content: str) -> str:
    return hashlib.sha256((content or "").encode("utf-8")).hexdigest()


def retrieve_grounding_context(
    db: Session,
    *,
    business_id: uuid.UUID,
    operation_type: str,
    query_text: str = "",
    supplier_name: str = "",
    po_number: str = "",
    customer_email: str = "",
    order_number: str = "",
) -> dict[str, Any]:
    """
    Retrieve verified tenant records for an operation, validate source availability,
    and flag any missing or unverified information.
    """
    op = (operation_type or "GENERAL").upper()
    verified_sources: list[dict[str, Any]] = []
    missing_or_unverified: list[str] = []
    context_lines: list[str] = []

    if op == "CUSTOMER_CASE":
        # Active refund policy
        pol = db.scalar(
            select(FpRefundPolicy).where(
                FpRefundPolicy.business_id == business_id,
                FpRefundPolicy.deleted_at.is_(None),
                FpRefundPolicy.is_active.is_(True),
            )
        )
        if pol:
            verified_sources.append(
                {
                    "source_type": "REFUND_POLICY",
                    "source_id": str(pol.id),
                    "label": f"{pol.name} (v{pol.version})",
                    "version": pol.version,
                    "verified": True,
                }
            )
            context_lines.append(
                f"Active Refund Policy '{pol.name}' v{pol.version}: window={pol.return_window_days}d, "
                f"max_auto_refund=KSh {float(pol.max_auto_refund_amount):,.2f}, "
                f"approval_above=KSh {float(pol.require_approval_above):,.2f}, escalate_above=KSh {float(pol.escalate_above):,.2f}."
            )
        else:
            missing_or_unverified.append("No active refund policy configured.")

        # Customer order lookup
        order: FpCustomerOrder | None = None
        if order_number:
            order = db.scalar(
                select(FpCustomerOrder).where(
                    FpCustomerOrder.business_id == business_id,
                    FpCustomerOrder.order_number == order_number,
                )
            )
        if order is None and customer_email:
            order = db.scalar(
                select(FpCustomerOrder)
                .where(
                    FpCustomerOrder.business_id == business_id,
                    FpCustomerOrder.customer_email == customer_email,
                )
                .order_by(desc(FpCustomerOrder.order_date))
            )
        if order:
            verified_sources.append(
                {
                    "source_type": "CUSTOMER_ORDER",
                    "source_id": str(order.id),
                    "label": f"Order {order.order_number} ({order.currency} {float(order.total_amount):,.2f})",
                    "version": 1,
                    "verified": True,
                }
            )
            context_lines.append(
                f"Verified Order {order.order_number}: status={order.status}, total={order.currency} {float(order.total_amount):,.2f}."
            )
        else:
            missing_or_unverified.append("No matching verified customer order found.")

    elif op == "INVOICE_RECONCILIATION":
        # Supplier verification check
        sup: FpSupplier | None = None
        if supplier_name:
            sup = db.scalar(
                select(FpSupplier).where(
                    FpSupplier.business_id == business_id,
                    FpSupplier.deleted_at.is_(None),
                    FpSupplier.name.ilike(f"%{supplier_name.strip()}%"),
                )
            )
        if sup:
            if sup.verification_status == "VERIFIED":
                verified_sources.append(
                    {
                        "source_type": "SUPPLIER",
                        "source_id": str(sup.id),
                        "label": f"{sup.name} (Tax ID: {sup.tax_id or 'N/A'})",
                        "version": 1,
                        "verified": True,
                    }
                )
                context_lines.append(
                    f"Verified Supplier '{sup.name}': tax_id={sup.tax_id or 'N/A'}, terms={sup.payment_terms_days}d."
                )
            else:
                missing_or_unverified.append(
                    f"Supplier '{sup.name}' is {sup.verification_status} (not yet verified)."
                )
        else:
            missing_or_unverified.append("Supplier not found in verified directory.")

        # Purchase order lookup
        po: FpPurchaseOrder | None = None
        if po_number:
            po = db.scalar(
                select(FpPurchaseOrder).where(
                    FpPurchaseOrder.business_id == business_id,
                    FpPurchaseOrder.po_number == po_number.strip(),
                )
            )
        if po:
            verified_sources.append(
                {
                    "source_type": "PURCHASE_ORDER",
                    "source_id": str(po.id),
                    "label": f"PO {po.po_number} ({po.currency} {float(po.total_amount):,.2f})",
                    "version": po.version,
                    "verified": bool(po.verified),
                }
            )
            context_lines.append(
                f"Verified PO {po.po_number} v{po.version}: total={po.currency} {float(po.total_amount):,.2f}, tolerance={float(po.tolerance_pct)}%."
            )
        else:
            missing_or_unverified.append("No matching Purchase Order found for reconciliation.")

    # Knowledge documents (verified & active)
    docs = db.scalars(
        select(FpKnowledgeDocument)
        .where(
            FpKnowledgeDocument.business_id == business_id,
            FpKnowledgeDocument.deleted_at.is_(None),
            FpKnowledgeDocument.is_active.is_(True),
        )
        .order_by(desc(FpKnowledgeDocument.updated_at))
        .limit(10)
    ).all()

    q_words = {w for w in (query_text or "").lower().split() if len(w) > 3}
    matched_docs = 0
    for d in docs:
        haystack = f"{d.title} {d.content_text}".lower()
        if q_words and not any(w in haystack for w in q_words) and matched_docs >= 2:
            continue
        if d.is_verified:
            matched_docs += 1
            verified_sources.append(
                {
                    "source_type": f"KNOWLEDGE_{d.doc_type}",
                    "source_id": str(d.id),
                    "label": f"{d.title} (v{d.version})",
                    "version": d.version,
                    "verified": True,
                }
            )
            context_lines.append(f"[{d.doc_type}] {d.title} v{d.version}: {d.content_text[:300]}")
        else:
            missing_or_unverified.append(f"Knowledge document '{d.title}' v{d.version} is unverified.")

    return {
        "operation_type": op,
        "verified_sources": verified_sources,
        "missing_or_unverified": missing_or_unverified,
        "verified_count": len(verified_sources),
        "has_gaps": len(missing_or_unverified) > 0,
        "context_summary": "\n".join(context_lines) if context_lines else "No verified grounding records found.",
    }
