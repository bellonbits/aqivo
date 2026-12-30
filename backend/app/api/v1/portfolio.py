"""Aqivo Product Portfolio Registry, Independent Product Auth & Fault-Isolated Cross-Product Integrations."""
from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models.portfolio import CrossProductIntegration, ProductIdentityAccount, ProductSession
from app.services.vault import seal

router = APIRouter(prefix="/portfolio", tags=["Aqivo Product Portfolio"])

COMMERCIAL_PRODUCTS: list[dict[str, Any]] = [
    {
        "code": "aqivo-store",
        "name": "Aqivo Store",
        "description": "E-commerce and digital storefront platform.",
        "owner": "Aqivo Commerce Engineering",
        "repository": "bellonbits/aqivo",
        "production_domain": "https://www.aqivo.shop/products/aqivo-store",
        "api_domain": "https://www.aqivo.shop/api/v1/commerce",
        "environment": "production",
        "database_id": "aqivo_store_db",
        "version": "1.4.0",
        "release_status": "COMMERCIAL_GA",
        "dependencies": ["PostgreSQL", "Redis", "M-Pesa / Stripe"],
        "integration_contracts": ["order.complaint_opened -> flowpilot-ai"],
        "health_endpoint": "/api/v1/health",
    },
    {
        "code": "unitflow",
        "name": "Unitflow",
        "description": "Property and rental management platform.",
        "owner": "Aqivo PropTech Engineering",
        "repository": "bellonbits/aqivo",
        "production_domain": "http://143.198.30.249:8088",
        "api_domain": "http://143.198.30.249:8088/api",
        "environment": "production",
        "database_id": "unitflow_db",
        "version": "1.2.0",
        "release_status": "COMMERCIAL_GA",
        "dependencies": ["PostgreSQL", "Redis"],
        "integration_contracts": ["tenant.rent_reminder -> aqivo-voice", "portfolio.ledger_sync -> aqivo-analytics"],
        "health_endpoint": "/health",
    },
    {
        "code": "aqivo-analytics",
        "name": "Aqivo Analytics",
        "description": "Financial and commercial intelligence platform.",
        "owner": "Aqivo Data & BI Engineering",
        "repository": "bellonbits/aqivo",
        "production_domain": "https://www.aqivo.shop/analytics-suite",
        "api_domain": "https://www.aqivo.shop/api/v1/analytics-suite",
        "environment": "production",
        "database_id": "aqivo_analytics_db",
        "version": "1.3.0",
        "release_status": "COMMERCIAL_GA",
        "dependencies": ["PostgreSQL", "Redis", "Rust analytics-api"],
        "integration_contracts": ["ledger.ingestion <- unitflow"],
        "health_endpoint": "/rust/analytics/health",
    },
    {
        "code": "flowpilot-ai",
        "name": "Aqivo Automate",
        "description": "Governed business workflow automation platform.",
        "owner": "Aqivo Automation Engineering",
        "repository": "bellonbits/aqivo",
        "production_domain": "https://www.aqivo.shop/flowpilot",
        "api_domain": "https://www.aqivo.shop/api/v1/flowpilot",
        "environment": "production",
        "database_id": "aqivo_flowpilot_db",
        "version": "1.1.0",
        "release_status": "COMMERCIAL_GA",
        "dependencies": ["PostgreSQL", "Redis", "Rust flowpilot-api"],
        "integration_contracts": ["workflow.triggered <- aqivo-store", "case.created <- aqivo-voice"],
        "health_endpoint": "/rust/flowpilot/health",
    },
    {
        "code": "aqivo-voice",
        "name": "Aqivo Voice",
        "description": "Conversational voice AI infrastructure for African and global markets.",
        "owner": "Aqivo Voice AI Engineering",
        "repository": "bellonbits/aqivo",
        "production_domain": "https://www.aqivo.shop/voice",
        "api_domain": "https://www.aqivo.shop/api/v1/voice",
        "environment": "production",
        "database_id": "aqivo_voice_db",
        "version": "1.0.0",
        "release_status": "COMMERCIAL_GA",
        "dependencies": ["PostgreSQL", "Redis", "Africa's Talking", "Groq", "Hugging Face"],
        "integration_contracts": ["call.escalation_case -> flowpilot-ai"],
        "health_endpoint": "/api/v1/voice/analytics",
    },
]

