"""Phase 4 RBAC Service: Permission registry, default system roles, custom roles, inheritance, and escalation guards."""
from __future__ import annotations

import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth import User
from app.models.rbac import Permission, Role, RoleAssignmentHistory, RolePermission, UserRole
from app.services.org_service import require_org_membership

PERMISSION_REGISTRY: list[tuple[str, str, str, str, str, str]] = [
    ("users.view", "View users", "iam", "users", "view", "LOW"),
    ("users.create", "Create users", "iam", "users", "create", "MEDIUM"),
    ("users.update", "Update users", "iam", "users", "update", "MEDIUM"),
    ("users.delete", "Delete users", "iam", "users", "delete", "HIGH"),
    ("users.invite", "Invite users", "iam", "users", "invite", "MEDIUM"),
    ("roles.view", "View roles", "iam", "roles", "view", "LOW"),
    ("roles.create", "Create custom roles", "iam", "roles", "create", "HIGH"),
    ("roles.update", "Edit roles", "iam", "roles", "update", "HIGH"),
    ("roles.delete", "Delete custom roles", "iam", "roles", "delete", "HIGH"),
    ("roles.assign", "Assign user roles", "iam", "roles", "assign", "CRITICAL"),
    ("sessions.view", "View active sessions", "iam", "sessions", "view", "LOW"),
    ("sessions.revoke", "Revoke sessions", "iam", "sessions", "revoke", "HIGH"),
    ("organizations.view", "View organization details", "iam", "organizations", "view", "LOW"),
    ("organizations.update", "Update organization settings", "iam", "organizations", "update", "HIGH"),
    ("organizations.delete", "Delete organization", "iam", "organizations", "delete", "CRITICAL"),
    ("workspaces.view", "View workspaces", "iam", "workspaces", "view", "LOW"),
    ("workspaces.create", "Create workspaces", "iam", "workspaces", "create", "MEDIUM"),
    ("workspaces.update", "Update workspaces", "iam", "workspaces", "update", "MEDIUM"),
    ("workspaces.delete", "Delete workspaces", "iam", "workspaces", "delete", "HIGH"),
    ("analytics.view", "View analytics dashboards", "analytics", "analytics", "view", "LOW"),
    ("analytics.create", "Create dashboards and metrics", "analytics", "analytics", "create", "MEDIUM"),
    ("analytics.export", "Export analytics data", "analytics", "analytics", "export", "MEDIUM"),
    ("billing.view", "View billing and invoices", "billing", "billing", "view", "LOW"),
    ("billing.manage", "Manage billing and plans", "billing", "billing", "manage", "CRITICAL"),
    ("settings.view", "View security settings", "iam", "settings", "view", "LOW"),
    ("settings.update", "Update security settings", "iam", "settings", "update", "HIGH"),
    ("audit_logs.view", "View immutable audit logs", "iam", "audit_logs", "view", "MEDIUM"),
]

ALL_KEYS = [p[0] for p in PERMISSION_REGISTRY]

SYSTEM_ROLES: list[dict[str, Any]] = [
    {"name": "Platform Super Admin", "scope": "PLATFORM", "perms": ALL_KEYS},
    {"name": "Platform Admin", "scope": "PLATFORM", "perms": [k for k in ALL_KEYS if k != "organizations.delete"]},
    {"name": "Organization Owner", "scope": "ORGANIZATION", "perms": ALL_KEYS},
    {"name": "Organization Admin", "scope": "ORGANIZATION", "perms": [k for k in ALL_KEYS if k not in ("organizations.delete", "billing.manage")]},
    {"name": "Workspace Admin", "scope": "WORKSPACE", "perms": ["users.view", "users.invite", "roles.view", "sessions.view", "workspaces.view", "workspaces.update", "analytics.view", "analytics.create", "analytics.export", "settings.view", "audit_logs.view"]},
    {"name": "Manager", "scope": "WORKSPACE", "perms": ["users.view", "workspaces.view", "analytics.view", "analytics.create", "analytics.export"]},
    {"name": "Member", "scope": "WORKSPACE", "perms": ["workspaces.view", "analytics.view", "analytics.create"]},
    {"name": "Viewer", "scope": "WORKSPACE", "perms": ["workspaces.view", "analytics.view"]},
]


