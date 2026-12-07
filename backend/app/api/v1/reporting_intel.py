"""Phase 6: Forecasting, Risk Alerts, Reporting Engine (PDF/XLSX/CSV), and AI Financial Analyst API."""
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.reporting_intel import ReportDefinition, ReportRun
from app.services.ai_analyst import answer_financial_question
from app.services.audit import audit
from app.services.commercial_intel import compute_expense_intelligence, compute_sales_intelligence
from app.services.financial_engine import compute_financial_statements
from app.services.forecasting_engine import compute_forecast, compute_risk_alerts
from app.services.report_exporter import export_csv, export_pdf, export_xlsx

router = APIRouter(prefix="/analytics-intel", tags=["Forecasting, Reports & AI Analyst"])


class ReportDefIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    report_type: str = Field(pattern="^(EXECUTIVE|PNL|BALANCE_SHEET|CASH_FLOW|SALES|EXPENSE)$")
    export_format: str = Field(default="PDF", pattern="^(PDF|XLSX|CSV)$")
    schedule_cron: str | None = Field(default=None, max_length=64)
    recipients: list[str] = Field(default_factory=list)
    filters: dict[str, Any] = Field(default_factory=dict)


class ReportExportIn(BaseModel):
    report_type: str = Field(default="PNL", pattern="^(EXECUTIVE|PNL|BALANCE_SHEET|CASH_FLOW|SALES|EXPENSE)$")
    export_format: str = Field(default="CSV", pattern="^(PDF|XLSX|CSV)$")


class AiAskIn(BaseModel):
    question: str = Field(min_length=2, max_length=1000)


@router.get("/forecast")
def get_forecast(
    horizon_months: int = Query(default=6, ge=1, le=24),
    scenario: str = Query(default="base", pattern="^(base|optimistic|pessimistic)$"),
    ctx: TenantContext = Depends(require("forecasting:read")),
    db: Session = Depends(get_db),
):
    return compute_forecast(db, ctx.business_id, horizon_months=horizon_months, scenario=scenario)


@router.get("/risks")
def get_risk_alerts(
    ctx: TenantContext = Depends(require("forecasting:read")),
    db: Session = Depends(get_db),
):
    return {"items": compute_risk_alerts(db, ctx.business_id)}


