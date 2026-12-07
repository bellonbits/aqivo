"""Phase 4: Double-entry accounting, financial statements, AR/AP, budgets, and period closing models."""
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, Index, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimestampMixin, fk


class LedgerAccount(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "ledger_accounts"
    __table_args__ = (
        UniqueConstraint("business_id", "code", name="uq_ledger_accounts_business_code"),
        Index("ix_ledger_accounts_business_type", "business_id", "account_type"),
    )

    code: Mapped[str] = mapped_column(String(24))
    name: Mapped[str] = mapped_column(String(120))
    account_type: Mapped[str] = mapped_column(String(24))  # ASSET | LIABILITY | EQUITY | REVENUE | EXPENSE
    normal_balance: Mapped[str] = mapped_column(String(10))  # DEBIT | CREDIT
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    parent_code: Mapped[str | None] = mapped_column(String(24), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class FiscalPeriod(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fiscal_periods"
    __table_args__ = (
        UniqueConstraint("business_id", "period_key", name="uq_fiscal_periods_business_key"),
    )

    period_key: Mapped[str] = mapped_column(String(16))  # e.g. 2026-10
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default="OPEN")  # OPEN | CLOSED
    closed_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class JournalEntry(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "journal_entries"
    __table_args__ = (
        Index("ix_journal_entries_business_date", "business_id", "entry_date"),
        Index("ix_journal_entries_business_period", "business_id", "period_key"),
    )

    entry_number: Mapped[str] = mapped_column(String(40))
    entry_date: Mapped[date] = mapped_column(Date)
    period_key: Mapped[str] = mapped_column(String(16))
    description: Mapped[str] = mapped_column(String(255))
    reference: Mapped[str | None] = mapped_column(String(80), nullable=True)
    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    department_id: Mapped[uuid.UUID | None] = fk("departments.id", nullable=True, ondelete="SET NULL")
    status: Mapped[str] = mapped_column(String(16), default="POSTED")  # POSTED | VOID
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class JournalLine(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "journal_lines"
    __table_args__ = (
        Index("ix_journal_lines_entry", "journal_entry_id"),
        Index("ix_journal_lines_account", "business_id", "account_id"),
    )

    journal_entry_id: Mapped[uuid.UUID] = fk("journal_entries.id", ondelete="CASCADE")
    account_id: Mapped[uuid.UUID] = fk("ledger_accounts.id", ondelete="RESTRICT")
    debit: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    credit: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    memo: Mapped[str] = mapped_column(String(200), default="")


class FinancialBudget(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "financial_budgets"
    __table_args__ = (
        Index("ix_financial_budgets_business_period", "business_id", "period_key"),
    )

    period_key: Mapped[str] = mapped_column(String(16))
    category: Mapped[str] = mapped_column(String(80))
    account_type: Mapped[str] = mapped_column(String(24), default="EXPENSE")  # REVENUE | EXPENSE
    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    department_id: Mapped[uuid.UUID | None] = fk("departments.id", nullable=True, ondelete="SET NULL")
    planned_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    currency: Mapped[str] = mapped_column(String(8), default="KES")


class ReceivablePayable(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "receivables_payables"
    __table_args__ = (
        Index("ix_ar_ap_business_kind_status", "business_id", "kind", "status"),
    )

    kind: Mapped[str] = mapped_column(String(16))  # RECEIVABLE | PAYABLE
    counterparty: Mapped[str] = mapped_column(String(140))
    invoice_number: Mapped[str] = mapped_column(String(64))
    issue_date: Mapped[date] = mapped_column(Date)
    due_date: Mapped[date] = mapped_column(Date)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    status: Mapped[str] = mapped_column(String(16), default="OPEN")  # OPEN | PARTIAL | PAID | OVERDUE
    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
