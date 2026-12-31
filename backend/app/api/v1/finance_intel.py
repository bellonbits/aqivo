"""Phase 4: Financial Intelligence, Double-Entry Ledger, Statements, AR/AP, Budgets, and Period Closing API."""
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.finance_intel import (
    FinancialBudget,
    FiscalPeriod,
    JournalEntry,
    JournalLine,
    LedgerAccount,
    ReceivablePayable,
)
from app.services.audit import audit
from app.services.financial_engine import (
    AccountingError,
    compute_budget_vs_actual,
    compute_financial_statements,
    ensure_default_chart_of_accounts,
    ensure_fiscal_period,
    post_journal_entry,
)

router = APIRouter(prefix="/finance", tags=["Financial Intelligence"])


class AccountIn(BaseModel):
    code: str = Field(min_length=2, max_length=24)
    name: str = Field(min_length=2, max_length=120)
    account_type: str = Field(pattern="^(ASSET|LIABILITY|EQUITY|REVENUE|EXPENSE)$")
    normal_balance: str = Field(pattern="^(DEBIT|CREDIT)$")
    currency: str = Field(default="KES", max_length=8)
    parent_code: str | None = Field(default=None, max_length=24)


class JournalLineIn(BaseModel):
    account_id: uuid.UUID
    debit: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    credit: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    memo: str = Field(default="", max_length=200)


class JournalEntryIn(BaseModel):
    entry_date: date
    description: str = Field(min_length=2, max_length=255)
    reference: str | None = Field(default=None, max_length=80)
    branch_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    currency: str = Field(default="KES", max_length=8)
    lines: list[JournalLineIn] = Field(min_length=2)


class ArApIn(BaseModel):
    kind: str = Field(pattern="^(RECEIVABLE|PAYABLE)$")
    counterparty: str = Field(min_length=2, max_length=140)
    invoice_number: str = Field(min_length=1, max_length=64)
    issue_date: date
    due_date: date
    amount: Decimal = Field(gt=Decimal("0"))
    currency: str = Field(default="KES", max_length=8)
    branch_id: uuid.UUID | None = None


class ArApPaymentIn(BaseModel):
    payment_amount: Decimal = Field(gt=Decimal("0"))


class BudgetIn(BaseModel):
    period_key: str = Field(pattern=r"^\d{4}-\d{2}$")
    category: str = Field(min_length=2, max_length=80)
    account_type: str = Field(default="EXPENSE", pattern="^(REVENUE|EXPENSE)$")
    branch_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    planned_amount: Decimal = Field(gt=Decimal("0"))
    currency: str = Field(default="KES", max_length=8)