@router.get("/reports/definitions")
def list_report_definitions(
    ctx: TenantContext = Depends(require("reports:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(ReportDefinition)
        .where(ReportDefinition.business_id == ctx.business_id, ReportDefinition.deleted_at.is_(None))
        .order_by(desc(ReportDefinition.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "name": r.name,
                "report_type": r.report_type,
                "export_format": r.export_format,
                "schedule_cron": r.schedule_cron,
                "recipients": r.recipients or [],
                "last_run_at": r.last_run_at.isoformat() if r.last_run_at else None,
            }
            for r in rows
        ]
    }


@router.post("/reports/definitions", status_code=status.HTTP_201_CREATED)
def create_report_definition(
    body: ReportDefIn,
    ctx: TenantContext = Depends(require("reports:export")),
    db: Session = Depends(get_db),
):
    rd = ReportDefinition(
        business_id=ctx.business_id,
        name=body.name.strip(),
        report_type=body.report_type,
        export_format=body.export_format,
        schedule_cron=body.schedule_cron,
        recipients=body.recipients,
        filters=body.filters,
    )
    db.add(rd)
    db.flush()
    audit(db, "reports.definition.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="report_definition", resource_id=rd.id)
    db.commit()
    return {
        "id": str(rd.id),
        "name": rd.name,
        "report_type": rd.report_type,
        "export_format": rd.export_format,
        "schedule_cron": rd.schedule_cron,
    }


@router.get("/reports/runs")
def list_report_runs(
    limit: int = Query(default=30, ge=1, le=100),
    ctx: TenantContext = Depends(require("reports:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(ReportRun)
        .where(ReportRun.business_id == ctx.business_id)
        .order_by(desc(ReportRun.created_at))
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "report_type": r.report_type,
                "export_format": r.export_format,
                "status": r.status,
                "row_count": r.row_count,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


def _build_report_table(db: Session, business_id: uuid.UUID, report_type: str) -> tuple[str, list[str], list[list[Any]]]:
    if report_type in ("EXECUTIVE", "PNL"):
        stmts = compute_financial_statements(db, business_id)
        pnl = stmts["profit_and_loss"]
        headers = ["Line Item", "Amount"]
        rows = [
            ["Total Revenue", pnl["total_revenue"]],
            ["Cost of Goods Sold", pnl["cost_of_goods_sold"]],
            ["Gross Profit", pnl["gross_profit"]],
            ["Operating Expenses", pnl["operating_expenses"]],
            ["Net Profit", pnl["net_profit"]],
        ]
        for item in pnl["revenue_breakdown"]:
            rows.append([f"Revenue: {item['category']}", item["amount"]])
        for item in pnl["expense_breakdown"]:
            rows.append([f"Expense: {item['category']}", item["amount"]])
        return "Profit & Loss Statement", headers, rows

    if report_type == "BALANCE_SHEET":
        bs = compute_financial_statements(db, business_id)["balance_sheet"]
        headers = ["Section", "Account", "Balance"]
        rows: list[list[Any]] = []
        for a in bs["assets"]:
            rows.append(["Asset", f"{a['code']} {a['name']}", a["balance"]])
        rows.append(["Asset", "Open Receivables", bs["open_receivables"]])
        rows.append(["Total", "Total Assets", bs["total_assets"]])
        for l in bs["liabilities"]:
            rows.append(["Liability", f"{l['code']} {l['name']}", l["balance"]])
        rows.append(["Liability", "Open Payables", bs["open_payables"]])
        rows.append(["Total", "Total Liabilities", bs["total_liabilities"]])
        rows.append(["Total", "Total Equity", bs["total_equity"]])
        return "Balance Sheet", headers, rows

    if report_type == "CASH_FLOW":
        cf = compute_financial_statements(db, business_id)["cash_flow"]
        headers = ["Cash Flow Component", "Amount"]
        rows = [
            ["Operating Inflow", cf["operating_inflow"]],
            ["Operating Outflow", cf["operating_outflow"]],
            ["Net Operating Cash Flow", cf["net_operating_cash_flow"]],
            ["Ending Cash Balance", cf["ending_cash_balance"]],
        ]
        return "Cash Flow Statement", headers, rows

    if report_type == "SALES":
        sales = compute_sales_intelligence(db, business_id)
        headers = ["Category", "Amount"]
        rows = [[x["category"], x["amount"]] for x in sales["by_category"]]
        rows.insert(0, ["Total Sales (90d)", sales["total_sales"]])
        return "Sales Intelligence Report", headers, rows

    exp = compute_expense_intelligence(db, business_id)
    headers = ["Expense Category", "Amount"]
    rows = [[x["category"], x["amount"]] for x in exp["by_category"]]
    rows.insert(0, ["Total Expenses (90d)", exp["total_expenses"]])
    return "Expense Intelligence Report", headers, rows


@router.post("/reports/export")
def export_report(
    body: ReportExportIn,
    ctx: TenantContext = Depends(require("reports:export")),
    db: Session = Depends(get_db),
):
    title, headers, rows = _build_report_table(db, ctx.business_id, body.report_type)
    fmt = body.export_format.upper()

    if fmt == "CSV":
        payload = export_csv(headers, rows)
        media_type = "text/csv; charset=utf-8"
        ext = "csv"
    elif fmt == "XLSX":
        payload = export_xlsx(title, headers, rows)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ext = "xlsx"
    elif fmt == "PDF":
        payload = export_pdf(title, headers, rows)
        media_type = "application/pdf"
        ext = "pdf"
    else:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unsupported export format")

    run = ReportRun(
        business_id=ctx.business_id,
        report_type=body.report_type,
        export_format=fmt,
        status="COMPLETED",
        row_count=len(rows),
        summary={"title": title},
        created_by_id=ctx.user.id,
    )
    db.add(run)
    db.flush()
    audit(db, "reports.export", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="report_run", resource_id=run.id, meta={"type": body.report_type, "format": fmt})
    db.commit()

    filename = f"aqivo_{body.report_type.lower()}_{datetime.now(timezone.utc).strftime('%Y%m%d')}.{ext}"
    return Response(
        content=payload,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/ai/ask")
def ask_ai_analyst(
    body: AiAskIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    res = answer_financial_question(db, ctx.business_id, body.question.strip())
    db.commit()
    return res