ROADMAP_PRODUCTS: list[dict[str, Any]] = [
    {"code": "aqivo-ai", "name": "Aqivo AI", "description": "Enterprise knowledge assistants and AI agents.", "release_status": "ROADMAP_INTERNAL"},
    {"code": "aqivo-cloud", "name": "Aqivo Cloud", "description": "Cloud infrastructure and deployment platform.", "release_status": "ROADMAP_PLANNED"},
    {"code": "aqivo-teams", "name": "Aqivo Teams", "description": "Engineering competency assessment and technical interview evaluation.", "release_status": "ROADMAP_PLANNED"},
]

VALID_PRODUCT_CODES = {p["code"] for p in COMMERCIAL_PRODUCTS}


def _validate_product(product_code: str) -> str:
    if product_code not in VALID_PRODUCT_CODES:
        raise HTTPException(status_code=404, detail=f"Unknown or unreleased commercial product '{product_code}'")
    return product_code


class ProductRegisterIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=2, max_length=140)
    organization_name: str = Field(default="My Workspace", max_length=140)


class ProductLoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class VerifyEmailIn(BaseModel):
    token: str = Field(min_length=4)


class ForgotPasswordIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=4)
    new_password: str = Field(min_length=6, max_length=128)


class IntegrationConfigIn(BaseModel):
    source_product: str
    target_product: str
    event_type: str = Field(min_length=2, max_length=80)
    webhook_url: str = Field(default="", max_length=500)
    secret: str = Field(default="")


class EventDispatchIn(BaseModel):
    source_product: str
    target_product: str
    event_type: str
    payload: dict[str, Any] = Field(default_factory=dict)


@router.get("/registry")
def get_portfolio_registry():
    return {
        "commercial_products": COMMERCIAL_PRODUCTS,
        "future_roadmap": ROADMAP_PRODUCTS,
    }


def _ensure_linked_user_and_set_refresh(db: Session, response: Response, acct: ProductIdentityAccount) -> None:
    from app.api.v1.auth import _set_refresh
    from app.models.identity import BusinessMember, User
    from app.services.business import create_business

    user = db.scalar(select(User).where(User.email == acct.email, User.deleted_at.is_(None)))
    if not user:
        user = User(
            id=acct.id,
            email=acct.email,
            password_hash=acct.password_hash,
            full_name=acct.full_name,
            is_active=True,
            email_verified=acct.email_verified,
            token_version=acct.token_version,
        )
        db.add(user)
        db.flush()
    has_biz = db.scalar(select(BusinessMember).where(BusinessMember.user_id == user.id, BusinessMember.is_active.is_(True)))
    if not has_biz:
        create_business(db, owner=user, name=acct.organization_name or f"{acct.full_name} Workspace")
    db.commit()
    _set_refresh(response, user)


