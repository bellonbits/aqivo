"""FlowPilot AI: Supplier Invoice Extraction, Validation, PO Reconciliation & Approval Routing."""
from __future__ import annotations

import re
import time
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.flowpilot import (
    FpApproval,
    FpInvoiceLineItem,
    FpOutboxEvent,
    FpPurchaseOrder,
    FpSupplier,
    FpSupplierInvoice,
    FpWorkflowExecution,
)
from app.services.audit import audit
from app.services.flowpilot_ai import extract_invoice_fields


def extract_text_from_upload(filename: str, payload: bytes) -> str:
    """Extract readable text from plain-text, CSV, or PDF byte streams using pdfplumber/PyMuPDF when available."""
    if filename.lower().endswith(".pdf") or payload.startswith(b"%PDF"):
        import io

        try:
            import pdfplumber  # type: ignore[import-not-found]

            with pdfplumber.open(io.BytesIO(payload)) as pdf:
                pages = [p.extract_text() or "" for p in pdf.pages]
                joined = "\n".join(t for t in pages if t.strip())
                if joined.strip():
                    return joined
        except Exception:  # noqa: BLE001
            pass

        try:
            import fitz  # type: ignore[import-not-found]

            doc = fitz.open(stream=payload, filetype="pdf")
            joined = "\n".join(page.get_text() for page in doc)
            if joined.strip():
                return joined
        except Exception:  # noqa: BLE001
            pass

        decoded = payload.decode("latin-1", errors="ignore")
        chunks = re.findall(r"\(([^()]{2,200})\)", decoded)
        if chunks:
            return "\n".join(c.replace("\\(", "(").replace("\\)", ")") for c in chunks)
        return re.sub(r"[^\x20-\x7E\n\r\t]", " ", decoded)
    return payload.decode("utf-8", errors="replace")


def _parse_iso_date(val: str | None) -> date | None:
    if not val:
        return None
    try:
        return date.fromisoformat(val[:10])
    except ValueError:
        return None


