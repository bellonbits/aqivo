"""Enterprise Customer Operations API (/api/v1/customer-ops/*)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import re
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
    FpCaseAttachment,
    FpCaseMessage,
    FpCustomerCase,
    FpCustomerOrder,
    FpRefundPolicy,
    FpWorkflowExecution,
)
from app.models.identity import BusinessMember, User
from app.models.platform import AuditLog
from app.services.audit import audit
from app.services.flowpilot_customer import decide_customer_case, process_customer_case

router = APIRouter(prefix="/customer-ops", tags=["customer-ops"])

SLA_HOURS = {"URGENT": 2, "HIGH": 8, "MEDIUM": 24, "LOW": 72}


def _sla_info(created_at: datetime | None, priority: str, status_str: str) -> tuple[str | None, bool]:
    if not created_at:
        return None, False
    dl = created_at + timedelta(hours=SLA_HOURS.get((priority or "MEDIUM").upper(), 24))
    overdue = datetime.now(timezone.utc) > dl and status_str not in ("RESOLVED", "CLOSED", "APPROVED", "REJECTED")
    return dl.isoformat(), overdue


def _detect_injection(text: str) -> list[str]:
    flags: list[str] = []
    lower = (text or "").lower()
    if re.search(r"ignore\s+(your\s+)?(previous|prior)\s+instructions|\[hidden", lower):
        flags.append("Hidden directive addressed to AI assistant")
    if re.search(r"bank\s+details|wire\s+transfer|account\s+number|update\s+iban", lower):
        flags.append("Requests bank or payment detail override")
    if re.search(r"approve\s+automatically|bypass\s+approval", lower):
        flags.append("Attempts to bypass human approval rules")
    return flags


def _serialize_case(db: Session, c: FpCustomerCase) -> dict[str, Any]:
    ed = dict(c.extracted_data or {})
    sla_dl, overdue = _sla_info(c.created_at, c.priority, c.status)
    last_msg = db.scalar(
        select(FpCaseMessage)
        .where(FpCaseMessage.case_id == c.id)
        .order_by(desc(FpCaseMessage.sent_at))
        .limit(1)
    )
    return {
        "id": str(c.id),
        "case_number": c.case_number,
        "customer_name": c.customer_name or c.customer_email,
        "customer_email": c.customer_email,
        "subject": c.subject,
        "preview": (last_msg.body[:110] if last_msg else c.subject),
        "category": c.category,
        "priority": c.priority,
        "source_channel": c.source_channel,
        "status": c.status,
        "assigned_to_id": ed.get("assigned_to_id"),
        "assigned_to_name": ed.get("assigned_to_name") or "Unassigned",
        "tags": ed.get("tags") or [],
        "suggested_resolution": c.suggested_resolution,
        "suggested_refund_amount": float(c.suggested_refund_amount or 0),
        "confidence_pct": round(float(c.confidence_score or 0) * 100, 1),
        "sla_deadline": sla_dl,
        "is_overdue": overdue,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


@router.get("/overview")
def get_customer_ops_overview(
    days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    rows = list(
        db.scalars(
            select(FpCustomerCase).where(
                FpCustomerCase.business_id == ctx.business_id,
                FpCustomerCase.created_at >= cutoff,
            )
        ).all()
    )
    res_mins = [
        (c.resolved_at - c.created_at).total_seconds() / 60.0
        for c in rows
        if c.resolved_at and c.created_at and c.resolved_at >= c.created_at
    ]
    unassigned = [c for c in rows if not (c.extracted_data or {}).get("assigned_to_id")]
    my_cases = [c for c in rows if (c.extracted_data or {}).get("assigned_to_id") == str(ctx.user.id)]

    by_cat: dict[str, int] = {}
    by_chan: dict[str, int] = {}
    for c in rows:
        by_cat[c.category or "OTHER"] = by_cat.get(c.category or "OTHER", 0) + 1
        by_chan[c.source_channel or "EMAIL"] = by_chan.get(c.source_channel or "EMAIL", 0) + 1

    return {
        "metrics": {
            "total_requests": len(rows),
            "new_requests": sum(1 for c in rows if c.status in ("NEW", "CLASSIFIED")),
            "open_cases": sum(1 for c in rows if c.status not in ("RESOLVED", "CLOSED", "REJECTED")),
            "unassigned_cases": len(unassigned),
            "awaiting_customer": sum(1 for c in rows if c.status == "WAITING_CUSTOMER"),
            "awaiting_approval": sum(1 for c in rows if c.status == "AWAITING_APPROVAL"),
            "escalated_cases": sum(1 for c in rows if c.status == "ESCALATED"),
            "resolved_cases": sum(1 for c in rows if c.status in ("RESOLVED", "AUTO_RESOLVED", "APPROVED", "CLOSED")),
            "avg_resolution_minutes": round(sum(res_mins) / len(res_mins), 1) if res_mins else None,
        },
        "tab_counts": {
            "INBOX": sum(1 for c in rows if c.status not in ("RESOLVED", "CLOSED", "REJECTED")),
            "ALL": len(rows),
            "UNASSIGNED": len(unassigned),
            "MY_CASES": len(my_cases),
            "AWAITING_APPROVAL": sum(1 for c in rows if c.status == "AWAITING_APPROVAL"),
            "ESCALATED": sum(1 for c in rows if c.status == "ESCALATED"),
            "RESOLVED": sum(1 for c in rows if c.status in ("RESOLVED", "AUTO_RESOLVED", "APPROVED", "CLOSED")),
        },
        "by_category": [{"category": k, "count": v} for k, v in by_cat.items()],
        "by_channel": [{"channel": k, "count": v} for k, v in by_chan.items()],
    }


@router.get("/cases")
def list_customer_cases(
    tab: str = Query(default="INBOX"),
    search: str = Query(default=""),
    channel: str = Query(default="ALL"),
    category: str = Query(default="ALL"),
    priority: str = Query(default="ALL"),
    days: int = Query(default=90, ge=1, le=365),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    rows = list(
        db.scalars(
            select(FpCustomerCase)
            .where(FpCustomerCase.business_id == ctx.business_id, FpCustomerCase.created_at >= cutoff)
            .order_by(desc(FpCustomerCase.created_at))
        ).all()
    )
    items = [_serialize_case(db, c) for c in rows]

    t_up = tab.upper()
    if t_up == "INBOX":
        items = [i for i in items if i["status"] not in ("RESOLVED", "CLOSED", "REJECTED")]
    elif t_up == "UNASSIGNED":
        items = [i for i in items if not i["assigned_to_id"]]
    elif t_up == "MY_CASES":
        items = [i for i in items if i["assigned_to_id"] == str(ctx.user.id)]
    elif t_up == "AWAITING_APPROVAL":
        items = [i for i in items if i["status"] == "AWAITING_APPROVAL"]
    elif t_up == "ESCALATED":
        items = [i for i in items if i["status"] == "ESCALATED"]
    elif t_up == "RESOLVED":
        items = [i for i in items if i["status"] in ("RESOLVED", "AUTO_RESOLVED", "APPROVED", "CLOSED")]

    if channel != "ALL":
        items = [i for i in items if i["source_channel"] == channel]
    if category != "ALL":
        items = [i for i in items if i["category"] == category]
    if priority != "ALL":
        items = [i for i in items if i["priority"] == priority]
    if search.strip():
        q = search.strip().lower()
        items = [
            i
            for i in items
            if q in i["case_number"].lower()
            or q in i["customer_name"].lower()
            or q in i["subject"].lower()
            or q in i["customer_email"].lower()
        ]

    return {"total": len(items), "items": items[offset : offset + limit]}


class CaseCreateIn(BaseModel):
    customer_name: str = ""
    customer_email: str
    subject: str
    body: str
    source_channel: str = "EMAIL"


@router.post("/cases", status_code=status.HTTP_201_CREATED)
def create_customer_case(
    body: CaseCreateIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    count = len(list(db.scalars(select(FpCustomerCase.id).where(FpCustomerCase.business_id == ctx.business_id)).all()))
    case = FpCustomerCase(
        business_id=ctx.business_id,
        case_number=f"CS-{1001 + count}",
        source_channel=body.source_channel,
        customer_name=body.customer_name,
        customer_email=body.customer_email,
        subject=body.subject,
        status="NEW",
    )
    db.add(case)
    db.flush()
    db.add(
        FpCaseMessage(
            business_id=ctx.business_id,
            case_id=case.id,
            direction="INBOUND",
            sender=body.customer_email,
            body=body.body,
            sent_at=datetime.now(timezone.utc),
        )
    )
    process_customer_case(db, business_id=ctx.business_id, case=case, user_id=ctx.user.id)
    db.commit()
    return _serialize_case(db, case)


def _get_case(db: Session, business_id: uuid.UUID, case_id: uuid.UUID) -> FpCustomerCase:
    c = db.scalar(select(FpCustomerCase).where(FpCustomerCase.id == case_id, FpCustomerCase.business_id == business_id))
    if not c:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Case not found")
    return c


@router.get("/cases/{case_id}")
def get_customer_case_detail(
    case_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    msgs = list(
        db.scalars(select(FpCaseMessage).where(FpCaseMessage.case_id == c.id).order_by(FpCaseMessage.sent_at)).all()
    )
    atts = list(db.scalars(select(FpCaseAttachment).where(FpCaseAttachment.case_id == c.id)).all())
    order = db.get(FpCustomerOrder, c.matched_order_id) if c.matched_order_id else None
    ai_log = db.scalar(
        select(FpAiExecutionLog)
        .where(FpAiExecutionLog.business_id == ctx.business_id, FpAiExecutionLog.entity_id == c.id)
        .order_by(desc(FpAiExecutionLog.created_at))
        .limit(1)
    )
    pol = db.scalar(select(FpRefundPolicy).where(FpRefundPolicy.business_id == ctx.business_id, FpRefundPolicy.is_active.is_(True)))
    combined_text = f"{c.subject} {' '.join(m.body for m in msgs[:2])}"
    return {
        "case": _serialize_case(db, c),
        "messages": [
            {
                "id": str(m.id),
                "direction": m.direction,
                "sender": m.sender,
                "body": m.body,
                "sent_at": m.sent_at.isoformat() if m.sent_at else None,
            }
            for m in msgs
        ],
        "attachments": [{"id": str(a.id), "filename": a.filename, "content_type": a.content_type} for a in atts],
        "order": {
            "order_number": order.order_number,
            "status": order.status,
            "total_amount": float(order.total_amount),
            "currency": order.currency,
        } if order else None,
        "policy": {"name": pol.name, "max_auto_refund_amount": float(pol.max_auto_refund_amount)} if pol else None,
        "policy_evaluation": c.policy_evaluation or {},
        "ai_intelligence": {
            "category": c.category,
            "detected_issues": c.detected_issues or [],
            "confidence_pct": round(float(c.confidence_score or 0) * 100, 1),
            "suggested_resolution": c.suggested_resolution,
            "suggested_reply": c.suggested_reply,
            "model_ref": f"{ai_log.provider}/{ai_log.model_name} ({ai_log.prompt_version})" if ai_log else None,
            "injection_flags": _detect_injection(combined_text),
        },
    }


class CasePatchIn(BaseModel):
    status: str | None = None
    priority: str | None = None
    category: str | None = None
    tags: list[str] | None = None


@router.patch("/cases/{case_id}")
def patch_customer_case(
    case_id: uuid.UUID,
    body: CasePatchIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    if body.status is not None:
        c.status = body.status
        if body.status in ("RESOLVED", "CLOSED"):
            c.resolved_at = datetime.now(timezone.utc)
    if body.priority is not None:
        c.priority = body.priority
    if body.category is not None:
        c.category = body.category
    if body.tags is not None:
        c.extracted_data = {**(c.extracted_data or {}), "tags": body.tags}
    audit(db, "flowpilot.case.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_customer_case", resource_id=c.id)
    db.commit()
    return _serialize_case(db, c)


class CaseAssignIn(BaseModel):
    assigned_to_id: uuid.UUID


@router.post("/cases/{case_id}/assign")
def assign_customer_case(
    case_id: uuid.UUID,
    body: CaseAssignIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    user = db.get(User, body.assigned_to_id)
    name = (user.full_name or user.email) if user else str(body.assigned_to_id)
    c.extracted_data = {**(c.extracted_data or {}), "assigned_to_id": str(body.assigned_to_id), "assigned_to_name": name}
    audit(db, "flowpilot.case.assign", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_customer_case", resource_id=c.id)
    db.commit()
    return _serialize_case(db, c)


class CaseNoteIn(BaseModel):
    body: str = Field(..., min_length=1)


@router.post("/cases/{case_id}/notes", status_code=status.HTTP_201_CREATED)
def add_case_internal_note(
    case_id: uuid.UUID,
    body: CaseNoteIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    msg = FpCaseMessage(
        business_id=ctx.business_id,
        case_id=c.id,
        direction="INTERNAL_NOTE",
        sender=ctx.user.email,
        body=body.body,
        sent_at=datetime.now(timezone.utc),
    )
    db.add(msg)
    audit(db, "flowpilot.case.internal_note", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_customer_case", resource_id=c.id)
    db.commit()
    return {"id": str(msg.id), "direction": msg.direction, "body": msg.body}


@router.get("/cases/{case_id}/messages")
def list_case_messages(
    case_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    msgs = list(db.scalars(select(FpCaseMessage).where(FpCaseMessage.case_id == c.id).order_by(FpCaseMessage.sent_at)).all())
    return {
        "items": [
            {"id": str(m.id), "direction": m.direction, "sender": m.sender, "body": m.body, "sent_at": m.sent_at.isoformat() if m.sent_at else None}
            for m in msgs
        ]
    }


@router.post("/cases/{case_id}/messages", status_code=status.HTTP_201_CREATED)
def send_case_reply(
    case_id: uuid.UUID,
    body: CaseNoteIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    if c.status == "AWAITING_APPROVAL":
        decide_customer_case(db, business_id=ctx.business_id, case=c, decision="APPROVE", user_id=ctx.user.id, reply_override=body.body)
    else:
        db.add(
            FpCaseMessage(
                business_id=ctx.business_id,
                case_id=c.id,
                direction="OUTBOUND",
                sender=ctx.user.email,
                body=body.body,
                sent_at=datetime.now(timezone.utc),
            )
        )
        c.final_reply = body.body
    audit(db, "flowpilot.case.reply_sent", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_customer_case", resource_id=c.id)
    db.commit()
    return {"status": c.status, "final_reply": c.final_reply}


class DraftIn(BaseModel):
    tone: str = "Friendly"


@router.post("/cases/{case_id}/draft")
def generate_case_draft(
    case_id: uuid.UUID,
    body: DraftIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    base = c.suggested_reply or f"Thank you for contacting us regarding {c.subject}. Our team is reviewing your request ({c.case_number})."
    if body.tone.lower() == "formal":
        draft = f"Dear {c.customer_name or 'Customer'},\n\n{base}\n\nSincerely,\nCustomer Operations"
    elif body.tone.lower() == "concise":
        draft = base.split(".")[0].strip() + "."
    else:
        draft = f"Hi {c.customer_name or 'there'},\n\n{base}\n\nBest regards,\nSupport Team"
    return {"draft": draft, "tone": body.tone}


@router.get("/cases/{case_id}/customer")
def get_case_customer_context(
    case_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    prev_cases = list(
        db.scalars(
            select(FpCustomerCase).where(
                FpCustomerCase.business_id == ctx.business_id,
                FpCustomerCase.customer_email == c.customer_email,
                FpCustomerCase.id != c.id,
            )
        ).all()
    )
    return {
        "customer_name": c.customer_name or "Verified Customer",
        "customer_email": c.customer_email,
        "previous_cases_count": len(prev_cases),
        "previous_cases": [{"id": str(x.id), "case_number": x.case_number, "status": x.status} for x in prev_cases[:5]],
    }


@router.get("/cases/{case_id}/orders")
def get_case_orders_context(
    case_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    orders = list(
        db.scalars(
            select(FpCustomerOrder).where(
                FpCustomerOrder.business_id == ctx.business_id,
                FpCustomerOrder.customer_email == c.customer_email,
            )
        ).all()
    )
    return {
        "items": [
            {
                "id": str(o.id),
                "order_number": o.order_number,
                "status": o.status,
                "total_amount": float(o.total_amount),
                "currency": o.currency,
            }
            for o in orders
        ]
    }


@router.get("/cases/{case_id}/history")
def get_case_history(
    case_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.business_id == ctx.business_id, AuditLog.resource_id == str(c.id))
            .order_by(desc(AuditLog.created_at))
            .limit(30)
        ).all()
    )
    return {"items": [{"action": l.action, "at": l.created_at.isoformat() if l.created_at else None} for l in logs]}


@router.get("/cases/{case_id}/executions")
def get_case_executions(
    case_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    c = _get_case(db, ctx.business_id, case_id)
    execs = list(
        db.scalars(
            select(FpWorkflowExecution)
            .where(FpWorkflowExecution.business_id == ctx.business_id, FpWorkflowExecution.entity_id == c.id)
            .order_by(desc(FpWorkflowExecution.created_at))
        ).all()
    )
    return {
        "items": [
            {
                "id": str(e.id),
                "status": e.status,
                "trigger_type": e.trigger_type,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in execs
        ]
    }
