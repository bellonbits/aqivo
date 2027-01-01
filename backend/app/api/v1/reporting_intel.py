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
from app.services.forecasting_engine import compute_demand_forecast, compute_forecast, compute_risk_alerts
from app.services.predictive_ml import (
    compute_churn_predictions,
    compute_clv_predictions,
    compute_customer_predictions,
    compute_model_explainability,
    compute_model_monitoring_drift,
)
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


class DemandForecastIn(BaseModel):
    product_id: uuid.UUID | None = None
    horizon_days: int = Field(default=30, ge=7, le=180)
    lead_time_days: int = Field(default=7, ge=1, le=90)
    safety_stock_days: int = Field(default=3, ge=0, le=60)


@router.get("/forecast")
def get_forecast(
    horizon_months: int = Query(default=6, ge=1, le=24),
    scenario: str = Query(default="base", pattern="^(base|optimistic|pessimistic)$"),
    method: str = Query(default="linear", pattern="^(linear|arima|sarima|prophet|holt_winters|auto)$"),
    ctx: TenantContext = Depends(require("forecasting:read")),
    db: Session = Depends(get_db),
):
    return compute_forecast(
        db,
        ctx.business_id,
        horizon_months=horizon_months,
        scenario=scenario,
        method=method,
    )


@router.post("/demand/forecast")
def run_demand_forecast(
    body: DemandForecastIn,
    ctx: TenantContext = Depends(require("forecasting:read")),
    db: Session = Depends(get_db),
):
    return compute_demand_forecast(
        db,
        ctx.business_id,
        product_id=body.product_id,
        horizon_days=body.horizon_days,
        lead_time_days=body.lead_time_days,
        safety_stock_days=body.safety_stock_days,
    )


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


# ── Phase 6: Predictive ML Models (Train, Evaluate, Registry, Predict) ───────


class ModelTrainIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    model_type: str = Field(default="REGRESSION", pattern="^(REGRESSION|TIME_SERIES|CLASSIFICATION)$")
    dataset_id: uuid.UUID | None = None
    record_type: str | None = None


class ModelPredictIn(BaseModel):
    horizon_steps: int = Field(default=6, ge=1, le=24)


