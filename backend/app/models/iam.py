"""Centralized Aqivo Identity & Access Management (IAM) models:
Sessions, Rotating Refresh Tokens, Devices, Auth Events, Granular RBAC, ABAC Policies, Invitations & MFA.
"""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Index, Integer, JSON, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin, fk


class IamSession(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_sessions"
    __table_args__ = (
        Index("ix_iam_sessions_user_status", "user_id", "status"),
        Index("ix_iam_sessions_biz_status", "business_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = fk("users.id")
    business_id: Mapped[uuid.UUID | None] = fk("businesses.id", nullable=True, ondelete="SET NULL")
    product_code: Mapped[str] = mapped_column(String(40), default="aqivo-platform")
    status: Mapped[str] = mapped_column(String(24), default="ACTIVE")  # ACTIVE | IDLE | EXPIRED | REVOKED | COMPROMISED
    ip_address: Mapped[str] = mapped_column(String(64), default="")
    location: Mapped[str] = mapped_column(String(120), default="Unknown")
    user_agent: Mapped[str] = mapped_column(String(400), default="")
    browser: Mapped[str] = mapped_column(String(64), default="Unknown")
    os: Mapped[str] = mapped_column(String(64), default="Unknown")
    device_type: Mapped[str] = mapped_column(String(32), default="Desktop")
    device_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    is_suspicious: Mapped[bool] = mapped_column(Boolean, default=False)
    mfa_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    last_activity_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    idle_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoke_reason: Mapped[str] = mapped_column(String(160), default="")


class IamRefreshToken(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_refresh_tokens"
    __table_args__ = (
        Index("ix_iam_rt_family", "family_id"),
        Index("ix_iam_rt_hash", "token_hash"),
    )

    session_id: Mapped[uuid.UUID] = fk("iam_sessions.id")
    user_id: Mapped[uuid.UUID] = fk("users.id")
    token_hash: Mapped[str] = mapped_column(String(128), unique=True)
    family_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), default=uuid.uuid4)
    rotated_from_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class IamDevice(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_devices"
    __table_args__ = (
        UniqueConstraint("user_id", "fingerprint", name="uq_iam_device_user_fp"),
    )

    user_id: Mapped[uuid.UUID] = fk("users.id")
    fingerprint: Mapped[str] = mapped_column(String(128))
    browser: Mapped[str] = mapped_column(String(64), default="Unknown")
    os: Mapped[str] = mapped_column(String(64), default="Unknown")
    device_type: Mapped[str] = mapped_column(String(32), default="Desktop")
    last_ip: Mapped[str] = mapped_column(String(64), default="")
    last_location: Mapped[str] = mapped_column(String(120), default="Unknown")
    trusted: Mapped[bool] = mapped_column(Boolean, default=True)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class IamAuthEvent(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_auth_events"
    __table_args__ = (
        Index("ix_iam_auth_events_user_time", "user_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    business_id: Mapped[uuid.UUID | None] = fk("businesses.id", nullable=True, ondelete="SET NULL")
    session_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    event_type: Mapped[str] = mapped_column(String(48))  # LOGIN_SUCCESS | LOGIN_FAILED | TOKEN_REFRESH | TOKEN_REUSE_DETECTED | SESSION_REVOKED | MFA_VERIFIED | LOGOUT
    ip_address: Mapped[str] = mapped_column(String(64), default="")
    location: Mapped[str] = mapped_column(String(120), default="Unknown")
    user_agent: Mapped[str] = mapped_column(String(400), default="")
    risk_level: Mapped[str] = mapped_column(String(16), default="LOW")  # LOW | MEDIUM | HIGH | CRITICAL
    details: Mapped[dict] = mapped_column(JSON, default=dict)


class IamPermission(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_permissions"

    code: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    category: Mapped[str] = mapped_column(String(40), default="general")
    description: Mapped[str] = mapped_column(String(255), default="")


class IamRole(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_roles"
    __table_args__ = (
        Index("ix_iam_roles_biz_scope", "business_id", "scope"),
    )

    business_id: Mapped[uuid.UUID | None] = fk("businesses.id", nullable=True, ondelete="CASCADE")
    workspace_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    product_code: Mapped[str] = mapped_column(String(40), default="all")
    name: Mapped[str] = mapped_column(String(80))
    scope: Mapped[str] = mapped_column(String(24), default="ORGANIZATION")  # PLATFORM | ORGANIZATION | WORKSPACE
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    parent_role_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    description: Mapped[str] = mapped_column(String(255), default="")


class IamRolePermission(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_role_permissions"
    __table_args__ = (
        UniqueConstraint("role_id", "permission_code", name="uq_iam_role_perm"),
    )

    role_id: Mapped[uuid.UUID] = fk("iam_roles.id")
    permission_code: Mapped[str] = mapped_column(String(80))


class IamUserRole(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_user_roles"
    __table_args__ = (
        Index("ix_iam_user_roles_user_biz", "user_id", "business_id"),
    )

    user_id: Mapped[uuid.UUID] = fk("users.id")
    role_id: Mapped[uuid.UUID] = fk("iam_roles.id")
    business_id: Mapped[uuid.UUID | None] = fk("businesses.id", nullable=True, ondelete="CASCADE")
    workspace_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    assigned_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class IamRoleAssignmentHistory(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_role_assignment_history"

    user_id: Mapped[uuid.UUID] = fk("users.id")
    role_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    role_name: Mapped[str] = mapped_column(String(80), default="")
    business_id: Mapped[uuid.UUID | None] = fk("businesses.id", nullable=True, ondelete="CASCADE")
    action: Mapped[str] = mapped_column(String(24))  # ASSIGNED | REMOVED
    actor_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    reason: Mapped[str] = mapped_column(String(255), default="")


class IamAccessPolicy(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_access_policies"

    business_id: Mapped[uuid.UUID | None] = fk("businesses.id", nullable=True, ondelete="CASCADE")
    name: Mapped[str] = mapped_column(String(120))
    effect: Mapped[str] = mapped_column(String(12), default="DENY")  # ALLOW | DENY
    action_pattern: Mapped[str] = mapped_column(String(80), default="*")
    resource_type: Mapped[str] = mapped_column(String(64), default="*")
    conditions: Mapped[dict] = mapped_column(JSON, default=dict)  # {require_mfa, allowed_ips, workspace_ids}
    priority: Mapped[int] = mapped_column(Integer, default=100)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class IamSecurityPolicy(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_security_policies"
    __table_args__ = (UniqueConstraint("business_id", name="uq_iam_sec_pol_biz"),)

    business_id: Mapped[uuid.UUID] = fk("businesses.id")
    max_concurrent_sessions: Mapped[int] = mapped_column(Integer, default=5)
    idle_timeout_minutes: Mapped[int] = mapped_column(Integer, default=60)
    absolute_timeout_minutes: Mapped[int] = mapped_column(Integer, default=1440)
    mfa_required: Mapped[bool] = mapped_column(Boolean, default=False)
    sso_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    sso_provider: Mapped[str] = mapped_column(String(40), default="oidc")
    password_min_length: Mapped[int] = mapped_column(Integer, default=10)
    require_special_char: Mapped[bool] = mapped_column(Boolean, default=True)
    ip_allowlist: Mapped[list] = mapped_column(JSON, default=list)


class IamMfaMethod(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_mfa_methods"

    user_id: Mapped[uuid.UUID] = fk("users.id")
    method_type: Mapped[str] = mapped_column(String(24), default="TOTP")  # TOTP | SMS | EMAIL
    label: Mapped[str] = mapped_column(String(80), default="Authenticator App")
    secret_encrypted: Mapped[str] = mapped_column(Text, default="")
    is_primary: Mapped[bool] = mapped_column(Boolean, default=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class IamInvitation(Base, IdMixin, TimestampMixin):
    __tablename__ = "iam_invitations"

    business_id: Mapped[uuid.UUID] = fk("businesses.id")
    workspace_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    role_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    role_name: Mapped[str] = mapped_column(String(80), default="Member")
    token_hash: Mapped[str] = mapped_column(String(128))
    status: Mapped[str] = mapped_column(String(24), default="PENDING")  # PENDING | ACCEPTED | EXPIRED | REVOKED
    invited_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
