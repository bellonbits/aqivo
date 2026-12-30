"""Phase 2 Session & Device Management Service."""
from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth import AuthenticationEvent, Device, RefreshTokenFamily, SessionRecord, User


def parse_user_agent(ua: str) -> tuple[str, str, str]:
    low = (ua or "").lower()
    if "edg" in low:
        browser = "Edge"
    elif "chrome" in low:
        browser = "Chrome"
    elif "safari" in low:
        browser = "Safari"
    elif "firefox" in low:
        browser = "Firefox"
    elif any(k in low for k in ("python", "httpx", "curl")):
        browser = "API Client"
    else:
        browser = "Unknown"

    if "iphone" in low or "ipad" in low:
        os_name = "iOS"
    elif "android" in low:
        os_name = "Android"
    elif "mac os" in low or "macintosh" in low:
        os_name = "macOS"
    elif "windows" in low:
        os_name = "Windows"
    elif "linux" in low:
        os_name = "Linux"
    else:
        os_name = "Server"

    if any(k in low for k in ("iphone", "android", "mobile")):
        device_type = "Mobile"
    elif "ipad" in low:
        device_type = "Tablet"
    else:
        device_type = "Desktop"

    return browser, os_name, device_type


def infer_location(ip: str) -> str:
    if not ip or ip.startswith("127.") or ip == "::1" or ip == "testclient":
        return "Local / Nairobi, KE"
    return "Remote Network"


def compute_device_fingerprint(browser: str, os_name: str, device_type: str) -> str:
    return hashlib.sha256(f"{browser}:{os_name}:{device_type}".encode("utf-8")).hexdigest()[:32]


def _utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def serialize_session(s: SessionRecord, current_session_id: uuid.UUID | None = None) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    st = s.status
    if st == "ACTIVE" and _utc(s.expires_at) < now:
        st = "EXPIRED"
    elif st == "ACTIVE" and _utc(s.idle_expires_at) < now:
        st = "IDLE"
    return {
        "id": str(s.id),
        "user_id": str(s.user_id),
        "device_id": str(s.device_id) if s.device_id else None,
        "status": st,
        "is_current": current_session_id is not None and s.id == current_session_id,
        "browser": s.browser,
        "os": s.os,
        "device_type": s.device_type,
        "ip_address": s.ip_address,
        "location": s.location,
        "is_suspicious": s.is_suspicious,
        "revoke_reason": s.revoke_reason,
        "last_activity_at": s.last_activity_at.isoformat() if s.last_activity_at else None,
        "idle_expires_at": s.idle_expires_at.isoformat() if s.idle_expires_at else None,
        "expires_at": s.expires_at.isoformat() if s.expires_at else None,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


async def list_user_sessions(db: AsyncSession, user: User, current_session_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = (
        await db.scalars(
            select(SessionRecord)
            .where(SessionRecord.user_id == user.id)
            .order_by(desc(SessionRecord.last_activity_at))
        )
    ).all()
    return [serialize_session(s, current_session_id) for s in rows]


async def revoke_single_session(db: AsyncSession, session_id: uuid.UUID, actor: User, reason: str = "Revoked by user", admin_override: bool = False) -> SessionRecord:
    sess = await db.get(SessionRecord, session_id)
    if not sess or (not admin_override and sess.user_id != actor.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    now = datetime.now(timezone.utc)
    sess.status = "REVOKED"
    sess.revoked_at = now
    sess.revoke_reason = reason
    tokens = (await db.scalars(select(RefreshTokenFamily).where(RefreshTokenFamily.session_id == sess.id))).all()
    for rt in tokens:
        rt.revoked_at = now
    db.add(AuthenticationEvent(user_id=sess.user_id, session_id=sess.id, event_type="SESSION_REVOKED", meta={"reason": reason}))
    await db.commit()
    return sess


async def revoke_other_sessions(db: AsyncSession, user: User, current_session_id: uuid.UUID) -> int:
    now = datetime.now(timezone.utc)
    rows = (
        await db.scalars(
            select(SessionRecord).where(
                SessionRecord.user_id == user.id,
                SessionRecord.status == "ACTIVE",
                SessionRecord.id != current_session_id,
            )
        )
    ).all()
    for sess in rows:
        sess.status = "REVOKED"
        sess.revoked_at = now
        sess.revoke_reason = "Revoked all other sessions"
        tokens = (await db.scalars(select(RefreshTokenFamily).where(RefreshTokenFamily.session_id == sess.id))).all()
        for rt in tokens:
            rt.revoked_at = now
    db.add(AuthenticationEvent(user_id=user.id, session_id=current_session_id, event_type="REVOKE_OTHER_SESSIONS", meta={"count": len(rows)}))
    await db.commit()
    return len(rows)


async def list_user_devices(db: AsyncSession, user: User) -> list[dict[str, Any]]:
    rows = (await db.scalars(select(Device).where(Device.user_id == user.id).order_by(desc(Device.last_seen_at)))).all()
    return [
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


async def list_auth_history(db: AsyncSession, user: User) -> list[dict[str, Any]]:
    rows = (
        await db.scalars(
            select(AuthenticationEvent)
            .where(AuthenticationEvent.user_id == user.id)
            .order_by(desc(AuthenticationEvent.created_at))
            .limit(100)
        )
    ).all()
    return [
        {
            "id": str(e.id),
            "session_id": str(e.session_id) if e.session_id else None,
            "event_type": e.event_type,
            "ip_address": e.ip_address,
            "user_agent": e.user_agent,
            "meta": e.meta,
            "created_at": e.created_at.isoformat() if e.created_at else None,
        }
        for e in rows
    ]