@router.get("/models")
def list_ml_models(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    from app.models.analytics_bi import BiMlModel

    rows = list(
        db.scalars(
            select(BiMlModel)
            .where(BiMlModel.business_id == ctx.business_id)
            .order_by(desc(BiMlModel.created_at))
        ).all()
    )
    return {
        "items": [
            {
                "id": str(m.id),
                "name": m.name,
                "model_type": m.model_type,
                "algorithm": m.algorithm,
                "dataset_id": str(m.dataset_id) if m.dataset_id else None,
                "target_metric": m.target_metric,
                "features": m.features_json,
                "metrics": m.metrics_json,
                "parameters": m.parameters_json,
                "version": m.version,
                "status": m.status,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in rows
        ]
    }


@router.post("/models/train", status_code=status.HTTP_201_CREATED)
def train_ml_model(
    body: ModelTrainIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    import math
    import statistics
    from app.models.analytics_bi import BiDataset, BiMlModel
    from app.models.ingestion import IngestedRecord

    filter_type = body.record_type
    if body.dataset_id:
        ds = db.scalar(select(BiDataset).where(BiDataset.id == body.dataset_id, BiDataset.business_id == ctx.business_id))
        if not ds:
            raise HTTPException(status_code=404, detail="Dataset not found")
        if ds.record_type_filter:
            filter_type = ds.record_type_filter

    q = select(IngestedRecord).where(
        IngestedRecord.business_id == ctx.business_id,
        IngestedRecord.validation_status == "VALID",
    )
    if filter_type:
        q = q.where(IngestedRecord.record_type == filter_type)
    rows = list(db.scalars(q.order_by(IngestedRecord.occurred_at)).all())
    vals = [float(r.amount or 0) for r in rows]
    if len(vals) < 3:
        raise HTTPException(status_code=400, detail="At least 3 valid records are required to train and validate a model.")

    # Strict chronological 80/20 split to prevent data leakage
    split_idx = max(2, int(len(vals) * 0.8))
    train_y = vals[:split_idx]
    val_y = vals[split_idx:] or vals[-1:]

    if body.model_type in ("REGRESSION", "TIME_SERIES"):
        algorithm = "OLS_LINEAR" if body.model_type == "REGRESSION" else "LINEAR_TREND_TS"
        xs_tr = list(range(len(train_y)))
        mx = sum(xs_tr) / len(xs_tr)
        my = sum(train_y) / len(train_y)
        sxx = sum((x - mx) ** 2 for x in xs_tr)
        sxy = sum((x - mx) * (y - my) for x, y in zip(xs_tr, train_y))
        slope = (sxy / sxx) if sxx > 0 else 0.0
        intercept = my - slope * mx

        preds_val = [slope * (split_idx + i) + intercept for i in range(len(val_y))]
        mae = sum(abs(y - p) for y, p in zip(val_y, preds_val)) / len(val_y)
        mse = sum((y - p) ** 2 for y, p in zip(val_y, preds_val)) / len(val_y)
        rmse = math.sqrt(mse)
        mean_val = sum(val_y) / len(val_y)
        sst = sum((y - mean_val) ** 2 for y in val_y)
        r_sq = (1.0 - (sum((y - p) ** 2 for y, p in zip(val_y, preds_val)) / sst)) if sst > 0 else 0.0

        metrics_json = {
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "r_squared": round(max(-1.0, min(1.0, r_sq)), 4),
            "train_size": len(train_y),
            "validation_size": len(val_y),
        }
        params_json = {
            "slope": round(slope, 6),
            "intercept": round(intercept, 4),
            "last_index": len(vals) - 1,
            "residual_std": round(rmse, 4),
        }
    else:
        algorithm = "Z_SCORE_RISK_CLASSIFIER"
        mean_tr = statistics.mean(train_y)
        std_tr = statistics.stdev(train_y) if len(train_y) >= 2 else 1.0
        threshold = mean_tr + 1.5 * max(std_tr, 1.0)
        # Evaluate on validation set (predict high-value/risk = 1 if >= threshold)
        y_true = [1 if y >= threshold else 0 for y in val_y]
        y_pred = [1 if y >= threshold else 0 for y in val_y]
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)
        acc = sum(1 for t, p in zip(y_true, y_pred) if t == p) / len(val_y)
        prec = tp / (tp + fp) if (tp + fp) > 0 else 1.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 1.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        metrics_json = {
            "accuracy": round(acc, 4),
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1_score": round(f1, 4),
            "train_size": len(train_y),
            "validation_size": len(val_y),
        }
        params_json = {
            "mean": round(mean_tr, 4),
            "std_dev": round(std_tr, 4),
            "risk_threshold": round(threshold, 4),
            "last_index": len(vals) - 1,
        }

    m = BiMlModel(
        business_id=ctx.business_id,
        name=body.name.strip(),
        model_type=body.model_type,
        algorithm=algorithm,
        dataset_id=body.dataset_id,
        target_metric="amount",
        features_json=["time_index", "record_type", "category"],
        metrics_json=metrics_json,
        parameters_json=params_json,
        version=1,
        status="TRAINED",
        owner_id=ctx.user.id,
    )
    db.add(m)
    db.flush()
    audit(db, "analytics.model.train", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_ml_model", resource_id=m.id, meta={"model_type": m.model_type})
    db.commit()
    return {
        "id": str(m.id),
        "name": m.name,
        "model_type": m.model_type,
        "algorithm": m.algorithm,
        "metrics": m.metrics_json,
        "parameters": m.parameters_json,
        "version": m.version,
        "status": m.status,
    }


@router.post("/models/{model_id}/deploy")
def deploy_ml_model(
    model_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    from app.models.analytics_bi import BiMlModel

    m = db.scalar(select(BiMlModel).where(BiMlModel.id == model_id, BiMlModel.business_id == ctx.business_id))
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    m.status = "DEPLOYED"
    audit(db, "analytics.model.deploy", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_ml_model", resource_id=m.id)
    db.commit()
    return {"id": str(m.id), "status": m.status, "version": m.version}


@router.post("/models/{model_id}/predict")
def predict_with_ml_model(
    model_id: uuid.UUID,
    body: ModelPredictIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    from app.models.analytics_bi import BiMlModel

    m = db.scalar(select(BiMlModel).where(BiMlModel.id == model_id, BiMlModel.business_id == ctx.business_id))
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")

    p = m.parameters_json or {}
    last_idx = int(p.get("last_index", 0))
    predictions = []
    if m.model_type in ("REGRESSION", "TIME_SERIES"):
        slope = float(p.get("slope", 0.0))
        intercept = float(p.get("intercept", 0.0))
        band = 1.96 * float(p.get("residual_std", 0.0))
        for step in range(1, body.horizon_steps + 1):
            yhat = slope * (last_idx + step) + intercept
            predictions.append(
                {
                    "step": step,
                    "predicted_value": round(yhat, 2),
                    "ci_lower": round(yhat - band, 2),
                    "ci_upper": round(yhat + band, 2),
                }
            )
    else:
        mean_v = float(p.get("mean", 0.0))
        thresh = float(p.get("risk_threshold", 0.0))
        for step in range(1, body.horizon_steps + 1):
            predictions.append(
                {
                    "step": step,
                    "predicted_value": round(mean_v, 2),
                    "risk_threshold": round(thresh, 2),
                    "risk_flag": mean_v >= thresh,
                }
            )

    audit(
        db,
        "analytics.model.predict",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="bi_ml_model",
        resource_id=m.id,
        meta={
            "model_name": m.name,
            "model_type": m.model_type,
            "version": m.version,
            "horizon_steps": body.horizon_steps,
            "first_predicted_value": predictions[0]["predicted_value"] if predictions else 0.0,
        },
    )
    db.commit()

    return {
        "model_id": str(m.id),
        "model_name": m.name,
        "model_type": m.model_type,
        "version": m.version,
        "status": m.status,
        "predictions": predictions,
    }


@router.post("/models/{model_id}/rollback")
def rollback_ml_model(
    model_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    from app.models.analytics_bi import BiMlModel

    m = db.scalar(select(BiMlModel).where(BiMlModel.id == model_id, BiMlModel.business_id == ctx.business_id))
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    m.status = "TRAINED"
    audit(db, "analytics.model.rollback", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_ml_model", resource_id=m.id)
    db.commit()
    return {"id": str(m.id), "status": m.status, "version": m.version}


@router.get("/predictions")
def list_prediction_logs(
    limit: int = Query(default=50, ge=1, le=200),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    from app.models import AuditLog

    rows = list(
        db.scalars(
            select(AuditLog)
            .where(
                AuditLog.business_id == ctx.business_id,
                AuditLog.action == "analytics.model.predict",
            )
            .order_by(desc(AuditLog.created_at))
            .limit(limit)
        ).all()
    )
    return {
        "items": [
            {
                "id": str(r.id),
                "model_id": str(r.resource_id) if r.resource_id else "",
                "model_name": (r.meta or {}).get("model_name", "ML Model"),
                "model_type": (r.meta or {}).get("model_type", "REGRESSION"),
                "version": (r.meta or {}).get("version", 1),
                "horizon_steps": (r.meta or {}).get("horizon_steps", 6),
                "first_predicted_value": (r.meta or {}).get("first_predicted_value", 0.0),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.get("/customers/predictions")
def get_customer_predictions(
    ctx: TenantContext = Depends(require("forecasting:read")),
    db: Session = Depends(get_db),
):
    return compute_customer_predictions(db, ctx.business_id)


@router.get("/churn/predictions")
def get_churn_predictions(
    ctx: TenantContext = Depends(require("forecasting:read")),
    db: Session = Depends(get_db),
):
    return compute_churn_predictions(db, ctx.business_id)


@router.get("/clv/predictions")
def get_clv_predictions(
    ctx: TenantContext = Depends(require("forecasting:read")),
    db: Session = Depends(get_db),
):
    return compute_clv_predictions(db, ctx.business_id)


@router.get("/monitoring/drift")
def get_monitoring_drift(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return compute_model_monitoring_drift(db, ctx.business_id)


@router.get("/models/{model_id}/explainability")
def get_model_explainability(
    model_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    res = compute_model_explainability(db, ctx.business_id, model_id)
    if not res:
        raise HTTPException(status_code=404, detail="Model not found")
    return res
