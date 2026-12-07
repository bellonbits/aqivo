"""Phase 4 Financial Intelligence Engine: double-entry validation, statements, ratios, and budget vs actual."""
from __future__ import annotations

import uuid
from calendar import monthrange
from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.finance_intel import (
    FinancialBudget,
    FiscalPeriod,
    JournalEntry,
    JournalLine,
    LedgerAccount,
    ReceivablePayable,
)
from app.models.ingestion import IngestedRecord

DEFAULT_ACCOUNTS: list[tuple[str, str, str, str]] = [
    ("1000", "Cash & Bank", "ASSET", "DEBIT"),
    ("1200", "Accounts Receivable", "ASSET", "DEBIT"),
    ("1500", "Inventory & Equipment", "ASSET", "DEBIT"),
    ("2000", "Accounts Payable", "LIABILITY", "CREDIT"),
    ("2200", "Accrued Taxes & Liabilities", "LIABILITY", "CREDIT"),
    ("3000", "Owner Equity & Retained Earnings", "EQUITY", "CREDIT"),
    ("4000", "Operating Revenue", "REVENUE", "CREDIT"),
    ("5000", "Cost of Goods Sold", "EXPENSE", "DEBIT"),
    ("6000", "Operating Expenses", "EXPENSE", "DEBIT"),
]


class AccountingError(ValueError):
    """Raised when an accounting invariant or period lock is violated."""


def ensure_default_chart_of_accounts(db: Session, business_id: uuid.UUID, currency: str = "KES") -> list[LedgerAccount]:
    existing = list(
        db.scalars(
            select(LedgerAccount).where(
                LedgerAccount.business_id == business_id,
                LedgerAccount.deleted_at.is_(None),
            )
        ).all()
    )
    if existing:
        return existing
    created: list[LedgerAccount] = []
    for code, name, acc_type, normal_bal in DEFAULT_ACCOUNTS:
        acc = LedgerAccount(
            business_id=business_id,
            code=code,
            name=name,
            account_type=acc_type,
            normal_balance=normal_bal,
            currency=currency,
        )
        db.add(acc)
        created.append(acc)
    db.flush()
    return created


def ensure_fiscal_period(db: Session, business_id: uuid.UUID, entry_date: date) -> FiscalPeriod:
    period_key = entry_date.strftime("%Y-%m")
    period = db.scalar(
        select(FiscalPeriod).where(
            FiscalPeriod.business_id == business_id,
            FiscalPeriod.period_key == period_key,
        )
    )
    if period is None:
        last_day = monthrange(entry_date.year, entry_date.month)[1]
        period = FiscalPeriod(
            business_id=business_id,
            period_key=period_key,
            start_date=date(entry_date.year, entry_date.month, 1),
            end_date=date(entry_date.year, entry_date.month, last_day),
            status="OPEN",
        )
        db.add(period)
        db.flush()
    return period


def post_journal_entry(
    db: Session,
    *,
    business_id: uuid.UUID,
    user_id: uuid.UUID | None,
    entry_date: date,
    description: str,
    lines: list[dict[str, Any]],
    reference: str | None = None,
    branch_id: uuid.UUID | None = None,
    department_id: uuid.UUID | None = None,
    currency: str = "KES",
) -> JournalEntry:
    if len(lines) < 2:
        raise AccountingError("Double-entry journal requires at least 2 lines")

    period = ensure_fiscal_period(db, business_id, entry_date)
    if period.status == "CLOSED":
        raise AccountingError(f"Fiscal period {period.period_key} is CLOSED and cannot accept new entries")

    total_debit = Decimal("0")
    total_credit = Decimal("0")
    normalized_lines: list[dict[str, Any]] = []

    for line in lines:
        acc_id = uuid.UUID(str(line["account_id"]))
        acc = db.scalar(
            select(LedgerAccount).where(
                LedgerAccount.id == acc_id,
                LedgerAccount.business_id == business_id,
                LedgerAccount.deleted_at.is_(None),
            )
        )
        if not acc:
            raise AccountingError(f"Ledger account {acc_id} not found")
        debit = Decimal(str(line.get("debit") or "0"))
        credit = Decimal(str(line.get("credit") or "0"))
        if debit < 0 or credit < 0:
            raise AccountingError("Debit and credit amounts must be non-negative")
        if (debit > 0 and credit > 0) or (debit == 0 and credit == 0):
            raise AccountingError("Each line must have either a positive debit or a positive credit")
        total_debit += debit
        total_credit += credit
        normalized_lines.append(
            {
                "account_id": acc.id,
                "debit": debit,
                "credit": credit,
                "memo": str(line.get("memo") or "")[:200],
            }
        )

    if total_debit <= 0 or total_debit != total_credit:
        raise AccountingError(f"Unbalanced journal entry: debits ({total_debit}) must equal credits ({total_credit})")

    seq = len(
        db.scalars(select(JournalEntry.id).where(JournalEntry.business_id == business_id)).all()
    ) + 1
    entry = JournalEntry(
        business_id=business_id,
        entry_number=f"JE-{entry_date.strftime('%Y%m')}-{seq:04d}",
        entry_date=entry_date,
        period_key=period.period_key,
        description=description[:255],
        reference=reference[:80] if reference else None,
        branch_id=branch_id,
        department_id=department_id,
        status="POSTED",
        created_by_id=user_id,
    )
    db.add(entry)
    db.flush()

    for nl in normalized_lines:
        db.add(
            JournalLine(
                business_id=business_id,
                journal_entry_id=entry.id,
                account_id=nl["account_id"],
                debit=nl["debit"],
                credit=nl["credit"],
                currency=currency,
                memo=nl["memo"],
            )
        )
    db.flush()
    return entry


