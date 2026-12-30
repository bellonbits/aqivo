"""Phase 1 Authentication API (/api/v1/auth/*)."""
from __future__ import annotations

import secrets
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_auth
from app.core.config import get_settings
from app.core.database import get_db
from app.services.auth_service import (
    change_user_password,
    create_password_reset,
    login_user,
    logout_session,
    register_user,
    reset_password_with_token,
    rotate_refresh,
    verify_email_token,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    full_name: str = Field(default="", max_length=160)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class VerifyEmailIn(BaseModel):
    token: str = Field(min_length=10)


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=10)
    new_password: str = Field(min_length=10, max_length=128)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=10, max_length=128)


class RefreshIn(BaseModel):
    refresh_token: str | None = None


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> str:
    s = get_settings()
    csrf_token = secrets.token_urlsafe(24)
    response.set_cookie("aqv_access", access_token, httponly=True, secure=s.cookie_secure, samesite=s.cookie_samesite, max_age=s.access_token_expire_minutes * 60)
    response.set_cookie("aqv_refresh", refresh_token, httponly=True, secure=s.cookie_secure, samesite=s.cookie_samesite, max_age=s.refresh_token_expire_days * 86400)
    response.set_cookie("aqv_csrf", csrf_token, httponly=False, secure=s.cookie_secure, samesite=s.cookie_samesite, max_age=s.refresh_token_expire_days * 86400)
    return csrf_token


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(body: RegisterIn, request: Request, db: AsyncSession = Depends(get_db)):
    user, verify_token = await register_user(db, body.email, body.password, body.full_name, request=request)
    s = get_settings()
    out = {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "email_verified": user.email_verified,
    }
    if s.environment != "production":
        out["verification_token"] = verify_token
    return out


@router.post("/verify-email")
async def verify_email(body: VerifyEmailIn, db: AsyncSession = Depends(get_db)):
    user = await verify_email_token(db, body.token)
    return {"email": user.email, "email_verified": user.email_verified}


@router.post("/login")
async def login(body: LoginIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    user, sess, access_token, refresh_token = await login_user(db, body.email, body.password, request=request)
    csrf = _set_auth_cookies(response, access_token, refresh_token)
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "csrf_token": csrf,
        "token_type": "bearer",
        "session_id": str(sess.id),
        "user": {"id": str(user.id), "email": user.email, "full_name": user.full_name, "email_verified": user.email_verified},
    }


@router.post("/refresh")
async def refresh(
    request: Request,
    response: Response,
    body: RefreshIn | None = None,
    aqv_refresh: str | None = Cookie(default=None),
    aqv_csrf: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    raw_rt = (body.refresh_token if body else None) or aqv_refresh
    if not raw_rt:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token required")
    if not (body and body.refresh_token) and aqv_refresh:
        if not aqv_csrf or not x_csrf_token or aqv_csrf != x_csrf_token:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token missing or invalid")
    access_token, new_rt = await rotate_refresh(db, raw_rt, request=request)
    csrf = _set_auth_cookies(response, access_token, new_rt)
    return {"access_token": access_token, "refresh_token": new_rt, "csrf_token": csrf, "token_type": "bearer"}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await logout_session(db, auth.session.id, auth.user)
    response.delete_cookie("aqv_access")
    response.delete_cookie("aqv_refresh")
    response.delete_cookie("aqv_csrf")


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordIn, db: AsyncSession = Depends(get_db)):
    tok = await create_password_reset(db, body.email)
    s = get_settings()
    out: dict = {"status": "If the email exists, a reset token has been issued."}
    if s.environment != "production" and tok:
        out["reset_token"] = tok
    return out


@router.post("/reset-password")
async def reset_password(body: ResetPasswordIn, db: AsyncSession = Depends(get_db)):
    await reset_password_with_token(db, body.token, body.new_password)
    return {"status": "Password reset successful"}


@router.post("/change-password")
async def change_password(body: ChangePasswordIn, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    await change_user_password(db, auth.user, body.current_password, body.new_password)
    return {"status": "Password changed"}


@router.get("/me")
async def me(auth: AuthContext = Depends(get_current_auth)):
    return {
        "id": str(auth.user.id),
        "email": auth.user.email,
        "full_name": auth.user.full_name,
        "email_verified": auth.user.email_verified,
        "session_id": str(auth.session.id),
    }
