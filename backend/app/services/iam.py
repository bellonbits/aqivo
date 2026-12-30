"""Centralized Aqivo IAM Service:
1. Session lifecycle (ACTIVE -> IDLE -> EXPIRED / REVOKED / COMPROMISED)
2. Rotating refresh tokens + reuse detection
3. Device & IP tracking + suspicious activity detection
4. Granular RBAC + explicit role inheritance + scoped roles
5. Combined RBAC + ABAC + Tenant/Workspace/Resource Authorization Engine (default deny)
"""
from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Request
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.identity import BusinessMember, User
from app.models.iam import (
    IamAccessPolicy,
    IamAuthEvent,
    IamDevice,
    IamPermission,
    IamRefreshToken,
    IamRole,
    IamRolePermission,
    IamSecurityPolicy,
    IamSession,
    IamUserRole,
)

GRANULAR_PERMISSIONS: list[tuple[str, str, str]] = [
    ("users.view", "users", "View organization users and members"),
    ("users.create", "users", "Create user accounts"),
    ("users.update", "users", "Update user status and profiles"),
    ("users.delete", "users", "Delete or deactivate users"),
    ("users.invite", "users", "Send workspace and organization invitations"),
    ("roles.view", "roles", "View roles and permission matrix"),
    ("roles.create", "roles", "Create custom roles"),
    ("roles.update", "roles", "Edit role permissions"),
    ("roles.delete", "roles", "Delete custom roles"),
    ("roles.assign", "roles", "Assign and remove user roles"),
    ("sessions.view", "sessions", "Inspect active and historical sessions"),
    ("sessions.revoke", "sessions", "Revoke active sessions and sign out devices"),
    ("billing.view", "billing", "View billing, invoices, and usage"),
    ("billing.manage", "billing", "Manage plans, limits, and payments"),
    ("analytics.view", "analytics", "View analytics dashboards and reports"),
    ("analytics.create", "analytics", "Create dashboards, queries, and metrics"),
    ("analytics.export", "analytics", "Export analytics data (CSV/PDF)"),
    ("settings.view", "settings", "View security and organization settings"),
    ("settings.update", "settings", "Update security, MFA, and SSO policies"),
    ("audit_logs.view", "audit", "Inspect immutable security and admin audit logs"),
]

DEFAULT_SYSTEM_ROLES: list[dict[str, Any]] = [
    {
        "name": "Platform Super Admin",
        "scope": "PLATFORM",
        "description": "Full platform-wide administration across Aqivo",
        "permissions": [p[0] for p in GRANULAR_PERMISSIONS],
    },
    {
        "name": "Platform Admin",
        "scope": "PLATFORM",
        "description": "Platform operations and security administration",
        "permissions": [p[0] for p in GRANULAR_PERMISSIONS if p[0] != "roles.delete"],
    },
    {
        "name": "Organization Owner",
        "scope": "ORGANIZATION",
        "description": "Full organization control across all workspaces and products",
        "permissions": [p[0] for p in GRANULAR_PERMISSIONS],
    },
    {
        "name": "Organization Admin",
        "scope": "ORGANIZATION",
        "description": "Organization administration (scoped strictly to own organization)",
        "permissions": [p[0] for p in GRANULAR_PERMISSIONS if p[0] != "billing.manage"],
    },
    {
        "name": "Workspace Admin",
        "scope": "WORKSPACE",
        "description": "Workspace-level user, role, and analytics administration",
        "permissions": [
            "users.view", "users.invite", "roles.view", "sessions.view",
            "analytics.view", "analytics.create", "analytics.export", "settings.view", "audit_logs.view",
        ],
    },
    {
        "name": "Manager",
        "scope": "WORKSPACE",
        "description": "Assigned operational management",
        "permissions": ["users.view", "analytics.view", "analytics.create", "analytics.export", "sessions.view"],
    },
    {
        "name": "Member",
        "scope": "WORKSPACE",
        "description": "Standard workspace access",
        "permissions": ["analytics.view", "analytics.create"],
    },
    {
        "name": "Viewer",
        "scope": "WORKSPACE",
        "description": "Read-only workspace access",
        "permissions": ["analytics.view"],
    },
]