@router.post("/auth/{product_code}/register", status_code=status.HTTP_201_CREATED)
def register_product_user(product_code: str, body: ProductRegisterIn, response: Response, db: Session = Depends(get_db)):
    _validate_product(product_code)
    email = body.email.strip().lower()
    existing = db.scalar(
        select(ProductIdentityAccount).where(
            ProductIdentityAccount.product_code == product_code,
            ProductIdentityAccount.email == email,
        )
    )
    if existing:
        raise HTTPException(status_code=409, detail=f"Account already exists for {product_code}")

    verify_tok = secrets.token_urlsafe(18)
    acct = ProductIdentityAccount(
        product_code=product_code,
        email=email,
        password_hash=hash_password(body.password),
        full_name=body.full_name.strip(),
        organization_name=body.organization_name.strip() or f"{body.full_name.strip()} Workspace",
        role="OWNER",
        verification_token=verify_tok,
    )
    db.add(acct)
    db.flush()
    sess = ProductSession(
        product_code=product_code,
        account_id=acct.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(sess)
    db.commit()
    _ensure_linked_user_and_set_refresh(db, response, acct)

    token = create_access_token(
        str(acct.id),
        token_version=acct.token_version,
        extra={"aud": product_code, "sid": str(sess.id), "role": acct.role},
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": get_settings().access_token_minutes * 60,
        "product_code": product_code,
        "verification_token": verify_tok,
        "account": {
            "id": str(acct.id),
            "email": acct.email,
            "full_name": acct.full_name,
            "organization_name": acct.organization_name,
            "role": acct.role,
            "email_verified": acct.email_verified,
        },
    }


@router.post("/auth/{product_code}/guest")
def guest_product_login(product_code: str, response: Response, db: Session = Depends(get_db)):
    _validate_product(product_code)
    guest_slug = secrets.token_hex(6)
    email = f"guest-{guest_slug}@{product_code}.aqivo.guest"
    acct = ProductIdentityAccount(
        product_code=product_code,
        email=email,
        password_hash=hash_password(secrets.token_urlsafe(24)),
        full_name="Guest Explorer",
        organization_name=f"{product_code.replace('-', ' ').title()} Guest",
        role="GUEST",
        email_verified=False,
    )
    db.add(acct)
    db.flush()
    sess = ProductSession(
        product_code=product_code,
        account_id=acct.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=1),
    )
    db.add(sess)
    db.commit()
    _ensure_linked_user_and_set_refresh(db, response, acct)

    token = create_access_token(
        str(acct.id),
        token_version=acct.token_version,
        extra={"aud": product_code, "sid": str(sess.id), "role": acct.role},
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": get_settings().access_token_minutes * 60,
        "product_code": product_code,
        "account": {
            "id": str(acct.id),
            "email": acct.email,
            "full_name": acct.full_name,
            "organization_name": acct.organization_name,
            "role": acct.role,
            "email_verified": acct.email_verified,
        },
    }


