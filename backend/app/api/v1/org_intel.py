"""Phase 2: Organizations, Branches, Departments, Currencies, Invitations, and RBAC Scoping."""
import hashlib
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import AuthState, TenantContext, get_auth, require
from app.core.db import get_db
from app.models import (
    AuditLog,
    Branch,
    Business,
    BusinessMember,
    CurrencyRate,
    Department,
    MemberScope,
    OrganizationInvitation,
    User,
)
from app.models.enums import BusinessRole
from app.services.audit import audit

router = APIRouter(prefix="/org", tags=["org-intelligence"])

ALL_MODULES = [
    "overview",
    "financials",
    "sales_expenses",
    "ingestion",
    "forecasting",
    "reports",
    "ai_assistant",
    "organization",
]


# ── Schemas ──────────────────────────────────────────────────────────────────


class BranchIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=32)
    country: str = Field(default="KE", max_length=8)
    city: str = Field(default="", max_length=80)
    currency: str = Field(default="KES", max_length=8)
    is_headquarters: bool = False


class BranchPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    city: str | None = Field(default=None, max_length=80)
    currency: str | None = Field(default=None, max_length=8)
    is_headquarters: bool | None = None
    is_active: bool | None = None


class DepartmentIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=32)
    branch_id: uuid.UUID | None = None
    cost_center: str = Field(default="", max_length=40)


class DepartmentPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    branch_id: uuid.UUID | None = None
    cost_center: str | None = Field(default=None, max_length=40)
    is_active: bool | None = None


class InvitationIn(BaseModel):
    email: EmailStr
    role: BusinessRole = BusinessRole.BUSINESS_MANAGER
    branch_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None


class AcceptInviteIn(BaseModel):
    token: str = Field(min_length=16, max_length=128)


class CurrencyRateIn(BaseModel):
    base_currency: str = Field(min_length=3, max_length=8)
    quote_currency: str = Field(min_length=3, max_length=8)
    rate: Decimal = Field(gt=Decimal("0"))
    source: str = Field(default="manual", max_length=40)


class MemberScopePatch(BaseModel):
    branch_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    allowed_modules: list[str] = Field(default_factory=lambda: list(ALL_MODULES))


def _serialize_branch(b: Branch) -> dict:
    return {
        "id": str(b.id),
        "name": b.name,
        "code": b.code,
        "country": b.country,
        "city": b.city,
        "currency": b.currency,
        "is_headquarters": b.is_headquarters,
        "is_active": b.is_active,
        "created_at": b.created_at.isoformat() if b.created_at else None,
    }


def _serialize_department(d: Department) -> dict:
    return {
        "id": str(d.id),
        "branch_id": str(d.branch_id) if d.branch_id else None,
        "name": d.name,
        "code": d.code,
        "cost_center": d.cost_center,
        "is_active": d.is_active,
    }


# ── Workspaces / Organizations ───────────────────────────────────────────────


class WorkspaceIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    currency: str = Field(default="KES", max_length=8)
    country_code: str = Field(default="KE", max_length=2)
    city: str = Field(default="", max_length=120)


@router.get("/workspaces")
def list_workspaces(
    auth: AuthState = Depends(get_auth),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(BusinessMember, Business)
        .join(Business, BusinessMember.business_id == Business.id)
        .where(
            BusinessMember.user_id == auth.user.id,
            Business.deleted_at.is_(None),
        )
        .order_by(Business.created_at)
    ).all()
    return {
        "items": [
            {
                "id": str(b.id),
                "name": b.name,
                "slug": b.slug,
                "currency": b.currency,
                "country_code": b.country_code,
                "city": b.city,
                "role": m.role.value if hasattr(m.role, "value") else str(m.role),
                "is_current": str(b.id) == str(getattr(auth, "business_id", "")) if getattr(auth, "business_id", None) else False,
            }
            for m, b in rows
        ]
    }


@router.post("/workspaces", status_code=status.HTTP_201_CREATED)
def create_workspace(
    body: WorkspaceIn,
    auth: AuthState = Depends(get_auth),
    db: Session = Depends(get_db),
):
    base_slug = re.sub(r"[^a-z0-9]+", "-", body.name.lower()).strip("-")[:45] or "workspace"
    slug = f"{base_slug}-{secrets.token_hex(3)}"
    biz = Business(
        name=body.name.strip(),
        slug=slug,
        industry="analytics",
        category="Enterprise Analytics",
        country_code=body.country_code.upper(),
        currency=body.currency.upper(),
        city=body.city.strip(),
    )
    db.add(biz)
    db.flush()

    db.add(
        BusinessMember(
            business_id=biz.id,
            user_id=auth.user.id,
            role=BusinessRole.BUSINESS_OWNER,
        )
    )
    db.add(
        Branch(
            business_id=biz.id,
            name="Headquarters",
            code="HQ",
            country=body.country_code.upper(),
            city=body.city.strip(),
            currency=body.currency.upper(),
            is_headquarters=True,
        )
    )
    audit(
        db,
        "org.workspace.create",
        user_id=auth.user.id,
        business_id=biz.id,
        resource_type="business",
        resource_id=biz.id,
        meta={"name": biz.name, "currency": biz.currency},
    )
    db.commit()
    return {
        "id": str(biz.id),
        "name": biz.name,
        "slug": biz.slug,
        "currency": biz.currency,
        "country_code": biz.country_code,
        "city": biz.city,
        "role": BusinessRole.BUSINESS_OWNER.value,
    }


