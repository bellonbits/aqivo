"""FastAPI authentication dependencies and CSRF protection."""
from __future__ import annotations

import uuid
from dataclasses import dataclass

import jwt
from fastapi import Cookie, Depends, Header, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.auth import SessionRecord, User


@dataclass
class AuthContext:
    user: User
    session: SessionRecord
    claims: dict


async def get_current_auth(
    request: Request,
    authorization: str | None = Header(default=None),
    aqv_access: str | None = Cookie(default=None),
    aqv_csrf: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> AuthContext:
    raw_token: str | None = None
    using_cookie = False
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    elif aqv_access:
        raw_token = aqv_access
        using_cookie = True

    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    if using_cookie and request.method not in ("GET", "HEAD", "OPTIONS"):
        if not aqv_csrf or not x_csrf_token or aqv_csrf != x_csrf_token:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token missing or invalid")

    try:
        claims = decode_access_token(raw_token)
        user_id = uuid.UUID(claims["sub"])
        session_id = uuid.UUID(claims["sid"])
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired access token")

    user = await db.get(User, user_id)
    if not user or user.deleted_at is not None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account disabled")
    if claims.get("tv") != user.token_version:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token version revoked")

    sess = await db.get(SessionRecord, session_id)
    if not sess or sess.status != "ACTIVE":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session inactive or revoked")

    return AuthContext(user=user, session=sess, claims=claims)