def ensure_iam_defaults(db: Session) -> None:
    existing_perms = {p.code for p in db.scalars(select(IamPermission)).all()}
    for code, cat, desc_text in GRANULAR_PERMISSIONS:
        if code not in existing_perms:
            db.add(IamPermission(code=code, category=cat, description=desc_text))
    db.flush()

    existing_roles = {(r.name, r.scope): r for r in db.scalars(select(IamRole).where(IamRole.is_system.is_(True))).all()}
    for rdef in DEFAULT_SYSTEM_ROLES:
        key = (rdef["name"], rdef["scope"])
        role = existing_roles.get(key)
        if not role:
            role = IamRole(
                name=rdef["name"],
                scope=rdef["scope"],
                is_system=True,
                description=rdef["description"],
            )
            db.add(role)
            db.flush()
            for pcode in rdef["permissions"]:
                db.add(IamRolePermission(role_id=role.id, permission_code=pcode))
    db.commit()


def parse_user_agent(ua: str) -> tuple[str, str, str]:
    low = (ua or "").lower()
    browser = "Chrome" if "chrome" in low and "edg" not in low else "Edge" if "edg" in low else "Safari" if "safari" in low else "Firefox" if "firefox" in low else "API Client" if ("python" in low or "httpx" in low or "curl" in low) else "Unknown"
    os_name = "macOS" if "mac os" in low or "macintosh" in low else "Windows" if "windows" in low else "iOS" if ("iphone" in low or "ipad" in low) else "Android" if "android" in low else "Linux" if "linux" in low else "Server"
    device_type = "Mobile" if ("iphone" in low or "android" in low or "mobile" in low) else "Tablet" if "ipad" in low else "Desktop"
    return browser, os_name, device_type


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def get_or_create_security_policy(db: Session, business_id: uuid.UUID) -> IamSecurityPolicy:
    pol = db.scalar(select(IamSecurityPolicy).where(IamSecurityPolicy.business_id == business_id))
    if not pol:
        pol = IamSecurityPolicy(business_id=business_id)
        db.add(pol)
        db.flush()
    return pol


def create_iam_session(
    db: Session,
    user: User,
    business_id: uuid.UUID | None = None,
    product_code: str = "aqivo-platform",
    request: Request | None = None,
    mfa_verified: bool = False,
) -> tuple[IamSession, str]:
    now = datetime.now(timezone.utc)
    ua = request.headers.get("user-agent", "") if request else ""
    ip = (request.client.host if request and request.client else "") or "127.0.0.1"
    browser, os_name, device_type = parse_user_agent(ua)
    fp = hashlib.sha256(f"{browser}:{os_name}:{device_type}".encode()).hexdigest()[:32]

    device = db.scalar(select(IamDevice).where(IamDevice.user_id == user.id, IamDevice.fingerprint == fp))
    is_new_device = device is None
    if not device:
        device = IamDevice(
            user_id=user.id,
            fingerprint=fp,
            browser=browser,
            os=os_name,
            device_type=device_type,
            last_ip=ip,
            last_location="Nairobi, KE" if ip.startswith("127.") else "Remote IP",
            last_seen_at=now,
        )
        db.add(device)
        db.flush()
    else:
        device.last_ip = ip
        device.last_seen_at = now

    pol = get_or_create_security_policy(db, business_id) if business_id else None
    idle_mins = pol.idle_timeout_minutes if pol else 60
    abs_mins = pol.absolute_timeout_minutes if pol else 1440
    max_conc = pol.max_concurrent_sessions if pol else 5

    # Enforce concurrent session limit
    active_sessions = list(
        db.scalars(
            select(IamSession)
            .where(IamSession.user_id == user.id, IamSession.status == "ACTIVE")
            .order_by(IamSession.last_activity_at)
        ).all()
    )
    while len(active_sessions) >= max_conc:
        oldest = active_sessions.pop(0)
        oldest.status = "EXPIRED"
        oldest.revoked_at = now
        oldest.revoke_reason = "Concurrent session limit exceeded"

    # Suspicious check: new device + different IP from previous active session
    is_suspicious = is_new_device and any(s.ip_address and s.ip_address != ip for s in active_sessions)

    session = IamSession(
        user_id=user.id,
        business_id=business_id,
        product_code=product_code,
        status="ACTIVE",
        ip_address=ip,
        location="Nairobi, KE" if ip.startswith("127.") else "Remote IP",
        user_agent=ua[:400],
        browser=browser,
        os=os_name,
        device_type=device_type,
        device_id=device.id,
        is_suspicious=is_suspicious,
        mfa_verified=mfa_verified,
        last_activity_at=now,
        idle_expires_at=now + timedelta(minutes=idle_mins),
        expires_at=now + timedelta(minutes=abs_mins),
    )
    db.add(session)
    db.flush()

    raw_refresh = f"aqv_rt_{secrets.token_urlsafe(32)}"
    rt = IamRefreshToken(
        session_id=session.id,
        user_id=user.id,
        token_hash=_hash_token(raw_refresh),
        family_id=uuid.uuid4(),
        expires_at=session.expires_at,
    )
    db.add(rt)
    db.add(
        IamAuthEvent(
            user_id=user.id,
            business_id=business_id,
            session_id=session.id,
            event_type="LOGIN_SUCCESS",
            ip_address=ip,
            location=session.location,
            user_agent=ua[:400],
            risk_level="MEDIUM" if is_suspicious else "LOW",
            details={"product_code": product_code, "browser": browser, "os": os_name, "suspicious": is_suspicious},
        )
    )
    db.flush()
    return session, raw_refresh


