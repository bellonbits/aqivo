"""FlowPilot AI: Versioned REST API (/api/v1/flowpilot/*) for Customer Ops, Invoice Ops, Approvals, AI, Workflows & Integrations."""
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import (
    FpAiExecutionLog,
    FpApproval,
    FpCaseAttachment,
    FpCaseMessage,
    FpCustomerCase,
    FpCustomerOrder,
    FpIntegrationConnection,
    FpInvoiceAttachment,
    FpInvoiceLineItem,
    FpOutboxEvent,
    FpPurchaseOrder,
    FpRefundPolicy,
    FpSupplier,
    FpSupplierInvoice,
    FpWorkflowDefinition,
    FpWorkflowExecution,
)
from app.models.platform import AuditLog, Plan, Subscription
from app.models.identity import BusinessMember, User
from app.services.audit import audit
from app.services.flowpilot_ai import get_or_create_ai_config
from app.services.flowpilot_customer import (
    decide_customer_case,
    ensure_default_refund_policy,
    process_customer_case,
)
from app.services.flowpilot_invoice import (
    decide_supplier_invoice,
    extract_text_from_upload,
    process_uploaded_invoice,
    validate_and_reconcile_invoice,
)
from app.services.vault import seal

router = APIRouter(prefix="/flowpilot", tags=["FlowPilot AI"])


# ── Schemas ──────────────────────────────────────────────────────────────────

class OrderIn(BaseModel):
    order_number: str = Field(min_length=2, max_length=64)
    customer_name: str = Field(min_length=2, max_length=140)
    customer_email: str = Field(min_length=3, max_length=200)
    order_date: date
    delivered_date: date | None = None
    currency: str = Field(default="USD", max_length=8)
    total_amount: Decimal = Field(gt=Decimal("0"))
    status: str = Field(default="DELIVERED")
    items: list[dict[str, Any]] = Field(default_factory=list)


class PolicyIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    return_window_days: int = Field(default=30, ge=1, le=365)
    max_auto_refund_amount: Decimal = Field(default=Decimal("100.00"), ge=Decimal("0"))
    min_ai_confidence: Decimal = Field(default=Decimal("0.85"), ge=Decimal("0"), le=Decimal("1"))
    auto_resolve_enabled: bool = False
    allowed_categories: list[str] = Field(default_factory=lambda: ["REFUND_REQUEST", "DAMAGED_PRODUCT", "MISSING_ITEM", "LATE_DELIVERY"])


class CaseIn(BaseModel):
    customer_name: str = Field(default="", max_length=140)
    customer_email: str = Field(min_length=3, max_length=200)
    subject: str = Field(min_length=2, max_length=255)
    body: str = Field(min_length=2, max_length=15000)
    source_channel: str = Field(default="EMAIL", max_length=32)
    external_message_id: str | None = Field(default=None, max_length=160)
    auto_process: bool = True


class CaseDecisionIn(BaseModel):
    decision: str = Field(pattern="^(APPROVE|REJECT|ESCALATE|REQUEST_INFO)$")
    reply_override: str | None = None
    comments: str = ""


class SupplierIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    tax_id: str = Field(default="", max_length=64)
    email: str = Field(default="", max_length=200)
    currency: str = Field(default="USD", max_length=8)


class PurchaseOrderIn(BaseModel):
    po_number: str = Field(min_length=2, max_length=64)
    supplier_name: str = Field(min_length=2, max_length=160)
    currency: str = Field(default="USD", max_length=8)
    total_amount: Decimal = Field(gt=Decimal("0"))
    tolerance_pct: Decimal = Field(default=Decimal("2.00"), ge=Decimal("0"), le=Decimal("50"))


class InvoiceManualIn(BaseModel):
    raw_text: str | None = None
    supplier_name: str = ""
    supplier_tax_id: str = ""
    invoice_number: str = ""
    po_number: str = ""
    invoice_date: date | None = None
    due_date: date | None = None
    currency: str = "USD"
    subtotal: Decimal = Decimal("0")
    vat_rate: Decimal = Decimal("0")
    vat_amount: Decimal = Decimal("0")
    total_amount: Decimal = Decimal("0")


class InvoicePatchIn(BaseModel):
    supplier_name: str | None = None
    invoice_number: str | None = None
    po_number: str | None = None
    subtotal: Decimal | None = None
    vat_amount: Decimal | None = None
    total_amount: Decimal | None = None


class InvoiceDecisionIn(BaseModel):
    decision: str = Field(pattern="^(APPROVE|REJECT)$")
    comments: str = ""


class ApprovalDecisionIn(BaseModel):
    decision: str = Field(pattern="^(APPROVE|REJECT|ESCALATE|REQUEST_INFO)$")
    comments: str = ""
    reply_override: str | None = None


class WorkflowIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    trigger_type: str = Field(pattern="^(EMAIL_RECEIVED|INVOICE_UPLOADED)$")
    conditions: dict[str, Any] = Field(default_factory=dict)
    actions: list[str] = Field(default_factory=list)
    requires_approval: bool = True


class IntegrationIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    provider: str = Field(pattern="^(GMAIL|OUTLOOK|IMAP|SHOPIFY|WOOCOMMERCE|REST_API|CRM|ACCOUNTING|S3)$")
    category: str = Field(default="INBOX", pattern="^(INBOX|COMMERCE|ACCOUNTING|STORAGE|CRM)$")
    config: dict[str, Any] = Field(default_factory=dict)
    credentials: dict[str, Any] = Field(default_factory=dict)


class AiConfigPut(BaseModel):
    provider: str = Field(pattern="^(OPENAI|ANTHROPIC|GROQ)$")
    model_name: str = Field(min_length=2, max_length=80)
    prompt_version: str = Field(default="v1.0", max_length=24)
    auto_resolve_confidence: Decimal = Field(default=Decimal("0.85"), ge=Decimal("0"), le=Decimal("1"))
    api_key: str | None = None


# ── Serializers ──────────────────────────────────────────────────────────────

def _ser_case(c: FpCustomerCase) -> dict[str, Any]:
    return {
        "id": str(c.id),
        "case_number": c.case_number,
        "source_channel": c.source_channel,
        "customer_name": c.customer_name,
        "customer_email": c.customer_email,
        "subject": c.subject,
        "category": c.category,
        "detected_issues": c.detected_issues or [],
        "priority": c.priority,
        "status": c.status,
        "matched_order_id": str(c.matched_order_id) if c.matched_order_id else None,
        "extracted_data": c.extracted_data or {},
        "policy_evaluation": c.policy_evaluation or {},
        "suggested_resolution": c.suggested_resolution,
        "suggested_refund_amount": float(c.suggested_refund_amount),
        "suggested_reply": c.suggested_reply,
        "final_reply": c.final_reply,
        "confidence_score": float(c.confidence_score),
        "processing_ms": c.processing_ms,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
    }


def _ser_invoice(inv: FpSupplierInvoice) -> dict[str, Any]:
    return {
        "id": str(inv.id),
        "supplier_name": inv.supplier_name,
        "supplier_tax_id": inv.supplier_tax_id,
        "invoice_number": inv.invoice_number,
        "po_number": inv.po_number,
        "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
        "due_date": inv.due_date.isoformat() if inv.due_date else None,
        "currency": inv.currency,
        "subtotal": float(inv.subtotal),
        "vat_rate": float(inv.vat_rate),
        "vat_amount": float(inv.vat_amount),
        "total_amount": float(inv.total_amount),
        "confidence_score": float(inv.confidence_score),
        "is_duplicate": inv.is_duplicate,
        "has_discrepancy": inv.has_discrepancy,
        "validation_warnings": inv.validation_warnings or [],
        "matching_result": inv.matching_result or {},
        "status": inv.status,
        "processing_ms": inv.processing_ms,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
    }


# ── Overview & Analytics ─────────────────────────────────────────────────────

