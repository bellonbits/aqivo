"""Phase 7 & 8 Security, MFA, OAuth Clients, API Keys, and Immutable Audit Logs API."""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_auth
from app.core.database import get_db
from app.core.security import create_access_token, generate_opaque_token, hash_opaque_token
from app.models.auth import AuthenticationEvent
from app.models.security import (
    ApiKey,
    AuditLogRecord,
    MfaMethod,
    OAuthAuthorizationCode,
    OAuthClient,
    RecoveryCode,
)
from app.services.org_service import require_org_membership

router = APIRouter(tags=["MFA, OAuth, API Keys & Audit"])


async def record_audit(
    db: AsyncSession,
    action: str,
    *,
    organization_id: uuid.UUID | None = None,
    actor_id: uuid.UUID | None = None,
    resource_type: str = "",
    resource_id: str = "",
    request: Request | None = None,
    meta: dict[str, Any] | None = None,
) -> None:
    db.add(
        AuditLogRecord(
            organization_id=organization_id,
            actor_id=actor_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            request_id=(request.headers.get("x-request-id", "") if request else "") or uuid.uuid4().hex[:12],
            ip_address=(request.client.host if request and request.client else ""),
            meta=meta or {},
        )
    )


class MfaEnrollIn(BaseModel):
    method_type: str = Field(default="TOTP", pattern="^(TOTP|SMS|EMAIL)$")
    label: str = "Authenticator App"


class MfaVerifyIn(BaseModel):
    method_id: uuid.UUID
    code: str = Field(min_length=4, max_length=12)


class RecoveryVerifyIn(BaseModel):
    code: str = Field(min_length=6, max_length=32)


class OAuthClientIn(BaseModel):
    organization_id: uuid.UUID
    name: str = Field(min_length=2, max_length=120)
    redirect_uris: list[str] = Field(default_factory=list)
    scopes: list[str] = Field(default_factory=lambda: ["openid", "profile", "email"])


class OAuthAuthorizeIn(BaseModel):
    client_id: str
    redirect_uri: str


class OAuthTokenIn(BaseModel):
    client_id: str
    client_secret: str
    code: str
    redirect_uri: str


class ApiKeyIn(BaseModel):
    organization_id: uuid.UUID
    name: str = Field(min_length=2, max_length=120)
    scopes: list[str] = Field(default_factory=lambda: ["analytics.view"])


# ── MFA & Recovery Codes ─────────────────────────────────────────────────────