def compute_financial_statements(
    db: Session,
    business_id: uuid.UUID,
    *,
    start_date: date | None = None,
    end_date: date | None = None,
    branch_id: uuid.UUID | None = None,
) -> dict[str, Any]:
    accounts = ensure_default_chart_of_accounts(db, business_id)
    acc_by_id = {a.id: a for a in accounts}

    # 1. Ledger lines from POSTED entries
    je_q = select(JournalEntry).where(
        JournalEntry.business_id == business_id,
        JournalEntry.status == "POSTED",
    )
    if branch_id:
        je_q = je_q.where(JournalEntry.branch_id == branch_id)
    if start_date:
        je_q = je_q.where(JournalEntry.entry_date >= start_date)
    if end_date:
        je_q = je_q.where(JournalEntry.entry_date <= end_date)
    entries = list(db.scalars(je_q).all())
    entry_ids = [e.id for e in entries]

    account_balances: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0"))
    if entry_ids:
        lines = db.scalars(
            select(JournalLine).where(
                JournalLine.business_id == business_id,
                JournalLine.journal_entry_id.in_(entry_ids),
            )
        ).all()
        for ln in lines:
            acc = acc_by_id.get(ln.account_id)
            if not acc:
                continue
            if acc.normal_balance == "DEBIT":
                account_balances[acc.id] += ln.debit - ln.credit
            else:
                account_balances[acc.id] += ln.credit - ln.debit

    # 2. Supplement P&L and Cash with validated IngestedRecords
    rec_q = select(IngestedRecord).where(
        IngestedRecord.business_id == business_id,
        IngestedRecord.validation_status == "VALID",
    )
    if branch_id:
        rec_q = rec_q.where(IngestedRecord.branch_id == branch_id)
    if start_date:
        rec_q = rec_q.where(IngestedRecord.occurred_at >= datetime.combine(start_date, datetime.min.time(), tzinfo=timezone.utc))
    if end_date:
        rec_q = rec_q.where(IngestedRecord.occurred_at <= datetime.combine(end_date, datetime.max.time(), tzinfo=timezone.utc))
    records = list(db.scalars(rec_q).all())

    ingested_revenue = Decimal("0")
    ingested_expense = Decimal("0")
    revenue_by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    expense_by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))

    for r in records:
        if r.record_type in ("REVENUE", "INVOICE", "TRANSACTION"):
            ingested_revenue += r.amount
            revenue_by_category[r.category or "General"] += r.amount
        elif r.record_type == "EXPENSE":
            ingested_expense += r.amount
            expense_by_category[r.category or "General"] += r.amount

    # 3. Aggregate P&L
    ledger_revenue = sum((account_balances[a.id] for a in accounts if a.account_type == "REVENUE"), Decimal("0"))
    ledger_cogs = sum((account_balances[a.id] for a in accounts if a.account_type == "EXPENSE" and a.code.startswith("5")), Decimal("0"))
    ledger_opex = sum((account_balances[a.id] for a in accounts if a.account_type == "EXPENSE" and not a.code.startswith("5")), Decimal("0"))

    total_revenue = ledger_revenue + ingested_revenue
    total_cogs = ledger_cogs
    gross_profit = total_revenue - total_cogs
    operating_expenses = ledger_opex + ingested_expense
    net_profit = gross_profit - operating_expenses

    # 4. Aggregate Balance Sheet
    assets_items = [
        {"code": a.code, "name": a.name, "balance": float(account_balances[a.id])}
        for a in accounts
        if a.account_type == "ASSET"
    ]
    liabilities_items = [
        {"code": a.code, "name": a.name, "balance": float(account_balances[a.id])}
        for a in accounts
        if a.account_type == "LIABILITY"
    ]
    equity_items = [
        {"code": a.code, "name": a.name, "balance": float(account_balances[a.id])}
        for a in accounts
        if a.account_type == "EQUITY"
    ]

    # Include AR/AP open balances
    ar_ap_rows = list(
        db.scalars(
            select(ReceivablePayable).where(
                ReceivablePayable.business_id == business_id,
                ReceivablePayable.deleted_at.is_(None),
            )
        ).all()
    )
    open_ar = sum((max(Decimal("0"), row.amount - row.paid_amount) for row in ar_ap_rows if row.kind == "RECEIVABLE"), Decimal("0"))
    open_ap = sum((max(Decimal("0"), row.amount - row.paid_amount) for row in ar_ap_rows if row.kind == "PAYABLE"), Decimal("0"))

    total_assets = sum((Decimal(str(x["balance"])) for x in assets_items), Decimal("0")) + open_ar
    total_liabilities = sum((Decimal(str(x["balance"])) for x in liabilities_items), Decimal("0")) + open_ap
    total_equity = sum((Decimal(str(x["balance"])) for x in equity_items), Decimal("0")) + net_profit

    cash_balance = sum((account_balances[a.id] for a in accounts if a.code == "1000"), Decimal("0")) + (ingested_revenue - ingested_expense)

    # 5. Ratios
    rev_f = float(total_revenue)
    gross_margin_pct = round((float(gross_profit) / rev_f) * 100, 2) if rev_f > 0 else 0.0
    net_margin_pct = round((float(net_profit) / rev_f) * 100, 2) if rev_f > 0 else 0.0
    liab_f = float(total_liabilities)
    eq_f = float(total_equity)
    current_ratio = round(float(total_assets) / liab_f, 2) if liab_f > 0 else float(total_assets > 0)
    debt_to_equity = round(liab_f / eq_f, 2) if eq_f > 0 else 0.0

    return {
        "profit_and_loss": {
            "total_revenue": float(total_revenue),
            "cost_of_goods_sold": float(total_cogs),
            "gross_profit": float(gross_profit),
            "operating_expenses": float(operating_expenses),
            "net_profit": float(net_profit),
            "revenue_breakdown": [{"category": k, "amount": float(v)} for k, v in sorted(revenue_by_category.items(), key=lambda x: -x[1])],
            "expense_breakdown": [{"category": k, "amount": float(v)} for k, v in sorted(expense_by_category.items(), key=lambda x: -x[1])],
        },
        "balance_sheet": {
            "assets": assets_items,
            "open_receivables": float(open_ar),
            "total_assets": float(total_assets),
            "liabilities": liabilities_items,
            "open_payables": float(open_ap),
            "total_liabilities": float(total_liabilities),
            "equity": equity_items,
            "retained_earnings_current": float(net_profit),
            "total_equity": float(total_equity),
        },
        "cash_flow": {
            "operating_inflow": float(total_revenue),
            "operating_outflow": float(total_cogs + operating_expenses),
            "net_operating_cash_flow": float(net_profit),
            "ending_cash_balance": float(cash_balance),
        },
        "ratios": {
            "gross_margin_pct": gross_margin_pct,
            "net_margin_pct": net_margin_pct,
            "current_ratio": current_ratio,
            "debt_to_equity": debt_to_equity,
            "open_receivables": float(open_ar),
            "open_payables": float(open_ap),
        },
    }


