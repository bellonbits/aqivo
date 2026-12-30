"""Phase 3 Service: Organizations, Workspaces, Products, Memberships, and Invitations."""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import generate_opaque_token, hash_opaque_token
from app.models.auth import User
from app.models.org import (
    Invitation,
    Membership,
    Organization,
    OrganizationProduct,
    Product,
    Workspace,
    WorkspaceMembership,
)

DEFAULT_PRODUCTS = [
    ("aqivo-analytics", "Aqivo Analytics", "Business intelligence and financial analytics"),
    ("aqivo-teams", "Aqivo Teams", "Engineering competency and technical assessment"),
    ("aqivo-store", "Aqivo Store", "E-commerce and digital storefront platform"),
    ("unitflow", "Unitflow", "Property and rental management platform"),
    ("aqivo-voice", "Aqivo Voice", "Conversational Voice AI infrastructure"),
    ("aqivo-automate", "Aqivo Automate", "Governed business workflow automation"),
]


def _slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return s or f"org-{uuid.uuid4().hex[:6]}"


async def ensure_default_products(db: AsyncSession) -> list[Product]:
    existing = {p.code: p for p in (await db.scalars(select(Product))).all()}
    for code, name, desc in DEFAULT_PRODUCTS:
        if code not in existing:
            p = Product(code=code, name=name, description=desc)
            db.add(p)
            existing[code] = p
    await db.commit()
    return list(existing.values())


async def require_org_membership(db: AsyncSession, org_id: uuid.UUID, user: User, owner_only: bool = False) -> Membership:
    m = await db.scalar(
        select(Membership).where(
            Membership.organization_id == org_id,
            Membership.user_id == user.id,
            Membership.status == "ACTIVE",
        )
    )
    if not m:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this organization")
    if owner_only and not m.is_owner:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Organization owner privileges required")
    return m


async def create_organization(db: AsyncSession, owner: User, name: str, slug: str | None = None) -> tuple[Organization, Workspace]:
    await ensure_default_products(db)
    final_slug = _slugify(slug or name)
    if await db.scalar(select(Organization).where(Organization.slug == final_slug)):
        final_slug = f"{final_slug}-{uuid.uuid4().hex[:4]}"

    org = Organization(name=name.strip(), slug=final_slug, status="ACTIVE")
    db.add(org)
    await db.flush()

    db.add(Membership(organization_id=org.id, user_id=owner.id, status="ACTIVE", is_owner=True))

    ws = Workspace(organization_id=org.id, name="Default Workspace", slug="default", is_active=True)
    db.add(ws)
    await db.flush()
    db.add(WorkspaceMembership(workspace_id=ws.id, user_id=owner.id, is_active=True))

    await db.commit()
    await db.refresh(org)
    await db.refresh(ws)
    return org, ws


async def list_user_organizations(db: AsyncSession, user: User) -> list[Organization]:
    mships = (await db.scalars(select(Membership).where(Membership.user_id == user.id, Membership.status == "ACTIVE"))).all()
    org_ids = [m.organization_id for m in mships]
    if not org_ids:
        return []
    return list((await db.scalars(select(Organization).where(Organization.id.in_(org_ids), Organization.deleted_at.is_(None)))).all())


async def create_workspace(db: AsyncSession, org_id: uuid.UUID, actor: User, name: str, slug: str | None = None) -> Workspace:
    await require_org_membership(db, org_id, actor, owner_only=True)
    ws_slug = _slugify(slug or name)
    if await db.scalar(select(Workspace).where(Workspace.organization_id == org_id, Workspace.slug == ws_slug)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Workspace slug already exists in organization")
    ws = Workspace(organization_id=org_id, name=name.strip(), slug=ws_slug, is_active=True)
    db.add(ws)
    await db.flush()
    db.add(WorkspaceMembership(workspace_id=ws.id, user_id=actor.id, is_active=True))
    await db.commit()
    await db.refresh(ws)
    return ws


async def set_org_product(db: AsyncSession, org_id: uuid.UUID, actor: User, product_code: str, is_enabled: bool, plan_tier: str) -> OrganizationProduct:
    await require_org_membership(db, org_id, actor, owner_only=True)
    await ensure_default_products(db)
    prod = await db.scalar(select(Product).where(Product.code == product_code))
    if not prod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    op = await db.scalar(select(OrganizationProduct).where(OrganizationProduct.organization_id == org_id, OrganizationProduct.product_id == prod.id))
    if not op:
        op = OrganizationProduct(organization_id=org_id, product_id=prod.id, is_enabled=is_enabled, plan_tier=plan_tier)
        db.add(op)
    else:
        op.is_enabled = is_enabled
        op.plan_tier = plan_tier
    await db.commit()
    await db.refresh(op)
    return op


async def create_invitation(db: AsyncSession, org_id: uuid.UUID, actor: User, email: str, workspace_id: uuid.UUID | None = None) -> tuple[Invitation, str]:
    await require_org_membership(db, org_id, actor, owner_only=True)
    if workspace_id:
        ws = await db.scalar(select(Workspace).where(Workspace.id == workspace_id, Workspace.organization_id == org_id))
        if not ws:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found in organization")
    raw_tok = generate_opaque_token("aqv_inv")
    inv = Invitation(
        organization_id=org_id,
        workspace_id=workspace_id,
        email=email.strip().lower(),
        token_hash=hash_opaque_token(raw_tok),
        status="PENDING",
        invited_by_id=actor.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(inv)
    await db.commit()
    await db.refresh(inv)
    return inv, raw_tok


async def accept_invitation(db: AsyncSession, raw_token: str, user: User) -> Membership:
    now = datetime.now(timezone.utc)
    inv = await db.scalar(select(Invitation).where(Invitation.token_hash == hash_opaque_token(raw_token)))
    if not inv or inv.status != "PENDING":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or already used invitation")
    exp = inv.expires_at.replace(tzinfo=timezone.utc) if inv.expires_at.tzinfo is None else inv.expires_at
    if exp < now:
        inv.status = "EXPIRED"
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invitation expired")
    if inv.email != user.email.lower():
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invitation email does not match authenticated user")

    inv.status = "ACCEPTED"
    m = await db.scalar(select(Membership).where(Membership.organization_id == inv.organization_id, Membership.user_id == user.id))
    if not m:
        m = Membership(organization_id=inv.organization_id, user_id=user.id, status="ACTIVE", is_owner=False)
        db.add(m)
    if inv.workspace_id:
        wm = await db.scalar(select(WorkspaceMembership).where(WorkspaceMembership.workspace_id == inv.workspace_id, WorkspaceMembership.user_id == user.id))
        if not wm:
            db.add(WorkspaceMembership(workspace_id=inv.workspace_id, user_id=user.id, is_active=True))
    await db.commit()
    await db.refresh(m)
    return m