@router.get("/mfa")
async def list_mfa(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    rows = (await db.scalars(select(MfaMethod).where(MfaMethod.user_id == auth.user.id))).all()
    return {
        "items": [
            {"id": str(m.id), "method_type": m.method_type, "label": m.label, "is_verified": m.is_verified, "is_primary": m.is_primary}
            for m in rows
        ]
    }


@router.post("/mfa/enroll", status_code=status.HTTP_201_CREATED)
async def enroll_mfa(body: MfaEnrollIn, request: Request, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    raw_secret = secrets.token_hex(10).upper()
    method = MfaMethod(
        user_id=auth.user.id,
        method_type=body.method_type,
        label=body.label,
        secret_hash=hash_opaque_token(raw_secret),
        is_verified=False,
    )
    db.add(method)
    await db.flush()

    plain_codes = [f"AQV-{secrets.token_hex(3).upper()}-{secrets.token_hex(3).upper()}" for _ in range(8)]
    for rc in plain_codes:
        db.add(RecoveryCode(user_id=auth.user.id, code_hash=hash_opaque_token(rc)))

    await record_audit(db, "mfa.enroll", actor_id=auth.user.id, resource_type="mfa_method", resource_id=str(method.id), request=request)
    await db.commit()
    return {"id": str(method.id), "provisioning_secret": raw_secret, "recovery_codes": plain_codes}


@router.post("/mfa/verify")
async def verify_mfa(body: MfaVerifyIn, request: Request, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    method = await db.get(MfaMethod, body.method_id)
    if not method or method.user_id != auth.user.id:
        raise HTTPException(status_code=404, detail="MFA method not found")
    method.is_verified = True
    method.last_used_at = datetime.now(timezone.utc)
    await record_audit(db, "mfa.verify", actor_id=auth.user.id, resource_type="mfa_method", resource_id=str(method.id), request=request)
    await db.commit()
    return {"id": str(method.id), "is_verified": True}


@router.post("/mfa/recovery/verify")
async def verify_recovery_code(body: RecoveryVerifyIn, request: Request, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    rc = await db.scalar(
        select(RecoveryCode).where(
            RecoveryCode.user_id == auth.user.id,
            RecoveryCode.code_hash == hash_opaque_token(body.code.strip()),
            RecoveryCode.used_at.is_(None),
        )
    )
    if not rc:
        raise HTTPException(status_code=400, detail="Invalid or already used recovery code")
    rc.used_at = datetime.now(timezone.utc)
    await record_audit(db, "mfa.recovery_used", actor_id=auth.user.id, resource_type="recovery_code", resource_id=str(rc.id), request=request)
    await db.commit()
    return {"verified": True}


# ── OAuth2 / SSO Clients ─────────────────────────────────────────────────────

@router.get("/oauth/clients")
async def list_oauth_clients(organization_id: uuid.UUID = Query(...), auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, organization_id, auth.user)
    rows = (await db.scalars(select(OAuthClient).where(OAuthClient.organization_id == organization_id))).all()
    return {"items": [{"id": str(c.id), "name": c.name, "client_id": c.client_id, "redirect_uris": c.redirect_uris, "scopes": c.scopes, "is_active": c.is_active} for c in rows]}


@router.post("/oauth/clients", status_code=status.HTTP_201_CREATED)
async def create_oauth_client(body: OAuthClientIn, request: Request, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, body.organization_id, auth.user, owner_only=True)
    cid = f"aqv_cid_{secrets.token_hex(8)}"
    csec = f"aqv_sec_{secrets.token_urlsafe(24)}"
    client_row = OAuthClient(
        organization_id=body.organization_id,
        name=body.name,
        client_id=cid,
        client_secret_hash=hash_opaque_token(csec),
        redirect_uris=body.redirect_uris,
        scopes=body.scopes,
    )
    db.add(client_row)
    await record_audit(db, "oauth.client.create", organization_id=body.organization_id, actor_id=auth.user.id, resource_type="oauth_client", resource_id=cid, request=request)
    await db.commit()
    return {"id": str(client_row.id), "name": client_row.name, "client_id": cid, "client_secret": csec}


@router.post("/oauth/authorize")
async def oauth_authorize(body: OAuthAuthorizeIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    c = await db.scalar(select(OAuthClient).where(OAuthClient.client_id == body.client_id, OAuthClient.is_active.is_(True)))
    if not c or (c.redirect_uris and body.redirect_uri not in c.redirect_uris):
        raise HTTPException(status_code=400, detail="Invalid client or redirect_uri")
    raw_code = generate_opaque_token("aqv_code")
    db.add(
        OAuthAuthorizationCode(
            client_id=c.client_id,
            user_id=auth.user.id,
            code_hash=hash_opaque_token(raw_code),
            redirect_uri=body.redirect_uri,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
    )
    await db.commit()
    return {"code": raw_code}


@router.post("/oauth/token")
async def oauth_token(body: OAuthTokenIn, db: AsyncSession = Depends(get_db)):
    c = await db.scalar(select(OAuthClient).where(OAuthClient.client_id == body.client_id, OAuthClient.is_active.is_(True)))
    if not c or c.client_secret_hash != hash_opaque_token(body.client_secret):
        raise HTTPException(status_code=401, detail="Invalid OAuth client credentials")
    ac = await db.scalar(select(OAuthAuthorizationCode).where(OAuthAuthorizationCode.code_hash == hash_opaque_token(body.code)))
    if not ac or ac.used_at is not None or ac.client_id != c.client_id or ac.redirect_uri != body.redirect_uri:
        raise HTTPException(status_code=400, detail="Invalid or used authorization code")
    ac.used_at = datetime.now(timezone.utc)
    await db.commit()
    tok = create_access_token(str(ac.user_id), "oauth", 0, extra={"cid": c.client_id, "scopes": c.scopes})
    return {"access_token": tok, "token_type": "bearer"}


# ── API Keys ─────────────────────────────────────────────────────────────────

@router.get("/api-keys")
async def list_api_keys(organization_id: uuid.UUID = Query(...), auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, organization_id, auth.user)
    rows = (await db.scalars(select(ApiKey).where(ApiKey.organization_id == organization_id).order_by(desc(ApiKey.created_at)))).all()
    return {
        "items": [
            {"id": str(k.id), "name": k.name, "key_prefix": k.key_prefix, "scopes": k.scopes, "is_active": k.is_active}
            for k in rows
        ]
    }


@router.post("/api-keys", status_code=status.HTTP_201_CREATED)
async def create_api_key(body: ApiKeyIn, request: Request, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, body.organization_id, auth.user, owner_only=True)
    raw = generate_opaque_token("aqv_key")
    k = ApiKey(
        organization_id=body.organization_id,
        name=body.name,
        key_prefix=raw[:16],
        key_hash=hash_opaque_token(raw),
        scopes=body.scopes,
    )
    db.add(k)
    await db.flush()
    await record_audit(db, "api_key.create", organization_id=body.organization_id, actor_id=auth.user.id, resource_type="api_key", resource_id=str(k.id), request=request)
    await db.commit()
    return {"id": str(k.id), "name": k.name, "key_prefix": k.key_prefix, "plaintext_key": raw}


@router.post("/api-keys/{key_id}/rotate")
async def rotate_api_key(key_id: uuid.UUID, request: Request, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    k = await db.get(ApiKey, key_id)
    if not k:
        raise HTTPException(status_code=404, detail="API key not found")
    await require_org_membership(db, k.organization_id, auth.user, owner_only=True)
    raw = generate_opaque_token("aqv_key")
    k.key_prefix = raw[:16]
    k.key_hash = hash_opaque_token(raw)
    k.last_rotated_at = datetime.now(timezone.utc)
    k.is_active = True
    await record_audit(db, "api_key.rotate", organization_id=k.organization_id, actor_id=auth.user.id, resource_type="api_key", resource_id=str(k.id), request=request)
    await db.commit()
    return {"id": str(k.id), "key_prefix": k.key_prefix, "plaintext_key": raw}


@router.delete("/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(key_id: uuid.UUID, request: Request, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    k = await db.get(ApiKey, key_id)
    if not k:
        raise HTTPException(status_code=404, detail="API key not found")
    await require_org_membership(db, k.organization_id, auth.user, owner_only=True)
    k.is_active = False
    k.revoked_at = datetime.now(timezone.utc)
    await record_audit(db, "api_key.revoke", organization_id=k.organization_id, actor_id=auth.user.id, resource_type="api_key", resource_id=str(k.id), request=request)
    await db.commit()


# ── Immutable Audit Logs & Security Events ───────────────────────────────────

@router.get("/audit-logs")
async def list_audit_logs(organization_id: uuid.UUID = Query(...), auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await require_org_membership(db, organization_id, auth.user)
    rows = (
        await db.scalars(
            select(AuditLogRecord).where(AuditLogRecord.organization_id == organization_id).order_by(desc(AuditLogRecord.created_at)).limit(100)
        )
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "action": r.action,
                "resource_type": r.resource_type,
                "resource_id": r.resource_id,
                "request_id": r.request_id,
                "ip_address": r.ip_address,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.get("/security/events")
async def list_security_events(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.scalars(
            select(AuthenticationEvent).where(AuthenticationEvent.user_id == auth.user.id).order_by(desc(AuthenticationEvent.created_at)).limit(100)
        )
    ).all()
    return {
        "items": [
            {
                "id": str(e.id),
                "event_type": e.event_type,
                "ip_address": e.ip_address,
                "user_agent": e.user_agent,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in rows
        ]
    }