def compute_budget_vs_actual(db: Session, business_id: uuid.UUID, period_key: str | None = None) -> list[dict[str, Any]]:
    q = select(FinancialBudget).where(FinancialBudget.business_id == business_id)
    if period_key:
        q = q.where(FinancialBudget.period_key == period_key)
    budgets = list(db.scalars(q).all())
    if not budgets:
        return []

    records = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.business_id == business_id,
                IngestedRecord.validation_status == "VALID",
            )
        ).all()
    )
    actual_map: dict[tuple[str, str], Decimal] = defaultdict(lambda: Decimal("0"))
    for r in records:
        pk = r.occurred_at.strftime("%Y-%m")
        actual_map[(pk, (r.category or "General").lower())] += r.amount

    out: list[dict[str, Any]] = []
    for b in budgets:
        actual = actual_map[(b.period_key, b.category.lower())]
        planned = b.planned_amount
        variance = actual - planned
        util_pct = round((float(actual) / float(planned)) * 100, 1) if planned > 0 else 0.0
        out.append(
            {
                "id": str(b.id),
                "period_key": b.period_key,
                "category": b.category,
                "account_type": b.account_type,
                "planned_amount": float(planned),
                "actual_amount": float(actual),
                "variance": float(variance),
                "utilization_pct": util_pct,
                "currency": b.currency,
            }
        )
    return out