@router.get("/overview")
def get_overview(
    days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    cases = list(
        db.scalars(
            select(FpCustomerCase).where(
                FpCustomerCase.business_id == ctx.business_id,
                FpCustomerCase.created_at >= cutoff,
            )
        ).all()
    )
    invoices = list(
        db.scalars(
            select(FpSupplierInvoice).where(
                FpSupplierInvoice.business_id == ctx.business_id,
                FpSupplierInvoice.created_at >= cutoff,
            )
        ).all()
    )
    pending_approvals = list(
        db.scalars(
            select(FpApproval)
            .where(FpApproval.business_id == ctx.business_id, FpApproval.status == "PENDING")
            .order_by(desc(FpApproval.created_at))
            .limit(10)
        ).all()
    )
    ai_logs = list(
        db.scalars(
            select(FpAiExecutionLog).where(
                FpAiExecutionLog.business_id == ctx.business_id,
                FpAiExecutionLog.created_at >= cutoff,
            )
        ).all()
    )
    integrations = list(
        db.scalars(
            select(FpIntegrationConnection).where(
                FpIntegrationConnection.business_id == ctx.business_id,
                FpIntegrationConnection.deleted_at.is_(None),
            )
        ).all()
    )

    total_cases = len(cases)
    auto_resolved = sum(
        1 for c in cases if c.status == "RESOLVED" and (c.policy_evaluation or {}).get("auto_resolve_permitted")
    )
    human_cases = sum(1 for c in cases if c.status in ("AWAITING_APPROVAL", "ESCALATED"))

    total_invoices = len(invoices)
    invoices_awaiting = sum(1 for i in invoices if i.status == "AWAITING_APPROVAL")
    invoice_discrepancies = sum(1 for i in invoices if i.has_discrepancy)

    total_ops = total_cases + total_invoices
    resolved_ops = sum(1 for c in cases if c.status == "RESOLVED") + sum(1 for i in invoices if i.status in ("APPROVED", "SYNCED"))
    automation_rate = round((resolved_ops / total_ops) * 100, 1) if total_ops > 0 else 0.0

    latencies = [c.processing_ms for c in cases if c.processing_ms > 0] + [i.processing_ms for i in invoices if i.processing_ms > 0]
    avg_ms = round(sum(latencies) / len(latencies)) if latencies else 0
    ai_cost = round(sum(float(l.cost_usd) for l in ai_logs), 4)

    return {
        "window_days": days,
        "kpis": {
            "total_customer_cases": total_cases,
            "cases_auto_resolved": auto_resolved,
            "cases_human_intervention": human_cases,
            "total_invoices_processed": total_invoices,
            "invoices_awaiting_approval": invoices_awaiting,
            "invoice_discrepancies": invoice_discrepancies,
            "automation_success_rate": automation_rate,
            "avg_processing_ms": avg_ms,
            "ai_executions": len(ai_logs),
            "ai_cost_usd": ai_cost,
        },
        "pending_approvals": [
            {
                "id": str(a.id),
                "entity_type": a.entity_type,
                "entity_id": str(a.entity_id),
                "priority": a.priority,
                "reason": a.reason,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in pending_approvals
        ],
        "integrations": [
            {"id": str(i.id), "name": i.name, "provider": i.provider, "status": i.status}
            for i in integrations
        ],
        "recent_cases": [_ser_case(c) for c in sorted(cases, key=lambda x: x.created_at, reverse=True)[:5]],
        "recent_invoices": [_ser_invoice(i) for i in sorted(invoices, key=lambda x: x.created_at, reverse=True)[:5]],
    }


# ── Customer Operations ──────────────────────────────────────────────────────

@router.get("/customer-ops/orders")
def list_orders(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpCustomerOrder)
        .where(FpCustomerOrder.business_id == ctx.business_id)
        .order_by(desc(FpCustomerOrder.order_date))
    ).all()
    return {
        "items": [
            {
                "id": str(o.id),
                "order_number": o.order_number,
                "customer_name": o.customer_name,
                "customer_email": o.customer_email,
                "order_date": o.order_date.isoformat(),
                "currency": o.currency,
                "total_amount": float(o.total_amount),
                "status": o.status,
            }
            for o in rows
        ]
    }


@router.post("/customer-ops/orders", status_code=status.HTTP_201_CREATED)
def create_order(
    body: OrderIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    dup = db.scalar(
        select(FpCustomerOrder).where(
            FpCustomerOrder.business_id == ctx.business_id,
            FpCustomerOrder.order_number == body.order_number.strip(),
        )
    )
    if dup:
        raise HTTPException(status.HTTP_409_CONFLICT, "Order number already exists")
    order = FpCustomerOrder(
        business_id=ctx.business_id,
        order_number=body.order_number.strip(),
        customer_name=body.customer_name.strip(),
        customer_email=body.customer_email.strip().lower(),
        order_date=body.order_date,
        delivered_date=body.delivered_date,
        currency=body.currency.upper(),
        total_amount=body.total_amount,
        status=body.status,
        items=body.items,
    )
    db.add(order)
    db.commit()
    return {"id": str(order.id), "order_number": order.order_number}


@router.get("/customer-ops/policies")
def list_policies(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ensure_default_refund_policy(db, ctx.business_id)
    db.commit()
    rows = db.scalars(
        select(FpRefundPolicy).where(
            FpRefundPolicy.business_id == ctx.business_id,
            FpRefundPolicy.deleted_at.is_(None),
        )
    ).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "name": p.name,
                "return_window_days": p.return_window_days,
                "max_auto_refund_amount": float(p.max_auto_refund_amount),
                "min_ai_confidence": float(p.min_ai_confidence),
                "auto_resolve_enabled": p.auto_resolve_enabled,
                "allowed_categories": p.allowed_categories or [],
                "is_active": p.is_active,
            }
            for p in rows
        ]
    }


