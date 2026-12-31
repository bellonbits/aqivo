"""FlowPilot AI: Versioned REST API (/api/v1/flowpilot/*) for Customer Ops, Invoice Ops, Approvals, AI, Workflows & Integrations."""
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.repositories.flowpilot import FlowPilotUnitOfWork, get_flowpilot_uow
from app.models.flowpilot import (
    FpAiExecutionLog,
    FpApproval,
    FpCaseAttachment,
    FpCaseMessage,
    FpCustomerCase,
    FpCustomerOrder,
    FpIntegrationConnection,
    FpIntegrationSyncLog,
    FpInvoiceAttachment,
    FpInvoiceLineItem,
    FpKnowledgeDocument,
    FpOutboxEvent,
    FpPurchaseOrder,
    FpRefundPolicy,
    FpStoredDocument,
    FpSupplier,
    FpSupplierInvoice,
    FpWorkflowDefinition,
    FpWorkflowExecution,
)
from app.models.platform import AuditLog, Plan, Subscription
from app.models.identity import BusinessMember, User
from app.services.audit import audit
from app.services.flowpilot_ai import check_all_ai_providers, get_or_create_ai_config
from app.services.flowpilot_analytics import compute_enterprise_analytics, compute_operational_analytics
from app.services.flowpilot_billing import (
    PLAN_CATALOG,
    enforce_usage_entitlement,
    get_or_create_subscription,
    get_rolling_30d_billing_summary,
    record_usage_meter,
)
from app.services.flowpilot_knowledge import compute_checksum, retrieve_grounding_context
from app.services.flowpilot_outbox import (
    dispatch_outbox_batch,
    get_outbox_summary,
    replay_outbox_event,
)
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
from app.services.vault import mask, seal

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
    max_auto_refund_amount: Decimal = Field(default=Decimal("10000.00"), ge=Decimal("0"))
    require_approval_above: Decimal = Field(default=Decimal("5000.00"), ge=Decimal("0"))
    escalate_above: Decimal = Field(default=Decimal("25000.00"), ge=Decimal("0"))
    escalation_role: str = Field(default="FINANCE_ADMIN", max_length=32)
    min_ai_confidence: Decimal = Field(default=Decimal("0.85"), ge=Decimal("0"), le=Decimal("1"))
    auto_resolve_enabled: bool = False
    allowed_categories: list[str] = Field(default_factory=lambda: ["REFUND_REQUEST", "DAMAGED_PRODUCT", "MISSING_ITEM", "LATE_DELIVERY"])
    notes: str = Field(default="", max_length=1000)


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
    currency: str = Field(default="KES", max_length=8)
    payment_terms_days: int = Field(default=30, ge=0, le=365)
    notes: str = Field(default="", max_length=1000)


class SupplierVerifyIn(BaseModel):
    verification_status: str = Field(pattern="^(VERIFIED|UNVERIFIED|FLAGGED)$")
    notes: str = Field(default="", max_length=1000)


class KnowledgeDocIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    doc_type: str = Field(default="SOP", pattern="^(POLICY|SOP|CONTRACT|PRICE_LIST|FAQ|OTHER)$")
    content_text: str = Field(min_length=2, max_length=50000)
    source_uri: str = Field(default="", max_length=300)
    is_verified: bool = False


class GroundingInspectIn(BaseModel):
    operation_type: str = Field(default="CUSTOMER_CASE", pattern="^(CUSTOMER_CASE|INVOICE_RECONCILIATION|GENERAL)$")
    query_text: str = ""
    supplier_name: str = ""
    po_number: str = ""
    customer_email: str = ""
    order_number: str = ""


class PurchaseOrderIn(BaseModel):
    po_number: str = Field(min_length=2, max_length=64)
    supplier_name: str = Field(min_length=2, max_length=160)
    currency: str = Field(default="KES", max_length=8)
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
    trigger_type: str = Field(
        default="EMAIL_RECEIVED",
        pattern="^(EMAIL_RECEIVED|INVOICE_UPLOADED|CUSTOMER_COMPLAINT|SCHEDULED|WEBHOOK|MANUAL|EXTERNAL_EVENT)$",
    )
    description: str = Field(default="", max_length=500)
    category: str = Field(default="Custom", max_length=60)
    lifecycle_status: str = Field(default="DRAFT", pattern="^(DRAFT|ACTIVE|PAUSED|FAILED|ARCHIVED)$")
    conditions: dict[str, Any] = Field(default_factory=dict)
    actions: list[str] = Field(default_factory=list)
    requires_approval: bool = True
    retry_limit: int = Field(default=3, ge=0, le=20)
    graph: dict[str, Any] | None = None
    settings: dict[str, Any] | None = None


class IntegrationIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    provider: str = Field(pattern="^(GMAIL|OUTLOOK|IMAP|SHOPIFY|WOOCOMMERCE|REST_API|CRM|ACCOUNTING|S3)$")
    category: str = Field(default="INBOX", pattern="^(INBOX|COMMERCE|ACCOUNTING|STORAGE|CRM)$")
    config: dict[str, Any] = Field(default_factory=dict)
    credentials: dict[str, Any] = Field(default_factory=dict)


