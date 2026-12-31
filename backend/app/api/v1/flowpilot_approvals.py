"""Enterprise Review Queue API (/api/v1/approvals/*) for Human-in-the-Loop Governance."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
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
    FpInvoiceAttachment,
    FpInvoiceLineItem,
    FpPurchaseOrder,
    FpRefundPolicy,
    FpSupplierInvoice,
    FpWorkflowExecution,
)
from app.models.identity import BusinessMember, User
from app.models.platform import AuditLog
from app.services.audit import audit
from app.services.flowpilot_customer import decide_customer_case
from app.services.flowpilot_invoice import decide_supplier_invoice

router = APIRouter(prefix="/approvals", tags=["review-queue"])

SLA_HOURS_BY_PRIORITY = {
    "URGENT": 2,
    "HIGH": 8,
    "MEDIUM": 24,
    "LOW": 72,
}


def _compute_sla(created_at: datetime | None, priority: str) -> tuple[datetime | None, bool]:
    if not created_at:
        return None, False
    hours = SLA_HOURS_BY_PRIORITY.get((priority or "MEDIUM").upper(), 24)
    deadline = created_at + timedelta(hours=hours)
    is_overdue = datetime.now(timezone.utc) > deadline
    return deadline, is_overdue


def _enrich_approval(
    db: Session,
    a: FpApproval,
    user_map: dict[str, str],
) -> dict[str, Any]:
    counterparty = "—"
    amount_kes: float | None = None
    currency = "KES"
    confidence: float | None = None
    request_type = a.entity_type

    if a.entity_type == "CUSTOMER_CASE":
        c = db.get(FpCustomerCase, a.entity_id)
        if c:
            counterparty = c.customer_name or c.customer_email
            amount_kes = float(c.suggested_refund_amount or 0) if float(c.suggested_refund_amount or 0) > 0 else None
            confidence = round(float(c.confidence_score or 0) * 100, 1)
            request_type = "Customer Refund" if amount_kes else "Customer Complaint Response"
    elif a.entity_type == "SUPPLIER_INVOICE":
        inv = db.get(FpSupplierInvoice, a.entity_id)
        if inv:
            counterparty = inv.supplier_name or inv.invoice_number or "Supplier Invoice"
            amount_kes = float(inv.total_amount or 0)
            currency = inv.currency or "KES"
            confidence = round(float(inv.confidence_score or 0) * 100, 1)
            request_type = "Purchase Order Mismatch" if inv.has_discrepancy else "Invoice Approval"

    sla_deadline, overdue_flag = _compute_sla(a.created_at, a.priority)
    is_overdue = overdue_flag and a.status in ("PENDING", "ESCALATED", "INFO_REQUESTED")
    risk_level = "HIGH" if (a.priority == "URGENT" or (amount_kes and amount_kes >= 50000) or is_overdue) else ("MEDIUM" if a.priority == "HIGH" else "LOW")

    return {
        "id": str(a.id),
        "review_code": f"REV-{str(a.id)[:8].upper()}",
        "entity_type": a.entity_type,
        "entity_id": str(a.entity_id),
        "request_type": request_type,
        "counterparty": counterparty,
        "reason": a.reason,
        "ai_recommendation": a.ai_recommendation,
        "amount_kes": amount_kes,
        "currency": currency,
        "confidence_pct": confidence,
        "risk_level": risk_level,
        "priority": a.priority,
        "status": a.status,
        "assigned_to_id": str(a.assigned_to_id) if a.assigned_to_id else None,
        "assigned_to_name": user_map.get(str(a.assigned_to_id), "Unassigned") if a.assigned_to_id else "Unassigned",
        "decided_by_id": str(a.decided_by_id) if a.decided_by_id else None,
        "decided_at": a.decided_at.isoformat() if a.decided_at else None,
        "comments": a.comments,
        "sla_deadline": sla_deadline.isoformat() if sla_deadline else None,
        "is_overdue": is_overdue,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


def _user_name_map(db: Session, business_id: uuid.UUID) -> dict[str, str]:
    rows = db.execute(
        select(User.id, User.full_name, User.email)
        .join(BusinessMember, BusinessMember.user_id == User.id)
        .where(BusinessMember.business_id == business_id)
    ).all()
    return {str(uid): (name or email) for uid, name, email in rows}


@router.get("/summary")
def get_approvals_summary(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = list(db.scalars(select(FpApproval).where(FpApproval.business_id == ctx.business_id)).all())
    now = datetime.now(timezone.utc)
    today_start = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)

    pending = [r for r in rows if r.status in ("PENDING", "INFO_REQUESTED")]
    assigned_to_me = [r for r in pending if r.assigned_to_id == ctx.user.id]
    high_prio = [r for r in pending if r.priority in ("HIGH", "URGENT")]
    overdue = [r for r in pending if _compute_sla(r.created_at, r.priority)[1]]
    approved_today = [r for r in rows if r.status == "APPROVED" and r.decided_at and r.decided_at >= today_start]
    rejected_today = [r for r in rows if r.status == "REJECTED" and r.decided_at and r.decided_at >= today_start]

    review_mins = [
        (r.decided_at - r.created_at).total_seconds() / 60.0
        for r in rows
        if r.decided_at and r.created_at and r.decided_at >= r.created_at
    ]
    avg_review_min = round(sum(review_mins) / len(review_mins), 1) if review_mins else None

    return {
        "metrics": {
            "pending_reviews": len(pending),
            "assigned_to_me": len(assigned_to_me),
            "high_priority_reviews": len(high_prio),
            "overdue_reviews": len(overdue),
            "approved_today": len(approved_today),
            "rejected_today": len(rejected_today),
            "avg_review_minutes": avg_review_min,
        },
        "tab_counts": {
            "ALL": len(rows),
            "MY_REVIEWS": len([r for r in rows if r.assigned_to_id == ctx.user.id]),
            "PENDING": len(pending),
            "APPROVED": len([r for r in rows if r.status == "APPROVED"]),
            "REJECTED": len([r for r in rows if r.status == "REJECTED"]),
            "ESCALATED": len([r for r in rows if r.status == "ESCALATED"]),
            "EXPIRED": len([r for r in rows if r.status == "EXPIRED"]),
        },
    }


@router.get("/reviewers")
def list_reviewers(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(User.id, User.full_name, User.email)
        .join(BusinessMember, BusinessMember.user_id == User.id)
        .where(BusinessMember.business_id == ctx.business_id)
    ).all()
    return {"items": [{"id": str(uid), "name": name or email, "email": email} for uid, name, email in rows]}


@router.get("/teams")
def list_review_teams(ctx: TenantContext = Depends(require("finance:read"))):
    return {
        "items": [
            {"id": "FINANCE_TEAM", "name": "Finance & AP Reviewers"},
            {"id": "CX_LEAD", "name": "Customer Operations Leads"},
            {"id": "RISK_FRAUD", "name": "Risk & Fraud Escalations"},
        ]
    }


@router.get("/sla")
def get_sla_rules(ctx: TenantContext = Depends(require("finance:read"))):
    return {"sla_hours_by_priority": SLA_HOURS_BY_PRIORITY}


@router.get("")
def list_review_queue(
    tab: str = Query(default="ALL"),
    search: str = Query(default=""),
    entity_type: str = Query(default="ALL"),
    priority: str = Query(default="ALL"),
    risk_level: str = Query(default="ALL"),
    days: int = Query(default=90, ge=1, le=365),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    rows = list(
        db.scalars(
            select(FpApproval)
            .where(FpApproval.business_id == ctx.business_id, FpApproval.created_at >= cutoff)
            .order_by(desc(FpApproval.created_at))
        ).all()
    )
    user_map = _user_name_map(db, ctx.business_id)
    enriched = [_enrich_approval(db, a, user_map) for a in rows]

    t_up = tab.upper()
    if t_up == "MY_REVIEWS":
        enriched = [e for e in enriched if e["assigned_to_id"] == str(ctx.user.id)]
    elif t_up == "PENDING":
        enriched = [e for e in enriched if e["status"] in ("PENDING", "INFO_REQUESTED")]
    elif t_up in ("APPROVED", "REJECTED", "ESCALATED", "EXPIRED"):
        enriched = [e for e in enriched if e["status"] == t_up]

    if entity_type != "ALL":
        enriched = [e for e in enriched if e["entity_type"] == entity_type]
    if priority != "ALL":
        enriched = [e for e in enriched if e["priority"] == priority]
    if risk_level != "ALL":
        enriched = [e for e in enriched if e["risk_level"] == risk_level]
    if search.strip():
        q = search.strip().lower()
        enriched = [
            e
            for e in enriched
            if q in e["review_code"].lower()
            or q in e["counterparty"].lower()
            or q in e["reason"].lower()
            or q in (e["ai_recommendation"] or "").lower()
        ]

    total = len(enriched)
    return {"total": total, "items": enriched[offset : offset + limit]}


@router.get("/{review_id}")
def get_review_detail(
    review_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    user_map = _user_name_map(db, ctx.business_id)
    summary = _enrich_approval(db, a, user_map)

    business_context: dict[str, Any] = {"type": a.entity_type}
    ai_context: dict[str, Any] = {
        "recommendation": a.ai_recommendation,
        "verified_facts": [],
        "ai_interpretation": a.ai_recommendation,
        "policy_checks": {},
        "validation_results": {},
        "model_version": None,
        "workflow_execution_id": None,
    }

    if a.entity_type == "CUSTOMER_CASE":
        c = db.get(FpCustomerCase, a.entity_id)
        if c:
            msgs = list(db.scalars(select(FpCaseMessage).where(FpCaseMessage.case_id == c.id)).all())
            order = db.get(FpCustomerOrder, c.matched_order_id) if c.matched_order_id else None
            pol = db.scalar(select(FpRefundPolicy).where(FpRefundPolicy.business_id == ctx.business_id, FpRefundPolicy.is_active.is_(True)))
            business_context.update({
                "case_number": c.case_number,
                "customer_name": c.customer_name,
                "customer_email": c.customer_email,
                "subject": c.subject,
                "category": c.category,
                "requested_refund_amount": float(c.suggested_refund_amount or 0),
                "order": {"order_number": order.order_number, "total_amount": float(order.total_amount)} if order else None,
                "messages": [{"sender": m.sender, "body": m.body, "at": m.created_at.isoformat() if m.created_at else None} for m in msgs],
                "policy_name": pol.name if pol else "Default Refund Policy",
            })
            ai_context["policy_checks"] = c.policy_evaluation or {}
            ai_context["verified_facts"] = [
                f"Case {c.case_number} via {c.source_channel}",
                f"Matched order: {order.order_number}" if order else "No verified order matched",
            ]
    elif a.entity_type == "SUPPLIER_INVOICE":
        inv = db.get(FpSupplierInvoice, a.entity_id)
        if inv:
            lines = list(db.scalars(select(FpInvoiceLineItem).where(FpInvoiceLineItem.invoice_id == inv.id)).all())
            po = db.get(FpPurchaseOrder, inv.purchase_order_id) if inv.purchase_order_id else None
            business_context.update({
                "invoice_number": inv.invoice_number,
                "supplier_name": inv.supplier_name,
                "supplier_tax_id": inv.supplier_tax_id,
                "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
                "due_date": inv.due_date.isoformat() if inv.due_date else None,
                "currency": inv.currency,
                "subtotal": float(inv.subtotal or 0),
                "vat_amount": float(inv.vat_amount or 0),
                "total_amount": float(inv.total_amount or 0),
                "po_number": inv.po_number or (po.po_number if po else ""),
                "line_items": [{"description": li.description, "quantity": float(li.quantity), "unit_price": float(li.unit_price), "total": float(li.line_total)} for li in lines],
            })
            ai_context["policy_checks"] = inv.matching_result or {}
            ai_context["validation_results"] = {"warnings": inv.validation_warnings or [], "is_duplicate": inv.is_duplicate, "has_discrepancy": inv.has_discrepancy}
            ai_context["verified_facts"] = [
                f"Invoice {inv.invoice_number} · {inv.currency} {float(inv.total_amount or 0):,.2f}",
                f"PO {inv.po_number}" if inv.po_number else "No PO reference",
            ]

    ai_log = db.scalar(
        select(FpAiExecutionLog)
        .where(FpAiExecutionLog.business_id == ctx.business_id, FpAiExecutionLog.entity_id == a.entity_id)
        .order_by(desc(FpAiExecutionLog.created_at))
        .limit(1)
    )
    if ai_log:
        ai_context["model_version"] = f"{ai_log.provider}/{ai_log.model_name} ({ai_log.prompt_version})"

    wf_ex = db.scalar(
        select(FpWorkflowExecution)
        .where(FpWorkflowExecution.business_id == ctx.business_id, FpWorkflowExecution.entity_id == a.entity_id)
        .order_by(desc(FpWorkflowExecution.created_at))
        .limit(1)
    )
    if wf_ex:
        ai_context["workflow_execution_id"] = str(wf_ex.id)

    return {"summary": summary, "business_context": business_context, "ai_context": ai_context}


@router.get("/{review_id}/evidence")
def get_review_evidence(
    review_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")

    attachments: list[dict[str, Any]] = []
    mismatches: list[str] = []
    if a.entity_type == "CUSTOMER_CASE":
        atts = db.scalars(select(FpCaseAttachment).where(FpCaseAttachment.case_id == a.entity_id)).all()
        attachments = [{"id": str(x.id), "filename": x.filename, "content_type": x.content_type} for x in atts]
    elif a.entity_type == "SUPPLIER_INVOICE":
        atts = db.scalars(select(FpInvoiceAttachment).where(FpInvoiceAttachment.invoice_id == a.entity_id)).all()
        attachments = [{"id": str(x.id), "filename": x.filename, "content_type": x.content_type} for x in atts]
        inv = db.get(FpSupplierInvoice, a.entity_id)
        if inv:
            if inv.is_duplicate:
                mismatches.append("Duplicate invoice warning")
            if inv.has_discrepancy:
                mismatches.append("PO / amount discrepancy detected")
            mismatches.extend(inv.validation_warnings or [])

    return {"attachments": attachments, "mismatches": mismatches}


@router.get("/{review_id}/history")
def get_review_history(
    review_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    logs = db.scalars(
        select(AuditLog)
        .where(AuditLog.business_id == ctx.business_id, AuditLog.resource_id.in_([str(a.id), str(a.entity_id)]))
        .order_by(desc(AuditLog.created_at))
        .limit(30)
    ).all()
    timeline = [
        {
            "action": l.action,
            "actor_id": str(l.user_id) if l.user_id else "System",
            "meta": l.meta or {},
            "at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in logs
    ]
    if not timeline:
        timeline.append({
            "action": "approval.created",
            "actor_id": "Workflow Engine",
            "meta": {"status": a.status, "reason": a.reason},
            "at": a.created_at.isoformat() if a.created_at else None,
        })
    return {"items": timeline}


class DecisionBody(BaseModel):
    comments: str = ""
    reply_override: str | None = None


class RejectBody(BaseModel):
    reason: str = Field(..., min_length=3)
    comments: str = ""


class RequestInfoBody(BaseModel):
    missing_info: str = Field(..., min_length=3)
    assign_to_id: uuid.UUID | None = None


class AssignBody(BaseModel):
    assigned_to_id: uuid.UUID
    note: str = ""


class EscalateBody(BaseModel):
    reason: str = Field(..., min_length=3)
    comments: str = ""


class BulkAssignBody(BaseModel):
    review_ids: list[uuid.UUID]
    assigned_to_id: uuid.UUID


@router.post("/{review_id}/approve")
def approve_review(
    review_id: uuid.UUID,
    body: DecisionBody,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    if a.status not in ("PENDING", "INFO_REQUESTED", "ESCALATED"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Review already decided ({a.status})")

    if a.entity_type == "CUSTOMER_CASE":
        c = db.get(FpCustomerCase, a.entity_id)
        if c:
            decide_customer_case(
                db, business_id=ctx.business_id, case=c, decision="APPROVE", user_id=ctx.user.id,
                reply_override=body.reply_override, comments=body.comments,
            )
    elif a.entity_type == "SUPPLIER_INVOICE":
        inv = db.get(FpSupplierInvoice, a.entity_id)
        if inv:
            decide_supplier_invoice(
                db, business_id=ctx.business_id, invoice=inv, decision="APPROVE", user_id=ctx.user.id, comments=body.comments,
            )
    else:
        a.status = "APPROVED"
        a.decided_by_id = ctx.user.id
        a.decided_at = datetime.now(timezone.utc)
        a.comments = body.comments
    if a.status != "APPROVED":
        a.status = "APPROVED"
        a.decided_by_id = ctx.user.id
        a.decided_at = datetime.now(timezone.utc)
        a.comments = body.comments
    audit(db, "flowpilot.review.approve", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_approval", resource_id=a.id, meta={"comments": body.comments})
    db.commit()
    return {"id": str(a.id), "status": a.status}


@router.post("/{review_id}/reject")
def reject_review(
    review_id: uuid.UUID,
    body: RejectBody,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    if a.status not in ("PENDING", "INFO_REQUESTED", "ESCALATED"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Review already decided ({a.status})")

    note = f"{body.reason}. {body.comments}".strip()
    if a.entity_type == "CUSTOMER_CASE":
        c = db.get(FpCustomerCase, a.entity_id)
        if c:
            decide_customer_case(
                db, business_id=ctx.business_id, case=c, decision="REJECT", user_id=ctx.user.id, comments=note,
            )
    elif a.entity_type == "SUPPLIER_INVOICE":
        inv = db.get(FpSupplierInvoice, a.entity_id)
        if inv:
            decide_supplier_invoice(
                db, business_id=ctx.business_id, invoice=inv, decision="REJECT", user_id=ctx.user.id, comments=note,
            )
    else:
        a.status = "REJECTED"
        a.decided_by_id = ctx.user.id
        a.decided_at = datetime.now(timezone.utc)
        a.comments = note
    if a.status != "REJECTED":
        a.status = "REJECTED"
        a.decided_by_id = ctx.user.id
        a.decided_at = datetime.now(timezone.utc)
        a.comments = note
    audit(db, "flowpilot.review.reject", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_approval", resource_id=a.id, meta={"reason": body.reason})
    db.commit()
    return {"id": str(a.id), "status": a.status}


@router.post("/{review_id}/request-information")
def request_information(
    review_id: uuid.UUID,
    body: RequestInfoBody,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    a.status = "INFO_REQUESTED"
    a.comments = body.missing_info
    if body.assign_to_id:
        a.assigned_to_id = body.assign_to_id
    audit(db, "flowpilot.review.request_info", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_approval", resource_id=a.id, meta={"missing_info": body.missing_info})
    db.commit()
    return {"id": str(a.id), "status": a.status}


@router.post("/{review_id}/assign")
def assign_review(
    review_id: uuid.UUID,
    body: AssignBody,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    a.assigned_to_id = body.assigned_to_id
    if body.note:
        a.comments = body.note
    audit(db, "flowpilot.review.assign", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_approval", resource_id=a.id, meta={"assigned_to_id": str(body.assigned_to_id)})
    db.commit()
    return {"id": str(a.id), "assigned_to_id": str(a.assigned_to_id)}


@router.post("/{review_id}/escalate")
def escalate_review(
    review_id: uuid.UUID,
    body: EscalateBody,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(FpApproval).where(FpApproval.id == review_id, FpApproval.business_id == ctx.business_id))
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    a.status = "ESCALATED"
    a.priority = "URGENT"
    a.comments = f"ESCALATED ({body.reason}): {body.comments}".strip()
    audit(db, "flowpilot.review.escalate", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_approval", resource_id=a.id, meta={"reason": body.reason})
    db.commit()
    return {"id": str(a.id), "status": a.status, "priority": a.priority}


@router.post("/bulk-assign")
def bulk_assign_reviews(
    body: BulkAssignBody,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(FpApproval).where(FpApproval.business_id == ctx.business_id, FpApproval.id.in_(body.review_ids))
        ).all()
    )
    for a in rows:
        a.assigned_to_id = body.assigned_to_id
    audit(db, "flowpilot.review.bulk_assign", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_approval", meta={"count": len(rows), "assigned_to_id": str(body.assigned_to_id)})
    db.commit()
    return {"updated": len(rows)}