@router.post("/customer-ops/policies", status_code=status.HTTP_201_CREATED)
def upsert_policy(
    body: PolicyIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    existing = db.scalars(
        select(FpRefundPolicy).where(FpRefundPolicy.business_id == ctx.business_id, FpRefundPolicy.deleted_at.is_(None))
    ).all()
    for p in existing:
        p.is_active = False
    pol = FpRefundPolicy(
        business_id=ctx.business_id,
        name=body.name.strip(),
        return_window_days=body.return_window_days,
        max_auto_refund_amount=body.max_auto_refund_amount,
        min_ai_confidence=body.min_ai_confidence,
        auto_resolve_enabled=body.auto_resolve_enabled,
        allowed_categories=body.allowed_categories,
        is_active=True,
    )
    db.add(pol)
    db.flush()
    audit(db, "flowpilot.policy.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="refund_policy", resource_id=pol.id)
    db.commit()
    return {"id": str(pol.id), "name": pol.name, "auto_resolve_enabled": pol.auto_resolve_enabled}


@router.get("/customer-ops/cases")
def list_cases(
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    q = select(FpCustomerCase).where(FpCustomerCase.business_id == ctx.business_id)
    if status_filter:
        q = q.where(FpCustomerCase.status == status_filter)
    rows = db.scalars(q.order_by(desc(FpCustomerCase.created_at))).all()
    return {"items": [_ser_case(c) for c in rows]}


@router.get("/customer-ops/cases/{case_id}")
def get_case_detail(
    case_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    case = db.scalar(
        select(FpCustomerCase).where(FpCustomerCase.id == case_id, FpCustomerCase.business_id == ctx.business_id)
    )
    if not case:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Case not found")
    msgs = db.scalars(
        select(FpCaseMessage).where(FpCaseMessage.case_id == case.id).order_by(FpCaseMessage.sent_at)
    ).all()
    order = db.get(FpCustomerOrder, case.matched_order_id) if case.matched_order_id else None
    return {
        "case": _ser_case(case),
        "messages": [
            {"id": str(m.id), "direction": m.direction, "sender": m.sender, "body": m.body, "sent_at": m.sent_at.isoformat()}
            for m in msgs
        ],
        "matched_order": (
            {
                "order_number": order.order_number,
                "order_date": order.order_date.isoformat(),
                "total_amount": float(order.total_amount),
                "currency": order.currency,
                "status": order.status,
            }
            if order
            else None
        ),
    }


@router.post("/customer-ops/cases", status_code=status.HTTP_201_CREATED)
def ingest_customer_case(
    body: CaseIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    # Deduplication on external_message_id
    if body.external_message_id:
        dup_msg = db.scalar(
            select(FpCaseMessage).where(
                FpCaseMessage.business_id == ctx.business_id,
                FpCaseMessage.external_message_id == body.external_message_id,
            )
        )
        if dup_msg:
            existing_case = db.get(FpCustomerCase, dup_msg.case_id)
            return {"deduplicated": True, **_ser_case(existing_case)}

    seq = (db.scalar(select(func.count()).select_from(FpCustomerCase).where(FpCustomerCase.business_id == ctx.business_id)) or 0) + 1
    case = FpCustomerCase(
        business_id=ctx.business_id,
        case_number=f"CASE-{seq:05d}",
        source_channel=body.source_channel,
        customer_name=body.customer_name.strip(),
        customer_email=body.customer_email.strip().lower(),
        subject=body.subject.strip(),
        status="NEW",
    )
    db.add(case)
    db.flush()

    db.add(
        FpCaseMessage(
            business_id=ctx.business_id,
            case_id=case.id,
            external_message_id=body.external_message_id,
            direction="INBOUND",
            sender=body.customer_email.strip().lower(),
            body=body.body,
            sent_at=datetime.now(timezone.utc),
        )
    )
    db.flush()

    if body.auto_process:
        process_customer_case(db, business_id=ctx.business_id, case=case, user_id=ctx.user.id)

    db.commit()
    return {"deduplicated": False, **_ser_case(case)}


@router.post("/customer-ops/cases/{case_id}/decide")
def decide_case_endpoint(
    case_id: uuid.UUID,
    body: CaseDecisionIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    case = db.scalar(
        select(FpCustomerCase).where(FpCustomerCase.id == case_id, FpCustomerCase.business_id == ctx.business_id)
    )
    if not case:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Case not found")
    if case.status in ("RESOLVED", "REJECTED"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Case is already {case.status}")
    decide_customer_case(
        db,
        business_id=ctx.business_id,
        case=case,
        decision=body.decision,
        user_id=ctx.user.id,
        reply_override=body.reply_override,
        comments=body.comments,
    )
    db.commit()
    return _ser_case(case)


# ── Invoice Operations ───────────────────────────────────────────────────────

@router.get("/invoice-ops/suppliers")
def list_suppliers(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpSupplier).where(FpSupplier.business_id == ctx.business_id, FpSupplier.deleted_at.is_(None))
    ).all()
    return {"items": [{"id": str(s.id), "name": s.name, "tax_id": s.tax_id, "email": s.email, "currency": s.currency} for s in rows]}


@router.post("/invoice-ops/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(
    body: SupplierIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    sup = FpSupplier(
        business_id=ctx.business_id,
        name=body.name.strip(),
        tax_id=body.tax_id.strip(),
        email=body.email.strip(),
        currency=body.currency.upper(),
    )
    db.add(sup)
    db.commit()
    return {"id": str(sup.id), "name": sup.name}


@router.get("/invoice-ops/purchase-orders")
def list_purchase_orders(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpPurchaseOrder).where(FpPurchaseOrder.business_id == ctx.business_id).order_by(desc(FpPurchaseOrder.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "po_number": p.po_number,
                "supplier_name": p.supplier_name,
                "currency": p.currency,
                "total_amount": float(p.total_amount),
                "tolerance_pct": float(p.tolerance_pct),
                "status": p.status,
            }
            for p in rows
        ]
    }


@router.post("/invoice-ops/purchase-orders", status_code=status.HTTP_201_CREATED)
def create_purchase_order(
    body: PurchaseOrderIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    dup = db.scalar(
        select(FpPurchaseOrder).where(
            FpPurchaseOrder.business_id == ctx.business_id,
            FpPurchaseOrder.po_number == body.po_number.strip(),
        )
    )
    if dup:
        raise HTTPException(status.HTTP_409_CONFLICT, "PO number already exists")
    po = FpPurchaseOrder(
        business_id=ctx.business_id,
        po_number=body.po_number.strip(),
        supplier_name=body.supplier_name.strip(),
        currency=body.currency.upper(),
        total_amount=body.total_amount,
        tolerance_pct=body.tolerance_pct,
    )
    db.add(po)
    db.commit()
    return {"id": str(po.id), "po_number": po.po_number}


@router.get("/invoice-ops/invoices")
def list_invoices(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpSupplierInvoice)
        .where(FpSupplierInvoice.business_id == ctx.business_id)
        .order_by(desc(FpSupplierInvoice.created_at))
    ).all()
    return {"items": [_ser_invoice(i) for i in rows]}


@router.post("/invoice-ops/invoices/upload", status_code=status.HTTP_201_CREATED)
async def upload_invoice_document(
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File exceeds 10 MB limit")
    filename = file.filename or "invoice.txt"
    text = extract_text_from_upload(filename, payload)

    inv = FpSupplierInvoice(business_id=ctx.business_id, status="INGESTED")
    db.add(inv)
    db.flush()

    db.add(
        FpInvoiceAttachment(
            business_id=ctx.business_id,
            invoice_id=inv.id,
            filename=filename[:255],
            content_type=file.content_type or "application/pdf",
            size_bytes=len(payload),
            extracted_text=text[:20000],
        )
    )
    process_uploaded_invoice(db, business_id=ctx.business_id, invoice=inv, raw_text=text, user_id=ctx.user.id)
    db.commit()
    return _ser_invoice(inv)


@router.post("/invoice-ops/invoices", status_code=status.HTTP_201_CREATED)
def create_invoice_manual(
    body: InvoiceManualIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    inv = FpSupplierInvoice(
        business_id=ctx.business_id,
        supplier_name=body.supplier_name.strip(),
        supplier_tax_id=body.supplier_tax_id.strip(),
        invoice_number=body.invoice_number.strip(),
        po_number=body.po_number.strip(),
        invoice_date=body.invoice_date,
        due_date=body.due_date,
        currency=body.currency.upper(),
        subtotal=body.subtotal,
        vat_rate=body.vat_rate,
        vat_amount=body.vat_amount,
        total_amount=body.total_amount,
        confidence_score=Decimal("1.0000"),
    )
    db.add(inv)
    db.flush()
    if body.raw_text:
        process_uploaded_invoice(db, business_id=ctx.business_id, invoice=inv, raw_text=body.raw_text, user_id=ctx.user.id)
    else:
        validate_and_reconcile_invoice(db, business_id=ctx.business_id, invoice=inv)
    db.commit()
    return _ser_invoice(inv)


@router.patch("/invoice-ops/invoices/{invoice_id}")
def correct_invoice_fields(
    invoice_id: uuid.UUID,
    body: InvoicePatchIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    inv = db.scalar(
        select(FpSupplierInvoice).where(FpSupplierInvoice.id == invoice_id, FpSupplierInvoice.business_id == ctx.business_id)
    )
    if not inv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invoice not found")
    for field in ("supplier_name", "invoice_number", "po_number", "subtotal", "vat_amount", "total_amount"):
        val = getattr(body, field)
        if val is not None:
            setattr(inv, field, val)
    validate_and_reconcile_invoice(db, business_id=ctx.business_id, invoice=inv)
    audit(db, "flowpilot.invoice.corrected", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="supplier_invoice", resource_id=inv.id)
    db.commit()
    return _ser_invoice(inv)


@router.post("/invoice-ops/invoices/{invoice_id}/decide")
def decide_invoice_endpoint(
    invoice_id: uuid.UUID,
    body: InvoiceDecisionIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    inv = db.scalar(
        select(FpSupplierInvoice).where(FpSupplierInvoice.id == invoice_id, FpSupplierInvoice.business_id == ctx.business_id)
    )
    if not inv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invoice not found")
    if inv.status in ("APPROVED", "REJECTED", "SYNCED"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Invoice is already {inv.status}")
    decide_supplier_invoice(
        db,
        business_id=ctx.business_id,
        invoice=inv,
        decision=body.decision,
        user_id=ctx.user.id,
        comments=body.comments,
    )
    db.commit()
    return _ser_invoice(inv)


# ── Centralized Human Approvals ──────────────────────────────────────────────

@router.get("/approvals")
def list_approvals(
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    q = select(FpApproval).where(FpApproval.business_id == ctx.business_id)
    if status_filter:
        q = q.where(FpApproval.status == status_filter)
    rows = db.scalars(q.order_by(desc(FpApproval.created_at))).all()
    return {
        "items": [
            {
                "id": str(a.id),
                "entity_type": a.entity_type,
                "entity_id": str(a.entity_id),
                "priority": a.priority,
                "reason": a.reason,
                "ai_recommendation": a.ai_recommendation,
                "status": a.status,
                "comments": a.comments,
                "decided_at": a.decided_at.isoformat() if a.decided_at else None,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }


@router.post("/approvals/{approval_id}/decide")
def decide_approval(
    approval_id: uuid.UUID,
    body: ApprovalDecisionIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    app_row = db.scalar(
        select(FpApproval).where(FpApproval.id == approval_id, FpApproval.business_id == ctx.business_id)
    )
    if not app_row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Approval not found")
    if app_row.status != "PENDING":
        raise HTTPException(status.HTTP_409_CONFLICT, f"Approval already decided ({app_row.status})")

    if app_row.entity_type == "CUSTOMER_CASE":
        case = db.get(FpCustomerCase, app_row.entity_id)
        if case:
            decide_customer_case(
                db,
                business_id=ctx.business_id,
                case=case,
                decision=body.decision,
                user_id=ctx.user.id,
                reply_override=body.reply_override,
                comments=body.comments,
            )
    elif app_row.entity_type == "SUPPLIER_INVOICE":
        inv = db.get(FpSupplierInvoice, app_row.entity_id)
        if inv:
            if body.decision not in ("APPROVE", "REJECT"):
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invoices only support APPROVE or REJECT")
            decide_supplier_invoice(
                db,
                business_id=ctx.business_id,
                invoice=inv,
                decision=body.decision,
                user_id=ctx.user.id,
                comments=body.comments,
            )

    db.commit()
    return {"id": str(app_row.id), "status": app_row.status}


# ── Workflows, Integrations, AI Config & Audit ───────────────────────────────

@router.get("/workflows")
def list_workflows(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    defs = db.scalars(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    ).all()
    execs = db.scalars(
        select(FpWorkflowExecution)
        .where(FpWorkflowExecution.business_id == ctx.business_id)
        .order_by(desc(FpWorkflowExecution.created_at))
        .limit(25)
    ).all()
    return {
        "definitions": [
            {
                "id": str(d.id),
                "name": d.name,
                "trigger_type": d.trigger_type,
                "requires_approval": d.requires_approval,
                "is_active": d.is_active,
            }
            for d in defs
        ],
        "executions": [
            {
                "id": str(e.id),
                "trigger_type": e.trigger_type,
                "entity_type": e.entity_type,
                "entity_id": str(e.entity_id),
                "status": e.status,
                "steps_log": e.steps_log or [],
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in execs
        ],
    }


@router.post("/workflows", status_code=status.HTTP_201_CREATED)
def create_workflow(
    body: WorkflowIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = FpWorkflowDefinition(
        business_id=ctx.business_id,
        name=body.name.strip(),
        trigger_type=body.trigger_type,
        conditions=body.conditions,
        actions=body.actions,
        requires_approval=body.requires_approval,
    )
    db.add(wf)
    db.commit()
    return {"id": str(wf.id), "name": wf.name}


@router.get("/integrations")
def list_integrations(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    ).all()
    return {
        "items": [
            {
                "id": str(i.id),
                "name": i.name,
                "provider": i.provider,
                "category": i.category,
                "status": i.status,
                "config": i.config or {},
                "has_credentials": bool(i.credentials_encrypted),
                "last_health_check_at": i.last_health_check_at.isoformat() if i.last_health_check_at else None,
            }
            for i in rows
        ]
    }


@router.post("/integrations", status_code=status.HTTP_201_CREATED)
def connect_integration(
    body: IntegrationIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    has_creds = any(bool(v) for v in body.credentials.values())
    conn = FpIntegrationConnection(
        business_id=ctx.business_id,
        name=body.name.strip(),
        provider=body.provider,
        category=body.category,
        status="CONNECTED" if has_creds else "AWAITING_CREDENTIALS",
        config=body.config,
        credentials_encrypted=seal(body.credentials) if has_creds else "",
        last_health_check_at=datetime.now(timezone.utc) if has_creds else None,
    )
    db.add(conn)
    db.flush()
    audit(db, "flowpilot.integration.connect", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id, meta={"provider": conn.provider})
    db.commit()
    return {"id": str(conn.id), "name": conn.name, "provider": conn.provider, "status": conn.status}


@router.get("/ai/config")
def get_ai_config(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    cfg = get_or_create_ai_config(db, ctx.business_id)
    db.commit()
    return {
        "provider": cfg.provider,
        "model_name": cfg.model_name,
        "prompt_version": cfg.prompt_version,
        "auto_resolve_confidence": float(cfg.auto_resolve_confidence),
        "has_api_key": bool(cfg.api_key_encrypted),
    }


@router.put("/ai/config")
def update_ai_config(
    body: AiConfigPut,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    cfg = get_or_create_ai_config(db, ctx.business_id)
    cfg.provider = body.provider
    cfg.model_name = body.model_name
    cfg.prompt_version = body.prompt_version
    cfg.auto_resolve_confidence = body.auto_resolve_confidence
    if body.api_key:
        cfg.api_key_encrypted = seal({"api_key": body.api_key})
    audit(db, "flowpilot.ai_config.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_ai_config", resource_id=cfg.id)
    db.commit()
    return {"provider": cfg.provider, "model_name": cfg.model_name, "has_api_key": bool(cfg.api_key_encrypted)}


@router.get("/ai/logs")
def list_ai_logs(
    limit: int = Query(default=30, ge=1, le=100),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpAiExecutionLog)
        .where(FpAiExecutionLog.business_id == ctx.business_id)
        .order_by(desc(FpAiExecutionLog.created_at))
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": str(l.id),
                "task_type": l.task_type,
                "provider": l.provider,
                "model_name": l.model_name,
                "latency_ms": l.latency_ms,
                "cost_usd": float(l.cost_usd),
                "confidence_score": float(l.confidence_score),
                "validation_passed": l.validation_passed,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in rows
        ]
    }


@router.get("/audit-logs")
def list_flowpilot_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.business_id == ctx.business_id, AuditLog.action.like("flowpilot.%"))
        .order_by(desc(AuditLog.created_at))
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": str(a.id),
                "action": a.action,
                "resource_type": a.resource_type,
                "resource_id": a.resource_id,
                "user_id": str(a.user_id) if a.user_id else None,
                "meta": a.meta or {},
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }


@router.get("/exceptions")
def list_flowpilot_exceptions(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    flagged_cases = list(
        db.scalars(
            select(FpCustomerCase)
            .where(
                FpCustomerCase.business_id == ctx.business_id,
                FpCustomerCase.status.in_(["NEEDS_REVIEW", "ESCALATED"]),
            )
            .order_by(desc(FpCustomerCase.created_at))
            .limit(30)
        ).all()
    )
    flagged_invoices = list(
        db.scalars(
            select(FpSupplierInvoice)
            .where(
                FpSupplierInvoice.business_id == ctx.business_id,
                (FpSupplierInvoice.has_discrepancy.is_(True)) | (FpSupplierInvoice.is_duplicate.is_(True)),
            )
            .order_by(desc(FpSupplierInvoice.created_at))
            .limit(30)
        ).all()
    )
    failed_execs = list(
        db.scalars(
            select(FpWorkflowExecution)
            .where(
                FpWorkflowExecution.business_id == ctx.business_id,
                FpWorkflowExecution.status == "FAILED",
            )
            .order_by(desc(FpWorkflowExecution.created_at))
            .limit(20)
        ).all()
    )
    items: list[dict[str, Any]] = []
    for c in flagged_cases:
        items.append(
            {
                "id": f"case-{c.id}",
                "source": "CUSTOMER_CASE",
                "title": f"{c.case_number}: {c.subject}",
                "detail": f"Category {c.category} · Confidence {round(float(c.confidence_score) * 100)}%",
                "severity": "HIGH" if c.priority == "HIGH" else "MEDIUM",
                "status": c.status,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
        )
    for inv in flagged_invoices:
        reason = "Duplicate invoice detected" if inv.is_duplicate else (inv.validation_warnings[0] if inv.validation_warnings else "PO / arithmetic discrepancy")
        items.append(
            {
                "id": f"inv-{inv.id}",
                "source": "SUPPLIER_INVOICE",
                "title": f"Invoice {inv.invoice_number or 'Unknown'} · {inv.supplier_name or 'Supplier'}",
                "detail": reason,
                "severity": "HIGH" if inv.is_duplicate else "MEDIUM",
                "status": inv.status,
                "created_at": inv.created_at.isoformat() if inv.created_at else None,
            }
        )
    for ex in failed_execs:
        items.append(
            {
                "id": f"exec-{ex.id}",
                "source": "WORKFLOW_EXECUTION",
                "title": f"{ex.trigger_type} -> {ex.entity_type}",
                "detail": ex.error_message or "Workflow execution failed",
                "severity": "HIGH",
                "status": ex.status,
                "created_at": ex.created_at.isoformat() if ex.created_at else None,
            }
        )
    return {"items": items}


@router.get("/notifications")
def list_flowpilot_notifications(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    pending_approvals = list(
        db.scalars(
            select(FpApproval)
            .where(FpApproval.business_id == ctx.business_id, FpApproval.status == "PENDING")
            .order_by(desc(FpApproval.created_at))
            .limit(15)
        ).all()
    )
    integrations = list(
        db.scalars(
            select(FpIntegrationConnection)
            .where(FpIntegrationConnection.business_id == ctx.business_id)
            .order_by(desc(FpIntegrationConnection.created_at))
            .limit(10)
        ).all()
    )
    items: list[dict[str, Any]] = []
    for a in pending_approvals:
        items.append(
            {
                "id": str(a.id),
                "title": f"{a.entity_type.replace('_', ' ')} needs review",
                "subtitle": a.reason or "Human approval required",
                "severity": a.priority,
                "unread": True,
                "route": "/flowpilot/approvals",
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
        )
    for conn in integrations:
        if conn.status != "CONNECTED":
            items.append(
                {
                    "id": f"conn-{conn.id}",
                    "title": f"{conn.name} ({conn.provider}) awaiting connection",
                    "subtitle": "Add credentials in Connectors to activate sync",
                    "severity": "MEDIUM",
                    "unread": True,
                    "route": "/flowpilot/connectors",
                    "created_at": conn.created_at.isoformat() if conn.created_at else None,
                }
            )
    return {"items": items, "unread_count": len(items)}


@router.get("/team")
def list_flowpilot_team(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(BusinessMember, User)
        .join(User, User.id == BusinessMember.user_id)
        .where(BusinessMember.business_id == ctx.business_id)
        .order_by(BusinessMember.created_at)
    ).all()
    return {
        "items": [
            {
                "id": str(m.id),
                "user_id": str(u.id),
                "full_name": u.full_name or u.email,
                "email": u.email,
                "role": m.role,
                "is_active": m.is_active,
                "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
            }
            for m, u in rows
        ]
    }


@router.get("/billing")
def get_flowpilot_billing(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    ai_logs = list(
        db.scalars(
            select(FpAiExecutionLog).where(
                FpAiExecutionLog.business_id == ctx.business_id,
                FpAiExecutionLog.created_at >= cutoff,
            )
        ).all()
    )
    cases_count = db.scalar(
        select(func.count()).select_from(FpCustomerCase).where(
            FpCustomerCase.business_id == ctx.business_id,
            FpCustomerCase.created_at >= cutoff,
        )
    ) or 0
    invoices_count = db.scalar(
        select(func.count()).select_from(FpSupplierInvoice).where(
            FpSupplierInvoice.business_id == ctx.business_id,
            FpSupplierInvoice.created_at >= cutoff,
        )
    ) or 0
    workflows_count = db.scalar(
        select(func.count()).select_from(FpWorkflowDefinition).where(
            FpWorkflowDefinition.business_id == ctx.business_id,
        )
    ) or 0
    integrations_count = db.scalar(
        select(func.count()).select_from(FpIntegrationConnection).where(
            FpIntegrationConnection.business_id == ctx.business_id,
        )
    ) or 0

    sub = db.scalar(select(Subscription).where(Subscription.business_id == ctx.business_id))
    plan = db.get(Plan, sub.plan_id) if sub and sub.plan_id else None

    return {
        "plan_name": plan.name if plan else "Growth",
        "subscription_status": sub.status if sub else "ACTIVE",
        "usage": {
            "ai_actions_30d": len(ai_logs),
            "ai_actions_limit": 500,
            "ai_cost_usd_30d": round(sum(float(l.cost_usd) for l in ai_logs), 4),
            "cases_30d": int(cases_count),
            "invoices_30d": int(invoices_count),
            "workflows_count": int(workflows_count),
            "integrations_count": int(integrations_count),
        },
    }


@router.get("/templates")
def list_flowpilot_templates(
    ctx: TenantContext = Depends(require("finance:read")),
):
    return {
        "items": [
            {
                "key": "invoice-triage-po",
                "name": "Invoice Triage & PO Match",
                "category": "Finance",
                "trigger_type": "INVOICE_UPLOADED",
                "requires_approval": True,
                "description": "Extract supplier fields, detect duplicates, validate VAT arithmetic, and match against open Purchase Orders.",
            },
            {
                "key": "customer-refund-gate",
                "name": "Customer Refund Policy Gate",
                "category": "Customer Ops",
                "trigger_type": "EMAIL_RECEIVED",
                "requires_approval": True,
                "description": "Classify inbound support emails, match customer orders, evaluate refund window rules, and draft a cited reply.",
            },
            {
                "key": "prompt-injection-guard",
                "name": "Prompt-Injection Quarantine",
                "category": "Security",
                "trigger_type": "EMAIL_RECEIVED",
                "requires_approval": True,
                "description": "Treat all inbound email bodies as untrusted data, block hidden AI instructions, and route suspicious messages to audit.",
            },
            {
                "key": "overdue-invoice-reminder",
                "name": "Overdue Invoice Reminder",
                "category": "Finance",
                "trigger_type": "INVOICE_UPLOADED",
                "requires_approval": True,
                "description": "Track aging payables across 1-30, 31-60, 61-90, and 90+ day buckets and queue human-approved reminders.",
            },
            {
                "key": "missing-item-escalation",
                "name": "Missing Item Escalation",
                "category": "Customer Ops",
                "trigger_type": "EMAIL_RECEIVED",
                "requires_approval": True,
                "description": "Flag damaged or missing-item claims above auto-refund thresholds for priority human approval.",
            },
            {
                "key": "supplier-duplicate-check",
                "name": "Supplier Duplicate & Tax Check",
                "category": "Finance",
                "trigger_type": "INVOICE_UPLOADED",
                "requires_approval": True,
                "description": "Prevent double-paying supplier invoices by cross-checking invoice number, supplier tax ID, and total amount.",
            },
        ]
    }