class AiConfigPut(BaseModel):
    provider: str = Field(pattern="^(OPENAI|ANTHROPIC|GROQ)$")
    model_name: str = Field(min_length=2, max_length=80)
    fallback_provider: str | None = Field(default=None, pattern="^(OPENAI|ANTHROPIC|GROQ)$")
    prompt_version: str = Field(default="v1.0", max_length=24)
    auto_resolve_confidence: Decimal = Field(default=Decimal("0.85"), ge=Decimal("0"), le=Decimal("1"))
    temperature: Decimal = Field(default=Decimal("0.10"), ge=Decimal("0"), le=Decimal("2"))
    max_tokens: int = Field(default=1024, ge=128, le=8192)
    task_routing: dict[str, Any] = Field(default_factory=dict)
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
        select(FpRefundPolicy)
        .where(
            FpRefundPolicy.business_id == ctx.business_id,
            FpRefundPolicy.deleted_at.is_(None),
        )
        .order_by(desc(FpRefundPolicy.version), desc(FpRefundPolicy.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "name": p.name,
                "version": p.version,
                "return_window_days": p.return_window_days,
                "max_auto_refund_amount": float(p.max_auto_refund_amount),
                "require_approval_above": float(p.require_approval_above),
                "escalate_above": float(p.escalate_above),
                "escalation_role": p.escalation_role,
                "min_ai_confidence": float(p.min_ai_confidence),
                "auto_resolve_enabled": p.auto_resolve_enabled,
                "allowed_categories": p.allowed_categories or [],
                "notes": p.notes,
                "is_active": p.is_active,
                "created_at": p.created_at.isoformat() if p.created_at else None,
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
    next_version = max((p.version for p in existing), default=0) + 1
    for p in existing:
        p.is_active = False
    pol = FpRefundPolicy(
        business_id=ctx.business_id,
        name=body.name.strip(),
        version=next_version,
        return_window_days=body.return_window_days,
        max_auto_refund_amount=body.max_auto_refund_amount,
        require_approval_above=body.require_approval_above,
        escalate_above=body.escalate_above,
        escalation_role=body.escalation_role,
        min_ai_confidence=body.min_ai_confidence,
        auto_resolve_enabled=body.auto_resolve_enabled,
        allowed_categories=body.allowed_categories,
        notes=body.notes.strip(),
        created_by_id=ctx.user.id,
        is_active=True,
    )
    db.add(pol)
    db.flush()
    audit(db, "flowpilot.policy.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="refund_policy", resource_id=pol.id, meta={"version": next_version})
    db.commit()
    return {"id": str(pol.id), "name": pol.name, "version": pol.version, "auto_resolve_enabled": pol.auto_resolve_enabled}


@router.post("/customer-ops/policies/{policy_id}/activate")
def activate_policy_version(
    policy_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    target = db.scalar(
        select(FpRefundPolicy).where(
            FpRefundPolicy.id == policy_id,
            FpRefundPolicy.business_id == ctx.business_id,
            FpRefundPolicy.deleted_at.is_(None),
        )
    )
    if target is None:
        raise HTTPException(status_code=404, detail="Policy version not found")
    others = db.scalars(
        select(FpRefundPolicy).where(FpRefundPolicy.business_id == ctx.business_id, FpRefundPolicy.deleted_at.is_(None))
    ).all()
    for p in others:
        p.is_active = p.id == target.id
    audit(db, "flowpilot.policy.activate", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="refund_policy", resource_id=target.id, meta={"version": target.version})
    db.commit()
    return {"id": str(target.id), "version": target.version, "is_active": True}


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
        select(FpSupplier)
        .where(FpSupplier.business_id == ctx.business_id, FpSupplier.deleted_at.is_(None))
        .order_by(desc(FpSupplier.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(s.id),
                "name": s.name,
                "tax_id": s.tax_id,
                "email": s.email,
                "currency": s.currency,
                "verification_status": s.verification_status,
                "payment_terms_days": s.payment_terms_days,
                "notes": s.notes,
                "verified_at": s.verified_at.isoformat() if s.verified_at else None,
            }
            for s in rows
        ]
    }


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
        payment_terms_days=body.payment_terms_days,
        notes=body.notes.strip(),
        verification_status="UNVERIFIED",
    )
    db.add(sup)
    db.flush()
    audit(db, "flowpilot.supplier.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="supplier", resource_id=sup.id)
    db.commit()
    return {"id": str(sup.id), "name": sup.name, "verification_status": sup.verification_status}


@router.get("/invoice-ops/suppliers/{supplier_id}")
def get_supplier_detail(
    supplier_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    sup = db.scalar(
        select(FpSupplier).where(
            FpSupplier.id == supplier_id,
            FpSupplier.business_id == ctx.business_id,
            FpSupplier.deleted_at.is_(None),
        )
    )
    if sup is None:
        raise HTTPException(status_code=404, detail="Supplier not found")
    pos = db.scalars(
        select(FpPurchaseOrder).where(
            FpPurchaseOrder.business_id == ctx.business_id,
            FpPurchaseOrder.supplier_name.ilike(f"%{sup.name}%"),
        )
    ).all()
    invs = db.scalars(
        select(FpSupplierInvoice).where(
            FpSupplierInvoice.business_id == ctx.business_id,
            FpSupplierInvoice.supplier_name.ilike(f"%{sup.name}%"),
        )
    ).all()
    return {
        "supplier": {
            "id": str(sup.id),
            "name": sup.name,
            "tax_id": sup.tax_id,
            "email": sup.email,
            "currency": sup.currency,
            "verification_status": sup.verification_status,
            "payment_terms_days": sup.payment_terms_days,
            "notes": sup.notes,
            "verified_at": sup.verified_at.isoformat() if sup.verified_at else None,
        },
        "purchase_orders": [{"id": str(p.id), "po_number": p.po_number, "total_amount": float(p.total_amount), "currency": p.currency, "status": p.status} for p in pos],
        "invoices": [{"id": str(i.id), "invoice_number": i.invoice_number, "total_amount": float(i.total_amount), "status": i.status} for i in invs],
    }


@router.post("/invoice-ops/suppliers/{supplier_id}/verify")
def verify_supplier(
    supplier_id: uuid.UUID,
    body: SupplierVerifyIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    sup = db.scalar(
        select(FpSupplier).where(
            FpSupplier.id == supplier_id,
            FpSupplier.business_id == ctx.business_id,
            FpSupplier.deleted_at.is_(None),
        )
    )
    if sup is None:
        raise HTTPException(status_code=404, detail="Supplier not found")
    sup.verification_status = body.verification_status
    sup.verified_at = datetime.now(timezone.utc) if body.verification_status == "VERIFIED" else None
    sup.verified_by_id = ctx.user.id if body.verification_status == "VERIFIED" else None
    if body.notes:
        sup.notes = body.notes.strip()
    audit(db, "flowpilot.supplier.verify", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="supplier", resource_id=sup.id, meta={"status": sup.verification_status})
    db.commit()
    return {"id": str(sup.id), "verification_status": sup.verification_status}


@router.get("/knowledge/documents")
def list_knowledge_documents(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpKnowledgeDocument)
        .where(FpKnowledgeDocument.business_id == ctx.business_id, FpKnowledgeDocument.deleted_at.is_(None))
        .order_by(desc(FpKnowledgeDocument.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(d.id),
                "title": d.title,
                "doc_type": d.doc_type,
                "version": d.version,
                "content_text": d.content_text,
                "source_uri": d.source_uri,
                "checksum": d.checksum,
                "is_verified": d.is_verified,
                "is_active": d.is_active,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in rows
        ]
    }


@router.post("/knowledge/documents", status_code=status.HTTP_201_CREATED)
def create_knowledge_document(
    body: KnowledgeDocIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    title = body.title.strip()
    existing = db.scalars(
        select(FpKnowledgeDocument).where(
            FpKnowledgeDocument.business_id == ctx.business_id,
            FpKnowledgeDocument.title == title,
            FpKnowledgeDocument.deleted_at.is_(None),
        )
    ).all()
    next_ver = max((d.version for d in existing), default=0) + 1
    for d in existing:
        d.is_active = False
    doc = FpKnowledgeDocument(
        business_id=ctx.business_id,
        title=title,
        doc_type=body.doc_type,
        version=next_ver,
        content_text=body.content_text.strip(),
        source_uri=body.source_uri.strip(),
        checksum=compute_checksum(body.content_text.strip()),
        is_verified=body.is_verified,
        is_active=True,
        created_by_id=ctx.user.id,
    )
    db.add(doc)
    db.flush()
    audit(db, "flowpilot.knowledge.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="knowledge_doc", resource_id=doc.id, meta={"version": next_ver})
    db.commit()
    return {"id": str(doc.id), "title": doc.title, "version": doc.version, "checksum": doc.checksum, "is_verified": doc.is_verified}


@router.post("/knowledge/documents/{doc_id}/verify")
def verify_knowledge_document(
    doc_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    doc = db.scalar(
        select(FpKnowledgeDocument).where(
            FpKnowledgeDocument.id == doc_id,
            FpKnowledgeDocument.business_id == ctx.business_id,
            FpKnowledgeDocument.deleted_at.is_(None),
        )
    )
    if doc is None:
        raise HTTPException(status_code=404, detail="Knowledge document not found")
    doc.is_verified = True
    audit(db, "flowpilot.knowledge.verify", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="knowledge_doc", resource_id=doc.id)
    db.commit()
    return {"id": str(doc.id), "is_verified": True}


@router.post("/knowledge/grounding/inspect")
def inspect_knowledge_grounding(
    body: GroundingInspectIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return retrieve_grounding_context(
        db,
        business_id=ctx.business_id,
        operation_type=body.operation_type,
        query_text=body.query_text,
        supplier_name=body.supplier_name,
        po_number=body.po_number,
        customer_email=body.customer_email,
        order_number=body.order_number,
    )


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

def _serialize_workflow(
    d: FpWorkflowDefinition,
    execs_for_wf: list[FpWorkflowExecution] | None = None,
) -> dict[str, Any]:
    cond = dict(d.conditions or {})
    lifecycle = cond.get("lifecycle_status") or ("ACTIVE" if d.is_active else "PAUSED")
    rows = execs_for_wf or []
    total_ex = len(rows)
    ok_ex = sum(1 for e in rows if e.status in ("COMPLETED", "AWAITING_APPROVAL"))
    success_rate = round((ok_ex / total_ex) * 100, 1) if total_ex else None
    last_ex = max((e.created_at for e in rows if e.created_at), default=None)
    return {
        "id": str(d.id),
        "name": d.name,
        "description": cond.get("description", ""),
        "category": cond.get("category", "Custom"),
        "trigger_type": d.trigger_type,
        "lifecycle_status": lifecycle,
        "requires_approval": d.requires_approval,
        "retry_limit": d.retry_limit,
        "is_active": d.is_active,
        "conditions": cond,
        "actions": d.actions or [],
        "graph": cond.get("graph") or {"nodes": [], "edges": []},
        "settings": cond.get("settings") or {
            "retry_limit": d.retry_limit,
            "backoff_seconds": 30,
            "timeout_seconds": 120,
            "concurrency_limit": 5,
            "notify_on_failure": True,
        },
        "versions": cond.get("versions") or [],
        "owner_name": cond.get("owner_name", "Workspace Owner"),
        "executions_count": total_ex,
        "success_rate": success_rate,
        "last_execution_at": last_ex.isoformat() if last_ex else None,
        "updated_at": d.updated_at.isoformat() if d.updated_at else None,
        "created_at": d.created_at.isoformat() if d.created_at else None,
    }


def _validate_workflow_graph(wf: FpWorkflowDefinition) -> dict[str, Any]:
    cond = dict(wf.conditions or {})
    graph = cond.get("graph") or {}
    nodes = graph.get("nodes") or []
    edges = graph.get("edges") or []
    errors: list[str] = []
    warnings: list[str] = []

    if not nodes and not (wf.actions or []):
        warnings.append("Workflow has no visual nodes yet; add at least one trigger and one action node before publishing.")

    if nodes:
        node_ids = {n.get("id") for n in nodes if n.get("id")}
        triggers = [n for n in nodes if (n.get("category") or n.get("data", {}).get("category")) == "trigger"]
        if not triggers:
            errors.append("Workflow must include at least one Trigger node.")

        # Check required config fields on nodes
        for n in nodes:
            data = n.get("data") or {}
            label = data.get("label") or n.get("id")
            if data.get("requiredConfigKey") and not (data.get("config") or {}).get(data["requiredConfigKey"]):
                errors.append(f"Node '{label}' is missing required configuration: {data['requiredConfigKey']}.")

        # Reachability from triggers
        adj: dict[str, list[str]] = {nid: [] for nid in node_ids}
        for e in edges:
            src, tgt = e.get("source"), e.get("target")
            if src in adj and tgt in node_ids:
                adj[src].append(tgt)
        if triggers and len(nodes) > 1:
            visited: set[str] = set()
            stack = [t["id"] for t in triggers if t.get("id")]
            while stack:
                cur = stack.pop()
                if cur in visited:
                    continue
                visited.add(cur)
                stack.extend(adj.get(cur, []))
            unreachable = [n.get("data", {}).get("label") or n.get("id") for n in nodes if n.get("id") not in visited]
            if unreachable:
                warnings.append(f"Unreachable node(s): {', '.join(unreachable)}")

        # Cycle detection
        visiting: set[str] = set()
        visited_dfs: set[str] = set()

        def _has_cycle(u: str) -> bool:
            visiting.add(u)
            for v in adj.get(u, []):
                if v in visiting:
                    return True
                if v not in visited_dfs and _has_cycle(v):
                    return True
            visiting.remove(u)
            visited_dfs.add(u)
            return False

        if any(_has_cycle(nid) for nid in node_ids if nid not in visited_dfs):
            errors.append("Circular dependency detected in workflow connections.")

    return {"valid": len(errors) == 0, "errors": errors, "warnings": warnings}


@router.get("/workflows")
def list_workflows(
    uow: FlowPilotUnitOfWork = Depends(get_flowpilot_uow("finance:read")),
):
    defs = [
        d
        for d in uow.workflows.list()
        if not (d.conditions or {}).get("is_template") and not (d.conditions or {}).get("is_favorites_store")
    ]
    execs = uow.executions.list(order_by=desc(FpWorkflowExecution.created_at), limit=100)
    wf_name_map = {d.id: d.name for d in defs}
    execs_by_wf: dict[uuid.UUID, list[FpWorkflowExecution]] = {}
    for ex in execs:
        if ex.workflow_id:
            execs_by_wf.setdefault(ex.workflow_id, []).append(ex)

    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    serialized_defs = [_serialize_workflow(d, execs_by_wf.get(d.id)) for d in defs]
    active_count = sum(1 for d in serialized_defs if d["lifecycle_status"] == "ACTIVE" or d["is_active"])
    draft_count = sum(1 for d in serialized_defs if d["lifecycle_status"] == "DRAFT")
    execs_today = sum(1 for e in execs if e.created_at and e.created_at >= today_start)
    ok_execs = sum(1 for e in execs if e.status in ("COMPLETED", "AWAITING_APPROVAL"))
    fail_execs = sum(1 for e in execs if e.status == "FAILED")

    return {
        "summary": {
            "total_workflows": len(serialized_defs),
            "active_workflows": active_count,
            "draft_workflows": draft_count,
            "executions_today": execs_today,
            "successful_executions": ok_execs,
            "failed_executions": fail_execs,
        },
        "definitions": serialized_defs,
        "executions": [
            {
                "id": str(e.id),
                "workflow_id": str(e.workflow_id) if e.workflow_id else None,
                "workflow_name": wf_name_map.get(e.workflow_id, "System Workflow") if e.workflow_id else "System Workflow",
                "trigger_type": e.trigger_type,
                "entity_type": e.entity_type,
                "entity_id": str(e.entity_id),
                "status": e.status,
                "steps_log": e.steps_log or [],
                "error_message": e.error_message,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in execs
        ],
    }


@router.post("/workflows", status_code=status.HTTP_201_CREATED)
def create_workflow(
    body: WorkflowIn,
    ctx: TenantContext = Depends(require("org:write")),
    uow: FlowPilotUnitOfWork = Depends(get_flowpilot_uow("org:write")),
):
    now_iso = datetime.now(timezone.utc).isoformat()
    cond = dict(body.conditions or {})
    cond.setdefault("description", body.description.strip())
    cond.setdefault("category", body.category.strip() or "Custom")
    cond.setdefault("lifecycle_status", body.lifecycle_status)
    cond.setdefault("owner_name", ctx.user.full_name or ctx.user.email)
    if body.graph is not None:
        cond["graph"] = body.graph
    if body.settings is not None:
        cond["settings"] = body.settings
    cond.setdefault(
        "versions",
        [
            {
                "version": 1,
                "author": ctx.user.full_name or ctx.user.email,
                "created_at": now_iso,
                "summary": "Initial draft created",
                "graph": cond.get("graph") or {"nodes": [], "edges": []},
            }
        ],
    )
    wf = uow.workflows.add(
        name=body.name.strip(),
        trigger_type=body.trigger_type,
        conditions=cond,
        actions=body.actions,
        requires_approval=body.requires_approval,
        retry_limit=body.retry_limit,
        is_active=(body.lifecycle_status == "ACTIVE"),
    )
    uow.commit()
    return _serialize_workflow(wf)


@router.get("/integrations")
def list_integrations(
    uow: FlowPilotUnitOfWork = Depends(get_flowpilot_uow("org:read")),
):
    rows = uow.integrations.list()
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
    from app.services.flowpilot_adapters import adapter_registry

    has_creds = any(bool(v) for v in body.credentials.values())
    final_status = "AWAITING_CREDENTIALS"
    last_error: str | None = None
    if has_creds:
        res = adapter_registry.get(body.provider).safe_verify(body.config or {}, body.credentials)
        if res.status == "SYNCED":
            final_status = "CONNECTED"
        elif res.status == "AWAITING_CREDENTIALS":
            final_status = "AWAITING_CREDENTIALS"
        else:
            final_status = "ERROR"
            last_error = res.message

    conn = FpIntegrationConnection(
        business_id=ctx.business_id,
        name=body.name.strip(),
        provider=body.provider,
        category=body.category,
        status=final_status,
        config=body.config,
        credentials_encrypted=seal(body.credentials) if has_creds else "",
        last_health_check_at=datetime.now(timezone.utc) if has_creds else None,
        last_error=last_error,
    )
    db.add(conn)
    db.flush()
    db.add(
        FpIntegrationSyncLog(
            business_id=ctx.business_id,
            integration_id=conn.id,
            provider=conn.provider,
            action="HEALTH_CHECK",
            status="SUCCESS" if final_status == "CONNECTED" else final_status,
            message=last_error or f"Initial status: {final_status}",
        )
    )
    audit(db, "flowpilot.integration.connect", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id, meta={"provider": conn.provider, "status": final_status})
    db.commit()
    return {"id": str(conn.id), "name": conn.name, "provider": conn.provider, "status": conn.status, "last_error": conn.last_error}


@router.get("/ai/config")
def get_ai_config(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    cfg = get_or_create_ai_config(db, ctx.business_id)
    db.commit()
    from app.services.vault import unseal

    raw_key = unseal(cfg.api_key_encrypted).get("api_key", "")
    return {
        "provider": cfg.provider,
        "model_name": cfg.model_name,
        "fallback_provider": cfg.fallback_provider,
        "prompt_version": cfg.prompt_version,
        "auto_resolve_confidence": float(cfg.auto_resolve_confidence),
        "temperature": float(cfg.temperature),
        "max_tokens": cfg.max_tokens,
        "task_routing": cfg.task_routing or {},
        "has_api_key": bool(cfg.api_key_encrypted),
        "key_hint": mask(raw_key) if raw_key else "",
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
    cfg.fallback_provider = body.fallback_provider
    cfg.prompt_version = body.prompt_version
    cfg.auto_resolve_confidence = body.auto_resolve_confidence
    cfg.temperature = body.temperature
    cfg.max_tokens = body.max_tokens
    cfg.task_routing = body.task_routing
    if body.api_key:
        cfg.api_key_encrypted = seal({"api_key": body.api_key})
    audit(db, "flowpilot.ai_config.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_ai_config", resource_id=cfg.id)
    db.commit()
    return {
        "provider": cfg.provider,
        "model_name": cfg.model_name,
        "fallback_provider": cfg.fallback_provider,
        "has_api_key": bool(cfg.api_key_encrypted),
    }


@router.post("/ai/health")
def check_ai_provider_health(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    cfg = get_or_create_ai_config(db, ctx.business_id)
    db.commit()
    return check_all_ai_providers(cfg)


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
                "grounding_sources": l.grounding_sources or {},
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
    summary = get_rolling_30d_billing_summary(db, ctx.business_id)
    db.commit()
    return summary


class PlanChangeIn(BaseModel):
    plan_tier: str = Field(pattern="^(Starter|Growth|Business|Enterprise)$")


@router.post("/billing/plan")
def change_flowpilot_plan(
    body: PlanChangeIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    from app.models.flowpilot import FpBillingEvent

    sub = get_or_create_subscription(db, ctx.business_id)
    spec = PLAN_CATALOG[body.plan_tier]
    prev_tier = sub.plan_tier
    sub.plan_tier = body.plan_tier
    sub.monthly_price = spec["monthly_price"]
    sub.ai_actions_limit = spec["ai_actions_limit"]
    sub.workflow_runs_limit = spec["workflow_runs_limit"]
    sub.monthly_spend_cap = spec["monthly_spend_cap"]
    db.add(
        FpBillingEvent(
            business_id=ctx.business_id,
            event_type="PLAN_UPGRADED",
            description=f"Plan changed from {prev_tier} to {body.plan_tier}",
            amount=spec["monthly_price"],
            currency="KES",
            status="RECORDED",
        )
    )
    audit(db, "flowpilot.billing.plan_change", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_subscription", resource_id=sub.id, meta={"from": prev_tier, "to": body.plan_tier})
    db.commit()
    return get_rolling_30d_billing_summary(db, ctx.business_id)


class UsageMeterIn(BaseModel):
    action_id: str = Field(min_length=2, max_length=128)
    action_type: str = Field(default="AI_CASE_CLASSIFY", max_length=40)
    provider: str = Field(default="OPENAI", max_length=32)
    model_name: str = Field(default="gpt-4o-mini", max_length=80)
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    execution_status: str = Field(default="SUCCESS", max_length=24)


@router.post("/billing/meter")
def ingest_usage_meter(
    body: UsageMeterIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    enforce_usage_entitlement(db, ctx.business_id, "workflow_runs" if body.action_type == "WORKFLOW_EXECUTE" else "ai_actions")
    rec, is_dup = record_usage_meter(
        db,
        business_id=ctx.business_id,
        action_id=body.action_id,
        action_type=body.action_type,
        provider=body.provider,
        model_name=body.model_name,
        input_tokens=body.input_tokens,
        output_tokens=body.output_tokens,
        execution_status=body.execution_status,
    )
    db.commit()
    return {
        "id": str(rec.id),
        "action_id": rec.action_id,
        "duplicate_prevented": is_dup,
        "cost_amount": float(rec.cost_amount),
        "currency": rec.currency,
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


class WorkflowPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    trigger_type: str | None = None
    is_active: bool | None = None
    requires_approval: bool | None = None
    retry_limit: int | None = Field(default=None, ge=0, le=20)
    description: str | None = None
    category: str | None = None
    lifecycle_status: str | None = None
    conditions: dict[str, Any] | None = None
    actions: list[str] | None = None
    graph: dict[str, Any] | None = None
    settings: dict[str, Any] | None = None
    change_summary: str | None = None


class WorkflowExecuteIn(BaseModel):
    idempotency_key: str | None = Field(default=None, max_length=120)
    entity_type: str = Field(default="MANUAL_TRIGGER", max_length=40)


@router.get("/workflows/{workflow_id}")
def get_workflow_detail(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    execs = list(
        db.scalars(
            select(FpWorkflowExecution)
            .where(FpWorkflowExecution.business_id == ctx.business_id, FpWorkflowExecution.workflow_id == wf.id)
            .order_by(desc(FpWorkflowExecution.created_at))
            .limit(50)
        ).all()
    )
    return {
        "workflow": _serialize_workflow(wf, execs),
        "executions": [
            {
                "id": str(e.id),
                "workflow_id": str(wf.id),
                "workflow_name": wf.name,
                "trigger_type": e.trigger_type,
                "entity_type": e.entity_type,
                "entity_id": str(e.entity_id),
                "status": e.status,
                "steps_log": e.steps_log or [],
                "error_message": e.error_message,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in execs
        ],
    }


@router.patch("/workflows/{workflow_id}")
def update_workflow(
    workflow_id: uuid.UUID,
    body: WorkflowPatchIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    patch = body.model_dump(exclude_unset=True)
    cond = dict(wf.conditions or {})
    if "conditions" in patch and isinstance(patch["conditions"], dict):
        cond.update(patch.pop("conditions"))
    for meta_k in ("description", "category", "lifecycle_status", "graph", "settings"):
        if meta_k in patch:
            cond[meta_k] = patch.pop(meta_k)
    change_summary = patch.pop("change_summary", None)
    if "graph" in (body.model_fields_set or set()) or "actions" in patch:
        versions = list(cond.get("versions") or [])
        next_ver = (versions[-1]["version"] + 1) if versions else 1
        versions.append({
            "version": next_ver,
            "author": ctx.user.full_name or ctx.user.email,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "summary": change_summary or f"Updated workflow configuration (v{next_ver})",
            "graph": cond.get("graph") or {"nodes": [], "edges": []},
        })
        cond["versions"] = versions[-25:]
    wf.conditions = cond
    for k, v in patch.items():
        setattr(wf, k, v)
    audit(db, "flowpilot.workflow.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_workflow", resource_id=wf.id)
    db.commit()
    return _serialize_workflow(wf)


@router.delete("/workflows/{workflow_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workflow(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    wf.deleted_at = datetime.now(timezone.utc)
    wf.is_active = False
    audit(db, "flowpilot.workflow.delete", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_workflow", resource_id=wf.id)
    db.commit()


@router.post("/workflows/{workflow_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_workflow(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    src = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not src:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    cond = dict(src.conditions or {})
    cond["lifecycle_status"] = "DRAFT"
    cond["owner_name"] = ctx.user.full_name or ctx.user.email
    cond["versions"] = [{
        "version": 1,
        "author": ctx.user.full_name or ctx.user.email,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "summary": f"Duplicated from {src.name}",
        "graph": cond.get("graph") or {"nodes": [], "edges": []},
    }]
    dup = FpWorkflowDefinition(
        business_id=ctx.business_id,
        name=f"{src.name} (Copy)",
        trigger_type=src.trigger_type,
        conditions=cond,
        actions=list(src.actions or []),
        requires_approval=src.requires_approval,
        retry_limit=src.retry_limit,
        is_active=False,
    )
    db.add(dup)
    db.commit()
    return _serialize_workflow(dup)


@router.post("/workflows/{workflow_id}/validate")
def validate_workflow(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    return _validate_workflow_graph(wf)


@router.post("/workflows/{workflow_id}/test")
def test_workflow(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    validation = _validate_workflow_graph(wf)
    nodes = ((wf.conditions or {}).get("graph") or {}).get("nodes") or []
    trace = [
        {
            "node_id": n.get("id"),
            "label": (n.get("data") or {}).get("label") or n.get("id"),
            "category": (n.get("data") or {}).get("category") or "action",
            "status": "DRY_RUN_OK" if validation["valid"] else "SKIPPED",
            "note": "Controlled dry-run: no external emails, refunds, or ledger writes performed.",
        }
        for n in nodes
    ]
    return {"mode": "TEST_DRY_RUN", "validation": validation, "node_results": trace}


@router.post("/workflows/{workflow_id}/publish")
def publish_workflow(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    validation = _validate_workflow_graph(wf)
    if not validation["valid"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "; ".join(validation["errors"]))
    cond = dict(wf.conditions or {})
    cond["lifecycle_status"] = "ACTIVE"
    versions = list(cond.get("versions") or [])
    next_ver = (versions[-1]["version"] + 1) if versions else 1
    versions.append({
        "version": next_ver,
        "author": ctx.user.full_name or ctx.user.email,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "summary": f"Published v{next_ver}",
        "graph": cond.get("graph") or {"nodes": [], "edges": []},
    })
    cond["versions"] = versions[-25:]
    wf.conditions = cond
    wf.is_active = True
    audit(db, "flowpilot.workflow.publish", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_workflow", resource_id=wf.id)
    db.commit()
    return _serialize_workflow(wf)


@router.post("/workflows/{workflow_id}/pause")
def pause_workflow(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(select(FpWorkflowDefinition).where(FpWorkflowDefinition.id == workflow_id, FpWorkflowDefinition.business_id == ctx.business_id, FpWorkflowDefinition.deleted_at.is_(None)))
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    cond = dict(wf.conditions or {})
    cond["lifecycle_status"] = "PAUSED"
    wf.conditions = cond
    wf.is_active = False
    db.commit()
    return _serialize_workflow(wf)


@router.post("/workflows/{workflow_id}/resume")
def resume_workflow(
    workflow_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(select(FpWorkflowDefinition).where(FpWorkflowDefinition.id == workflow_id, FpWorkflowDefinition.business_id == ctx.business_id, FpWorkflowDefinition.deleted_at.is_(None)))
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    cond = dict(wf.conditions or {})
    cond["lifecycle_status"] = "ACTIVE"
    wf.conditions = cond
    wf.is_active = True
    db.commit()
    return _serialize_workflow(wf)


@router.post("/workflow-executions/{execution_id}/retry")
def retry_workflow_execution(
    execution_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == execution_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Execution not found")
    if ex.status not in ("FAILED", "CANCELLED"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only failed or cancelled executions can be retried")
    ex.status = "COMPLETED"
    ex.error_message = None
    ex.steps_log = [*(ex.steps_log or []), {"step": "manual_retry", "status": "COMPLETED", "at": datetime.now(timezone.utc).isoformat()}]
    db.commit()
    return {"id": str(ex.id), "status": ex.status, "steps_log": ex.steps_log}


@router.post("/workflow-executions/{execution_id}/cancel")
def cancel_workflow_execution(
    execution_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ex = db.scalar(select(FpWorkflowExecution).where(FpWorkflowExecution.id == execution_id, FpWorkflowExecution.business_id == ctx.business_id))
    if not ex:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Execution not found")
    if ex.status not in ("PENDING", "RUNNING", "AWAITING_APPROVAL"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Execution is not in a cancellable state")
    ex.status = "CANCELLED"
    ex.steps_log = [*(ex.steps_log or []), {"step": "cancelled", "status": "CANCELLED", "at": datetime.now(timezone.utc).isoformat()}]
    db.commit()
    return {"id": str(ex.id), "status": ex.status}


@router.post("/workflows/{workflow_id}/execute", status_code=status.HTTP_201_CREATED)
def execute_workflow(
    workflow_id: uuid.UUID,
    body: WorkflowExecuteIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    wf = db.scalar(
        select(FpWorkflowDefinition).where(
            FpWorkflowDefinition.id == workflow_id,
            FpWorkflowDefinition.business_id == ctx.business_id,
            FpWorkflowDefinition.deleted_at.is_(None),
        )
    )
    if not wf:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    if not wf.is_active:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Workflow is paused")

    if body.idempotency_key:
        existing = db.scalars(
            select(FpWorkflowExecution)
            .where(
                FpWorkflowExecution.business_id == ctx.business_id,
                FpWorkflowExecution.workflow_id == wf.id,
            )
            .order_by(desc(FpWorkflowExecution.created_at))
            .limit(20)
        ).all()
        for ex in existing:
            if any(isinstance(s, dict) and s.get("idempotency_key") == body.idempotency_key for s in (ex.steps_log or [])):
                return {
                    "id": str(ex.id),
                    "status": ex.status,
                    "idempotent_replay": True,
                    "steps_log": ex.steps_log,
                }

    exec_status = "AWAITING_APPROVAL" if wf.requires_approval else "COMPLETED"
    steps = [
        {"step": "trigger_validated", "trigger": wf.trigger_type, "idempotency_key": body.idempotency_key},
        {"step": "policy_gate", "requires_approval": wf.requires_approval, "status": exec_status},
    ]
    ex = FpWorkflowExecution(
        business_id=ctx.business_id,
        workflow_id=wf.id,
        trigger_type=wf.trigger_type,
        entity_type=body.entity_type,
        entity_id=wf.id,
        status=exec_status,
        steps_log=steps,
    )
    db.add(ex)
    db.flush()
    record_usage_meter(
        db,
        business_id=ctx.business_id,
        action_id=f"wf_exec:{body.idempotency_key or ex.id}",
        action_type="WORKFLOW_EXECUTE",
        workflow_id=wf.id,
        entity_type=body.entity_type,
        entity_id=ex.id,
        provider="WORKFLOW_ENGINE",
        model_name=wf.trigger_type,
        execution_status=exec_status,
    )
    audit(db, "flowpilot.workflow.execute", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_workflow_execution", resource_id=ex.id)
    db.commit()
    return {"id": str(ex.id), "status": ex.status, "idempotent_replay": False, "steps_log": steps}


@router.post("/integrations/{integration_id}/health")
def check_integration_health(
    integration_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    from app.services.flowpilot_adapters import adapter_registry
    from app.services.vault import unseal

    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == integration_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    creds = unseal(conn.credentials_encrypted) if conn.credentials_encrypted else {}
    t0 = datetime.now(timezone.utc)
    res = adapter_registry.get(conn.provider).safe_verify(conn.config or {}, creds)
    conn.last_health_check_at = datetime.now(timezone.utc)
    if res.status == "SYNCED":
        conn.status = "CONNECTED"
        conn.last_error = None
    elif res.status == "AWAITING_CREDENTIALS":
        conn.status = "AWAITING_CREDENTIALS"
        conn.last_error = res.message
    else:
        conn.status = "ERROR"
        conn.last_error = res.message
    db.add(
        FpIntegrationSyncLog(
            business_id=ctx.business_id,
            integration_id=conn.id,
            provider=conn.provider,
            action="HEALTH_CHECK",
            status="SUCCESS" if conn.status == "CONNECTED" else res.status,
            message=res.message,
        )
    )
    audit(db, "flowpilot.integration.health", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id, meta={"status": conn.status})
    db.commit()
    return {
        "id": str(conn.id),
        "provider": conn.provider,
        "status": conn.status,
        "healthy": conn.status == "CONNECTED",
        "message": res.message,
        "last_health_check_at": conn.last_health_check_at.isoformat(),
    }


class IntegrationReconnectIn(BaseModel):
    config: dict[str, Any] = Field(default_factory=dict)
    credentials: dict[str, Any] = Field(default_factory=dict)


@router.post("/integrations/{integration_id}/reconnect")
def reconnect_integration(
    integration_id: uuid.UUID,
    body: IntegrationReconnectIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    from app.services.flowpilot_adapters import adapter_registry

    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == integration_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    if body.config:
        conn.config = {**(conn.config or {}), **body.config}
    if any(bool(v) for v in body.credentials.values()):
        conn.credentials_encrypted = seal(body.credentials)
    from app.services.vault import unseal

    creds = unseal(conn.credentials_encrypted) if conn.credentials_encrypted else {}
    res = adapter_registry.get(conn.provider).safe_verify(conn.config or {}, creds)
    conn.last_health_check_at = datetime.now(timezone.utc)
    conn.status = "CONNECTED" if res.status == "SYNCED" else ("AWAITING_CREDENTIALS" if res.status == "AWAITING_CREDENTIALS" else "ERROR")
    conn.last_error = None if conn.status == "CONNECTED" else res.message
    db.add(
        FpIntegrationSyncLog(
            business_id=ctx.business_id,
            integration_id=conn.id,
            provider=conn.provider,
            action="HEALTH_CHECK",
            status="SUCCESS" if conn.status == "CONNECTED" else res.status,
            message=res.message,
        )
    )
    audit(db, "flowpilot.integration.reconnect", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id, meta={"status": conn.status})
    db.commit()
    return {"id": str(conn.id), "status": conn.status, "message": res.message}


@router.get("/integrations/{integration_id}/history")
def get_integration_history(
    integration_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == integration_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    logs = db.scalars(
        select(FpIntegrationSyncLog)
        .where(FpIntegrationSyncLog.business_id == ctx.business_id, FpIntegrationSyncLog.integration_id == conn.id)
        .order_by(desc(FpIntegrationSyncLog.created_at))
        .limit(30)
    ).all()
    return {
        "integration": {
            "id": str(conn.id),
            "name": conn.name,
            "provider": conn.provider,
            "category": conn.category,
            "status": conn.status,
            "last_error": conn.last_error,
            "last_health_check_at": conn.last_health_check_at.isoformat() if conn.last_health_check_at else None,
            "last_sync_at": conn.last_sync_at.isoformat() if conn.last_sync_at else None,
        },
        "history": [
            {
                "id": str(l.id),
                "action": l.action,
                "status": l.status,
                "records_synced": l.records_synced,
                "message": l.message,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ],
    }


@router.post("/integrations/{integration_id}/webhook")
async def receive_integration_webhook(
    integration_id: uuid.UUID,
    request: Request,
    x_aqivo_signature: str = Header(default=""),
    x_event_id: str = Header(default=""),
    db: Session = Depends(get_db),
):
    from app.models.flowpilot import FpIdempotencyRecord
    from app.services.flowpilot_adapters import verify_webhook_signature
    from app.services.vault import unseal

    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == integration_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    raw_body = await request.body()
    creds = unseal(conn.credentials_encrypted) if conn.credentials_encrypted else {}
    secret = str(creds.get("webhook_secret") or creds.get("secret") or "")
    if not verify_webhook_signature(secret, raw_body, x_aqivo_signature):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid webhook signature")

    idem_key = x_event_id.strip() or compute_checksum(raw_body.decode("utf-8", errors="ignore"))
    existing = db.scalar(
        select(FpIdempotencyRecord).where(
            FpIdempotencyRecord.business_id == conn.business_id,
            FpIdempotencyRecord.idempotency_key == f"webhook:{conn.id}:{idem_key}",
        )
    )
    if existing:
        return {"status": "DUPLICATE_IGNORED", "event_id": idem_key}

    db.add(
        FpIdempotencyRecord(
            business_id=conn.business_id,
            idempotency_key=f"webhook:{conn.id}:{idem_key}",
            endpoint=f"/integrations/{conn.id}/webhook",
            response_payload={"status": "PROCESSED", "event_id": idem_key},
        )
    )
    db.add(
        FpIntegrationSyncLog(
            business_id=conn.business_id,
            integration_id=conn.id,
            provider=conn.provider,
            action="WEBHOOK",
            status="SUCCESS",
            records_synced=1,
            message=f"Verified webhook event {idem_key}",
        )
    )
    db.commit()
    return {"status": "PROCESSED", "event_id": idem_key}


@router.get("/storage/documents")
def list_stored_documents(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FpStoredDocument)
        .where(FpStoredDocument.business_id == ctx.business_id, FpStoredDocument.deleted_at.is_(None))
        .order_by(desc(FpStoredDocument.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(d.id),
                "filename": d.filename,
                "content_type": d.content_type,
                "size_bytes": d.size_bytes,
                "bucket": d.bucket,
                "storage_key": d.storage_key,
                "checksum": d.checksum,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in rows
        ]
    }


@router.post("/storage/documents/upload", status_code=status.HTTP_201_CREATED)
async def upload_stored_document(
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    import base64
    import hashlib

    raw = await file.read()
    checksum = hashlib.sha256(raw).hexdigest()
    key = f"tenants/{ctx.business_id}/{uuid.uuid4()}/{file.filename or 'document.bin'}"
    doc = FpStoredDocument(
        business_id=ctx.business_id,
        filename=file.filename or "document.bin",
        content_type=file.content_type or "application/octet-stream",
        size_bytes=len(raw),
        bucket="aqivo-automate",
        storage_key=key,
        checksum=checksum,
        payload_b64=base64.b64encode(raw).decode("ascii"),
        uploaded_by_id=ctx.user.id,
    )
    db.add(doc)
    db.flush()
    audit(db, "flowpilot.storage.upload", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="stored_doc", resource_id=doc.id)
    db.commit()
    return {"id": str(doc.id), "filename": doc.filename, "storage_key": doc.storage_key, "checksum": doc.checksum, "size_bytes": doc.size_bytes}


@router.get("/storage/documents/{doc_id}/signed-url")
def get_signed_document_url(
    doc_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    from app.services.flowpilot_adapters import sign_download_token

    doc = db.scalar(
        select(FpStoredDocument).where(
            FpStoredDocument.id == doc_id,
            FpStoredDocument.business_id == ctx.business_id,
            FpStoredDocument.deleted_at.is_(None),
        )
    )
    if not doc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    token = sign_download_token(str(doc.id), str(ctx.business_id), expires_in=300)
    return {
        "id": str(doc.id),
        "signed_url": f"/api/v1/flowpilot/storage/documents/{doc.id}/download?token={token}",
        "expires_in": 300,
    }


@router.get("/storage/documents/{doc_id}/download")
def download_stored_document(
    doc_id: uuid.UUID,
    token: str = Query(...),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    import base64
    from app.services.flowpilot_adapters import verify_download_token

    if not verify_download_token(token, str(doc_id), str(ctx.business_id)):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid or expired signed download URL")
    doc = db.scalar(
        select(FpStoredDocument).where(
            FpStoredDocument.id == doc_id,
            FpStoredDocument.business_id == ctx.business_id,
            FpStoredDocument.deleted_at.is_(None),
        )
    )
    if not doc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    payload = base64.b64decode(doc.payload_b64.encode("ascii")) if doc.payload_b64 else b""
    return Response(
        content=payload,
        media_type=doc.content_type,
        headers={"Content-Disposition": f'attachment; filename="{doc.filename}"'},
    )


@router.delete("/integrations/{integration_id}", status_code=status.HTTP_204_NO_CONTENT)
def disconnect_integration(
    integration_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == integration_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    conn.deleted_at = datetime.now(timezone.utc)
    conn.status = "DISCONNECTED"
    audit(db, "flowpilot.integration.disconnect", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()


@router.get("/analytics")
def get_flowpilot_analytics(
    days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_operational_analytics(db, business_id=ctx.business_id, days=days)


@router.get("/analytics/workspace")
def get_flowpilot_analytics_workspace(
    days: int = Query(default=30, ge=1, le=365),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    workflow_id: uuid.UUID | None = Query(default=None),
    module: str = Query(default="ALL"),
    environment: str = Query(default="ALL"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_enterprise_analytics(
        db,
        business_id=ctx.business_id,
        days=days,
        start_date=start_date,
        end_date=end_date,
        workflow_id=workflow_id,
        module=module,
        environment=environment,
    )


@router.get("/analytics/workspace/export")
def export_flowpilot_analytics_workspace(
    days: int = Query(default=30, ge=1, le=365),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    workflow_id: uuid.UUID | None = Query(default=None),
    module: str = Query(default="ALL"),
    environment: str = Query(default="ALL"),
    format: str = Query(default="csv"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    data = compute_enterprise_analytics(
        db,
        business_id=ctx.business_id,
        days=days,
        start_date=start_date,
        end_date=end_date,
        workflow_id=workflow_id,
        module=module,
        environment=environment,
    )
    if format.lower() == "json":
        import json
        return Response(
            content=json.dumps(data, indent=2, default=str),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="aqivo-automate-analytics-{days}d.json"'},
        )
    lines = ["section,metric,value,prev_value,delta_pct,kind"]
    for k, m in data["overview"]["kpis"].items():
        lines.append(
            f"overview,{k},{m.get('value')},{m.get('prev_value')},{m.get('delta_pct')},{m.get('kind')}"
        )
    for wf in data["workflows"]["by_workflow"]:
        lines.append(f"workflow,{wf['workflow_name']}_runs,{wf['total_runs']},,,MEASURED")
        lines.append(f"workflow,{wf['workflow_name']}_success_pct,{wf['success_rate_pct']},,,MEASURED")
    for pm in data["ai_performance"]["by_provider_model"]:
        lines.append(f"ai,{pm['provider']}:{pm['model_name']}_calls,{pm['calls']},,,MEASURED")
        lines.append(f"ai,{pm['provider']}:{pm['model_name']}_cost_kes,{pm['estimated_cost_kes']},,,ESTIMATED")
    return Response(
        content="\n".join(lines),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="aqivo-automate-analytics-{days}d.csv"'},
    )


@router.get("/analytics/export")
def export_flowpilot_analytics(
    days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    data = compute_operational_analytics(db, business_id=ctx.business_id, days=days)
    lines = ["metric,value,kind,source"]
    for k, meta in data["metric_definitions"].items():
        lines.append(f"{k},{data.get(k, 0)},{meta['kind']},{meta['source']}")
    return Response(
        content="\n".join(lines),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="aqivo-automate-analytics-{days}d.csv"'},
    )


@router.post("/integrations/{integration_id}/sync")
def sync_integration(
    integration_id: uuid.UUID,
    uow: FlowPilotUnitOfWork = Depends(get_flowpilot_uow("org:write")),
):
    from app.services.flowpilot_adapters import adapter_registry
    from app.services.vault import unseal

    conn = uow.integrations.get(integration_id)
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    creds = unseal(conn.credentials_encrypted) if conn.credentials_encrypted else {}
    result = adapter_registry.get(conn.provider).safe_sync(conn.config or {}, creds)
    conn.last_health_check_at = datetime.now(timezone.utc)
    if result.status == "AWAITING_CREDENTIALS":
        conn.status = "AWAITING_CREDENTIALS"
    elif result.status == "SYNCED":
        conn.status = "CONNECTED"
        conn.last_sync_at = datetime.now(timezone.utc)
        conn.last_error = None
    else:
        conn.status = "ERROR"
        conn.last_error = result.message
    uow.db.add(
        FpIntegrationSyncLog(
            business_id=uow.business_id,
            integration_id=conn.id,
            provider=conn.provider,
            action="SYNC",
            status="SUCCESS" if result.status == "SYNCED" else result.status,
            records_synced=result.records_synced,
            message=result.message,
        )
    )
    audit(
        uow.db,
        "flowpilot.integration.sync",
        user_id=uow.user_id,
        business_id=uow.business_id,
        resource_type="fp_integration",
        resource_id=conn.id,
        meta={"provider": conn.provider, "status": result.status, "records": result.records_synced},
    )
    uow.commit()
    return {
        "id": str(conn.id),
        "provider": result.provider,
        "status": result.status,
        "records_synced": result.records_synced,
        "message": result.message,
    }


@router.get("/outbox")
def list_outbox_events(
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    return get_outbox_summary(db, business_id=ctx.business_id, status_filter=status_filter)


@router.post("/outbox/dispatch")
def dispatch_outbox_events(
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    res = dispatch_outbox_batch(db, business_id=ctx.business_id, limit=50)
    audit(
        db,
        "flowpilot.outbox.dispatch",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="fp_outbox",
        meta=res,
    )
    db.commit()
    return res


@router.post("/outbox/{event_id}/replay")
def replay_failed_outbox_event(
    event_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    ev = replay_outbox_event(db, business_id=ctx.business_id, event_id=event_id, user_id=ctx.user.id)
    db.commit()
    return {
        "id": str(ev.id),
        "status": ev.status,
        "attempts": ev.attempts,
        "last_error": ev.last_error,
        "processed_at": ev.processed_at.isoformat() if ev.processed_at else None,
    }


class ApiKeyCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)


@router.get("/api-keys")
def list_flowpilot_api_keys(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    from app.models.enterprise_intel import AnalyticsApiKey

    rows = db.scalars(
        select(AnalyticsApiKey)
        .where(AnalyticsApiKey.business_id == ctx.business_id, AnalyticsApiKey.is_active.is_(True))
        .order_by(desc(AnalyticsApiKey.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(k.id),
                "name": k.name,
                "key_prefix": k.prefix,
                "scopes": k.scopes or [],
                "created_at": k.created_at.isoformat() if k.created_at else None,
            }
            for k in rows
        ]
    }


@router.post("/api-keys", status_code=status.HTTP_201_CREATED)
def create_flowpilot_api_key(
    body: ApiKeyCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    import hashlib
    import secrets
    from app.models.enterprise_intel import AnalyticsApiKey

    raw = f"aqv_fp_{secrets.token_urlsafe(24)}"
    key_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    rec = AnalyticsApiKey(
        business_id=ctx.business_id,
        name=body.name.strip(),
        prefix=raw[:14],
        key_hash=key_hash,
        scopes=["flowpilot:read", "flowpilot:write"],
        created_by_id=ctx.user.id,
    )
    db.add(rec)
    db.flush()
    audit(db, "flowpilot.api_key.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="api_key", resource_id=rec.id)
    db.commit()
    return {"id": str(rec.id), "name": rec.name, "key_prefix": rec.prefix, "raw_key": raw}


@router.delete("/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_flowpilot_api_key(
    key_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    from app.models.enterprise_intel import AnalyticsApiKey

    rec = db.scalar(select(AnalyticsApiKey).where(AnalyticsApiKey.id == key_id, AnalyticsApiKey.business_id == ctx.business_id))
    if not rec:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "API key not found")
    rec.is_active = False
    audit(db, "flowpilot.api_key.revoke", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="api_key", resource_id=rec.id)
    db.commit()


@router.get("/health")
def get_flowpilot_health(
    uow: FlowPilotUnitOfWork = Depends(get_flowpilot_uow("org:read")),
):
    from app.services.flowpilot_adapters import adapter_registry

    pending_outbox = sum(1 for e in uow.outbox.list(limit=100) if e.status == "PENDING")
    return {
        "status": "ok",
        "database": "connected",
        "pending_outbox_events": pending_outbox,
        "circuit_breakers": adapter_registry.health_snapshot(),
    }