def rotate_iam_refresh_token(db: Session, raw_refresh: str, request: Request | None = None) -> tuple[IamSession, str]:
    now = datetime.now(timezone.utc)
    ip = (request.client.host if request and request.client else "") or "127.0.0.1"
    rt = db.scalar(select(IamRefreshToken).where(IamRefreshToken.token_hash == _hash_token(raw_refresh)))
    if not rt:
        raise ValueError("Invalid refresh token")
    session = db.get(IamSession, rt.session_id)
    if not session:
        raise ValueError("Session not found")

    # Reuse detection: token was already used or revoked -> COMPROMISE entire family & session
    if rt.used_at is not None or rt.revoked_at is not None:
        session.status = "COMPROMISED"
        session.revoked_at = now
        session.revoke_reason = "Refresh token reuse detected"
        for fam_tok in db.scalars(select(IamRefreshToken).where(IamRefreshToken.family_id == rt.family_id)).all():
            fam_tok.revoked_at = now
        db.add(
            IamAuthEvent(
                user_id=session.user_id,
                business_id=session.business_id,
                session_id=session.id,
                event_type="TOKEN_REUSE_DETECTED",
                ip_address=ip,
                risk_level="CRITICAL",
                details={"family_id": str(rt.family_id)},
            )
        )
        db.commit()
        raise ValueError("Compromised session: refresh token reuse detected")

    if session.status != "ACTIVE" or session.expires_at < now or session.idle_expires_at < now:
        if session.status == "ACTIVE":
            session.status = "EXPIRED"
        db.commit()
        raise ValueError("Session expired or revoked")

    rt.used_at = now
    new_raw = f"aqv_rt_{secrets.token_urlsafe(32)}"
    new_rt = IamRefreshToken(
        session_id=session.id,
        user_id=session.user_id,
        token_hash=_hash_token(new_raw),
        family_id=rt.family_id,
        rotated_from_id=rt.id,
        expires_at=session.expires_at,
    )
    session.last_activity_at = now
    db.add(new_rt)
    db.add(
        IamAuthEvent(
            user_id=session.user_id,
            business_id=session.business_id,
            session_id=session.id,
            event_type="TOKEN_REFRESH",
            ip_address=ip,
            risk_level="LOW",
        )
    )
    db.commit()
    return session, new_raw


def _collect_role_permissions(db: Session, role_id: uuid.UUID, seen: set[uuid.UUID] | None = None) -> set[str]:
    seen = seen or set()
    if role_id in seen:
        return set()
    seen.add(role_id)
    role = db.get(IamRole, role_id)
    if not role:
        return set()
    perms = {rp.permission_code for rp in db.scalars(select(IamRolePermission).where(IamRolePermission.role_id == role_id)).all()}
    if role.parent_role_id:
        perms |= _collect_role_permissions(db, role.parent_role_id, seen)
    return perms