@router.get("/accounts")
def list_accounts(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = ensure_default_chart_of_accounts(db, ctx.business_id)
    db.commit()
    return {
        "items": [
            {
                "id": str(a.id),
                "code": a.code,
                "name": a.name,
                "account_type": a.account_type,
                "normal_balance": a.normal_balance,
                "currency": a.currency,
                "parent_code": a.parent_code,
                "is_active": a.is_active,
            }
            for a in sorted(rows, key=lambda x: x.code)
        ]
    }


@router.post("/accounts", status_code=status.HTTP_201_CREATED)
def create_account(
    body: AccountIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    code = body.code.strip().upper()
    dup = db.scalar(
        select(LedgerAccount).where(
            LedgerAccount.business_id == ctx.business_id,
            LedgerAccount.code == code,
            LedgerAccount.deleted_at.is_(None),
        )
    )
    if dup:
        raise HTTPException(status.HTTP_409_CONFLICT, "Account code already exists")
    acc = LedgerAccount(
        business_id=ctx.business_id,
        code=code,
        name=body.name.strip(),
        account_type=body.account_type,
        normal_balance=body.normal_balance,
        currency=body.currency.upper(),
        parent_code=body.parent_code,
    )
    db.add(acc)
    db.flush()
    audit(db, "finance.account.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="ledger_account", resource_id=acc.id)
    db.commit()
    return {
        "id": str(acc.id),
        "code": acc.code,
        "name": acc.name,
        "account_type": acc.account_type,
        "normal_balance": acc.normal_balance,
        "currency": acc.currency,
    }


@router.get("/journal-entries")
def list_journal_entries(
    limit: int = Query(default=50, ge=1, le=200),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    entries = list(
        db.scalars(
            select(JournalEntry)
            .where(JournalEntry.business_id == ctx.business_id)
            .order_by(desc(JournalEntry.entry_date), desc(JournalEntry.created_at))
            .limit(limit)
        ).all()
    )
    entry_ids = [e.id for e in entries]
    lines_by_entry: dict[uuid.UUID, list[dict[str, Any]]] = {eid: [] for eid in entry_ids}
    if entry_ids:
        lines = db.scalars(
            select(JournalLine).where(
                JournalLine.business_id == ctx.business_id,
                JournalLine.journal_entry_id.in_(entry_ids),
            )
        ).all()
        for ln in lines:
            lines_by_entry[ln.journal_entry_id].append(
                {
                    "id": str(ln.id),
                    "account_id": str(ln.account_id),
                    "debit": float(ln.debit),
                    "credit": float(ln.credit),
                    "memo": ln.memo,
                }
            )
    return {
        "items": [
            {
                "id": str(e.id),
                "entry_number": e.entry_number,
                "entry_date": e.entry_date.isoformat(),
                "period_key": e.period_key,
                "description": e.description,
                "reference": e.reference,
                "status": e.status,
                "lines": lines_by_entry[e.id],
            }
            for e in entries
        ]
    }


@router.post("/journal-entries", status_code=status.HTTP_201_CREATED)
def create_journal_entry(
    body: JournalEntryIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    try:
        entry = post_journal_entry(
            db,
            business_id=ctx.business_id,
            user_id=ctx.user.id,
            entry_date=body.entry_date,
            description=body.description,
            lines=[ln.model_dump() for ln in body.lines],
            reference=body.reference,
            branch_id=body.branch_id,
            department_id=body.department_id,
            currency=body.currency.upper(),
        )
    except AccountingError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    audit(db, "finance.journal.post", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="journal_entry", resource_id=entry.id, meta={"entry_number": entry.entry_number})
    db.commit()
    return {
        "id": str(entry.id),
        "entry_number": entry.entry_number,
        "entry_date": entry.entry_date.isoformat(),
        "period_key": entry.period_key,
        "description": entry.description,
        "status": entry.status,
    }


@router.post("/journal-entries/{entry_id}/void")
def void_journal_entry(
    entry_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    entry = db.scalar(
        select(JournalEntry).where(
            JournalEntry.id == entry_id,
            JournalEntry.business_id == ctx.business_id,
        )
    )
    if not entry:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Journal entry not found")
    period = ensure_fiscal_period(db, ctx.business_id, entry.entry_date)
    if period.status == "CLOSED":
        raise HTTPException(status.HTTP_409_CONFLICT, "Cannot void an entry in a CLOSED fiscal period")
    entry.status = "VOID"
    audit(db, "finance.journal.void", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="journal_entry", resource_id=entry.id)
    db.commit()
    return {"id": str(entry.id), "status": entry.status}


@router.get("/statements")
def get_all_statements(
    start_date: date | None = None,
    end_date: date | None = None,
    branch_id: uuid.UUID | None = None,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    data = compute_financial_statements(
        db,
        ctx.business_id,
        start_date=start_date,
        end_date=end_date,
        branch_id=branch_id,
    )
    db.commit()
    return data


@router.get("/ar-ap")
def list_ar_ap(
    kind: str | None = Query(default=None, pattern="^(RECEIVABLE|PAYABLE)$"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    q = select(ReceivablePayable).where(
        ReceivablePayable.business_id == ctx.business_id,
        ReceivablePayable.deleted_at.is_(None),
    )
    if kind:
        q = q.where(ReceivablePayable.kind == kind)
    rows = db.scalars(q.order_by(ReceivablePayable.due_date)).all()
    today = date.today()
    items = []
    for r in rows:
        remaining = max(Decimal("0"), r.amount - r.paid_amount)
        effective_status = r.status
        if remaining > 0 and r.due_date < today:
            effective_status = "OVERDUE"
        items.append(
            {
                "id": str(r.id),
                "kind": r.kind,
                "counterparty": r.counterparty,
                "invoice_number": r.invoice_number,
                "issue_date": r.issue_date.isoformat(),
                "due_date": r.due_date.isoformat(),
                "amount": float(r.amount),
                "paid_amount": float(r.paid_amount),
                "remaining_amount": float(remaining),
                "currency": r.currency,
                "status": effective_status,
            }
        )
    return {"items": items}


@router.post("/ar-ap", status_code=status.HTTP_201_CREATED)
def create_ar_ap(
    body: ArApIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    row = ReceivablePayable(
        business_id=ctx.business_id,
        kind=body.kind,
        counterparty=body.counterparty.strip(),
        invoice_number=body.invoice_number.strip(),
        issue_date=body.issue_date,
        due_date=body.due_date,
        amount=body.amount,
        paid_amount=Decimal("0"),
        currency=body.currency.upper(),
        status="OPEN",
        branch_id=body.branch_id,
    )
    db.add(row)
    db.flush()
    audit(db, "finance.ar_ap.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="receivable_payable", resource_id=row.id)
    db.commit()
    return {
        "id": str(row.id),
        "kind": row.kind,
        "counterparty": row.counterparty,
        "invoice_number": row.invoice_number,
        "amount": float(row.amount),
        "paid_amount": 0.0,
        "status": row.status,
    }


@router.patch("/ar-ap/{item_id}")
def record_ar_ap_payment(
    item_id: uuid.UUID,
    body: ArApPaymentIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    row = db.scalar(
        select(ReceivablePayable).where(
            ReceivablePayable.id == item_id,
            ReceivablePayable.business_id == ctx.business_id,
            ReceivablePayable.deleted_at.is_(None),
        )
    )
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Record not found")
    row.paid_amount = min(row.amount, row.paid_amount + body.payment_amount)
    row.status = "PAID" if row.paid_amount >= row.amount else "PARTIAL"
    audit(db, "finance.ar_ap.payment", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="receivable_payable", resource_id=row.id, meta={"paid_amount": str(row.paid_amount)})
    db.commit()
    return {
        "id": str(row.id),
        "paid_amount": float(row.paid_amount),
        "remaining_amount": float(max(Decimal("0"), row.amount - row.paid_amount)),
        "status": row.status,
    }


@router.get("/budgets")
def list_budgets(
    period_key: str | None = None,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return {"items": compute_budget_vs_actual(db, ctx.business_id, period_key=period_key)}


@router.post("/budgets", status_code=status.HTTP_201_CREATED)
def create_budget(
    body: BudgetIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    b = FinancialBudget(
        business_id=ctx.business_id,
        period_key=body.period_key,
        category=body.category.strip(),
        account_type=body.account_type,
        branch_id=body.branch_id,
        department_id=body.department_id,
        planned_amount=body.planned_amount,
        currency=body.currency.upper(),
    )
    db.add(b)
    db.flush()
    audit(db, "finance.budget.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="financial_budget", resource_id=b.id)
    db.commit()
    return {
        "id": str(b.id),
        "period_key": b.period_key,
        "category": b.category,
        "planned_amount": float(b.planned_amount),
    }


@router.get("/periods")
def list_periods(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(FiscalPeriod)
        .where(FiscalPeriod.business_id == ctx.business_id)
        .order_by(desc(FiscalPeriod.period_key))
    ).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "period_key": p.period_key,
                "start_date": p.start_date.isoformat(),
                "end_date": p.end_date.isoformat(),
                "status": p.status,
                "closed_at": p.closed_at.isoformat() if p.closed_at else None,
            }
            for p in rows
        ]
    }


@router.post("/periods/{period_key}/close")
def close_fiscal_period(
    period_key: str,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    try:
        y, m = map(int, period_key.split("-"))
        anchor = date(y, m, 1)
    except Exception as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "period_key must be YYYY-MM") from exc

    period = ensure_fiscal_period(db, ctx.business_id, anchor)
    if period.status == "CLOSED":
        return {"period_key": period.period_key, "status": "CLOSED"}
    period.status = "CLOSED"
    period.closed_by_id = ctx.user.id
    period.closed_at = datetime.now(timezone.utc)
    audit(db, "finance.period.close", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fiscal_period", resource_id=period.id, meta={"period_key": period_key})
    db.commit()
    return {"period_key": period.period_key, "status": period.status, "closed_at": period.closed_at.isoformat()}


@router.get("/reconciliation")
def get_financial_reconciliation(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    from app.models.ingestion import IngestedRecord

    # 1. Double-entry trial balance check on POSTED journal entries
    lines = db.execute(
        select(JournalLine, LedgerAccount)
        .join(JournalEntry, JournalLine.journal_entry_id == JournalEntry.id)
        .join(LedgerAccount, JournalLine.account_id == LedgerAccount.id)
        .where(
            JournalEntry.business_id == ctx.business_id,
            JournalEntry.status == "POSTED",
        )
    ).all()

    total_debits = Decimal("0")
    total_credits = Decimal("0")
    ledger_revenue = Decimal("0")
    ledger_expenses = Decimal("0")

    for line, acct in lines:
        d = Decimal(str(line.debit or 0))
        c = Decimal(str(line.credit or 0))
        total_debits += d
        total_credits += c
        if acct.account_type == "REVENUE":
            ledger_revenue += c - d
        elif acct.account_type == "EXPENSE":
            ledger_expenses += d - c

    imbalance = total_debits - total_credits

    # 2. Source-record reconciliation (IngestedRecord VALID rows)
    ingested = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.business_id == ctx.business_id,
                IngestedRecord.validation_status == "VALID",
            )
        ).all()
    )
    ingested_revenue = sum(
        (Decimal(str(r.amount or 0)) for r in ingested if r.record_type in ("REVENUE", "SALE", "ORDER")),
        Decimal("0"),
    )
    ingested_expenses = sum(
        (Decimal(str(r.amount or 0)) for r in ingested if r.record_type == "EXPENSE"),
        Decimal("0"),
    )

    rev_diff = ledger_revenue - ingested_revenue
    exp_diff = ledger_expenses - ingested_expenses

    # 3. Budget vs Actual variance analysis
    budget_variance = compute_budget_vs_actual(db, ctx.business_id)

    return {
        "trial_balance": {
            "total_debits": float(round(total_debits, 2)),
            "total_credits": float(round(total_credits, 2)),
            "imbalance": float(round(imbalance, 2)),
            "balanced": imbalance == Decimal("0"),
            "posted_lines_count": len(lines),
        },
        "source_reconciliation": {
            "ledger_revenue": float(round(ledger_revenue, 2)),
            "ingested_revenue": float(round(ingested_revenue, 2)),
            "revenue_variance": float(round(rev_diff, 2)),
            "ledger_expenses": float(round(ledger_expenses, 2)),
            "ingested_expenses": float(round(ingested_expenses, 2)),
            "expense_variance": float(round(exp_diff, 2)),
            "reconciled": rev_diff == Decimal("0") and exp_diff == Decimal("0"),
        },
        "budget_variance": budget_variance,
    }