def validate_and_reconcile_invoice(
    db: Session,
    *,
    business_id: uuid.UUID,
    invoice: FpSupplierInvoice,
) -> FpSupplierInvoice:
    warnings: list[str] = []

    # 1. Missing required fields
    if not invoice.supplier_name.strip():
        warnings.append("Missing supplier name.")
    if not invoice.invoice_number.strip():
        warnings.append("Missing invoice number.")
    if invoice.total_amount <= 0:
        warnings.append("Invoice total amount must be greater than zero.")

    # 2. Date validation
    if invoice.invoice_date and invoice.due_date and invoice.due_date < invoice.invoice_date:
        warnings.append("Due date is earlier than invoice date.")

    # 3. Arithmetic & VAT validation
    if invoice.subtotal > 0 and invoice.vat_amount >= 0:
        expected_total = invoice.subtotal + invoice.vat_amount
        if abs(expected_total - invoice.total_amount) > Decimal("0.05"):
            warnings.append(
                f"Arithmetic mismatch: subtotal ({invoice.subtotal}) + VAT ({invoice.vat_amount}) != total ({invoice.total_amount})."
            )

    # 4. Duplicate invoice detection
    is_dup = False
    if invoice.invoice_number:
        existing_dup = db.scalar(
            select(FpSupplierInvoice).where(
                FpSupplierInvoice.business_id == business_id,
                FpSupplierInvoice.id != invoice.id,
                FpSupplierInvoice.invoice_number == invoice.invoice_number,
                FpSupplierInvoice.supplier_name == invoice.supplier_name,
            )
        )
        if existing_dup:
            is_dup = True
            warnings.append(f"Duplicate invoice detected for {invoice.supplier_name} #{invoice.invoice_number}.")

    # 5. Supplier lookup
    if invoice.supplier_name and not invoice.supplier_id:
        sup = db.scalar(
            select(FpSupplier).where(
                FpSupplier.business_id == business_id,
                FpSupplier.deleted_at.is_(None),
                FpSupplier.name.ilike(invoice.supplier_name.strip()),
            )
        )
        if sup:
            invoice.supplier_id = sup.id

    # 6. Purchase Order matching
    matching: dict[str, Any] = {"matched": False, "po_number": invoice.po_number or None, "discrepancies": []}
    has_discrepancy = is_dup or len(warnings) > 0

    if invoice.po_number:
        po = db.scalar(
            select(FpPurchaseOrder).where(
                FpPurchaseOrder.business_id == business_id,
                FpPurchaseOrder.po_number == invoice.po_number.strip(),
            )
        )
        if po is None:
            has_discrepancy = True
            matching["discrepancies"].append(f"Purchase order {invoice.po_number} not found.")
            warnings.append(f"Referenced PO {invoice.po_number} was not found.")
        else:
            invoice.purchase_order_id = po.id
            matching["matched"] = True
            matching["po_total"] = float(po.total_amount)
            matching["po_currency"] = po.currency
            if po.currency.upper() != invoice.currency.upper():
                has_discrepancy = True
                matching["discrepancies"].append(f"Currency mismatch: PO {po.currency} vs Invoice {invoice.currency}.")
                warnings.append(f"Currency mismatch against PO ({po.currency} vs {invoice.currency}).")
            if po.supplier_name.strip().lower() != invoice.supplier_name.strip().lower():
                has_discrepancy = True
                matching["discrepancies"].append(f"Supplier mismatch: PO {po.supplier_name} vs Invoice {invoice.supplier_name}.")
                warnings.append("Supplier name does not match Purchase Order.")

            diff = abs(invoice.total_amount - po.total_amount)
            allowed_diff = po.total_amount * (po.tolerance_pct / Decimal("100"))
            matching["amount_variance"] = float(diff)
            matching["within_tolerance"] = diff <= allowed_diff
            if diff > allowed_diff:
                has_discrepancy = True
                matching["discrepancies"].append(
                    f"Amount variance {float(diff):.2f} exceeds {float(po.tolerance_pct)}% PO tolerance."
                )
                warnings.append(f"Invoice total differs from PO {po.po_number} by {float(diff):.2f} (exceeds tolerance).")
    else:
        has_discrepancy = True
        warnings.append("No Purchase Order number provided; manual AP review required.")

    invoice.is_duplicate = is_dup
    invoice.has_discrepancy = has_discrepancy
    invoice.validation_warnings = warnings
    invoice.matching_result = matching
    invoice.status = "AWAITING_APPROVAL"

    existing_app = db.scalar(
        select(FpApproval).where(
            FpApproval.business_id == business_id,
            FpApproval.entity_type == "SUPPLIER_INVOICE",
            FpApproval.entity_id == invoice.id,
            FpApproval.status == "PENDING",
        )
    )
    if not existing_app:
        db.add(
            FpApproval(
                business_id=business_id,
                entity_type="SUPPLIER_INVOICE",
                entity_id=invoice.id,
                priority="HIGH" if has_discrepancy else "MEDIUM",
                reason="; ".join(warnings)[:255] if warnings else "PO matched within tolerance; ready for AP approval",
                ai_recommendation="REJECT_DUPLICATE" if is_dup else ("REVIEW_DISCREPANCY" if has_discrepancy else "APPROVE_FOR_PAYMENT"),
                status="PENDING",
            )
        )

    db.flush()
    return invoice


