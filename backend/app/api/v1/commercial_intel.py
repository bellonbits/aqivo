"""Phase 5: Sales Intelligence, Expense Intelligence, and Anomaly Detection API."""
import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.services.commercial_intel import (
    compute_churn_intelligence,
    compute_expense_intelligence,
    compute_marketing_intelligence,
    compute_sales_intelligence,
    compute_sales_team_intelligence,
)

router = APIRouter(prefix="/commercial", tags=["Commercial Intelligence"])


@router.get("/sales")
def get_sales_intelligence(
    days: int = Query(default=0, ge=0, le=3650),
    branch_id: uuid.UUID | None = None,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_sales_intelligence(db, ctx.business_id, days=days, branch_id=branch_id)


@router.get("/expenses")
def get_expense_intelligence(
    days: int = Query(default=0, ge=0, le=3650),
    branch_id: uuid.UUID | None = None,
    department_id: uuid.UUID | None = None,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_expense_intelligence(
        db,
        ctx.business_id,
        days=days,
        branch_id=branch_id,
        department_id=department_id,
    )


@router.get("/anomalies")
def get_commercial_anomalies(
    days: int = Query(default=90, ge=7, le=730),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    exp = compute_expense_intelligence(db, ctx.business_id, days=days)
    return {"items": exp["anomalies"]}


@router.get("/marketing")
def get_marketing_intelligence(
    days: int = Query(default=0, ge=0, le=3650),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_marketing_intelligence(db, ctx.business_id, days=days)


@router.get("/churn")
def get_churn_intelligence(
    days: int = Query(default=0, ge=0, le=3650),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_churn_intelligence(db, ctx.business_id, days=days)


@router.get("/sales-team")
def get_sales_team_intelligence(
    days: int = Query(default=0, ge=0, le=3650),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_sales_team_intelligence(db, ctx.business_id, days=days)