def get_user_effective_permissions(
    db: Session,
    user: User,
    organization_id: uuid.UUID | None = None,
    workspace_id: uuid.UUID | None = None,
) -> set[str]:
    if user.platform_role in ("SUPER_ADMIN", "ADMIN"):
        return {p[0] for p in GRANULAR_PERMISSIONS}

    perms: set[str] = set()
    assignments = list(db.scalars(select(IamUserRole).where(IamUserRole.user_id == user.id)).all())
    for a in assignments:
        role = db.get(IamRole, a.role_id)
        if not role:
            continue
        if role.scope == "PLATFORM":
            continue  # Never grant platform scope via org/workspace assignment
        if organization_id and a.business_id and a.business_id != organization_id:
            continue
        if workspace_id and a.workspace_id and a.workspace_id != workspace_id:
            continue
        perms |= _collect_role_permissions(db, role.id)

    # Backward-compatible BusinessMember mapping so existing owners/admins have full org permissions
    if organization_id:
        bm = db.scalar(
            select(BusinessMember).where(
                BusinessMember.user_id == user.id,
                BusinessMember.business_id == organization_id,
                BusinessMember.is_active.is_(True),
            )
        )
        if bm:
            if bm.role in ("BUSINESS_OWNER", "OWNER"):
                perms |= {p[0] for p in GRANULAR_PERMISSIONS}
            elif bm.role in ("ADMIN", "MANAGER"):
                perms |= {p[0] for p in GRANULAR_PERMISSIONS if p[0] != "billing.manage"}
            else:
                perms |= {"analytics.view"}
    return perms


def authorize(
    db: Session,
    user: User,
    action: str,
    *,
    organization_id: uuid.UUID | None = None,
    resource_organization_id: uuid.UUID | None = None,
    workspace_id: uuid.UUID | None = None,
    resource_workspace_id: uuid.UUID | None = None,
    context: dict[str, Any] | None = None,
) -> tuple[bool, str]:
    """Centralized RBAC + ABAC + Resource-level Authorization Engine (Default Deny)."""
    if not user or not user.is_active or user.deleted_at is not None:
        return False, "User account inactive or deleted"

    is_platform_admin = user.platform_role in ("SUPER_ADMIN", "ADMIN")

    # Tenant isolation
    if resource_organization_id is not None and not is_platform_admin:
        if organization_id is None or resource_organization_id != organization_id:
            return False, "Tenant isolation violation: resource belongs to another organization"

    # Workspace isolation
    if resource_workspace_id is not None and not is_platform_admin:
        if workspace_id is not None and resource_workspace_id != workspace_id:
            return False, "Workspace isolation violation: resource belongs to another workspace"

    # Platform-only actions cannot be granted to org admins
    if action.startswith("platform.") and not is_platform_admin:
        return False, "Platform scope required"

    # RBAC permission check
    eff_perms = get_user_effective_permissions(db, user, organization_id=organization_id, workspace_id=workspace_id)
    if action not in eff_perms and "*" not in eff_perms:
        return False, f"Missing permission: {action}"

    # ABAC conditional policies (explicit DENY overrides)
    ctx = context or {}
    if organization_id:
        policies = list(
            db.scalars(
                select(IamAccessPolicy)
                .where(IamAccessPolicy.business_id == organization_id, IamAccessPolicy.is_active.is_(True))
                .order_by(IamAccessPolicy.priority)
            ).all()
        )
        for pol in policies:
            if pol.action_pattern not in ("*", action) and not action.startswith(pol.action_pattern.rstrip("*")):
                continue
            cond = pol.conditions or {}
            if pol.effect == "DENY":
                if cond.get("require_mfa") and not ctx.get("mfa_verified", False):
                    return False, f"Policy '{pol.name}' requires MFA verification"
                if cond.get("allowed_ips") and ctx.get("ip_address") not in cond["allowed_ips"]:
                    return False, f"Policy '{pol.name}' blocked IP address"
                if not cond:
                    return False, f"Explicitly denied by policy '{pol.name}'"

    return True, "Allowed"
