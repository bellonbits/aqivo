"""FlowPilot AI: Customer Complaint Processing, Order Matching, Refund Policy & Approval Routing."""
from __future__ import annotations

import time
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.flowpilot import (
    FpApproval,
    FpCaseMessage,
    FpCustomerCase,
    FpCustomerOrder,
    FpOutboxEvent,
    FpRefundPolicy,
    FpWorkflowExecution,
)
from app.services.audit import audit
from app.services.flowpilot_ai import analyze_customer_case


def ensure_default_refund_policy(db: Session, business_id: uuid.UUID) -> FpRefundPolicy:
    policy = db.scalar(
        select(FpRefundPolicy).where(
            FpRefundPolicy.business_id == business_id,
            FpRefundPolicy.deleted_at.is_(None),
            FpRefundPolicy.is_active.is_(True),
        )
    )
    if policy is None:
        policy = FpRefundPolicy(
            business_id=business_id,
            name="Standard Return & Refund Policy",
            version=1,
            return_window_days=30,
            max_auto_refund_amount=Decimal("10000.00"),
            require_approval_above=Decimal("5000.00"),
            escalate_above=Decimal("25000.00"),
            escalation_role="FINANCE_ADMIN",
            min_ai_confidence=Decimal("0.8500"),
            auto_resolve_enabled=False,
        )
        db.add(policy)
        db.flush()
    return policy


def evaluate_refund_policy(
    policy: FpRefundPolicy,
    *,
    category: str,
    confidence: Decimal,
    refund_amount: Decimal,
    order: FpCustomerOrder | None,
) -> dict[str, Any]:
    reasons: list[str] = []
    escalation_required = False
    approval_required = not policy.auto_resolve_enabled

    if not policy.auto_resolve_enabled:
        reasons.append("Auto-resolution disabled by policy; human approval required.")
    if category not in (policy.allowed_categories or []):
        reasons.append(f"Category {category} requires human review.")
        approval_required = True
    if confidence < policy.min_ai_confidence:
        reasons.append(f"AI confidence {float(confidence):.2f} below threshold {float(policy.min_ai_confidence):.2f}.")
        approval_required = True
    if refund_amount > policy.max_auto_refund_amount:
        reasons.append(
            f"Requested refund KSh {float(refund_amount):,.2f} exceeds auto-approval limit KSh {float(policy.max_auto_refund_amount):,.2f}."
        )
        approval_required = True
    if policy.require_approval_above is not None and refund_amount > policy.require_approval_above:
        reasons.append(
            f"Refund KSh {float(refund_amount):,.2f} exceeds approval threshold KSh {float(policy.require_approval_above):,.2f}."
        )
        approval_required = True
    if policy.escalate_above is not None and refund_amount > policy.escalate_above:
        reasons.append(
            f"Refund KSh {float(refund_amount):,.2f} exceeds escalation threshold KSh {float(policy.escalate_above):,.2f} ({policy.escalation_role})."
        )
        approval_required = True
        escalation_required = True
    if order is None:
        reasons.append("No matching customer order found.")
        approval_required = True
    elif order.delivered_date and (date.today() - order.delivered_date).days > policy.return_window_days:
        reasons.append(f"Order delivered outside {policy.return_window_days}-day return window.")
        approval_required = True

    return {
        "policy_name": policy.name,
        "policy_version": policy.version,
        "auto_resolve_permitted": len(reasons) == 0 and not approval_required and not escalation_required,
        "approval_required": approval_required or len(reasons) > 0,
        "escalation_required": escalation_required,
        "escalation_role": policy.escalation_role if escalation_required else None,
        "reasons": reasons,
    }


