"""Phase 1 Authentication Service: registration, email verification, login, lockout, password reset/change, refresh rotation."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    verify_password,
)
from app.models.auth import (
    AuthenticationEvent,
    Device,
    RefreshTokenFamily,
    SessionRecord,
    User,
    VerificationToken,
)
from app.services.session_service import compute_device_fingerprint, infer_location, parse_user_agent


def _utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


async def register_user(db: AsyncSession, email: str, password: str, full_name: str, request: Request | None = None) -> tuple[User, str]:
    norm_email = email.strip().lower()
    existing = await db.scalar(select(User).where(User.email == norm_email, User.deleted_at.is_(None)))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")
    if len(password) < 10:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Password must be at least 10 characters")

    user = User(
        email=norm_email,
        password_hash=hash_password(password),
        full_name=full_name.strip(),
        is_active=True,
        email_verified=False,
    )
    db.add(user)
    await db.flush()

    raw_verify = generate_opaque_token("aqv_ev")
    db.add(
        VerificationToken(
            user_id=user.id,
            purpose="EMAIL_VERIFY",
            token_hash=hash_opaque_token(raw_verify),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
        )
    )
    db.add(
        AuthenticationEvent(
            user_id=user.id,
            event_type="REGISTER",
            ip_address=(request.client.host if request and request.client else ""),
            user_agent=(request.headers.get("user-agent", "")[:400] if request else ""),
        )
    )
    await db.commit()
    await db.refresh(user)
    return user, raw_verify


async def verify_email_token(db: AsyncSession, raw_token: str) -> User:
    now = datetime.now(timezone.utc)
    vt = await db.scalar(
        select(VerificationToken).where(
            VerificationToken.token_hash == hash_opaque_token(raw_token),
            VerificationToken.purpose == "EMAIL_VERIFY",
        )
    )
    if not vt or vt.used_at is not None or _utc(vt.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired verification token")
    user = await db.get(User, vt.user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    vt.used_at = now
    user.email_verified = True
    await db.commit()
    return user


async def login_user(db: AsyncSession, email: str, password: str, request: Request | None = None) -> tuple[User, SessionRecord, str, str]:
    s = get_settings()
    now = datetime.now(timezone.utc)
    norm_email = email.strip().lower()
    ip = request.client.host if request and request.client else ""
    ua = request.headers.get("user-agent", "")[:400] if request else ""

    user = await db.scalar(select(User).where(User.email == norm_email, User.deleted_at.is_(None)))
    if user and user.locked_until and _utc(user.locked_until) > now:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Account temporarily locked due to failed logins")

    if not user or not verify_password(password, user.password_hash):
        if user:
            user.failed_login_attempts += 1
            if user.failed_login_attempts >= s.max_login_attempts:
                user.locked_until = now + timedelta(minutes=s.lockout_minutes)
                user.failed_login_attempts = 0
            db.add(AuthenticationEvent(user_id=user.id, event_type="LOGIN_FAILED", ip_address=ip, user_agent=ua))
            await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated")

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now

    browser, os_name, device_type = parse_user_agent(ua)
    location = infer_location(ip)
    fp = compute_device_fingerprint(browser, os_name, device_type)
    device = await db.scalar(select(Device).where(Device.user_id == user.id, Device.fingerprint == fp))
    is_new_device = device is None
    if not device:
        device = Device(
            user_id=user.id,
            fingerprint=fp,
            browser=browser,
            os=os_name,
            device_type=device_type,
            last_ip=ip,
            last_location=location,
            last_seen_at=now,
        )
        db.add(device)
        await db.flush()
    else:
        device.last_ip = ip
        device.last_location = location
        device.last_seen_at = now

    active_sessions = list(
        (await db.scalars(select(SessionRecord).where(SessionRecord.user_id == user.id, SessionRecord.status == "ACTIVE").order_by(SessionRecord.last_activity_at))).all()
    )
    is_suspicious = is_new_device and any(s_old.ip_address and s_old.ip_address != ip for s_old in active_sessions)

    # Concurrent session cap (default 5)
    while len(active_sessions) >= 5:
        oldest = active_sessions.pop(0)
        oldest.status = "EXPIRED"
        oldest.revoked_at = now
        oldest.revoke_reason = "Concurrent session limit exceeded"

    sess = SessionRecord(
        user_id=user.id,
        device_id=device.id,
        status="ACTIVE",
        ip_address=ip,
        location=location,
        user_agent=ua,
        browser=browser,
        os=os_name,
        device_type=device_type,
        is_suspicious=is_suspicious,
        last_activity_at=now,
        idle_expires_at=now + timedelta(minutes=s.idle_timeout_minutes),
        expires_at=now + timedelta(days=s.refresh_token_expire_days),
    )
    db.add(sess)
    await db.flush()

    raw_refresh = generate_opaque_token("aqv_rt")
    db.add(
        RefreshTokenFamily(
            session_id=sess.id,
            user_id=user.id,
            family_id=uuid.uuid4(),
            token_hash=hash_opaque_token(raw_refresh),
            expires_at=sess.expires_at,
        )
    )
    db.add(AuthenticationEvent(user_id=user.id, session_id=sess.id, event_type="LOGIN_SUCCESS", ip_address=ip, user_agent=ua))
    await db.commit()

    access_token = create_access_token(str(user.id), str(sess.id), user.token_version)
    return user, sess, access_token, raw_refresh


async def rotate_refresh(db: AsyncSession, raw_refresh: str, request: Request | None = None) -> tuple[str, str]:
    s = get_settings()
    now = datetime.now(timezone.utc)
    rt = await db.scalar(select(RefreshTokenFamily).where(RefreshTokenFamily.token_hash == hash_opaque_token(raw_refresh)))
    if not rt:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    sess = await db.get(SessionRecord, rt.session_id)
    user = await db.get(User, rt.user_id)
    if not sess or not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session invalid")

    if rt.used_at is not None or rt.revoked_at is not None:
        sess.status = "COMPROMISED"
        sess.revoked_at = now
        fam_rows = (await db.scalars(select(RefreshTokenFamily).where(RefreshTokenFamily.family_id == rt.family_id))).all()
        for f in fam_rows:
            f.revoked_at = now
        db.add(AuthenticationEvent(user_id=user.id, session_id=sess.id, event_type="TOKEN_REUSE_DETECTED"))
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Compromised session: refresh token reuse detected")

    if sess.status != "ACTIVE" or _utc(sess.expires_at) < now or _utc(sess.idle_expires_at) < now:
        if sess.status == "ACTIVE":
            sess.status = "EXPIRED"
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

    rt.used_at = now
    sess.last_activity_at = now
    sess.idle_expires_at = now + timedelta(minutes=s.idle_timeout_minutes)

    new_raw = generate_opaque_token("aqv_rt")
    db.add(
        RefreshTokenFamily(
            session_id=sess.id,
            user_id=user.id,
            family_id=rt.family_id,
            token_hash=hash_opaque_token(new_raw),
            expires_at=sess.expires_at,
        )
    )
    await db.commit()
    return create_access_token(str(user.id), str(sess.id), user.token_version), new_raw


async def logout_session(db: AsyncSession, session_id: uuid.UUID, user: User) -> None:
    now = datetime.now(timezone.utc)
    sess = await db.get(SessionRecord, session_id)
    if sess and sess.user_id == user.id:
        sess.status = "REVOKED"
        sess.revoked_at = now
        rows = (await db.scalars(select(RefreshTokenFamily).where(RefreshTokenFamily.session_id == sess.id))).all()
        for r in rows:
            r.revoked_at = now
        db.add(AuthenticationEvent(user_id=user.id, session_id=sess.id, event_type="LOGOUT"))
        await db.commit()


async def create_password_reset(db: AsyncSession, email: str) -> str | None:
    user = await db.scalar(select(User).where(User.email == email.strip().lower(), User.deleted_at.is_(None)))
    if not user:
        return None
    raw_tok = generate_opaque_token("aqv_pr")
    db.add(
        VerificationToken(
            user_id=user.id,
            purpose="PASSWORD_RESET",
            token_hash=hash_opaque_token(raw_tok),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )
    )
    await db.commit()
    return raw_tok


async def reset_password_with_token(db: AsyncSession, raw_token: str, new_password: str) -> None:
    if len(new_password) < 10:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Password must be at least 10 characters")
    now = datetime.now(timezone.utc)
    vt = await db.scalar(
        select(VerificationToken).where(
            VerificationToken.token_hash == hash_opaque_token(raw_token),
            VerificationToken.purpose == "PASSWORD_RESET",
        )
    )
    if not vt or vt.used_at is not None or _utc(vt.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token")
    user = await db.get(User, vt.user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    vt.used_at = now
    user.password_hash = hash_password(new_password)
    user.token_version += 1
    db.add(AuthenticationEvent(user_id=user.id, event_type="PASSWORD_RESET"))
    await db.commit()


async def change_user_password(db: AsyncSession, user: User, current_password: str, new_password: str) -> None:
    if not verify_password(current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Current password is incorrect")
    if len(new_password) < 10:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Password must be at least 10 characters")
    user.password_hash = hash_password(new_password)
    user.token_version += 1
    db.add(AuthenticationEvent(user_id=user.id, event_type="PASSWORD_CHANGE"))
    await db.commit()