async def ensure_rbac_defaults(db: AsyncSession) -> None:
    existing_keys = {p.key for p in (await db.scalars(select(Permission))).all()}
    for key, desc, ns, res, act, risk in PERMISSION_REGISTRY:
        if key not in existing_keys:
            db.add(Permission(key=key, description=desc, product_namespace=ns, resource_type=res, action=act, risk_classification=risk))
    await db.flush()

    existing_roles = {(r.name, r.scope): r for r in (await db.scalars(select(Role).where(Role.is_system.is_(True)))).all()}
    for rdef in SYSTEM_ROLES:
        if (rdef["name"], rdef["scope"]) not in existing_roles:
            role = Role(name=rdef["name"], scope=rdef["scope"], is_system=True, description=f"System {rdef['scope'].lower()} role")
            db.add(role)
            await db.flush()
            for pk in rdef["perms"]:
                db.add(RolePermission(role_id=role.id, permission_key=pk))
    await db.commit()


async def get_role_permissions(db: AsyncSession, role_id: uuid.UUID, seen: set[uuid.UUID] | None = None) -> set[str]:
    seen = seen or set()
    if role_id in seen:
        return set()
    seen.add(role_id)
    role = await db.get(Role, role_id)
    if not role:
        return set()
    perms = {rp.permission_key for rp in (await db.scalars(select(RolePermission).where(RolePermission.role_id == role_id))).all()}
    if role.parent_role_id:
        perms |= await get_role_permissions(db, role.parent_role_id, seen)
    return perms


async def create_custom_role(
    db: AsyncSession,
    org_id: uuid.UUID,
    actor: User,
    name: str,
    scope: str,
    permissions: list[str],
    parent_role_id: uuid.UUID | None = None,
    workspace_id: uuid.UUID | None = None,
    description: str = "",
) -> Role:
    await ensure_rbac_defaults(db)
    await require_org_membership(db, org_id, actor, owner_only=True)
    if scope == "PLATFORM":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot create platform-scoped roles inside an organization")
    valid_keys = {p.key for p in (await db.scalars(select(Permission))).all()}
    invalid = set(permissions) - valid_keys
    if invalid:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown permissions: {sorted(invalid)}")

    role = Role(
        organization_id=org_id,
        workspace_id=workspace_id,
        name=name.strip(),
        scope=scope,
        is_system=False,
        parent_role_id=parent_role_id,
        description=description,
    )
    db.add(role)
    await db.flush()
    for pk in set(permissions):
        db.add(RolePermission(role_id=role.id, permission_key=pk))
    await db.commit()
    await db.refresh(role)
    return role


async def replace_role_permissions(db: AsyncSession, role_id: uuid.UUID, actor: User, permissions: list[str]) -> Role:
    role = await db.get(Role, role_id)
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found")
    if role.is_system:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="System roles cannot be modified")
    if role.organization_id:
        await require_org_membership(db, role.organization_id, actor, owner_only=True)
    for old in (await db.scalars(select(RolePermission).where(RolePermission.role_id == role.id))).all():
        await db.delete(old)
    await db.flush()
    for pk in set(permissions):
        db.add(RolePermission(role_id=role.id, permission_key=pk))
    await db.commit()
    return role


async def assign_role_to_user(
    db: AsyncSession,
    org_id: uuid.UUID,
    actor: User,
    target_user_id: uuid.UUID,
    role_id: uuid.UUID,
    workspace_id: uuid.UUID | None = None,
) -> UserRole:
    await ensure_rbac_defaults(db)
    await require_org_membership(db, org_id, actor, owner_only=True)
    role = await db.get(Role, role_id)
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found")
    if role.scope == "PLATFORM":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Privilege escalation blocked: cannot assign platform role")
    if role.organization_id and role.organization_id != org_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Role belongs to another organization")

    ur = UserRole(user_id=target_user_id, role_id=role.id, organization_id=org_id, workspace_id=workspace_id, assigned_by_id=actor.id)
    db.add(ur)
    db.add(RoleAssignmentHistory(user_id=target_user_id, role_id=role.id, role_name=role.name, organization_id=org_id, action="ASSIGNED", actor_id=actor.id))
    await db.commit()
    await db.refresh(ur)
    return ur
