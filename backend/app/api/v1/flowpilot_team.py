"""Enterprise Team, Members, Invitations, Teams & RBAC API (/api/v1/team/*)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import secrets
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.iam import (
    IamInvitation,
    IamMfaMethod,
    IamRole,
    IamRoleAssignmentHistory,
    IamRolePermission,
    IamSession,
    IamUserRole,
)
from app.models.identity import BusinessMember, User
from app.models.platform import AuditLog
from app.services.audit import audit

router = APIRouter(prefix="/team", tags=["team-management"])

PERMISSION_MODULES = [
    "dashboard",
    "workflows",
    "customer_ops",
    "invoice_ops",
    "review_queue",
    "runs_logs",
    "exceptions",
    "analytics",
    "ai_config",
    "connectors",
    "data_sources",
    "team",
    "billing",
    "audit_logs",
    "org_settings",
]

PERMISSION_ACTIONS = ["view", "create", "edit", "delete", "execute", "approve", "manage"]

DEFAULT_ROLE_PERMS: dict[str, list[str]] = {
    "OWNER": ["*"],
    "ADMIN": ["org:read", "org:write", "finance:read", "finance:write", "team:manage"],
    "OPERATIONS_MANAGER": ["org:read", "finance:read", "workflows:execute", "approvals:approve"],
    "CUSTOMER_SUPPORT": ["customer_ops:view", "customer_ops:edit"],
    "FINANCE": ["finance:read", "finance:write", "invoice_ops:approve"],
    "REVIEWER": ["review_queue:view", "review_queue:approve"],
    "DEVELOPER": ["workflows:edit", "connectors:manage", "data_sources:manage"],
    "VIEWER": ["org:read", "finance:read"],
}


OWNER_ROLES = {"OWNER", "BUSINESS_OWNER"}


def _is_owner_role(role: str | None) -> bool:
    return (role or "").upper() in OWNER_ROLES


def _active_owner_count(db: Session, business_id: uuid.UUID) -> int:
    rows = list(
        db.scalars(
            select(BusinessMember).where(
                BusinessMember.business_id == business_id,
                BusinessMember.is_active.is_(True),
            )
        ).all()
    )
    return sum(1 for r in rows if _is_owner_role(r.role))


def _member_teams(db: Session, business_id: uuid.UUID, user_id: uuid.UUID) -> list[dict[str, str]]:
    rows = db.execute(
        select(IamRole.id, IamRole.name)
        .join(IamUserRole, IamUserRole.role_id == IamRole.id)
        .where(
            IamUserRole.business_id == business_id,
            IamUserRole.user_id == user_id,
            IamRole.scope == "WORKSPACE",
        )
    ).all()
    return [{"id": str(rid), "name": rname} for rid, rname in rows]


@router.get("/members")
def list_team_members(
    search: str = Query(default=""),
    status_filter: str = Query(default="ALL", alias="status"),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(BusinessMember, User)
        .join(User, User.id == BusinessMember.user_id)
        .where(BusinessMember.business_id == ctx.business_id)
        .order_by(BusinessMember.created_at)
    ).all()

    pending_invs = list(
        db.scalars(
            select(IamInvitation).where(
                IamInvitation.business_id == ctx.business_id,
                IamInvitation.status == "PENDING",
            )
        ).all()
    )
    teams = list(
        db.scalars(
            select(IamRole).where(IamRole.business_id == ctx.business_id, IamRole.scope == "WORKSPACE")
        ).all()
    )

    items = []
    for bm, u in rows:
        m_teams = _member_teams(db, ctx.business_id, u.id)
        mfa_count = len(
            list(
                db.scalars(
                    select(IamMfaMethod.id).where(IamMfaMethod.user_id == u.id, IamMfaMethod.is_verified.is_(True))
                ).all()
            )
        )
        items.append({
            "id": str(bm.id),
            "user_id": str(u.id),
            "full_name": u.full_name or u.email,
            "email": u.email,
            "role": bm.role,
            "teams": m_teams,
            "status": "ACTIVE" if bm.is_active else "SUSPENDED",
            "is_active": bool(bm.is_active),
            "mfa_enabled": mfa_count > 0,
            "joined_at": bm.created_at.isoformat() if bm.created_at else None,
        })

    summary = {
        "total_members": len(items),
        "active_members": sum(1 for i in items if i["is_active"]),
        "pending_invitations": len(pending_invs),
        "suspended_members": sum(1 for i in items if not i["is_active"]),
        "teams": len(teams),
        "administrators": sum(1 for i in items if i["role"] in ("OWNER", "ADMIN") and i["is_active"]),
    }

    filtered = items
    if status_filter != "ALL":
        filtered = [i for i in filtered if i["status"] == status_filter]
    if search.strip():
        q = search.strip().lower()
        filtered = [i for i in filtered if q in i["full_name"].lower() or q in i["email"].lower() or q in i["role"].lower()]

    return {"summary": summary, "items": filtered}


@router.get("/members/{member_id}")
def get_member_detail(
    member_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    bm = db.scalar(
        select(BusinessMember).where(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business_id)
    )
    if not bm:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    u = db.get(User, bm.user_id)
    teams = _member_teams(db, ctx.business_id, bm.user_id)
    logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.business_id == ctx.business_id, AuditLog.user_id == bm.user_id)
            .order_by(desc(AuditLog.created_at))
            .limit(15)
        ).all()
    )
    return {
        "id": str(bm.id),
        "user_id": str(bm.user_id),
        "full_name": u.full_name if u else "",
        "email": u.email if u else "",
        "role": bm.role,
        "status": "ACTIVE" if bm.is_active else "SUSPENDED",
        "teams": teams,
        "effective_permissions": DEFAULT_ROLE_PERMS.get(bm.role, ["org:read"]),
        "joined_at": bm.created_at.isoformat() if bm.created_at else None,
        "recent_activity": [{"action": l.action, "at": l.created_at.isoformat() if l.created_at else None} for l in logs],
    }


class MemberPatchIn(BaseModel):
    role: str | None = None
    team_id: uuid.UUID | None = None


@router.patch("/members/{member_id}")
def update_member(
    member_id: uuid.UUID,
    body: MemberPatchIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    bm = db.scalar(
        select(BusinessMember).where(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business_id)
    )
    if not bm:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    if body.role is not None:
        new_role = body.role.upper()
        if _is_owner_role(bm.role) and not _is_owner_role(new_role) and _active_owner_count(db, ctx.business_id) <= 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot demote the final organization owner.")
        bm.role = new_role
        audit(db, "flowpilot.team.role_changed", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="business_member", resource_id=bm.id, meta={"new_role": new_role})

    if body.team_id is not None:
        existing = db.scalar(
            select(IamUserRole).where(
                IamUserRole.business_id == ctx.business_id,
                IamUserRole.user_id == bm.user_id,
                IamUserRole.role_id == body.team_id,
            )
        )
        if not existing:
            db.add(
                IamUserRole(
                    user_id=bm.user_id,
                    role_id=body.team_id,
                    business_id=ctx.business_id,
                    assigned_by_id=ctx.user.id,
                )
            )
            audit(db, "flowpilot.team.assigned", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="business_member", resource_id=bm.id, meta={"team_id": str(body.team_id)})

    db.commit()
    return {"id": str(bm.id), "role": bm.role, "is_active": bm.is_active}


@router.post("/members/{member_id}/suspend")
def suspend_member(
    member_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    bm = db.scalar(
        select(BusinessMember).where(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business_id)
    )
    if not bm:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    if _is_owner_role(bm.role) and _active_owner_count(db, ctx.business_id) <= 1:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot suspend the final organization owner.")
    bm.is_active = False
    # Revoke active IAM sessions for the suspended member in this business
    sessions = list(
        db.scalars(
            select(IamSession).where(
                IamSession.user_id == bm.user_id,
                IamSession.business_id == ctx.business_id,
                IamSession.status == "ACTIVE",
            )
        ).all()
    )
    for s in sessions:
        s.status = "REVOKED"
    audit(db, "flowpilot.team.member_suspended", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="business_member", resource_id=bm.id)
    db.commit()
    return {"id": str(bm.id), "status": "SUSPENDED"}


@router.post("/members/{member_id}/reactivate")
def reactivate_member(
    member_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    bm = db.scalar(
        select(BusinessMember).where(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business_id)
    )
    if not bm:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    bm.is_active = True
    audit(db, "flowpilot.team.member_reactivated", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="business_member", resource_id=bm.id)
    db.commit()
    return {"id": str(bm.id), "status": "ACTIVE"}


@router.delete("/members/{member_id}")
def remove_member(
    member_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    bm = db.scalar(
        select(BusinessMember).where(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business_id)
    )
    if not bm:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    if _is_owner_role(bm.role) and _active_owner_count(db, ctx.business_id) <= 1:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot remove the final organization owner.")
    db.delete(bm)
    audit(db, "flowpilot.team.member_removed", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="business_member", resource_id=member_id)
    db.commit()
    return {"deleted": True}


# ---------------- Invitations ----------------

class InvitationCreateIn(BaseModel):
    email: str
    role_name: str = "VIEWER"
    expires_days: int = Field(default=7, ge=1, le=30)


@router.get("/invitations")
def list_invitations(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(IamInvitation)
            .where(IamInvitation.business_id == ctx.business_id)
            .order_by(desc(IamInvitation.created_at))
        ).all()
    )
    return {
        "items": [
            {
                "id": str(i.id),
                "email": i.email,
                "role_name": i.role_name,
                "status": i.status,
                "expires_at": i.expires_at.isoformat() if i.expires_at else None,
                "created_at": i.created_at.isoformat() if i.created_at else None,
            }
            for i in rows
        ]
    }


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
def create_invitation(
    body: InvitationCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    raw_tok = secrets.token_urlsafe(24)
    tok_hash = hashlib.sha256(raw_tok.encode("utf-8")).hexdigest()
    inv = IamInvitation(
        business_id=ctx.business_id,
        email=body.email.strip().lower(),
        role_name=body.role_name.upper(),
        token_hash=tok_hash,
        status="PENDING",
        invited_by_id=ctx.user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=body.expires_days),
    )
    db.add(inv)
    db.flush()
    audit(db, "flowpilot.team.member_invited", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_invitation", resource_id=inv.id, meta={"email": inv.email, "role": inv.role_name})
    db.commit()
    return {
        "id": str(inv.id),
        "email": inv.email,
        "role_name": inv.role_name,
        "status": inv.status,
        "expires_at": inv.expires_at.isoformat(),
    }


@router.post("/invitations/{invitation_id}/resend")
def resend_invitation(
    invitation_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    inv = db.scalar(
        select(IamInvitation).where(IamInvitation.id == invitation_id, IamInvitation.business_id == ctx.business_id)
    )
    if not inv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation not found")
    inv.expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    inv.status = "PENDING"
    audit(db, "flowpilot.team.invitation_resent", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_invitation", resource_id=inv.id)
    db.commit()
    return {"id": str(inv.id), "status": inv.status, "expires_at": inv.expires_at.isoformat()}


@router.delete("/invitations/{invitation_id}")
def revoke_invitation(
    invitation_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    inv = db.scalar(
        select(IamInvitation).where(IamInvitation.id == invitation_id, IamInvitation.business_id == ctx.business_id)
    )
    if not inv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation not found")
    inv.status = "REVOKED"
    audit(db, "flowpilot.team.invitation_revoked", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_invitation", resource_id=inv.id)
    db.commit()
    return {"id": str(inv.id), "status": inv.status}


# ---------------- Teams (WORKSPACE-scoped IamRole) ----------------

class TeamCreateIn(BaseModel):
    name: str
    description: str = ""


@router.get("/teams")
def list_teams(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(IamRole).where(IamRole.business_id == ctx.business_id, IamRole.scope == "WORKSPACE")
        ).all()
    )
    items = []
    for t in rows:
        member_cnt = len(list(db.scalars(select(IamUserRole.id).where(IamUserRole.role_id == t.id)).all()))
        items.append({
            "id": str(t.id),
            "name": t.name,
            "description": t.description,
            "member_count": member_cnt,
            "created_at": t.created_at.isoformat() if t.created_at else None,
        })
    return {"items": items}


@router.post("/teams", status_code=status.HTTP_201_CREATED)
def create_team(
    body: TeamCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    t = IamRole(
        business_id=ctx.business_id,
        product_code="flowpilot-ai",
        name=body.name,
        scope="WORKSPACE",
        is_system=False,
        description=body.description,
    )
    db.add(t)
    db.flush()
    audit(db, "flowpilot.team.created", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_role", resource_id=t.id, meta={"name": t.name})
    db.commit()
    return {"id": str(t.id), "name": t.name, "description": t.description, "member_count": 0}


@router.patch("/teams/{team_id}")
def update_team(
    team_id: uuid.UUID,
    body: TeamCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    t = db.scalar(
        select(IamRole).where(IamRole.id == team_id, IamRole.business_id == ctx.business_id, IamRole.scope == "WORKSPACE")
    )
    if not t:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Team not found")
    t.name = body.name
    t.description = body.description
    db.commit()
    return {"id": str(t.id), "name": t.name, "description": t.description}


# ---------------- Roles & Permissions ----------------

class RoleCreateIn(BaseModel):
    name: str
    description: str = ""
    permissions: list[str] = Field(default_factory=list)


class RolePatchIn(BaseModel):
    description: str | None = None
    permissions: list[str] | None = None


@router.get("/roles")
def list_roles(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    custom = list(
        db.scalars(
            select(IamRole).where(IamRole.business_id == ctx.business_id, IamRole.scope == "ORGANIZATION")
        ).all()
    )
    items = [
        {"id": f"default:{r}", "name": r, "is_system": True, "permissions": perms, "description": "Built-in organization role"}
        for r, perms in DEFAULT_ROLE_PERMS.items()
    ]
    for r in custom:
        perms = [
            rp.permission_code
            for rp in db.scalars(select(IamRolePermission).where(IamRolePermission.role_id == r.id)).all()
        ]
        items.append({
            "id": str(r.id),
            "name": r.name,
            "is_system": False,
            "permissions": perms,
            "description": r.description,
        })
    return {"items": items}


@router.post("/roles", status_code=status.HTTP_201_CREATED)
def create_custom_role(
    body: RoleCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    r = IamRole(
        business_id=ctx.business_id,
        product_code="flowpilot-ai",
        name=body.name,
        scope="ORGANIZATION",
        is_system=False,
        description=body.description,
    )
    db.add(r)
    db.flush()
    for code in sorted(set(body.permissions)):
        db.add(IamRolePermission(role_id=r.id, permission_code=code))
    audit(db, "flowpilot.team.role_created", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_role", resource_id=r.id, meta={"name": r.name})
    db.commit()
    return {"id": str(r.id), "name": r.name, "permissions": body.permissions}


@router.patch("/roles/{role_id}")
def update_custom_role(
    role_id: uuid.UUID,
    body: RolePatchIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    r = db.scalar(
        select(IamRole).where(IamRole.id == role_id, IamRole.business_id == ctx.business_id, IamRole.scope == "ORGANIZATION")
    )
    if not r:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Custom role not found")
    if body.description is not None:
        r.description = body.description
    if body.permissions is not None:
        existing = list(db.scalars(select(IamRolePermission).where(IamRolePermission.role_id == r.id)).all())
        for e in existing:
            db.delete(e)
        db.flush()
        for code in sorted(set(body.permissions)):
            db.add(IamRolePermission(role_id=r.id, permission_code=code))
    audit(db, "flowpilot.team.permissions_updated", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="iam_role", resource_id=r.id)
    db.commit()
    return {"id": str(r.id), "name": r.name, "permissions": body.permissions}


@router.get("/permissions")
def get_permission_matrix(ctx: TenantContext = Depends(require("org:read"))):
    return {
        "modules": PERMISSION_MODULES,
        "actions": PERMISSION_ACTIONS,
    }


@router.get("/activity")
def get_team_activity(
    limit: int = Query(default=40, ge=1, le=200),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.business_id == ctx.business_id, AuditLog.action.like("flowpilot.team%"))
            .order_by(desc(AuditLog.created_at))
            .limit(limit)
        ).all()
    )
    return {
        "items": [
            {
                "id": str(l.id),
                "action": l.action,
                "actor_id": str(l.user_id) if l.user_id else "System",
                "resource_id": l.resource_id,
                "meta": l.meta or {},
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ]
    }