def process_uploaded_invoice(
    db: Session,
    *,
    business_id: uuid.UUID,
    invoice: FpSupplierInvoice,
    raw_text: str,
    user_id: uuid.UUID | None = None,
) -> FpSupplierInvoice:
    t0 = time.perf_counter()
    extracted = extract_invoice_fields(
        db,
        business_id=business_id,
        invoice_id=invoice.id,
        raw_text=raw_text,
    )

    invoice.supplier_name = extracted.supplier_name or invoice.supplier_name
    invoice.supplier_tax_id = extracted.supplier_tax_id or invoice.supplier_tax_id
    invoice.invoice_number = extracted.invoice_number or invoice.invoice_number
    invoice.po_number = extracted.po_number or invoice.po_number
    invoice.invoice_date = _parse_iso_date(extracted.invoice_date) or invoice.invoice_date
    invoice.due_date = _parse_iso_date(extracted.due_date) or invoice.due_date
    invoice.currency = extracted.currency or invoice.currency
    invoice.subtotal = extracted.subtotal if extracted.subtotal > 0 else invoice.subtotal
    invoice.vat_rate = extracted.vat_rate
    invoice.vat_amount = extracted.vat_amount
    invoice.total_amount = extracted.total_amount if extracted.total_amount > 0 else invoice.total_amount
    invoice.confidence_score = extracted.confidence
    invoice.processing_ms = int((time.perf_counter() - t0) * 1000)

    for li in extracted.line_items:
        db.add(
            FpInvoiceLineItem(
                business_id=business_id,
                invoice_id=invoice.id,
                description=str(li.get("description") or "Line item")[:255],
                quantity=Decimal(str(li.get("quantity") or 1)),
                unit_price=Decimal(str(li.get("unit_price") or 0)),
                line_total=Decimal(str(li.get("line_total") or 0)),
            )
        )

    validate_and_reconcile_invoice(db, business_id=business_id, invoice=invoice)

    db.add(
        FpWorkflowExecution(
            business_id=business_id,
            trigger_type="INVOICE_UPLOADED",
            entity_type="SUPPLIER_INVOICE",
            entity_id=invoice.id,
            status="COMPLETED",
            steps_log=[
                {"step": "extract", "confidence": float(invoice.confidence_score), "invoice_number": invoice.invoice_number},
                {"step": "validate", "is_duplicate": invoice.is_duplicate, "warnings": len(invoice.validation_warnings)},
                {"step": "po_match", "matched": invoice.matching_result.get("matched", False)},
                {"step": "approval_queued", "status": invoice.status},
            ],
        )
    )
    audit(
        db,
        "flowpilot.invoice.processed",
        user_id=user_id,
        business_id=business_id,
        resource_type="supplier_invoice",
        resource_id=invoice.id,
        meta={"invoice_number": invoice.invoice_number, "has_discrepancy": invoice.has_discrepancy},
    )
    db.flush()
    return invoice


def decide_supplier_invoice(
    db: Session,
    *,
    business_id: uuid.UUID,
    invoice: FpSupplierInvoice,
    decision: str,
    user_id: uuid.UUID,
    comments: str = "",
) -> FpSupplierInvoice:
    dec = decision.upper()
    now = datetime.now(timezone.utc)
    if dec == "APPROVE":
        invoice.status = "APPROVED"
        if invoice.purchase_order_id and not invoice.has_discrepancy:
            po = db.get(FpPurchaseOrder, invoice.purchase_order_id)
            if po:
                po.status = "MATCHED"
        db.add(
            FpOutboxEvent(
                business_id=business_id,
                event_type="ACCOUNTING_SYNC",
                entity_type="SUPPLIER_INVOICE",
                entity_id=invoice.id,
                payload={
                    "supplier_name": invoice.supplier_name,
                    "invoice_number": invoice.invoice_number,
                    "total_amount": float(invoice.total_amount),
                    "currency": invoice.currency,
                },
            )
        )
    elif dec == "REJECT":
        invoice.status = "REJECTED"

    approval = db.scalar(
        select(FpApproval).where(
            FpApproval.business_id == business_id,
            FpApproval.entity_type == "SUPPLIER_INVOICE",
            FpApproval.entity_id == invoice.id,
            FpApproval.status == "PENDING",
        )
    )
    if approval:
        approval.status = "APPROVED" if dec == "APPROVE" else "REJECTED"
        approval.decided_by_id = user_id
        approval.decided_at = now
        approval.comments = comments

    audit(
        db,
        f"flowpilot.invoice.{dec.lower()}",
        user_id=user_id,
        business_id=business_id,
        resource_type="supplier_invoice",
        resource_id=invoice.id,
        meta={"comments": comments},
    )
    db.flush()
    return invoice