def process_customer_case(
    db: Session,
    *,
    business_id: uuid.UUID,
    case: FpCustomerCase,
    user_id: uuid.UUID | None = None,
) -> FpCustomerCase:
    t0 = time.perf_counter()
    msgs = list(
        db.scalars(
            select(FpCaseMessage)
            .where(FpCaseMessage.case_id == case.id, FpCaseMessage.business_id == business_id)
            .order_by(FpCaseMessage.sent_at)
        ).all()
    )
    combined_body = "\n\n".join(m.body for m in msgs) or case.subject

    ai_out = analyze_customer_case(
        db,
        business_id=business_id,
        case_id=case.id,
        subject=case.subject,
        body=combined_body,
    )

    # Order matching
    matched_order: FpCustomerOrder | None = None
    if ai_out.order_number:
        matched_order = db.scalar(
            select(FpCustomerOrder).where(
                FpCustomerOrder.business_id == business_id,
                FpCustomerOrder.order_number == ai_out.order_number,
            )
        )
    if matched_order is None:
        matched_order = db.scalar(
            select(FpCustomerOrder)
            .where(
                FpCustomerOrder.business_id == business_id,
                FpCustomerOrder.customer_email == case.customer_email,
            )
            .order_by(FpCustomerOrder.order_date.desc())
        )

    policy = ensure_default_refund_policy(db, business_id)
    refund_amt = ai_out.requested_refund_amount
    if refund_amt == 0 and matched_order and ai_out.category in ("REFUND_REQUEST", "DAMAGED_PRODUCT"):
        refund_amt = matched_order.total_amount

    policy_eval = evaluate_refund_policy(
        policy,
        category=ai_out.category,
        confidence=ai_out.confidence,
        refund_amount=refund_amt,
        order=matched_order,
    )

    case.category = ai_out.category
    case.detected_issues = ai_out.detected_issues
    case.priority = ai_out.priority
    case.matched_order_id = matched_order.id if matched_order else None
    case.extracted_data = {
        "order_number": ai_out.order_number or (matched_order.order_number if matched_order else None),
        "requested_refund_amount": float(refund_amt),
    }
    case.policy_evaluation = policy_eval
    case.suggested_resolution = ai_out.suggested_resolution
    case.suggested_refund_amount = refund_amt
    case.suggested_reply = ai_out.suggested_reply
    case.confidence_score = ai_out.confidence
    case.processing_ms = int((time.perf_counter() - t0) * 1000)

    if policy_eval["auto_resolve_permitted"]:
        case.status = "RESOLVED"
        case.final_reply = ai_out.suggested_reply
        case.resolved_at = datetime.now(timezone.utc)
        db.add(
            FpOutboxEvent(
                business_id=business_id,
                event_type="EMAIL_SEND",
                entity_type="CUSTOMER_CASE",
                entity_id=case.id,
                payload={"to": case.customer_email, "subject": f"Re: {case.subject}", "body": case.final_reply},
            )
        )
    else:
        case.status = "ESCALATED" if policy_eval.get("escalation_required") else "AWAITING_APPROVAL"
        existing_app = db.scalar(
            select(FpApproval).where(
                FpApproval.business_id == business_id,
                FpApproval.entity_type == "CUSTOMER_CASE",
                FpApproval.entity_id == case.id,
                FpApproval.status == "PENDING",
            )
        )
        if not existing_app:
            db.add(
                FpApproval(
                    business_id=business_id,
                    entity_type="CUSTOMER_CASE",
                    entity_id=case.id,
                    priority="URGENT" if policy_eval.get("escalation_required") else case.priority,
                    reason="; ".join(policy_eval["reasons"])[:255] or "Human review required",
                    ai_recommendation=f"{ai_out.suggested_resolution} (confidence {float(ai_out.confidence):.2f})",
                    status="PENDING",
                )
            )

    db.add(
        FpWorkflowExecution(
            business_id=business_id,
            trigger_type="EMAIL_RECEIVED",
            entity_type="CUSTOMER_CASE",
            entity_id=case.id,
            status="COMPLETED",
            steps_log=[
                {"step": "classify", "category": case.category, "confidence": float(case.confidence_score)},
                {"step": "order_match", "matched": matched_order is not None},
                {"step": "policy_eval", "auto_resolve": policy_eval["auto_resolve_permitted"]},
                {"step": "outcome", "status": case.status},
            ],
        )
    )
    audit(
        db,
        "flowpilot.case.processed",
        user_id=user_id,
        business_id=business_id,
        resource_type="customer_case",
        resource_id=case.id,
        meta={"status": case.status, "category": case.category},
    )
    db.flush()
    return case


def decide_customer_case(
    db: Session,
    *,
    business_id: uuid.UUID,
    case: FpCustomerCase,
    decision: str,
    user_id: uuid.UUID,
    reply_override: str | None = None,
    comments: str = "",
) -> FpCustomerCase:
    dec = decision.upper()
    now = datetime.now(timezone.utc)
    if dec == "APPROVE":
        case.status = "RESOLVED"
        case.final_reply = reply_override or case.suggested_reply
        case.resolved_at = now
        db.add(
            FpCaseMessage(
                business_id=business_id,
                case_id=case.id,
                direction="OUTBOUND",
                sender="FlowPilot Support",
                body=case.final_reply,
                sent_at=now,
            )
        )
        db.add(
            FpOutboxEvent(
                business_id=business_id,
                event_type="EMAIL_SEND",
                entity_type="CUSTOMER_CASE",
                entity_id=case.id,
                payload={"to": case.customer_email, "subject": f"Re: {case.subject}", "body": case.final_reply},
            )
        )
    elif dec == "REJECT":
        case.status = "REJECTED"
        case.resolved_at = now
    elif dec == "ESCALATE":
        case.status = "ESCALATED"
        case.priority = "URGENT"
    elif dec == "REQUEST_INFO":
        case.status = "AWAITING_APPROVAL"

    approval = db.scalar(
        select(FpApproval).where(
            FpApproval.business_id == business_id,
            FpApproval.entity_type == "CUSTOMER_CASE",
            FpApproval.entity_id == case.id,
            FpApproval.status == "PENDING",
        )
    )
    if approval:
        approval.status = {"APPROVE": "APPROVED", "REJECT": "REJECTED", "ESCALATE": "ESCALATED"}.get(dec, "INFO_REQUESTED")
        approval.decided_by_id = user_id
        approval.decided_at = now
        approval.comments = comments

    audit(
        db,
        f"flowpilot.case.{dec.lower()}",
        user_id=user_id,
        business_id=business_id,
        resource_type="customer_case",
        resource_id=case.id,
        meta={"comments": comments},
    )
    db.flush()
    return case
