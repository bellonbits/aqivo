"""Phase 5 Central Authorization API (/api/v1/authorization/*)."""
from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_auth
from app.core.database import get_db
from app.models.policy import AccessPolicy
from app.services.authz_service import evaluate_authorization, get_effective_permissions
from app.services.org_service import require_org_membership

router = APIRouter(prefix="/authorization", tags=["Authorization Engine"])


class AuthzCheckIn(BaseModel):
    action: str
    organization_id: uuid.UUID
    workspace_id: uuid.UUID | None = None
    product_code: str | None = None
    resource_organization_id: uuid.UUID | None = None
    resource_workspace_id: uuid.UUID | None = None
    context: dict[str, Any] = Field(default_factory=dict)


class PolicyCreateIn(BaseModel):
    organization_id: uuid.UUID
    name: str = Field(min_length=2, max_length=120)
    effect: str = Field(default="DENY", pattern="^(ALLOW|DENY)$")
    action_pattern: str = "*"
    resource_type: str = "*"
    conditions: dict[str, Any] = Field(default_factory=dict)
    priority: int = Field(default=100, ge=1, le=1000)


@router.post("/check")
async def check_authorization(body: AuthzCheckIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    allowed, reason = await evaluate_authorization(
        db,
        auth.user,
        body.action,
        organization_id=body.organization_id,
        workspace_id=body.workspace_id,
        product_code=body.product_code,
        resource_organization_id=body.resource_organization_id,
        resource_workspace_id=body.resource_workspace_id,
        context=body.context,
    )
    return {"allowed": allowed, "reason": reason}


@router.get("/my-permissions")
async def my_permissions(
    organization_id: uuid.UUID = Query(...),
    workspace_id: uuid.UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    perms = await get_effective_permissions(db, auth.user, organization_id, workspace_id)
    return {"organization_id": str(organization_id), "permissions": sorted(perms)}


@router.get("/policies")
async def list_policies(
    organization_id: uuid.UUID = Query(...),
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    await require_org_membership(db, organization_id, auth.user)
    rows = (
        await db.scalars(
            select(AccessPolicy).where(AccessPolicy.organization_id == organization_id).order_by(AccessPolicy.priority)
        )
    ).all()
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
async def create_policy(body: PolicyCreateIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, body.organization_id, auth.user, owner_only=True)
    pol = AccessPolicy(**body.model_dump())
    db.add(pol)
    await db.commit()
    await db.refresh(pol)
    return {"id": str(pol.id), "name": pol.name, "effect": pol.effect}


@router.delete("/policies/{policy_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_policy(policy_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    pol = await db.get(AccessPolicy, policy_id)
    if not pol:
        raise HTTPException(status_code=404, detail="Policy not found")
    await require_org_membership(db, pol.organization_id, auth.user, owner_only=True)
    await db.delete(pol)
    await db.commit()