@router.post("/auth/{product_code}/login")
def login_product_user(product_code: str, body: ProductLoginIn, response: Response, db: Session = Depends(get_db)):
    _validate_product(product_code)
    email = body.email.strip().lower()
    acct = db.scalar(
        select(ProductIdentityAccount).where(
            ProductIdentityAccount.product_code == product_code,
            ProductIdentityAccount.email == email,
            ProductIdentityAccount.is_active.is_(True),
        )
    )
    if not acct or not verify_password(body.password, acct.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials for this product")

    sess = ProductSession(
        product_code=product_code,
        account_id=acct.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(sess)
    db.commit()
    _ensure_linked_user_and_set_refresh(db, response, acct)

    token = create_access_token(
        str(acct.id),
        token_version=acct.token_version,
        extra={"aud": product_code, "sid": str(sess.id), "role": acct.role},
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": get_settings().access_token_minutes * 60,
        "product_code": product_code,
        "account": {
            "id": str(acct.id),
            "email": acct.email,
            "full_name": acct.full_name,
            "organization_name": acct.organization_name,
            "role": acct.role,
            "email_verified": acct.email_verified,
        },
    }


@router.post("/auth/{product_code}/verify-email")
def verify_product_email(product_code: str, body: VerifyEmailIn, db: Session = Depends(get_db)):
    _validate_product(product_code)
    acct = db.scalar(
        select(ProductIdentityAccount).where(
            ProductIdentityAccount.product_code == product_code,
            ProductIdentityAccount.verification_token == body.token,
        )
    )
    if not acct:
        raise HTTPException(status_code=400, detail="Invalid verification token")
    acct.email_verified = True
    acct.verification_token = None
    db.commit()
    return {"verified": True, "product_code": product_code, "email": acct.email}


@router.post("/auth/{product_code}/forgot-password")
def forgot_product_password(product_code: str, body: ForgotPasswordIn, db: Session = Depends(get_db)):
    _validate_product(product_code)
    email = body.email.strip().lower()
    acct = db.scalar(
        select(ProductIdentityAccount).where(
            ProductIdentityAccount.product_code == product_code,
            ProductIdentityAccount.email == email,
        )
    )
    if not acct:
        return {"ok": True, "message": "If an account exists for this product, a reset token was issued."}
    tok = secrets.token_urlsafe(18)
    acct.reset_token = tok
    acct.reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
    db.commit()
    return {"ok": True, "reset_token": tok}


@router.post("/auth/{product_code}/reset-password")
def reset_product_password(product_code: str, body: ResetPasswordIn, db: Session = Depends(get_db)):
    _validate_product(product_code)
    acct = db.scalar(
        select(ProductIdentityAccount).where(
            ProductIdentityAccount.product_code == product_code,
            ProductIdentityAccount.reset_token == body.token,
        )
    )
    if not acct or (acct.reset_expires_at and acct.reset_expires_at < datetime.now(timezone.utc)):
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")
    acct.password_hash = hash_password(body.new_password)
    acct.reset_token = None
    acct.reset_expires_at = None
    acct.token_version += 1
    db.commit()
    return {"ok": True, "product_code": product_code}


@router.get("/auth/{product_code}/me")
def get_product_me(
    product_code: str,
    authorization: str = Header(default=""),
    db: Session = Depends(get_db),
):
    _validate_product(product_code)
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    raw = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(
            raw,
            get_settings().secret_key,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
        if payload.get("typ") != "access":
            raise ValueError("Invalid token type")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")

    # Strict product isolation: reject tokens issued for another product
    if payload.get("aud") != product_code:
        raise HTTPException(status_code=403, detail=f"Token audience mismatch: not valid for {product_code}")

    acct = db.get(ProductIdentityAccount, payload["sub"])
    if not acct or acct.product_code != product_code or acct.token_version != payload.get("tv", 0):
        raise HTTPException(status_code=401, detail="Session invalidated")

    return {
        "product_code": product_code,
        "account": {
            "id": str(acct.id),
            "email": acct.email,
            "full_name": acct.full_name,
            "organization_name": acct.organization_name,
            "role": acct.role,
            "email_verified": acct.email_verified,
        },
    }


@router.post("/integrations/contracts", status_code=status.HTTP_201_CREATED)
def register_integration_contract(body: IntegrationConfigIn, db: Session = Depends(get_db)):
    _validate_product(body.source_product)
    _validate_product(body.target_product)
    row = CrossProductIntegration(
        source_product=body.source_product,
        target_product=body.target_product,
        event_type=body.event_type,
        webhook_url=body.webhook_url,
        secret_encrypted=seal({"secret": body.secret}) if body.secret else "",
    )
    db.add(row)
    db.commit()
    return {"id": str(row.id), "source_product": row.source_product, "target_product": row.target_product, "circuit_state": row.circuit_state}


@router.post("/integrations/dispatch")
async def dispatch_cross_product_event(body: EventDispatchIn, db: Session = Depends(get_db)):
    """Fault-isolated event dispatch: target failures never crash the originating product."""
    _validate_product(body.source_product)
    _validate_product(body.target_product)
    contract = db.scalar(
        select(CrossProductIntegration).where(
            CrossProductIntegration.source_product == body.source_product,
            CrossProductIntegration.target_product == body.target_product,
            CrossProductIntegration.event_type == body.event_type,
            CrossProductIntegration.is_active.is_(True),
        )
    )
    if not contract:
        return {"delivered": False, "isolated": True, "reason": "No active integration contract configured"}
    if contract.circuit_state == "OPEN":
        return {"delivered": False, "isolated": True, "reason": "Circuit breaker OPEN — originating product unaffected"}
    if not contract.webhook_url:
        return {"delivered": True, "isolated": True, "mode": "recorded_no_webhook"}
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.post(contract.webhook_url, json={"event": body.event_type, "source": body.source_product, "payload": body.payload})
            resp.raise_for_status()
        contract.failure_count = 0
        contract.circuit_state = "CLOSED"
        db.commit()
        return {"delivered": True, "isolated": True, "status_code": resp.status_code}
    except Exception as exc:
        contract.failure_count += 1
        if contract.failure_count >= 3:
            contract.circuit_state = "OPEN"
        db.commit()
        return {"delivered": False, "isolated": True, "circuit_state": contract.circuit_state, "error": str(exc)}