# ── Branches ─────────────────────────────────────────────────────────────────


@router.get("/branches")
def list_branches(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Branch)
        .where(Branch.business_id == ctx.business_id, Branch.deleted_at.is_(None))
        .order_by(Branch.is_headquarters.desc(), Branch.created_at.asc())
    ).all()
    return {"items": [_serialize_branch(b) for b in rows]}


@router.post("/branches", status_code=status.HTTP_201_CREATED)
def create_branch(
    body: BranchIn,
    ctx: TenantContext = Depends(require("branches:manage")),
    db: Session = Depends(get_db),
):
    code = body.code.strip().upper()
    exists = db.scalar(
        select(Branch).where(Branch.business_id == ctx.business_id, Branch.code == code, Branch.deleted_at.is_(None))
    )
    if exists:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Branch code {code} already exists")
    branch = Branch(
        business_id=ctx.business_id,
        name=body.name.strip(),
        code=code,
        country=body.country.strip().upper(),
        city=body.city.strip(),
        currency=body.currency.strip().upper(),
        is_headquarters=body.is_headquarters,
    )
    db.add(branch)
    db.flush()
    audit(db, "branch.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="branch", resource_id=branch.id, meta={"code": code})
    db.commit()
    db.refresh(branch)
    return _serialize_branch(branch)


@router.patch("/branches/{branch_id}")
def update_branch(
    branch_id: uuid.UUID,
    body: BranchPatch,
    ctx: TenantContext = Depends(require("branches:manage")),
    db: Session = Depends(get_db),
):
    branch = db.scalar(
        select(Branch).where(Branch.id == branch_id, Branch.business_id == ctx.business_id, Branch.deleted_at.is_(None))
    )
    if not branch:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Branch not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(branch, k, v.strip().upper() if k == "currency" and isinstance(v, str) else v)
    audit(db, "branch.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="branch", resource_id=branch.id)
    db.commit()
    db.refresh(branch)
    return _serialize_branch(branch)


@router.delete("/branches/{branch_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_branch(
    branch_id: uuid.UUID,
    ctx: TenantContext = Depends(require("branches:manage")),
    db: Session = Depends(get_db),
):
    branch = db.scalar(
        select(Branch).where(Branch.id == branch_id, Branch.business_id == ctx.business_id, Branch.deleted_at.is_(None))
    )
    if not branch:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Branch not found")
    branch.deleted_at = datetime.now(timezone.utc)
    branch.is_active = False
    audit(db, "branch.delete", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="branch", resource_id=branch.id)
    db.commit()


# ── Departments ──────────────────────────────────────────────────────────────


@router.get("/departments")
def list_departments(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Department)
        .where(Department.business_id == ctx.business_id, Department.deleted_at.is_(None))
        .order_by(Department.created_at.asc())
    ).all()
    return {"items": [_serialize_department(d) for d in rows]}


@router.post("/departments", status_code=status.HTTP_201_CREATED)
def create_department(
    body: DepartmentIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    if body.branch_id:
        b = db.scalar(
            select(Branch).where(Branch.id == body.branch_id, Branch.business_id == ctx.business_id, Branch.deleted_at.is_(None))
        )
        if not b:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Branch not found")
    code = body.code.strip().upper()
    exists = db.scalar(
        select(Department).where(
            Department.business_id == ctx.business_id, Department.code == code, Department.deleted_at.is_(None)
        )
    )
    if exists:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Department code {code} already exists")
    dept = Department(
        business_id=ctx.business_id,
        branch_id=body.branch_id,
        name=body.name.strip(),
        code=code,
        cost_center=body.cost_center.strip(),
    )
    db.add(dept)
    db.flush()
    audit(db, "department.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="department", resource_id=dept.id, meta={"code": code})
    db.commit()
    db.refresh(dept)
    return _serialize_department(dept)


@router.patch("/departments/{dept_id}")
def update_department(
    dept_id: uuid.UUID,
    body: DepartmentPatch,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    dept = db.scalar(
        select(Department).where(
            Department.id == dept_id, Department.business_id == ctx.business_id, Department.deleted_at.is_(None)
        )
    )
    if not dept:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Department not found")
    if body.branch_id:
        b = db.scalar(
            select(Branch).where(Branch.id == body.branch_id, Branch.business_id == ctx.business_id, Branch.deleted_at.is_(None))
        )
        if not b:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Branch not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(dept, k, v)
    audit(db, "department.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="department", resource_id=dept.id)
    db.commit()
    db.refresh(dept)
    return _serialize_department(dept)


@router.delete("/departments/{dept_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_department(
    dept_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    dept = db.scalar(
        select(Department).where(
            Department.id == dept_id, Department.business_id == ctx.business_id, Department.deleted_at.is_(None)
        )
    )
    if not dept:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Department not found")
    dept.deleted_at = datetime.now(timezone.utc)
    dept.is_active = False
    audit(db, "department.delete", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="department", resource_id=dept.id)
    db.commit()


# ── Invitations & Member Scoping ─────────────────────────────────────────────


@router.get("/invitations")
def list_invitations(
    ctx: TenantContext = Depends(require("members:manage")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(OrganizationInvitation)
        .where(OrganizationInvitation.business_id == ctx.business_id)
        .order_by(desc(OrganizationInvitation.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(inv.id),
                "email": inv.email,
                "role": inv.role,
                "branch_id": str(inv.branch_id) if inv.branch_id else None,
                "department_id": str(inv.department_id) if inv.department_id else None,
                "status": inv.status,
                "expires_at": inv.expires_at.isoformat(),
                "created_at": inv.created_at.isoformat() if inv.created_at else None,
            }
            for inv in rows
        ]
    }


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
def create_invitation(
    body: InvitationIn,
    ctx: TenantContext = Depends(require("members:manage")),
    db: Session = Depends(get_db),
):
    if body.role == BusinessRole.BUSINESS_OWNER and ctx.role != BusinessRole.BUSINESS_OWNER:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only owners can invite another owner")
    raw_token = secrets.token_urlsafe(24)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    inv = OrganizationInvitation(
        business_id=ctx.business_id,
        email=body.email.lower(),
        role=body.role.value,
        branch_id=body.branch_id,
        department_id=body.department_id,
        token_hash=token_hash,
        status="PENDING",
        invited_by_id=ctx.user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(inv)
    db.flush()
    audit(db, "invitation.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="invitation", resource_id=inv.id, meta={"email": inv.email, "role": inv.role})
    db.commit()
    return {
        "id": str(inv.id),
        "email": inv.email,
        "role": inv.role,
        "status": inv.status,
        "invite_token": raw_token,
        "expires_at": inv.expires_at.isoformat(),
    }


@router.post("/invitations/{inv_id}/revoke")
def revoke_invitation(
    inv_id: uuid.UUID,
    ctx: TenantContext = Depends(require("members:manage")),
    db: Session = Depends(get_db),
):
    inv = db.scalar(
        select(OrganizationInvitation).where(
            OrganizationInvitation.id == inv_id, OrganizationInvitation.business_id == ctx.business_id
        )
    )
    if not inv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation not found")
    inv.status = "REVOKED"
    audit(db, "invitation.revoke", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="invitation", resource_id=inv.id)
    db.commit()
    return {"id": str(inv.id), "status": inv.status}


@router.post("/invitations/accept")
def accept_invitation(
    body: AcceptInviteIn,
    auth: AuthState = Depends(get_auth),
    db: Session = Depends(get_db),
):
    token_hash = hashlib.sha256(body.token.encode()).hexdigest()
    inv = db.scalar(select(OrganizationInvitation).where(OrganizationInvitation.token_hash == token_hash))
    if not inv or inv.status != "PENDING":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invalid or already used invitation")
    if inv.expires_at.replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        inv.status = "EXPIRED"
        db.commit()
        raise HTTPException(status.HTTP_410_GONE, "Invitation has expired")
    if auth.user.email and auth.user.email.lower() != inv.email.lower():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Invitation email does not match signed-in user")

    member = db.scalar(
        select(BusinessMember).where(
            BusinessMember.business_id == inv.business_id, BusinessMember.user_id == auth.user.id
        )
    )
    if not member:
        member = BusinessMember(business_id=inv.business_id, user_id=auth.user.id, role=inv.role, is_active=True)
        db.add(member)
        db.flush()
    else:
        member.role = inv.role
        member.is_active = True

    if inv.branch_id or inv.department_id:
        scope = db.scalar(select(MemberScope).where(MemberScope.member_id == member.id))
        if not scope:
            scope = MemberScope(
                business_id=inv.business_id,
                member_id=member.id,
                branch_id=inv.branch_id,
                department_id=inv.department_id,
                allowed_modules=list(ALL_MODULES),
            )
            db.add(scope)

    inv.status = "ACCEPTED"
    inv.accepted_at = datetime.now(timezone.utc)
    audit(db, "invitation.accept", user_id=auth.user.id, business_id=inv.business_id, resource_type="member", resource_id=member.id)
    db.commit()
    return {"business_id": str(inv.business_id), "role": member.role, "status": "ACCEPTED"}


@router.get("/members")
def list_members(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(BusinessMember, User)
        .join(User, User.id == BusinessMember.user_id)
        .where(BusinessMember.business_id == ctx.business_id, BusinessMember.is_active.is_(True))
    ).all()
    scopes = {
        s.member_id: s
        for s in db.scalars(select(MemberScope).where(MemberScope.business_id == ctx.business_id)).all()
    }
    return {
        "items": [
            {
                "id": str(m.id),
                "user_id": str(u.id),
                "full_name": u.full_name,
                "email": u.email,
                "role": m.role,
                "branch_id": str(scopes[m.id].branch_id) if m.id in scopes and scopes[m.id].branch_id else None,
                "department_id": str(scopes[m.id].department_id) if m.id in scopes and scopes[m.id].department_id else None,
                "allowed_modules": scopes[m.id].allowed_modules if m.id in scopes else list(ALL_MODULES),
            }
            for m, u in rows
        ]
    }


@router.patch("/members/{member_id}/scope")
def update_member_scope(
    member_id: uuid.UUID,
    body: MemberScopePatch,
    ctx: TenantContext = Depends(require("members:manage")),
    db: Session = Depends(get_db),
):
    member = db.scalar(
        select(BusinessMember).where(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business_id)
    )
    if not member:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    invalid = [m for m in body.allowed_modules if m not in ALL_MODULES]
    if invalid:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Unknown modules: {', '.join(invalid)}")
    scope = db.scalar(
        select(MemberScope).where(MemberScope.member_id == member.id, MemberScope.business_id == ctx.business_id)
    )
    if not scope:
        scope = MemberScope(business_id=ctx.business_id, member_id=member.id)
        db.add(scope)
    scope.branch_id = body.branch_id
    scope.department_id = body.department_id
    scope.allowed_modules = body.allowed_modules
    audit(db, "member.scope_update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="member", resource_id=member.id, meta={"modules": body.allowed_modules})
    db.commit()
    return {
        "member_id": str(member.id),
        "branch_id": str(scope.branch_id) if scope.branch_id else None,
        "department_id": str(scope.department_id) if scope.department_id else None,
        "allowed_modules": scope.allowed_modules,
    }


# ── Multi-Currency Exchange Rates ────────────────────────────────────────────


@router.get("/currencies")
def list_currency_rates(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(CurrencyRate)
        .where(CurrencyRate.business_id == ctx.business_id)
        .order_by(desc(CurrencyRate.effective_at))
    ).all()
    return {
        "base_currency": ctx.business.currency,
        "items": [
            {
                "id": str(r.id),
                "base_currency": r.base_currency,
                "quote_currency": r.quote_currency,
                "rate": str(r.rate),
                "effective_at": r.effective_at.isoformat(),
                "source": r.source,
            }
            for r in rows
        ],
    }


@router.post("/currencies", status_code=status.HTTP_201_CREATED)
def upsert_currency_rate(
    body: CurrencyRateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    row = CurrencyRate(
        business_id=ctx.business_id,
        base_currency=body.base_currency.strip().upper(),
        quote_currency=body.quote_currency.strip().upper(),
        rate=body.rate,
        effective_at=datetime.now(timezone.utc),
        source=body.source.strip(),
    )
    db.add(row)
    db.flush()
    audit(
        db,
        "currency_rate.create",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="currency_rate",
        resource_id=row.id,
        meta={"pair": f"{row.base_currency}/{row.quote_currency}", "rate": str(row.rate)},
    )
    db.commit()
    return {
        "id": str(row.id),
        "base_currency": row.base_currency,
        "quote_currency": row.quote_currency,
        "rate": str(row.rate),
        "effective_at": row.effective_at.isoformat(),
        "source": row.source,
    }


# ── Organization Audit Logs ──────────────────────────────────────────────────


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.business_id == ctx.business_id)
        .order_by(desc(AuditLog.created_at))
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": str(a.id),
                "action": a.action,
                "target_type": a.resource_type,
                "target_id": a.resource_id,
                "actor_user_id": str(a.user_id) if a.user_id else None,
                "details": a.meta,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }
