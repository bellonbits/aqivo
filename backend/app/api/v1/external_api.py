"""Phase 10: Programmatic External BI/ERP API authenticated via scoped AnalyticsApiKey (X-Aqivo-Api-Key)."""
import hashlib
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models.business import Business
from app.models.enterprise_intel import AnalyticsApiKey
from app.services.consolidation_engine import compute_consolidated_intelligence
from app.services.financial_engine import compute_financial_statements
from app.services.governance_engine import evaluate_custom_widgets

router = APIRouter(prefix="/external", tags=["External BI & ERP API"])


def require_api_key(required_scope: str):
    def _dep(
        x_aqivo_api_key: str | None = Header(default=None, alias="X-Aqivo-Api-Key"),
        db: Session = Depends(get_db),
    ) -> tuple[Business, AnalyticsApiKey, Session]:
        if not x_aqivo_api_key:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing X-Aqivo-Api-Key header")
        key_hash = hashlib.sha256(x_aqivo_api_key.strip().encode("utf-8")).hexdigest()
        key = db.scalar(
            select(AnalyticsApiKey).where(
                AnalyticsApiKey.key_hash == key_hash,
                AnalyticsApiKey.is_active.is_(True),
            )
        )
        if not key:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or revoked API key")
        scopes = key.scopes or []
        if required_scope not in scopes and "*" not in scopes:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"API key missing required scope: {required_scope}")
        business = db.get(Business, key.business_id)
        if not business or business.deleted_at:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tenant business not found")
        key.last_used_at = datetime.now(timezone.utc)
        db.flush()
        return business, key, db

    return _dep


@router.get("/statements")
def external_statements(
    auth: tuple[Business, AnalyticsApiKey, Session] = Depends(require_api_key("finance:read")),
):
    business, _key, db = auth
    data = compute_financial_statements(db, business.id)
    db.commit()
    return {"business_id": str(business.id), "business_name": business.name, **data}


@router.get("/consolidation")
def external_consolidation(
    target_currency: str = Query(default="KES", min_length=3, max_length=8),
    period_key: str | None = None,
    auth: tuple[Business, AnalyticsApiKey, Session] = Depends(require_api_key("finance:read")),
):
    business, _key, db = auth
    data = compute_consolidated_intelligence(db, business.id, target_currency=target_currency, period_key=period_key)
    db.commit()
    return {"business_id": str(business.id), **data}


@router.get("/kpis")
def external_kpis(
    auth: tuple[Business, AnalyticsApiKey, Session] = Depends(require_api_key("reports:read")),
):
    business, _key, db = auth
    widgets = evaluate_custom_widgets(db, business.id)
    db.commit()
    return {"business_id": str(business.id), "items": widgets}
