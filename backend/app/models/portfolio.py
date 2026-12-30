"""Product-Independent Auth Identities, Sessions & Cross-Product Integration Contracts."""
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin, fk


class ProductIdentityAccount(Base, IdMixin, TimestampMixin):
    """Independent identity & organization record scoped strictly to one Aqivo product."""

    __tablename__ = "product_identity_accounts"
    __table_args__ = (
        UniqueConstraint("product_code", "email", name="uq_product_identity_email"),
        Index("ix_product_identity_product", "product_code"),
    )

    product_code: Mapped[str] = mapped_column(String(40))  # aqivo-store | unitflow | aqivo-analytics | flowpilot-ai | aqivo-voice
    email: Mapped[str] = mapped_column(String(255))
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(140), default="")
    organization_name: Mapped[str] = mapped_column(String(140), default="")
    role: Mapped[str] = mapped_column(String(32), default="OWNER")
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    verification_token: Mapped[str | None] = mapped_column(String(120))
    reset_token: Mapped[str | None] = mapped_column(String(120))
    reset_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    token_version: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class ProductSession(Base, IdMixin, TimestampMixin):
    """Product-isolated session record."""

    __tablename__ = "product_sessions"

    product_code: Mapped[str] = mapped_column(String(40))
    account_id: Mapped[uuid.UUID] = fk("product_identity_accounts.id")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class CrossProductIntegration(Base, IdMixin, TimestampMixin):
    """Explicit, fault-isolated cross-product webhook / event contract."""

    __tablename__ = "cross_product_integrations"
    __table_args__ = (
        Index("ix_cross_prod_source_target", "source_product", "target_product"),
    )

    source_product: Mapped[str] = mapped_column(String(40))
    target_product: Mapped[str] = mapped_column(String(40))
    event_type: Mapped[str] = mapped_column(String(80))
    webhook_url: Mapped[str] = mapped_column(String(500), default="")
    secret_encrypted: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    failure_count: Mapped[int] = mapped_column(Integer, default=0)
    circuit_state: Mapped[str] = mapped_column(String(16), default="CLOSED")  # CLOSED | OPEN | HALF_OPEN
