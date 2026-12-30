"""Phase 4 RBAC & Permission Registry API (/api/v1/permissions, /api/v1/roles/*)."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_auth
from app.core.database import get_db
from app.models.rbac import Permission, Role
from app.services.org_service import require_org_membership
from app.services.rbac_service import (
    assign_role_to_user,
    create_custom_role,
    ensure_rbac_defaults,
    get_role_permissions,
    replace_role_permissions,
)

router = APIRouter(tags=["RBAC & Permissions"])


class RoleCreateIn(BaseModel):
    organization_id: uuid.UUID
    workspace_id: uuid.UUID | None = None
    name: str = Field(min_length=2, max_length=80)
    scope: str = Field(default="ORGANIZATION", pattern="^(ORGANIZATION|WORKSPACE|PLATFORM)$")
    parent_role_id: uuid.UUID | None = None
    description: str = ""
    permissions: list[str] = Field(default_factory=list)


class RolePatchIn(BaseModel):
    name: str | None = None
    description: str | None = None


class RolePermsPutIn(BaseModel):
    permissions: list[str]


class AssignRoleIn(BaseModel):
    organization_id: uuid.UUID
    user_id: uuid.UUID
    role_id: uuid.UUID
    workspace_id: uuid.UUID | None = None


@router.get("/permissions")
async def list_permissions(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await ensure_rbac_defaults(db)
    rows = (await db.scalars(select(Permission).order_by(Permission.key))).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "key": p.key,
                "description": p.description,
                "product_namespace": p.product_namespace,
                "resource_type": p.resource_type,
                "action": p.action,
                "risk_classification": p.risk_classification,
            }
            for p in rows
        ]
    }


@router.get("/roles")
async def list_roles(
    organization_id: uuid.UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    await ensure_rbac_defaults(db)
    if organization_id:
        await require_org_membership(db, organization_id, auth.user)
        rows = (await db.scalars(select(Role).where((Role.is_system.is_(True)) | (Role.organization_id == organization_id)))).all()
    else:
        rows = (await db.scalars(select(Role).where(Role.is_system.is_(True)))).all()
    out = []
    for r in rows:
        if r.scope == "PLATFORM":
            continue
        perms = sorted(await get_role_permissions(db, r.id))
        out.append({"id": str(r.id), "name": r.name, "scope": r.scope, "is_system": r.is_system, "permissions": perms})
    return {"items": out}


@router.post("/roles", status_code=status.HTTP_201_CREATED)
async def post_role(body: RoleCreateIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    role = await create_custom_role(
        db,
        body.organization_id,
        auth.user,
        body.name,
        body.scope,
        body.permissions,
        body.parent_role_id,
        body.workspace_id,
        body.description,
    )
    return {"id": str(role.id), "name": role.name, "scope": role.scope, "permissions": sorted(await get_role_permissions(db, role.id))}


@router.get("/roles/{role_id}")
async def get_role(role_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    role = await db.get(Role, role_id)
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.organization_id:
        await require_org_membership(db, role.organization_id, auth.user)
    return {"id": str(role.id), "name": role.name, "scope": role.scope, "is_system": role.is_system, "permissions": sorted(await get_role_permissions(db, role.id))}


@router.patch("/roles/{role_id}")
async def patch_role(role_id: uuid.UUID, body: RolePatchIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    role = await db.get(Role, role_id)
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.is_system:
        raise HTTPException(status_code=403, detail="System roles cannot be modified")
    if role.organization_id:
        await require_org_membership(db, role.organization_id, auth.user, owner_only=True)
    if body.name is not None:
        role.name = body.name
    if body.description is not None:
        role.description = body.description
    await db.commit()
    return {"id": str(role.id), "name": role.name}


@router.delete("/roles/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_role(role_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    role = await db.get(Role, role_id)
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.is_system:
        raise HTTPException(status_code=403, detail="System roles cannot be deleted")
    if role.organization_id:
        await require_org_membership(db, role.organization_id, auth.user, owner_only=True)
    await db.delete(role)
    await db.commit()


@router.put("/roles/{role_id}/permissions")
async def put_role_permissions(role_id: uuid.UUID, body: RolePermsPutIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    role = await replace_role_permissions(db, role_id, auth.user, body.permissions)
    return {"id": str(role.id), "permissions": sorted(await get_role_permissions(db, role.id))}


@router.post("/roles/assign", status_code=status.HTTP_201_CREATED)
async def post_assign_role(body: AssignRoleIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    ur = await assign_role_to_user(db, body.organization_id, auth.user, body.user_id, body.role_id, body.workspace_id)
    return {"id": str(ur.id), "user_id": str(ur.user_id), "role_id": str(ur.role_id)}
