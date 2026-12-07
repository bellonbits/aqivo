import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Index, JSON, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimestampMixin, fk


class Branch(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "branches"
    __table_args__ = (
        UniqueConstraint("business_id", "code", name="uq_branch_business_code"),
        Index("ix_branches_business_active", "business_id", "is_active"),
    )

    name: Mapped[str] = mapped_column(String(120))
    code: Mapped[str] = mapped_column(String(32))
    country: Mapped[str] = mapped_column(String(8), default="KE")
    city: Mapped[str] = mapped_column(String(80), default="")
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    is_headquarters: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Department(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "departments"
    __table_args__ = (
        UniqueConstraint("business_id", "code", name="uq_department_business_code"),
    )

    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    name: Mapped[str] = mapped_column(String(120))
    code: Mapped[str] = mapped_column(String(32))
    cost_center: Mapped[str] = mapped_column(String(40), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class OrganizationInvitation(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "organization_invitations"
    __table_args__ = (
        Index("ix_org_invites_business_status", "business_id", "status"),
    )

    email: Mapped[str] = mapped_column(String(255), index=True)
    role: Mapped[str] = mapped_column(String(32), default="BUSINESS_MANAGER")
    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    department_id: Mapped[uuid.UUID | None] = fk("departments.id", nullable=True, ondelete="SET NULL")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")  # PENDING | ACCEPTED | REVOKED | EXPIRED
    invited_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CurrencyRate(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "currency_rates"
    __table_args__ = (
        Index("ix_currency_rates_pair", "business_id", "base_currency", "quote_currency"),
    )

    base_currency: Mapped[str] = mapped_column(String(8))
    quote_currency: Mapped[str] = mapped_column(String(8))
    rate: Mapped[Decimal] = mapped_column(Numeric(18, 8))
    effective_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    source: Mapped[str] = mapped_column(String(40), default="manual")


class MemberScope(Base, IdMixin, TimestampMixin, TenantMixin):
    """Fine-grained branch, department, and Aqivo Analytics module access restrictions per member."""

    __tablename__ = "member_scopes"
    __table_args__ = (
        UniqueConstraint("business_id", "member_id", name="uq_member_scope_member"),
    )

    member_id: Mapped[uuid.UUID] = fk("business_members.id")
    branch_id: Mapped[uuid.UUID | None] = fk("branches.id", nullable=True, ondelete="SET NULL")
    department_id: Mapped[uuid.UUID | None] = fk("departments.id", nullable=True, ondelete="SET NULL")
    allowed_modules: Mapped[list] = mapped_column(JSON, default=list)
