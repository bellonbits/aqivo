"""Phase 3 Organizations, Workspaces, Products & Memberships API."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_auth
from app.core.config import get_settings
from app.core.database import get_db
from app.models.auth import User
from app.models.org import Membership, Organization, OrganizationProduct, Product, Workspace, WorkspaceMembership
from app.services.org_service import (
    accept_invitation,
    create_invitation,
    create_organization,
    create_workspace,
    ensure_default_products,
    list_user_organizations,
    require_org_membership,
    set_org_product,
)

router = APIRouter(tags=["Organizations & Workspaces"])


class OrgCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    slug: str | None = None


class WorkspaceCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    slug: str | None = None


class OrgProductIn(BaseModel):
    is_enabled: bool = True
    plan_tier: str = Field(default="STANDARD", max_length=32)


class InviteIn(BaseModel):
    email: EmailStr
    workspace_id: uuid.UUID | None = None


class AcceptInviteIn(BaseModel):
    token: str = Field(min_length=10)


@router.get("/products")
async def list_products(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    items = await ensure_default_products(db)
    return {"items": [{"id": str(p.id), "code": p.code, "name": p.name, "description": p.description} for p in items]}


@router.get("/organizations")
async def get_organizations(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    orgs = await list_user_organizations(db, auth.user)
    return {"items": [{"id": str(o.id), "name": o.name, "slug": o.slug, "status": o.status} for o in orgs]}


@router.post("/organizations", status_code=status.HTTP_201_CREATED)
async def post_organization(body: OrgCreateIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    org, ws = await create_organization(db, auth.user, body.name, body.slug)
    return {
        "organization": {"id": str(org.id), "name": org.name, "slug": org.slug, "status": org.status},
        "default_workspace": {"id": str(ws.id), "name": ws.name, "slug": ws.slug},
    }


@router.get("/organizations/{org_id}")
async def get_organization(org_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, org_id, auth.user)
    org = await db.get(Organization, org_id)
    if not org or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Organization not found")
    return {"id": str(org.id), "name": org.name, "slug": org.slug, "status": org.status}


@router.get("/organizations/{org_id}/workspaces")
async def get_workspaces(org_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, org_id, auth.user)
    rows = (await db.scalars(select(Workspace).where(Workspace.organization_id == org_id))).all()
    return {"items": [{"id": str(w.id), "name": w.name, "slug": w.slug, "is_active": w.is_active} for w in rows]}


@router.post("/organizations/{org_id}/workspaces", status_code=status.HTTP_201_CREATED)
async def post_workspace(org_id: uuid.UUID, body: WorkspaceCreateIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    ws = await create_workspace(db, org_id, auth.user, body.name, body.slug)
    return {"id": str(ws.id), "organization_id": str(ws.organization_id), "name": ws.name, "slug": ws.slug}


@router.get("/organizations/{org_id}/products")
async def get_org_products(org_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, org_id, auth.user)
    ops = (await db.scalars(select(OrganizationProduct).where(OrganizationProduct.organization_id == org_id))).all()
    prods = {p.id: p for p in (await db.scalars(select(Product))).all()}
    return {
        "items": [
            {
                "product_code": prods[op.product_id].code if op.product_id in prods else "",
                "is_enabled": op.is_enabled,
                "plan_tier": op.plan_tier,
            }
            for op in ops
        ]
    }


@router.put("/organizations/{org_id}/products/{product_code}")
async def put_org_product(org_id: uuid.UUID, product_code: str, body: OrgProductIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    op = await set_org_product(db, org_id, auth.user, product_code, body.is_enabled, body.plan_tier)
    return {"organization_id": str(org_id), "product_code": product_code, "is_enabled": op.is_enabled, "plan_tier": op.plan_tier}


@router.get("/organizations/{org_id}/members")
async def get_org_members(org_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, org_id, auth.user)
    mships = (await db.scalars(select(Membership).where(Membership.organization_id == org_id))).all()
    out = []
    for m in mships:
        u = await db.get(User, m.user_id)
        if u:
            out.append({"user_id": str(u.id), "email": u.email, "full_name": u.full_name, "status": m.status, "is_owner": m.is_owner})
    return {"items": out}


@router.post("/organizations/{org_id}/invitations", status_code=status.HTTP_201_CREATED)
async def post_invitation(org_id: uuid.UUID, body: InviteIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    inv, raw_tok = await create_invitation(db, org_id, auth.user, body.email, body.workspace_id)
    out = {"id": str(inv.id), "email": inv.email, "status": inv.status}
    if get_settings().environment != "production":
        out["invite_token"] = raw_tok
    return out


@router.post("/invitations/accept")
async def post_accept_invitation(body: AcceptInviteIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    m = await accept_invitation(db, body.token, auth.user)
    return {"organization_id": str(m.organization_id), "status": m.status, "is_owner": m.is_owner}
