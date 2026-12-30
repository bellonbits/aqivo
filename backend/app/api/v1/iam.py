"""Centralized Aqivo IAM REST API (/api/v1/iam/*)."""
from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import AuthState, TenantContext, get_auth, require
from app.core.db import get_db
from app.models.identity import BusinessMember, User
from app.models.platform import AuditLog
from app.models.iam import (
    IamAccessPolicy,
    IamAuthEvent,
    IamDevice,
    IamInvitation,
    IamMfaMethod,
    IamPermission,
    IamRefreshToken,
    IamRole,
    IamRoleAssignmentHistory,
    IamRolePermission,
    IamSession,
    IamUserRole,
)
from app.services.audit import audit
from app.services.iam import (
    authorize,
    create_iam_session,
    ensure_iam_defaults,
    get_or_create_security_policy,
    get_user_effective_permissions,
    rotate_iam_refresh_token,
)

router = APIRouter(prefix="/iam", tags=["Aqivo IAM"])


# ── Schemas ──────────────────────────────────────────────────────────────────

class SessionCreateIn(BaseModel):
    product_code: str = "aqivo-platform"
    mfa_verified: bool = False


class RefreshRotateIn(BaseModel):
    refresh_token: str = Field(min_length=10)


class RoleCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    scope: str = Field(default="ORGANIZATION", pattern="^(ORGANIZATION|WORKSPACE)$")
    product_code: str = "all"
    workspace_id: uuid.UUID | None = None
    parent_role_id: uuid.UUID | None = None
    description: str = ""
    permissions: list[str] = Field(default_factory=list)


class RolePatchIn(BaseModel):
    name: str | None = None
    description: str | None = None
    parent_role_id: uuid.UUID | None = None
    permissions: list[str] | None = None


class AssignRoleIn(BaseModel):
    role_id: uuid.UUID
    workspace_id: uuid.UUID | None = None
    reason: str = ""


class InvitationCreateIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    role_id: uuid.UUID | None = None
    role_name: str = "Member"
    workspace_id: uuid.UUID | None = None


class AuthorizeCheckIn(BaseModel):
    action: str
    resource_organization_id: uuid.UUID | None = None
    resource_workspace_id: uuid.UUID | None = None
    context: dict[str, Any] = Field(default_factory=dict)


class AccessPolicyIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    effect: str = Field(default="DENY", pattern="^(ALLOW|DENY)$")
    action_pattern: str = "*"
    resource_type: str = "*"
    conditions: dict[str, Any] = Field(default_factory=dict)
    priority: int = Field(default=100, ge=1, le=1000)


class SecurityPolicyPatchIn(BaseModel):
    max_concurrent_sessions: int | None = Field(default=None, ge=1, le=50)
    idle_timeout_minutes: int | None = Field(default=None, ge=5, le=1440)
    absolute_timeout_minutes: int | None = Field(default=None, ge=30, le=43200)
    mfa_required: bool | None = None
    sso_enabled: bool | None = None
    sso_provider: str | None = None
    password_min_length: int | None = Field(default=None, ge=8, le=64)
    require_special_char: bool | None = None
    ip_allowlist: list[str] | None = None


class MfaEnrollIn(BaseModel):
    method_type: str = Field(default="TOTP", pattern="^(TOTP|SMS|EMAIL)$")
    label: str = "Authenticator App"


class MfaVerifyIn(BaseModel):
    method_id: uuid.UUID
    code: str = Field(min_length=4, max_length=12)


# ── Sessions & Devices ───────────────────────────────────────────────────────

@router.get("/sessions")
def list_sessions(
    all_org: bool = Query(default=False),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    stmt = select(IamSession).order_by(desc(IamSession.last_activity_at)).limit(100)
    if all_org:
        stmt = stmt.where(IamSession.business_id == ctx.business_id)
    else:
        stmt = stmt.where(IamSession.user_id == ctx.user.id)
    rows = list(db.scalars(stmt).all())
    now = datetime.now(timezone.utc)
    items = []
    for i, s in enumerate(rows):
        st = s.status
        exp = s.expires_at.replace(tzinfo=timezone.utc) if s.expires_at.tzinfo is None else s.expires_at
        idle_exp = s.idle_expires_at.replace(tzinfo=timezone.utc) if s.idle_expires_at.tzinfo is None else s.idle_expires_at
        if st == "ACTIVE" and exp < now:
            st = "EXPIRED"
        elif st == "ACTIVE" and idle_exp < now:
            st = "IDLE"
        items.append({
            "id": str(s.id),
            "user_id": str(s.user_id),
            "product_code": s.product_code,
            "status": st,
            "is_current": i == 0 and s.user_id == ctx.user.id and st == "ACTIVE",
            "browser": s.browser,
            "os": s.os,
            "device_type": s.device_type,
            "ip_address": s.ip_address,
            "location": s.location,
            "is_suspicious": s.is_suspicious,
            "mfa_verified": s.mfa_verified,
            "last_activity_at": s.last_activity_at.isoformat() if s.last_activity_at else None,
            "expires_at": s.expires_at.isoformat() if s.expires_at else None,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "revoke_reason": s.revoke_reason,
        })
    return {"items": items}


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
def register_session(
    body: SessionCreateIn,
    request: Request,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    sess, raw_rt = create_iam_session(
        db,
        ctx.user,
        business_id=ctx.business_id,
        product_code=body.product_code,
        request=request,
        mfa_verified=body.mfa_verified,
    )
    db.commit()
    return {"session_id": str(sess.id), "status": sess.status, "refresh_token": raw_rt}


@router.post("/sessions/rotate")
def rotate_session_token(body: RefreshRotateIn, request: Request, db: Session = Depends(get_db)):
    try:
        sess, new_rt = rotate_iam_refresh_token(db, body.refresh_token, request=request)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc))
    return {"session_id": str(sess.id), "status": sess.status, "refresh_token": new_rt}


@router.post("/sessions/{session_id}/revoke")
def revoke_session(
    session_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    sess = db.scalar(select(IamSession).where(IamSession.id == session_id))
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    if sess.user_id != ctx.user.id and sess.business_id != ctx.business_id:
        raise HTTPException(status_code=404, detail="Session not found")
    now = datetime.now(timezone.utc)
    sess.status = "REVOKED"
    sess.revoked_at = now
    sess.revoke_reason = "Revoked by user or administrator"
    for rt in db.scalars(select(IamRefreshToken).where(IamRefreshToken.session_id == sess.id)).all():
        rt.revoked_at = now
    db.add(IamAuthEvent(user_id=sess.user_id, business_id=ctx.business_id, session_id=sess.id, event_type="SESSION_REVOKED"))
    audit(db, "iam.session.revoke", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_session", resource_id=sess.id)
    db.commit()
    return {"id": str(sess.id), "status": "REVOKED"}


@router.post("/sessions/revoke-all")
def revoke_all_sessions(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    rows = list(db.scalars(select(IamSession).where(IamSession.user_id == ctx.user.id, IamSession.status == "ACTIVE")).all())
    for sess in rows:
        sess.status = "REVOKED"
        sess.revoked_at = now
        sess.revoke_reason = "Signed out all devices"
        for rt in db.scalars(select(IamRefreshToken).where(IamRefreshToken.session_id == sess.id)).all():
            rt.revoked_at = now
    db.add(IamAuthEvent(user_id=ctx.user.id, business_id=ctx.business_id, event_type="LOGOUT", details={"all_devices": True, "count": len(rows)}))
    audit(db, "iam.session.revoke_all", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="user", resource_id=ctx.user.id)
    db.commit()
    return {"revoked_count": len(rows)}


@router.get("/devices")
def list_devices(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(IamDevice).where(IamDevice.user_id == ctx.user.id).order_by(desc(IamDevice.last_seen_at))).all()
    return {
        "items": [
            {
                "id": str(d.id),
                "browser": d.browser,
                "os": d.os,
                "device_type": d.device_type,
                "last_ip": d.last_ip,
                "last_location": d.last_location,
                "trusted": d.trusted,
                "last_seen_at": d.last_seen_at.isoformat() if d.last_seen_at else None,
            }
            for d in rows
        ]
    }


@router.get("/auth-events")
def list_auth_events(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(IamAuthEvent)
        .where((IamAuthEvent.business_id == ctx.business_id) | (IamAuthEvent.user_id == ctx.user.id))
        .order_by(desc(IamAuthEvent.created_at))
        .limit(100)
    ).all()
    return {
        "items": [
            {
                "id": str(e.id),
                "event_type": e.event_type,
                "ip_address": e.ip_address,
                "location": e.location,
                "risk_level": e.risk_level,
                "details": e.details,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in rows
        ]
    }


# ── Granular RBAC (Permissions, Roles, Assignments) ────────────────────────────

@router.get("/permissions")
def list_permissions(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    ensure_iam_defaults(db)
    rows = db.scalars(select(IamPermission).order_by(IamPermission.code)).all()
    return {"items": [{"code": p.code, "category": p.category, "description": p.description} for p in rows]}


@router.get("/roles")
def list_roles(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    ensure_iam_defaults(db)
    rows = db.scalars(
        select(IamRole)
        .where((IamRole.is_system.is_(True)) | (IamRole.business_id == ctx.business_id))
        .order_by(IamRole.is_system.desc(), IamRole.name)
    ).all()
    items = []
    for r in rows:
        if r.scope == "PLATFORM" and ctx.user.platform_role not in ("SUPER_ADMIN", "ADMIN"):
            continue  # Scoped: org admins do not manage platform roles
        perms = [rp.permission_code for rp in db.scalars(select(IamRolePermission).where(IamRolePermission.role_id == r.id)).all()]
        items.append({
            "id": str(r.id),
            "name": r.name,
            "scope": r.scope,
            "product_code": r.product_code,
            "is_system": r.is_system,
            "parent_role_id": str(r.parent_role_id) if r.parent_role_id else None,
            "description": r.description,
            "permissions": perms,
        })
    return {"items": items}


@router.post("/roles", status_code=status.HTTP_201_CREATED)
def create_role(body: RoleCreateIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    ensure_iam_defaults(db)
    role = IamRole(
        business_id=ctx.business_id,
        workspace_id=body.workspace_id,
        product_code=body.product_code,
        name=body.name,
        scope=body.scope,
        is_system=False,
        parent_role_id=body.parent_role_id,
        description=body.description,
    )
    db.add(role)
    db.flush()
    for pcode in set(body.permissions):
        db.add(IamRolePermission(role_id=role.id, permission_code=pcode))
    audit(db, "iam.role.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_role", resource_id=role.id)
    db.commit()
    return {"id": str(role.id), "name": role.name, "scope": role.scope, "permissions": list(set(body.permissions))}


@router.patch("/roles/{role_id}")
def update_role(role_id: uuid.UUID, body: RolePatchIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    role = db.scalar(select(IamRole).where(IamRole.id == role_id, IamRole.business_id == ctx.business_id, IamRole.is_system.is_(False)))
    if not role:
        raise HTTPException(status_code=404, detail="Custom role not found")
    if body.name is not None:
        role.name = body.name
    if body.description is not None:
        role.description = body.description
    if body.parent_role_id is not None:
        role.parent_role_id = body.parent_role_id
    if body.permissions is not None:
        for old in db.scalars(select(IamRolePermission).where(IamRolePermission.role_id == role.id)).all():
            db.delete(old)
        db.flush()
        for pcode in set(body.permissions):
            db.add(IamRolePermission(role_id=role.id, permission_code=pcode))
    audit(db, "iam.role.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_role", resource_id=role.id)
    db.commit()
    return {"id": str(role.id), "name": role.name}


@router.delete("/roles/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_role(role_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    role = db.scalar(select(IamRole).where(IamRole.id == role_id, IamRole.business_id == ctx.business_id, IamRole.is_system.is_(False)))
    if not role:
        raise HTTPException(status_code=404, detail="Custom role not found")
    audit(db, "iam.role.delete", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_role", resource_id=role.id)
    db.delete(role)
    db.commit()


@router.post("/users/{user_id}/roles", status_code=status.HTTP_201_CREATED)
def assign_user_role(
    user_id: uuid.UUID,
    body: AssignRoleIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    role = db.scalar(select(IamRole).where(IamRole.id == body.role_id, (IamRole.is_system.is_(True)) | (IamRole.business_id == ctx.business_id)))
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.scope == "PLATFORM" and ctx.user.platform_role not in ("SUPER_ADMIN", "ADMIN"):
        raise HTTPException(status_code=403, detail="Organization administrators cannot assign platform roles")
    ur = IamUserRole(user_id=user_id, role_id=role.id, business_id=ctx.business_id, workspace_id=body.workspace_id, assigned_by_id=ctx.user.id)
    db.add(ur)
    db.add(IamRoleAssignmentHistory(user_id=user_id, role_id=role.id, role_name=role.name, business_id=ctx.business_id, action="ASSIGNED", actor_id=ctx.user.id, reason=body.reason))
    audit(db, "iam.role.assign", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="user", resource_id=user_id)
    db.commit()
    return {"user_id": str(user_id), "role_id": str(role.id), "role_name": role.name}


@router.delete("/users/{user_id}/roles/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_user_role(user_id: uuid.UUID, role_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    ur = db.scalar(select(IamUserRole).where(IamUserRole.user_id == user_id, IamUserRole.role_id == role_id, IamUserRole.business_id == ctx.business_id))
    if not ur:
        raise HTTPException(status_code=404, detail="Role assignment not found")
    role = db.get(IamRole, role_id)
    db.add(IamRoleAssignmentHistory(user_id=user_id, role_id=role_id, role_name=role.name if role else "", business_id=ctx.business_id, action="REMOVED", actor_id=ctx.user.id))
    db.delete(ur)
    db.commit()


@router.get("/role-history")
def list_role_history(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(IamRoleAssignmentHistory).where(IamRoleAssignmentHistory.business_id == ctx.business_id).order_by(desc(IamRoleAssignmentHistory.created_at)).limit(50)
    ).all()
    return {
        "items": [
            {
                "id": str(h.id),
                "user_id": str(h.user_id),
                "role_name": h.role_name,
                "action": h.action,
                "reason": h.reason,
                "created_at": h.created_at.isoformat() if h.created_at else None,
            }
            for h in rows
        ]
    }


# ── Users & Invitations ──────────────────────────────────────────────────────

@router.get("/users")
def list_org_users(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    members = list(db.scalars(select(BusinessMember).where(BusinessMember.business_id == ctx.business_id)).all())
    users_out = []
    for m in members:
        u = db.get(User, m.user_id)
        if not u or u.deleted_at:
            continue
        assigned_roles = [
            {"id": str(ur.role_id), "name": (db.get(IamRole, ur.role_id).name if db.get(IamRole, ur.role_id) else "")}
            for ur in db.scalars(select(IamUserRole).where(IamUserRole.user_id == u.id, IamUserRole.business_id == ctx.business_id)).all()
        ]
        users_out.append({
            "id": str(u.id),
            "email": u.email,
            "full_name": u.full_name,
            "membership_role": m.role,
            "is_active": u.is_active and m.is_active,
            "assigned_roles": assigned_roles,
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
        })
    invs = list(db.scalars(select(IamInvitation).where(IamInvitation.business_id == ctx.business_id).order_by(desc(IamInvitation.created_at))).all())
    return {
        "users": users_out,
        "invitations": [
            {
                "id": str(inv.id),
                "email": inv.email,
                "role_name": inv.role_name,
                "status": inv.status,
                "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
            }
            for inv in invs
        ],
    }


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
def create_invitation(body: InvitationCreateIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    raw_tok = secrets.token_urlsafe(24)
    inv = IamInvitation(
        business_id=ctx.business_id,
        workspace_id=body.workspace_id,
        email=body.email.strip().lower(),
        role_id=body.role_id,
        role_name=body.role_name,
        token_hash=hashlib.sha256(raw_tok.encode()).hexdigest(),
        status="PENDING",
        invited_by_id=ctx.user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(inv)
    audit(db, "iam.invitation.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_invitation", resource_id=inv.id)
    db.commit()
    return {"id": str(inv.id), "email": inv.email, "role_name": inv.role_name, "status": inv.status}


@router.post("/invitations/{inv_id}/revoke")
def revoke_invitation(inv_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    inv = db.scalar(select(IamInvitation).where(IamInvitation.id == inv_id, IamInvitation.business_id == ctx.business_id))
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found")
    inv.status = "REVOKED"
    db.commit()
    return {"id": str(inv.id), "status": "REVOKED"}


# ── Authorization Engine & ABAC Policies ─────────────────────────────────────

@router.post("/authorize")
def evaluate_authorization(body: AuthorizeCheckIn, ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    allowed, reason = authorize(
        db,
        ctx.user,
        body.action,
        organization_id=ctx.business_id,
        resource_organization_id=body.resource_organization_id,
        resource_workspace_id=body.resource_workspace_id,
        context=body.context,
    )
    return {
        "allowed": allowed,
        "reason": reason,
        "effective_permissions": sorted(get_user_effective_permissions(db, ctx.user, organization_id=ctx.business_id)),
    }


@router.get("/policies")
def list_access_policies(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(IamAccessPolicy).where(IamAccessPolicy.business_id == ctx.business_id).order_by(IamAccessPolicy.priority)).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "name": p.name,
                "effect": p.effect,
                "action_pattern": p.action_pattern,
                "resource_type": p.resource_type,
                "conditions": p.conditions,
                "priority": p.priority,
                "is_active": p.is_active,
            }
            for p in rows
        ]
    }


@router.post("/policies", status_code=status.HTTP_201_CREATED)
def create_access_policy(body: AccessPolicyIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    pol = IamAccessPolicy(business_id=ctx.business_id, **body.model_dump())
    db.add(pol)
    audit(db, "iam.policy.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_access_policy", resource_id=pol.id)
    db.commit()
    return {"id": str(pol.id), "name": pol.name, "effect": pol.effect}


@router.delete("/policies/{policy_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_access_policy(policy_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    pol = db.scalar(select(IamAccessPolicy).where(IamAccessPolicy.id == policy_id, IamAccessPolicy.business_id == ctx.business_id))
    if not pol:
        raise HTTPException(status_code=404, detail="Policy not found")
    db.delete(pol)
    db.commit()


# ── Security Policy, MFA & Audit Logs ────────────────────────────────────────

@router.get("/security-policy")
def get_security_policy(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    pol = get_or_create_security_policy(db, ctx.business_id)
    db.commit()
    return {
        "max_concurrent_sessions": pol.max_concurrent_sessions,
        "idle_timeout_minutes": pol.idle_timeout_minutes,
        "absolute_timeout_minutes": pol.absolute_timeout_minutes,
        "mfa_required": pol.mfa_required,
        "sso_enabled": pol.sso_enabled,
        "sso_provider": pol.sso_provider,
        "password_min_length": pol.password_min_length,
        "require_special_char": pol.require_special_char,
        "ip_allowlist": pol.ip_allowlist,
    }


@router.patch("/security-policy")
def update_security_policy(body: SecurityPolicyPatchIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    pol = get_or_create_security_policy(db, ctx.business_id)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(pol, k, v)
    audit(db, "iam.security_policy.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_security_policy", resource_id=pol.id)
    db.commit()
    return {"status": "UPDATED", "max_concurrent_sessions": pol.max_concurrent_sessions, "mfa_required": pol.mfa_required}


@router.get("/mfa")
def list_mfa_methods(auth: AuthState = Depends(get_auth), db: Session = Depends(get_db)):
    rows = db.scalars(select(IamMfaMethod).where(IamMfaMethod.user_id == auth.user.id)).all()
    return {
        "items": [
            {
                "id": str(m.id),
                "method_type": m.method_type,
                "label": m.label,
                "is_primary": m.is_primary,
                "is_verified": m.is_verified,
                "last_used_at": m.last_used_at.isoformat() if m.last_used_at else None,
            }
            for m in rows
        ]
    }


@router.post("/mfa/enroll", status_code=status.HTTP_201_CREATED)
def enroll_mfa(body: MfaEnrollIn, auth: AuthState = Depends(get_auth), db: Session = Depends(get_db)):
    secret = secrets.token_hex(10).upper()
    m = IamMfaMethod(user_id=auth.user.id, method_type=body.method_type, label=body.label, secret_encrypted=secret, is_verified=False)
    db.add(m)
    db.commit()
    return {"id": str(m.id), "method_type": m.method_type, "provisioning_secret": secret}


@router.post("/mfa/verify")
def verify_mfa(body: MfaVerifyIn, auth: AuthState = Depends(get_auth), db: Session = Depends(get_db)):
    m = db.scalar(select(IamMfaMethod).where(IamMfaMethod.id == body.method_id, IamMfaMethod.user_id == auth.user.id))
    if not m:
        raise HTTPException(status_code=404, detail="MFA method not found")
    m.is_verified = True
    m.last_used_at = datetime.now(timezone.utc)
    db.add(IamAuthEvent(user_id=auth.user.id, event_type="MFA_VERIFIED", details={"method_type": m.method_type}))
    db.commit()
    return {"id": str(m.id), "is_verified": True}


@router.get("/audit-logs")
def list_iam_audit_logs(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(AuditLog).where(AuditLog.business_id == ctx.business_id).order_by(desc(AuditLog.created_at)).limit(100)
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "action": r.action,
                "resource_type": r.resource_type,
                "resource_id": r.resource_id,
                "ip": r.ip,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }
