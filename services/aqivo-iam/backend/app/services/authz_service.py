"""Phase 5 Central Authorization Engine: RBAC + ABAC + Tenant/Workspace/Product/Resource Isolation."""
from __future__ import annotations

import uuid
from typing import Any

from fastapi import Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_auth
from app.core.database import get_db
from app.models.auth import User
from app.models.org import Membership, OrganizationProduct, Product, WorkspaceMembership
from app.models.policy import AccessPolicy
from app.models.rbac import UserRole
from app.services.rbac_service import ALL_KEYS, get_role_permissions


async def get_effective_permissions(
    db: AsyncSession,
    user: User,
    organization_id: uuid.UUID,
    workspace_id: uuid.UUID | None = None,
) -> set[str]:
    membership = await db.scalar(
        select(Membership).where(
            Membership.organization_id == organization_id,
            Membership.user_id == user.id,
            Membership.status == "ACTIVE",
        )
    )
    if not membership:
        return set()
    if membership.is_owner:
        return set(ALL_KEYS)

    perms: set[str] = set()
    assignments = (
        await db.scalars(
            select(UserRole).where(
                UserRole.user_id == user.id,
                UserRole.organization_id == organization_id,
            )
        )
    ).all()
    for a in assignments:
        if workspace_id is not None and a.workspace_id is not None and a.workspace_id != workspace_id:
            continue
        perms |= await get_role_permissions(db, a.role_id)
    return perms


async def evaluate_authorization(
    db: AsyncSession,
    user: User | None,
    action: str,
    *,
    organization_id: uuid.UUID,
    workspace_id: uuid.UUID | None = None,
    product_code: str | None = None,
    resource_organization_id: uuid.UUID | None = None,
    resource_workspace_id: uuid.UUID | None = None,
    context: dict[str, Any] | None = None,
) -> tuple[bool, str]:
    """8-step default-deny central authorization evaluation."""
    # 1. Authenticated & 2. Active
    if not user or not user.is_active or user.deleted_at is not None:
        return False, "Identity is unauthenticated or inactive"

    # 3. Organization membership exists
    membership = await db.scalar(
        select(Membership).where(
            Membership.organization_id == organization_id,
            Membership.user_id == user.id,
            Membership.status == "ACTIVE",
        )
    )
    if not membership:
        return False, "Organization membership required"

    # 4. Workspace accessible (if specified)
    if workspace_id is not None and not membership.is_owner:
        wm = await db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace_id,
                WorkspaceMembership.user_id == user.id,
                WorkspaceMembership.is_active.is_(True),
            )
        )
        if not wm:
            return False, "Workspace access denied"

    # 5. Product enabled for organization (if specified)
    if product_code:
        prod = await db.scalar(select(Product).where(Product.code == product_code))
        if not prod:
            return False, f"Unknown product: {product_code}"
        op = await db.scalar(
            select(OrganizationProduct).where(
                OrganizationProduct.organization_id == organization_id,
                OrganizationProduct.product_id == prod.id,
                OrganizationProduct.is_enabled.is_(True),
            )
        )
        if not op:
            return False, f"Product '{product_code}' is not enabled for this organization"

    # 6. Required RBAC permission
    eff_perms = await get_effective_permissions(db, user, organization_id, workspace_id)
    if action not in eff_perms:
        return False, f"Missing permission: {action}"

    # 7. Resource tenant & workspace ownership
    if resource_organization_id is not None and resource_organization_id != organization_id:
        return False, "Tenant isolation violation: resource belongs to another organization"
    if resource_workspace_id is not None and workspace_id is not None and resource_workspace_id != workspace_id:
        return False, "Workspace isolation violation: resource belongs to another workspace"

    # 8. ABAC Access Policies (DENY overrides)
    ctx = context or {}
    policies = (
        await db.scalars(
            select(AccessPolicy)
            .where(AccessPolicy.organization_id == organization_id, AccessPolicy.is_active.is_(True))
            .order_by(AccessPolicy.priority)
        )
    ).all()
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


def require_permission(action: str, product_code: str | None = None):
    async def _dep(
        organization_id: uuid.UUID = Query(...),
        workspace_id: uuid.UUID | None = Query(default=None),
        auth: AuthContext = Depends(get_current_auth),
        db: AsyncSession = Depends(get_db),
    ) -> AuthContext:
        allowed, reason = await evaluate_authorization(
            db,
            auth.user,
            action,
            organization_id=organization_id,
            workspace_id=workspace_id,
            product_code=product_code,
        )
        if not allowed:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reason)
        return auth

    return _dep
