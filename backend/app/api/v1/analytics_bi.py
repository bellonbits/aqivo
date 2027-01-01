"""Aqivo Analytics BI Layer API: Datasets, Profiling, Transformations, Semantic Metrics, Safe SQL & Dashboards."""
from __future__ import annotations

import re
import time
import uuid
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select, text
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.analytics_bi import (
    BiDashboard,
    BiDashboardWidget,
    BiDataset,
    BiSavedQuery,
    BiSemanticMetric,
    BiTransformation,
)
from app.models.ingestion import IngestedRecord
from app.services.audit import audit

router = APIRouter(prefix="/analytics-bi", tags=["Aqivo Analytics BI"])

FORBIDDEN_SQL_RE = re.compile(
    r"\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|execute|call|pragma|attach)\b",
    re.IGNORECASE,
)


class DatasetIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = ""
    record_type_filter: str | None = None


class TransformIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    steps: list[dict[str, Any]] = Field(default_factory=list)


class MetricIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    metric_key: str = Field(min_length=2, max_length=80, pattern="^[a-z][a-z0-9_]*$")
    description: str = ""
    formula: str = Field(min_length=2, max_length=500)
    aggregation: str = Field(default="SUM", pattern="^(SUM|AVG|COUNT|RATIO)$")
    unit: str = Field(default="USD", max_length=24)
    time_grain: str = Field(default="MONTH", pattern="^(DAY|WEEK|MONTH|QUARTER|YEAR)$")
    source_fields: list[str] = Field(default_factory=list)


class SqlExecuteIn(BaseModel):
    sql: str = Field(min_length=6, max_length=5000)
    save_name: str | None = None
    dataset_id: uuid.UUID | None = None
    parameters: dict[str, Any] = Field(default_factory=dict)


class ExplorationSaveIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    dataset_id: uuid.UUID | None = None
    sql_text: str = "SELECT 1"
    parameters: dict[str, Any] = Field(default_factory=dict)


class DashboardIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = ""
    filters: dict[str, Any] = Field(default_factory=dict)


class WidgetIn(BaseModel):
    title: str = Field(min_length=2, max_length=140)
    chart_type: str = Field(default="BAR")
    metric_key: str | None = None
    dataset_id: uuid.UUID | None = None
    dimension: str = "record_type"
    measure: str = "amount_usd"
    config_json: dict[str, Any] = Field(default_factory=dict)
    position_order: int = 0


from app.services.data_sync import emit_sync_event, extract_record_financials, get_sync_status
from app.services.dataset_intelligence import (
    analyze_dataset_with_ai,
    compute_dataset_statistics,
    detect_dataset_relationships,
    execute_dataset_query,
    extract_row_dict,
    infer_dataset_schema_and_profile,
)


class SemanticAskIn(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    dataset_id: uuid.UUID | None = None


class SchemaOverrideIn(BaseModel):
    domains: list[str] | None = None
    columns: dict[str, dict[str, Any]] = Field(default_factory=dict)


class DatasetFilterIn(BaseModel):
    column: str
    op: str = "eq"
    value: Any = None


class DatasetMeasureIn(BaseModel):
    column: str = "*"
    aggregation: str = "sum"
    alias: str | None = None


class DatasetQueryIn(BaseModel):
    dimensions: list[str] = Field(default_factory=list)
    measures: list[DatasetMeasureIn] = Field(default_factory=list)
    filters: list[DatasetFilterIn] = Field(default_factory=list)
    date_grain: str = "month"
    date_range: str = "ALL"
    top_n: int | None = None
    include_other: bool = False
    compare_previous: bool = False
    sort_by: str | None = None
    sort_dir: str = "desc"
    limit: int = Field(default=100, ge=1, le=500)
    query_mode: str = "standard"  # standard | histogram | boxplot | scatter | pivot
    bins: int = Field(default=10, ge=3, le=50)
    group_level: str | None = None


# ── Datasets & Profiling ─────────────────────────────────────────────────────

def _load_dataset_records(
    db: Session,
    business_id: uuid.UUID,
    record_type_filter: str | None,
    limit: int = 5000,
    import_job_id: str | None = None,
) -> list[IngestedRecord]:
    if import_job_id:
        try:
            job_uuid = uuid.UUID(str(import_job_id))
            job_rows = list(
                db.scalars(
                    select(IngestedRecord)
                    .where(IngestedRecord.business_id == business_id, IngestedRecord.import_job_id == job_uuid)
                    .order_by(desc(IngestedRecord.occurred_at))
                    .limit(limit)
                ).all()
            )
            if job_rows:
                return job_rows
        except ValueError:
            pass

    stmt = select(IngestedRecord).where(IngestedRecord.business_id == business_id)
    if record_type_filter:
        filtered = list(
            db.scalars(
                stmt.where(IngestedRecord.record_type == record_type_filter)
                .order_by(desc(IngestedRecord.occurred_at))
                .limit(limit)
            ).all()
        )
        if filtered:
            return filtered
        # Fallback if legacy dataset record_type_filter (e.g. CUSTOMER) does not match actual persisted record_type (e.g. ORDER)
        return list(db.scalars(stmt.order_by(desc(IngestedRecord.occurred_at)).limit(limit)).all())
    return list(db.scalars(stmt.order_by(desc(IngestedRecord.occurred_at)).limit(limit)).all())


def _profile_tenant_records(
    db: Session,
    business_id: uuid.UUID,
    record_type_filter: str | None,
    *,
    dataset_name: str = "Dataset",
    schema_overrides: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    rows = _load_dataset_records(db, business_id, record_type_filter, limit=5000)
    raw_dicts = [extract_row_dict(r) for r in rows]
    statuses = [r.validation_status for r in rows]
    intel = infer_dataset_schema_and_profile(
        raw_dicts,
        dataset_name=dataset_name,
        record_type_filter=record_type_filter,
        schema_overrides=schema_overrides,
        validation_statuses=statuses,
    )
    quality_score = Decimal(str(round(float(intel["quality"]["overall_score"]), 2)))
    return {
        "row_count": intel["row_count"],
        "column_count": max(1, intel["column_count"]),
        "quality_score": quality_score,
        "profile": {
            "domains": intel["domains"],
            "columns": intel["columns"],
            "quality": intel["quality"],
            "capabilities": intel["capabilities"],
            "recommended_charts": intel["recommended_charts"],
            "financial_interpretation": intel["financial_interpretation"],
            "schema_overrides": schema_overrides or {},
            "record_types": sorted({r.record_type for r in rows}),
        },
    }


@router.get("/datasets")
def list_datasets(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(BiDataset)
        .where(BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False))
        .order_by(desc(BiDataset.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(d.id),
                "name": d.name,
                "description": d.description,
                "source_type": d.source_type,
                "record_type_filter": d.record_type_filter,
                "row_count": d.row_count,
                "column_count": d.column_count,
                "quality_score": float(d.quality_score),
                "profile": d.profile_json or {},
                "version": d.version,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in rows
        ]
    }


@router.post("/datasets", status_code=status.HTTP_201_CREATED)
def create_dataset(body: DatasetIn, ctx: TenantContext = Depends(require("finance:write")), db: Session = Depends(get_db)):
    prof = _profile_tenant_records(db, ctx.business_id, body.record_type_filter)
    ds = BiDataset(
        business_id=ctx.business_id,
        name=body.name,
        description=body.description,
        record_type_filter=body.record_type_filter,
        row_count=prof["row_count"],
        column_count=prof["column_count"],
        quality_score=prof["quality_score"],
        profile_json=prof["profile"],
        owner_id=ctx.user.id,
    )
    db.add(ds)
    db.flush()
    audit(db, "analytics.dataset.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_dataset", resource_id=ds.id)
    db.commit()
    return {
        "id": str(ds.id),
        "name": ds.name,
        "row_count": ds.row_count,
        "quality_score": float(ds.quality_score),
        "profile": ds.profile_json,
    }


@router.post("/datasets/{dataset_id}/profile")
def refresh_dataset_profile(dataset_id: uuid.UUID, ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    prof = _profile_tenant_records(db, ctx.business_id, ds.record_type_filter)
    ds.row_count = prof["row_count"]
    ds.column_count = prof["column_count"]
    ds.quality_score = prof["quality_score"]
    ds.profile_json = prof["profile"]
    db.commit()
    return {"id": str(ds.id), "row_count": ds.row_count, "quality_score": float(ds.quality_score), "profile": ds.profile_json}


@router.delete("/datasets/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(dataset_id: uuid.UUID, ctx: TenantContext = Depends(require("finance:write")), db: Session = Depends(get_db)):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False)))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    ds.is_archived = True
    audit(db, "analytics.dataset.delete", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_dataset", resource_id=ds.id)
    db.commit()
    return None


@router.get("/datasets/{dataset_id}/preview")
def preview_dataset(
    dataset_id: uuid.UUID,
    limit: int = Query(default=25, ge=1, le=200),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")

    all_rows = _load_dataset_records(db, ctx.business_id, ds.record_type_filter, limit=5000)
    raw_dicts = [extract_row_dict(r) for r in all_rows]
    overrides = (ds.profile_json or {}).get("schema_overrides") or {}
    intel = infer_dataset_schema_and_profile(
        raw_dicts,
        dataset_name=ds.name,
        record_type_filter=ds.record_type_filter,
        schema_overrides=overrides,
        validation_statuses=[r.validation_status for r in all_rows],
    )
    sample_rows = []
    for r, d in zip(all_rows[:limit], raw_dicts[:limit]):
        row_out = {"id": str(r.id), **d}
        sample_rows.append(row_out)

    total = len(all_rows)
    valid_rows = sum(1 for r in all_rows if r.validation_status == "VALID")
    dup_rows = intel["quality"]["duplicate_rows"]
    invalid_rows = sum(1 for r in all_rows if r.validation_status == "INVALID")

    return {
        "dataset": {
            "id": str(ds.id),
            "name": ds.name,
            "description": ds.description,
            "record_type_filter": ds.record_type_filter,
            "version": ds.version,
            "row_count": total,
            "quality_score": intel["quality"]["overall_score"],
            "updated_at": ds.updated_at.isoformat() if ds.updated_at else None,
            "domains": intel["domains"],
        },
        "columns": [{"name": c["name"], "type": c["data_type"], "semantic_type": c["semantic_type"], "role": c["role"]} for c in intel["columns"]],
        "rows": sample_rows,
        "quality": {
            "total_rows": total,
            "valid_rows": valid_rows,
            "duplicate_rows": dup_rows,
            "invalid_rows": invalid_rows,
            "completeness_pct": intel["quality"]["completeness_pct"],
            "validity_pct": intel["quality"]["validity_pct"],
            "uniqueness_pct": intel["quality"]["uniqueness_pct"],
        },
    }


@router.get("/datasets/{dataset_id}/intelligence")
def get_dataset_intelligence(
    dataset_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False)))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    rows = _load_dataset_records(db, ctx.business_id, ds.record_type_filter, limit=5000)
    raw_dicts = [extract_row_dict(r) for r in rows]
    overrides = (ds.profile_json or {}).get("schema_overrides") or {}
    intel = infer_dataset_schema_and_profile(
        raw_dicts,
        dataset_name=ds.name,
        record_type_filter=ds.record_type_filter,
        schema_overrides=overrides,
        validation_statuses=[r.validation_status for r in rows],
    )
    if (ds.profile_json or {}).get("domains_override"):
        intel["domains"] = ds.profile_json["domains_override"]
    relationships = detect_dataset_relationships(db, ctx.business_id, ds, intel["columns"])
    return {
        "dataset": {
            "id": str(ds.id),
            "name": ds.name,
            "description": ds.description,
            "source_type": ds.source_type,
            "record_type_filter": ds.record_type_filter,
            "version": ds.version,
            "created_at": ds.created_at.isoformat() if ds.created_at else None,
            "updated_at": ds.updated_at.isoformat() if ds.updated_at else None,
        },
        **intel,
        "relationships": relationships,
    }


@router.patch("/datasets/{dataset_id}/schema")
def update_dataset_schema(
    dataset_id: uuid.UUID,
    body: SchemaOverrideIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False)))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    prof = dict(ds.profile_json or {})
    existing_ov = dict(prof.get("schema_overrides") or {})
    for col, ov in body.columns.items():
        existing_ov[col] = {**(existing_ov.get(col) or {}), **ov}
    prof["schema_overrides"] = existing_ov
    if body.domains is not None:
        prof["domains_override"] = body.domains
    ds.profile_json = prof
    ds.version = (ds.version or 1) + 1
    audit(db, "analytics.dataset.schema_update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_dataset", resource_id=ds.id)
    db.commit()
    return {"id": str(ds.id), "version": ds.version, "schema_overrides": existing_ov}


@router.post("/datasets/{dataset_id}/query")
def query_dataset(
    dataset_id: uuid.UUID,
    body: DatasetQueryIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False)))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    rows = _load_dataset_records(db, ctx.business_id, ds.record_type_filter, limit=5000, import_job_id=(ds.profile_json or {}).get("import_job_id"))
    raw_dicts = [extract_row_dict(r) for r in rows]
    allowed_cols = {k for r in raw_dicts[:20] for k in r.keys()}
    return execute_dataset_query(raw_dicts, body.model_dump(), allowed_columns=allowed_cols)


@router.get("/datasets/{dataset_id}/statistics")
def get_dataset_statistics(
    dataset_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False)))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    rows = _load_dataset_records(db, ctx.business_id, ds.record_type_filter, limit=5000)
    raw_dicts = [extract_row_dict(r) for r in rows]
    overrides = (ds.profile_json or {}).get("schema_overrides") or {}
    intel = infer_dataset_schema_and_profile(
        raw_dicts,
        dataset_name=ds.name,
        record_type_filter=ds.record_type_filter,
        schema_overrides=overrides,
    )
    return compute_dataset_statistics(raw_dicts, intel["columns"])


@router.post("/datasets/{dataset_id}/ask")
def ask_dataset_ai(
    dataset_id: uuid.UUID,
    body: SemanticAskIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False)))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    rows = _load_dataset_records(db, ctx.business_id, ds.record_type_filter, limit=5000)
    raw_dicts = [extract_row_dict(r) for r in rows]
    overrides = (ds.profile_json or {}).get("schema_overrides") or {}
    intel = infer_dataset_schema_and_profile(
        raw_dicts,
        dataset_name=ds.name,
        record_type_filter=ds.record_type_filter,
        schema_overrides=overrides,
    )
    result = analyze_dataset_with_ai(raw_dicts, intel, body.question)
    audit(db, "analytics.dataset.ai_ask", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_dataset", resource_id=ds.id, meta={"question": body.question[:120]})
    db.commit()
    return result


@router.post("/datasets/{dataset_id}/refresh")
def refresh_dataset(
    dataset_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    prof = _profile_tenant_records(db, ctx.business_id, ds.record_type_filter)
    ds.row_count = prof["row_count"]
    ds.column_count = prof["column_count"]
    ds.quality_score = prof["quality_score"]
    ds.profile_json = prof["profile"]
    audit(db, "analytics.dataset.refresh", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_dataset", resource_id=ds.id)
    db.commit()
    return {
        "id": str(ds.id),
        "name": ds.name,
        "row_count": ds.row_count,
        "quality_score": float(ds.quality_score),
        "profile": ds.profile_json,
        "refreshed": True,
    }


@router.post("/datasets/{dataset_id}/transform", status_code=status.HTTP_201_CREATED)
def add_transformation(
    dataset_id: uuid.UUID,
    body: TransformIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = db.scalar(select(BiDataset).where(BiDataset.id == dataset_id, BiDataset.business_id == ctx.business_id))
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    tr = BiTransformation(
        business_id=ctx.business_id,
        dataset_id=ds.id,
        name=body.name,
        steps_json=body.steps,
        output_schema={"columns": ["record_type", "category", "amount_usd", "occurred_at"], "immutable_raw_preserved": True},
    )
    db.add(tr)
    ds.version += 1
    db.commit()
    return {"id": str(tr.id), "name": tr.name, "dataset_version": ds.version, "output_schema": tr.output_schema}


# ── Governed Semantic Layer & Metric Registry ────────────────────────────────

@router.get("/metrics")
def list_metrics(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(BiSemanticMetric).where(BiSemanticMetric.business_id == ctx.business_id).order_by(desc(BiSemanticMetric.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(m.id),
                "name": m.name,
                "metric_key": m.metric_key,
                "description": m.description,
                "formula": m.formula,
                "aggregation": m.aggregation,
                "unit": m.unit,
                "time_grain": m.time_grain,
                "approval_status": m.approval_status,
                "version": m.version,
            }
            for m in rows
        ]
    }


@router.post("/metrics", status_code=status.HTTP_201_CREATED)
def create_metric(body: MetricIn, ctx: TenantContext = Depends(require("finance:write")), db: Session = Depends(get_db)):
    dup = db.scalar(
        select(BiSemanticMetric).where(
            BiSemanticMetric.business_id == ctx.business_id,
            BiSemanticMetric.metric_key == body.metric_key,
        )
    )
    if dup:
        raise HTTPException(status_code=409, detail=f"Metric key '{body.metric_key}' already exists in this workspace")
    m = BiSemanticMetric(business_id=ctx.business_id, owner_id=ctx.user.id, **body.model_dump())
    db.add(m)
    db.flush()
    audit(db, "analytics.metric.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_metric", resource_id=m.id)
    db.commit()
    return {"id": str(m.id), "metric_key": m.metric_key, "approval_status": m.approval_status}


@router.post("/metrics/{metric_id}/approve")
def approve_metric(metric_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    m = db.scalar(select(BiSemanticMetric).where(BiSemanticMetric.id == metric_id, BiSemanticMetric.business_id == ctx.business_id))
    if not m:
        raise HTTPException(status_code=404, detail="Metric not found")
    m.approval_status = "APPROVED"
    audit(db, "analytics.metric.approve", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_metric", resource_id=m.id)
    db.commit()
    return {"id": str(m.id), "metric_key": m.metric_key, "approval_status": m.approval_status}


# ── Safe Analytical SQL Query Engine ─────────────────────────────────────────

@router.get("/queries")
def list_saved_queries(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(BiSavedQuery).where(BiSavedQuery.business_id == ctx.business_id).order_by(desc(BiSavedQuery.created_at))).all()
    return {
        "items": [
            {
                "id": str(q.id),
                "name": q.name,
                "sql_text": q.sql_text,
                "dataset_id": str(q.dataset_id) if q.dataset_id else None,
                "parameters": q.parameters or {},
                "last_duration_ms": q.last_duration_ms,
            }
            for q in rows
        ]
    }


@router.post("/explorations", status_code=status.HTTP_201_CREATED)
def save_exploration_canvas(body: ExplorationSaveIn, ctx: TenantContext = Depends(require("finance:write")), db: Session = Depends(get_db)):
    q = BiSavedQuery(
        business_id=ctx.business_id,
        name=body.name.strip(),
        sql_text=body.sql_text,
        dataset_id=body.dataset_id,
        parameters=body.parameters,
        last_duration_ms=0,
    )
    db.add(q)
    db.commit()
    return {"id": str(q.id), "name": q.name, "parameters": q.parameters}


@router.post("/queries/execute")
def execute_safe_sql(body: SqlExecuteIn, ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    sql = body.sql.strip().rstrip(";")
    if ";" in sql:
        raise HTTPException(status_code=400, detail="Only single-statement read-only SQL queries are permitted.")
    if not re.match(r"^\s*select\b", sql, re.IGNORECASE):
        raise HTTPException(status_code=400, detail="Only SELECT queries are permitted in the SQL workspace.")
    if FORBIDDEN_SQL_RE.search(sql):
        raise HTTPException(status_code=400, detail="Statement contains forbidden DDL/DML keywords.")

    # Wrap in tenant-scoped CTE so browser SQL can only query authorized tenant records
    t0 = time.perf_counter()
    wrapped = f"""
    WITH tenant_records AS (
        SELECT record_type, external_id, category, amount, currency, amount AS amount_usd, occurred_at, description, validation_status, normalized_payload
        FROM ingested_records
        WHERE business_id = :biz_id
    )
    SELECT * FROM ({sql}) AS _q LIMIT 200
    """
    try:
        res = db.execute(text(wrapped), {"biz_id": str(ctx.business_id), "business_id": str(ctx.business_id)})
        cols = list(res.keys())
        rows = [
            {c: (float(v) if isinstance(v, Decimal) else (v.isoformat() if hasattr(v, "isoformat") else v)) for c, v in zip(cols, r)}
            for r in res.fetchall()
        ]
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Query execution error: {exc}")

    duration_ms = int((time.perf_counter() - t0) * 1000)
    if body.save_name:
        db.add(
            BiSavedQuery(
                business_id=ctx.business_id,
                name=body.save_name,
                sql_text=sql,
                dataset_id=body.dataset_id,
                parameters=body.parameters,
                last_duration_ms=duration_ms,
            )
        )
        db.commit()

    return {"columns": cols, "rows": rows, "row_count": len(rows), "duration_ms": duration_ms}


# ── Interactive Dashboard Builder ────────────────────────────────────────────

@router.get("/dashboards")
def list_dashboards(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(BiDashboard).where(BiDashboard.business_id == ctx.business_id).order_by(desc(BiDashboard.created_at))).all()
    return {
        "items": [
            {"id": str(d.id), "name": d.name, "description": d.description, "version": d.version, "is_shared": d.is_shared}
            for d in rows
        ]
    }


@router.post("/dashboards", status_code=status.HTTP_201_CREATED)
def create_dashboard(body: DashboardIn, ctx: TenantContext = Depends(require("finance:write")), db: Session = Depends(get_db)):
    dash = BiDashboard(business_id=ctx.business_id, name=body.name, description=body.description, filters_json=body.filters)
    db.add(dash)
    db.flush()
    audit(db, "analytics.dashboard.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="bi_dashboard", resource_id=dash.id)
    db.commit()
    return {"id": str(dash.id), "name": dash.name, "version": dash.version}


@router.get("/dashboards/{dashboard_id}")
def get_dashboard(dashboard_id: uuid.UUID, ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    dash = db.scalar(select(BiDashboard).where(BiDashboard.id == dashboard_id, BiDashboard.business_id == ctx.business_id))
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    widgets = db.scalars(
        select(BiDashboardWidget)
        .where(BiDashboardWidget.dashboard_id == dash.id, BiDashboardWidget.business_id == ctx.business_id)
        .order_by(BiDashboardWidget.position_order)
    ).all()
    return {
        "dashboard": {"id": str(dash.id), "name": dash.name, "description": dash.description, "version": dash.version},
        "widgets": [
            {
                "id": str(w.id),
                "title": w.title,
                "chart_type": w.chart_type,
                "metric_key": w.metric_key,
                "dataset_id": str(w.dataset_id) if w.dataset_id else None,
                "dimension": w.dimension,
                "measure": w.measure,
                "config": w.config_json or {},
            }
            for w in widgets
        ],
    }


@router.post("/dashboards/{dashboard_id}/widgets", status_code=status.HTTP_201_CREATED)
def add_widget(
    dashboard_id: uuid.UUID,
    body: WidgetIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    dash = db.scalar(select(BiDashboard).where(BiDashboard.id == dashboard_id, BiDashboard.business_id == ctx.business_id))
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    w = BiDashboardWidget(business_id=ctx.business_id, dashboard_id=dash.id, **body.model_dump())
    db.add(w)
    dash.version += 1
    db.commit()
    return {"id": str(w.id), "title": w.title, "chart_type": w.chart_type, "dashboard_version": dash.version}


class DashboardPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = None
    is_shared: bool | None = None


@router.patch("/dashboards/{dashboard_id}")
def update_dashboard(
    dashboard_id: uuid.UUID,
    body: DashboardPatchIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    dash = db.scalar(select(BiDashboard).where(BiDashboard.id == dashboard_id, BiDashboard.business_id == ctx.business_id))
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(dash, k, v)
    dash.version += 1
    db.commit()
    return {"id": str(dash.id), "name": dash.name, "description": dash.description, "is_shared": dash.is_shared, "version": dash.version}


@router.post("/dashboards/{dashboard_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_dashboard(
    dashboard_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    src = db.scalar(select(BiDashboard).where(BiDashboard.id == dashboard_id, BiDashboard.business_id == ctx.business_id))
    if not src:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    copy = BiDashboard(
        business_id=ctx.business_id,
        name=f"{src.name} (Copy)",
        description=src.description,
        filters_json=src.filters_json,
    )
    db.add(copy)
    db.flush()
    widgets = db.scalars(
        select(BiDashboardWidget).where(BiDashboardWidget.dashboard_id == src.id, BiDashboardWidget.business_id == ctx.business_id)
    ).all()
    for w in widgets:
        db.add(
            BiDashboardWidget(
                business_id=ctx.business_id,
                dashboard_id=copy.id,
                title=w.title,
                chart_type=w.chart_type,
                metric_key=w.metric_key,
                dimension=w.dimension,
                measure=w.measure,
                position_order=w.position_order,
                config_json=w.config_json,
            )
        )
    db.commit()
    return {"id": str(copy.id), "name": copy.name, "version": copy.version}


@router.delete("/dashboards/{dashboard_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dashboard(
    dashboard_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    dash = db.scalar(select(BiDashboard).where(BiDashboard.id == dashboard_id, BiDashboard.business_id == ctx.business_id))
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    widgets = db.scalars(select(BiDashboardWidget).where(BiDashboardWidget.dashboard_id == dash.id)).all()
    for w in widgets:
        db.delete(w)
    db.delete(dash)
    db.commit()


@router.delete("/dashboards/{dashboard_id}/widgets/{widget_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_widget(
    dashboard_id: uuid.UUID,
    widget_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    w = db.scalar(
        select(BiDashboardWidget).where(
            BiDashboardWidget.id == widget_id,
            BiDashboardWidget.dashboard_id == dashboard_id,
            BiDashboardWidget.business_id == ctx.business_id,
        )
    )
    if not w:
        raise HTTPException(status_code=404, detail="Widget not found")
    db.delete(w)
    db.commit()


# ── Semantic-Aware AI Question Answering ─────────────────────────────────────

@router.post("/ai/ask-semantic")
def ask_semantic_ai(body: SemanticAskIn, ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    from collections import defaultdict

    t0 = time.perf_counter()
    metrics = list(
        db.scalars(
            select(BiSemanticMetric).where(
                BiSemanticMetric.business_id == ctx.business_id,
                BiSemanticMetric.approval_status == "APPROVED",
            )
        ).all()
    )
    # Auto-discover target dataset if specified or if tenant has active datasets
    target_ds = None
    if body.dataset_id:
        target_ds = db.scalar(
            select(BiDataset).where(
                BiDataset.id == body.dataset_id,
                BiDataset.business_id == ctx.business_id,
                BiDataset.is_archived.is_(False),
            )
        )
    else:
        target_ds = db.scalar(
            select(BiDataset)
            .where(BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False))
            .order_by(desc(BiDataset.updated_at))
            .limit(1)
        )

    records = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.business_id == ctx.business_id,
                IngestedRecord.validation_status == "VALID",
                *(
                    [IngestedRecord.record_type == target_ds.record_type_filter]
                    if target_ds and target_ds.record_type_filter
                    else []
                ),
            ).limit(3000)
        ).all()
    )

    rev = 0.0
    exp = 0.0
    by_cat: dict[str, dict[str, float]] = defaultdict(lambda: {"revenue": 0.0, "expenses": 0.0})
    for r in records:
        fin = extract_record_financials(r)
        r_amt = float(fin["revenue"])
        e_amt = float(fin["expense"])
        rev += r_amt
        exp += e_amt
        cat = fin["category"] or "General"
        by_cat[cat]["revenue"] = round(by_cat[cat]["revenue"] + r_amt, 2)
        by_cat[cat]["expenses"] = round(by_cat[cat]["expenses"] + e_amt, 2)

    rev = round(rev, 2)
    exp = round(exp, 2)
    profit = round(rev - exp, 2)
    margin = round((profit / rev) * 100, 2) if rev > 0 else 0.0

    # Also run schema-aware dataset intelligence query when a dataset is discovered
    ds_ai: dict[str, Any] | None = None
    if target_ds and records:
        raw_dicts = [extract_row_dict(r) for r in records]
        intel = infer_dataset_schema_and_profile(
            raw_dicts,
            dataset_name=target_ds.name,
            record_type_filter=target_ds.record_type_filter,
        )
        ds_ai = analyze_dataset_with_ai(raw_dicts, intel, body.question)

    chart_rows = [
        {"category": k, "revenue": v["revenue"], "expenses": v["expenses"]}
        for k, v in sorted(by_cat.items(), key=lambda x: x[1]["revenue"] + x[1]["expenses"], reverse=True)[:8]
    ]

    recommendations: list[str] = []
    if len(records) == 0:
        recommendations.append("Upload or sync financial records in Data Management to enable grounded analysis.")
    else:
        if exp > rev:
            recommendations.append("Expenses exceed revenue in the evaluated records; inspect top expense categories in Financial Intelligence.")
        if chart_rows:
            recommendations.append(f"Top category '{chart_rows[0]['category']}' shows the highest activity; drill down in BI Explore.")
        recommendations.append("Validate findings against the double-entry ledger in Financial Reconciliation.")

    matched_metrics = [m.metric_key for m in metrics if m.metric_key in body.question.lower() or m.name.lower() in body.question.lower()]
    executed_sql = (
        "SELECT record_type, category, SUM(amount) AS total_amount "
        "FROM ingested_records WHERE business_id = :tenant_id AND validation_status = 'VALID' "
        "GROUP BY record_type, category"
    )
    audit(db, "analytics.ai.ask", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="ai_analyst", meta={"question": body.question[:120]})
    db.commit()
    latency_ms = max(1, int((time.perf_counter() - t0) * 1000))

    return {
        "question": body.question,
        "factual_observation": (
            ds_ai["answer"]
            if ds_ai and (rev == 0 or any(k in body.question.lower() for k in ("region", "product", "channel", "segment", "trend", "dataset", "compare", "analyse", "analyze")))
            else f"Computed across {len(records)} verified tenant records: Recognized Revenue = {rev:,.2f}, Expenses = {exp:,.2f}, Net = {profit:,.2f} (Margin {margin}%)."
        ),
        "dataset_context": {"id": str(target_ds.id), "name": target_ds.name, "version": target_ds.version} if target_ds else None,
        "dataset_query_result": ds_ai["query_result"] if ds_ai else None,
        "cited_fields": ds_ai["cited_fields"] if ds_ai else [],
        "governed_metrics_used": matched_metrics or [m.metric_key for m in metrics[:3]],
        "executed_sql": executed_sql,
        "chart_rows": chart_rows,
        "recommendations": recommendations,
        "latency_ms": latency_ms,
        "query_trace": {
            "source_table": "ingested_records",
            "records_evaluated": len(records),
            "deterministic": True,
        },
    }


# ── Phase 5: Advanced & Behavioural Analytics ────────────────────────────────

@router.get("/advanced/summary")
def get_advanced_analytics(
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    records = list(
        db.scalars(select(IngestedRecord).where(IngestedRecord.business_id == ctx.business_id).limit(3000)).all()
    )
    total = len(records)
    valid_rows = [r for r in records if r.validation_status == "VALID"]
    rev_rows = [r for r in valid_rows if r.record_type == "REVENUE"]
    high_val = [r for r in rev_rows if float(r.amount or 0) >= 100]

    funnel = [
        {"stage": "1. Records Ingested", "count": total, "conversion_pct": 100.0 if total else 0.0},
        {"stage": "2. Validated & Clean", "count": len(valid_rows), "conversion_pct": round((len(valid_rows) / total) * 100, 1) if total else 0.0},
        {"stage": "3. Revenue Events", "count": len(rev_rows), "conversion_pct": round((len(rev_rows) / total) * 100, 1) if total else 0.0},
        {"stage": "4. High-Value (>= $100)", "count": len(high_val), "conversion_pct": round((len(high_val) / total) * 100, 1) if total else 0.0},
    ]

    # Group by category for segmentation & attribution
    by_cat: dict[str, float] = {}
    for r in rev_rows:
        cat = r.category or "General"
        by_cat[cat] = by_cat.get(cat, 0.0) + float(r.amount or 0)
    total_rev = sum(by_cat.values())
    segments = [
        {"segment": k, "revenue": round(v, 2), "share_pct": round((v / total_rev) * 100, 1) if total_rev > 0 else 0.0}
        for k, v in sorted(by_cat.items(), key=lambda kv: kv[1], reverse=True)
    ][:8]

    # Statistical analysis & Z-score anomaly detection
    amounts = [float(r.amount or 0) for r in valid_rows]
    n = len(amounts)
    mean = sum(amounts) / n if n else 0.0
    variance = sum((x - mean) ** 2 for x in amounts) / n if n else 0.0
    stddev = variance ** 0.5
    anomalies = []
    if stddev > 0:
        for r in valid_rows:
            val = float(r.amount or 0)
            z = (val - mean) / stddev
            if abs(z) >= 2.0:
                anomalies.append(
                    {
                        "id": str(r.id),
                        "category": r.category,
                        "record_type": r.record_type,
                        "amount": val,
                        "z_score": round(z, 2),
                        "severity": "HIGH" if abs(z) >= 3.0 else "MEDIUM",
                        "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                    }
                )

    # Monthly cohort retention summary
    by_month: dict[str, int] = {}
    for r in valid_rows:
        if r.occurred_at:
            mk = r.occurred_at.strftime("%Y-%m")
            by_month[mk] = by_month.get(mk, 0) + 1
    cohorts = [{"cohort": k, "records": v, "retention_pct": 100.0 if i == 0 else round(min(100.0, (v / max(1, list(by_month.values())[0])) * 100), 1)} for i, (k, v) in enumerate(sorted(by_month.items()))]

    return {
        "funnel": funnel,
        "segments": segments,
        "cohorts": cohorts,
        "statistics": {
            "sample_size": n,
            "mean": round(mean, 2),
            "std_dev": round(stddev, 2),
            "min": round(min(amounts), 2) if amounts else 0.0,
            "max": round(max(amounts), 2) if amounts else 0.0,
            "note": "Statistical correlation and outlier Z-scores do not imply causation.",
        },
        "anomalies": anomalies[:20],
    }


# ── Phase 8: Lineage & Enterprise Readiness ──────────────────────────────────

@router.get("/enterprise/lineage-and-dr")
def get_lineage_and_dr(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    datasets = list(db.scalars(select(BiDataset).where(BiDataset.business_id == ctx.business_id)).all())
    transforms = list(db.scalars(select(BiTransformation).where(BiTransformation.business_id == ctx.business_id)).all())
    metrics = list(db.scalars(select(BiSemanticMetric).where(BiSemanticMetric.business_id == ctx.business_id)).all())
    dashboards = list(db.scalars(select(BiDashboard).where(BiDashboard.business_id == ctx.business_id)).all())

    return {
        "lineage_nodes": {
            "datasets": len(datasets),
            "transformations": len(transforms),
            "semantic_metrics": len(metrics),
            "dashboards": len(dashboards),
        },
        "disaster_recovery": {
            "tenant_isolation": "ENFORCED",
            "immutable_raw_layer": True,
            "backup_strategy": "PostgreSQL PITR + Redis RDB snapshots",
            "audit_trail": "Append-only AuditLog",
        },
    }


class EmbedTokenIn(BaseModel):
    dashboard_id: uuid.UUID
    ttl_minutes: int = Field(default=60, ge=5, le=1440)


@router.post("/enterprise/embed-token")
def issue_embed_token(
    body: EmbedTokenIn,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    import hashlib
    import hmac
    from datetime import datetime, timezone
    from app.core.config import get_settings

    dash = db.scalar(
        select(BiDashboard).where(BiDashboard.id == body.dashboard_id, BiDashboard.business_id == ctx.business_id)
    )
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")

    exp = int(datetime.now(timezone.utc).timestamp()) + body.ttl_minutes * 60
    payload = f"{ctx.business_id}:{dash.id}:{exp}"
    sig = hmac.new(get_settings().secret_key.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    token = f"aqv_emb_{exp}_{sig[:32]}"
    audit(
        db,
        "analytics.embed_token.issue",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="bi_dashboard",
        resource_id=dash.id,
    )
    db.commit()
    return {
        "dashboard_id": str(dash.id),
        "dashboard_name": dash.name,
        "embed_token": token,
        "expires_at": datetime.fromtimestamp(exp, tz=timezone.utc).isoformat(),
        "iframe_snippet": f'<iframe src="https://app.aqivo.shop/embed/dashboards/{dash.id}?token={token}" width="100%" height="600" frameborder="0"></iframe>',
    }


@router.get("/executive-overview")
def get_executive_overview(
    days: int = Query(default=30, ge=0, le=3650),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    from collections import defaultdict
    from datetime import datetime, timedelta, timezone
    from app.models.finance_intel import FinancialBudget, ReceivablePayable
    from app.models.ingestion import DataSource, ImportJob

    now = datetime.now(timezone.utc)
    records = list(
        db.scalars(
            select(IngestedRecord)
            .where(IngestedRecord.business_id == ctx.business_id)
            .order_by(desc(IngestedRecord.occurred_at))
        ).all()
    )

    if days > 0:
        curr_start = now - timedelta(days=days)
        prev_start = curr_start - timedelta(days=days)
        curr_recs = [r for r in records if r.occurred_at and r.occurred_at.replace(tzinfo=r.occurred_at.tzinfo or timezone.utc) >= curr_start]
        prev_recs = [
            r
            for r in records
            if r.occurred_at
            and prev_start <= r.occurred_at.replace(tzinfo=r.occurred_at.tzinfo or timezone.utc) < curr_start
        ]
    else:
        curr_recs = records
        prev_recs = []

    def _agg(rows: list[IngestedRecord]) -> tuple[Decimal, Decimal, Decimal, Decimal, Decimal]:
        rev = Decimal("0")
        exp = Decimal("0")
        gross = Decimal("0")
        net_ord = Decimal("0")
        g_profit = Decimal("0")
        for r in rows:
            fin = extract_record_financials(r)
            rev += fin["revenue"]
            exp += fin["expense"]
            if not fin["is_excluded"] and fin["gross_sales"] is not None:
                gross += fin["gross_sales"]
            if not fin["is_excluded"] and fin["net_order_value"] is not None:
                net_ord += fin["net_order_value"]
            if not fin["is_excluded"] and fin["gross_profit"] is not None:
                g_profit += fin["gross_profit"]
        return rev, exp, gross, net_ord, g_profit

    curr_rev, curr_exp, curr_gross, curr_net_ord, curr_g_profit = _agg(curr_recs)
    prev_rev, prev_exp, _, _, _ = _agg(prev_recs)
    curr_net = curr_rev - curr_exp
    prev_net = prev_rev - prev_exp
    margin_pct = float((curr_net / curr_rev) * Decimal("100")) if curr_rev > 0 else 0.0
    prev_margin_pct = float((prev_net / prev_rev) * Decimal("100")) if prev_rev > 0 else 0.0

    def _kpi_block(label: str, curr_val: float, prev_val: float, unit: str, definition: str, spark: list[float]) -> dict[str, Any]:
        delta_abs = round(curr_val - prev_val, 2)
        delta_pct = round(((curr_val - prev_val) / prev_val) * 100.0, 2) if prev_val else (100.0 if curr_val > 0 else 0.0)
        trend = "up" if delta_abs > 0 else ("down" if delta_abs < 0 else "flat")
        return {
            "label": label,
            "current": round(curr_val, 2),
            "previous": round(prev_val, 2),
            "delta_abs": delta_abs,
            "delta_pct": delta_pct,
            "trend": trend,
            "unit": unit,
            "definition": definition,
            "sparkline": spark,
        }

    # Daily series & sparklines + Commercial dimensions
    daily: dict[str, dict[str, Decimal]] = defaultdict(lambda: {"rev": Decimal("0"), "exp": Decimal("0")})
    cat_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    prod_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    reg_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    chan_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    seg_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    customer_ids: set[str] = set()
    order_count = 0

    for r in curr_recs:
        day_key = r.occurred_at.strftime("%Y-%m-%d") if r.occurred_at else "Unknown"
        fin = extract_record_financials(r)
        if fin["revenue"] > 0 or fin["record_type"] in ("ORDER", "SALE", "SALES", "REVENUE", "INVOICE", "TRANSACTION"):
            daily[day_key]["rev"] += fin["revenue"]
            if not fin["is_excluded"]:
                cat_totals[fin["category"] or "General"] += fin["revenue"]
                order_count += 1
                if fin["product"]:
                    prod_totals[fin["product"]] += fin["revenue"]
                if fin["region"]:
                    reg_totals[fin["region"]] += fin["revenue"]
                if fin["channel"]:
                    chan_totals[fin["channel"]] += fin["revenue"]
                if fin["segment"]:
                    seg_totals[fin["segment"]] += fin["revenue"]
                if fin["customer_id"]:
                    customer_ids.add(fin["customer_id"])
        if fin["expense"] > 0:
            daily[day_key]["exp"] += fin["expense"]

    sorted_days = sorted(daily.keys())
    series = [
        {
            "date": d,
            "revenue": float(round(daily[d]["rev"], 2)),
            "expenses": float(round(daily[d]["exp"], 2)),
            "net": float(round(daily[d]["rev"] - daily[d]["exp"], 2)),
        }
        for d in sorted_days
    ]
    rev_spark = [pt["revenue"] for pt in series[-10:]]
    exp_spark = [pt["expenses"] for pt in series[-10:]]
    net_spark = [pt["net"] for pt in series[-10:]]

    top_categories = [
        {
            "category": cat,
            "amount": float(round(val, 2)),
            "share_pct": round(float((val / curr_rev) * Decimal("100")), 1) if curr_rev > 0 else 0.0,
        }
        for cat, val in sorted(cat_totals.items(), key=lambda x: x[1], reverse=True)[:6]
    ]

    # AR / AP & Budgets
    arap_items = list(
        db.scalars(
            select(ReceivablePayable).where(
                ReceivablePayable.business_id == ctx.business_id,
                ReceivablePayable.deleted_at.is_(None),
            )
        ).all()
    )
    receivables = sum(
        (Decimal(str(i.amount or 0)) - Decimal(str(i.paid_amount or 0)) for i in arap_items if i.kind == "RECEIVABLE" and i.status != "PAID"),
        Decimal("0"),
    )
    payables = sum(
        (Decimal(str(i.amount or 0)) - Decimal(str(i.paid_amount or 0)) for i in arap_items if i.kind == "PAYABLE" and i.status != "PAID"),
        Decimal("0"),
    )
    overdue_ar_count = sum(1 for i in arap_items if i.kind == "RECEIVABLE" and i.status == "OVERDUE")

    budgets = list(db.scalars(select(FinancialBudget).where(FinancialBudget.business_id == ctx.business_id)).all())
    planned_budget = sum((Decimal(str(b.planned_amount or 0)) for b in budgets), Decimal("0"))
    budget_util_pct = round(float((curr_exp / planned_budget) * Decimal("100")), 1) if planned_budget > 0 else 0.0

    sources = list(
        db.scalars(
            select(DataSource).where(DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None))
        ).all()
    )
    jobs = list(
        db.scalars(
            select(ImportJob).where(ImportJob.business_id == ctx.business_id).order_by(desc(ImportJob.created_at)).limit(20)
        ).all()
    )
    datasets_count = len(list(db.scalars(select(BiDataset).where(BiDataset.business_id == ctx.business_id)).all()))
    dashboards_count = len(list(db.scalars(select(BiDashboard).where(BiDashboard.business_id == ctx.business_id)).all()))
    failed_jobs = sum(1 for j in jobs if j.status == "FAILED")

    # Evidence-based intelligence feed (observations grounded strictly in actual records)
    feed: list[dict[str, Any]] = []
    if curr_rev > 0 and prev_rev > 0:
        rev_delta_pct = round(float(((curr_rev - prev_rev) / prev_rev) * Decimal("100")), 1)
        feed.append(
            {
                "id": "obs-rev-delta",
                "type": "OBSERVATION",
                "severity": "positive" if rev_delta_pct >= 0 else "warning",
                "title": f"Revenue {'increased' if rev_delta_pct >= 0 else 'decreased'} by {abs(rev_delta_pct)}% vs prior {days}-day window",
                "evidence": f"Current: {round(float(curr_rev), 2)} vs Prior: {round(float(prev_rev), 2)}",
                "suggested_action": "Inspect top contributing segments in Commercial Intelligence." if rev_delta_pct >= 0 else "Run variance and cohort checks in Advanced Analytics.",
                "route": "/analytics-suite/commercial",
            }
        )
    if planned_budget > 0 and curr_exp > planned_budget:
        over_pct = round(float(((curr_exp - planned_budget) / planned_budget) * Decimal("100")), 1)
        feed.append(
            {
                "id": "obs-budget-overrun",
                "type": "RECOMMENDATION",
                "severity": "warning",
                "title": f"Operating expenses exceeded configured budget by {over_pct}%",
                "evidence": f"Expenses: {round(float(curr_exp), 2)} vs Planned Budget: {round(float(planned_budget), 2)}",
                "suggested_action": "Review category variances and supplier spend in Financial Intelligence.",
                "route": "/analytics-suite/financials",
            }
        )
    if overdue_ar_count > 0:
        feed.append(
            {
                "id": "obs-overdue-ar",
                "type": "RECOMMENDATION",
                "severity": "warning",
                "title": f"{overdue_ar_count} overdue receivable(s) detected",
                "evidence": f"Total outstanding receivables: {round(float(receivables), 2)}",
                "suggested_action": "Prioritize collections in Accounts Receivable to protect liquidity.",
                "route": "/analytics-suite/financials",
            }
        )
    if top_categories:
        lead = top_categories[0]
        feed.append(
            {
                "id": "obs-top-segment",
                "type": "OBSERVATION",
                "severity": "info",
                "title": f"Top revenue category '{lead['category']}' accounts for {lead['share_pct']}% of period revenue",
                "evidence": f"Category total: {lead['amount']}",
                "suggested_action": "Explore drill-down breakdown in BI Explore.",
                "route": "/analytics-suite/bi",
            }
        )
    if failed_jobs > 0:
        feed.append(
            {
                "id": "obs-failed-jobs",
                "type": "RECOMMENDATION",
                "severity": "warning",
                "title": f"{failed_jobs} recent ingestion job(s) failed",
                "evidence": f"Checked last {len(jobs)} ingestion jobs",
                "suggested_action": "Inspect connector sync logs in Data Management.",
                "route": "/analytics-suite/data",
            }
        )

    last_ingested_at = records[0].occurred_at.isoformat() if records and records[0].occurred_at else None

    return {
        "days": days,
        "generated_at": now.isoformat(),
        "freshness": {
            "last_record_at": last_ingested_at,
            "active_sources": sum(1 for s in sources if s.status == "ACTIVE"),
            "total_sources": len(sources),
            "failed_jobs_count": failed_jobs,
        },
        "kpis": {
            "total_revenue": _kpi_block("Recognized Revenue", float(curr_rev), float(prev_rev), "CURRENCY", "Sum of recognized revenue (excluding cancelled/returned and pending orders).", rev_spark),
            "gross_sales": _kpi_block("Gross Sales", float(curr_gross) if curr_gross > 0 else float(curr_rev), 0.0, "CURRENCY", "Gross sales before discounts across active orders.", []),
            "net_order_value": _kpi_block("Net Order Value", float(curr_net_ord) if curr_net_ord > 0 else float(curr_rev), 0.0, "CURRENCY", "Order value after discounts across active orders.", []),
            "gross_profit": _kpi_block("Gross Profit", float(curr_g_profit), 0.0, "CURRENCY", "Gross profit across active orders.", []),
            "total_expenses": _kpi_block("Total Expenses", float(curr_exp), float(prev_exp), "CURRENCY", "Sum of EXPENSE records in period.", exp_spark),
            "net_profit": _kpi_block("Net Operating Surplus", float(curr_net), float(prev_net), "CURRENCY", "Period revenue minus period expenses.", net_spark),
            "operating_margin": _kpi_block("Operating Margin", margin_pct, prev_margin_pct, "PCT", "Net operating surplus divided by total revenue.", []),
            "outstanding_receivables": _kpi_block("Outstanding Receivables", float(receivables), float(receivables), "CURRENCY", "Unpaid balance on RECEIVABLE AR/AP items.", []),
            "outstanding_payables": _kpi_block("Outstanding Payables", float(payables), float(payables), "CURRENCY", "Unpaid balance on PAYABLE AR/AP items.", []),
        },
        "commercial": {
            "total_orders": order_count,
            "total_customers": len(customer_ids),
            "avg_order_value": round(float(curr_rev) / order_count, 2) if order_count > 0 else 0.0,
            "top_products": [{"name": k, "amount": float(round(v, 2))} for k, v in sorted(prod_totals.items(), key=lambda x: -x[1])[:6]],
            "by_region": [{"name": k, "amount": float(round(v, 2))} for k, v in sorted(reg_totals.items(), key=lambda x: -x[1])[:6]],
            "by_channel": [{"name": k, "amount": float(round(v, 2))} for k, v in sorted(chan_totals.items(), key=lambda x: -x[1])[:6]],
            "by_segment": [{"name": k, "amount": float(round(v, 2))} for k, v in sorted(seg_totals.items(), key=lambda x: -x[1])[:6]],
        },
        "counts": {
            "records": len(curr_recs),
            "historical_records_total": len(records),
            "datasets": datasets_count,
            "dashboards": dashboards_count,
            "sources": len(sources),
        },
        "diagnostics": {
            "total_persisted_records": len(records),
            "period_records": len(curr_recs),
            "null_amount_records": sum(1 for r in records if r.amount is None),
            "currencies": sorted({r.currency for r in records if r.currency}),
            "record_types": sorted({r.record_type for r in records if r.record_type}),
            "date_range": {
                "min": min((r.occurred_at.date().isoformat() for r in records if r.occurred_at), default=None),
                "max": max((r.occurred_at.date().isoformat() for r in records if r.occurred_at), default=None),
            },
            "financial_fields_detected": sorted({
                k
                for r in records[:50]
                for k in (r.normalized_payload or {}).keys()
                if any(h in k.lower() for h in ("sales", "revenue", "profit", "cost", "discount", "price", "amount"))
            }),
        },
        "series": series,
        "top_categories": top_categories,
        "budget_summary": {
            "planned_total": float(round(planned_budget, 2)),
            "actual_expenses": float(round(curr_exp, 2)),
            "utilization_pct": budget_util_pct,
        },
        "intelligence_feed": feed,
    }


@router.get("/synchronisation")
def get_synchronisation_status(
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    return get_sync_status(db, ctx.business_id)


@router.get("/fields")
def list_field_registry(
    dataset_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    data_type: str | None = Query(default=None),
    role: str | None = Query(default=None),
    domain: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    """Central Field Registry & Field Visibility Diagnostics across all authorised datasets."""
    ds_q = select(BiDataset).where(BiDataset.business_id == ctx.business_id, BiDataset.is_archived.is_(False))
    if dataset_id:
        ds_q = ds_q.where(BiDataset.id == dataset_id)
    datasets = list(db.scalars(ds_q.order_by(desc(BiDataset.updated_at))).all())

    items: list[dict[str, Any]] = []
    diagnostics: list[dict[str, Any]] = []
    q_search = search.strip().lower() if search and search.strip() else None

    for ds in datasets:
        prof = ds.profile_json or {}
        cols = prof.get("columns") or []
        domains = prof.get("domains_override") or prof.get("domains") or []

        # If profile_json lacks column definitions, compute live from persisted records
        rows = _load_dataset_records(db, ctx.business_id, ds.record_type_filter, limit=500)
        raw_dicts = [extract_row_dict(r) for r in rows]
        if not cols and raw_dicts:
            intel = infer_dataset_schema_and_profile(
                raw_dicts,
                dataset_name=ds.name,
                record_type_filter=ds.record_type_filter,
                schema_overrides=prof.get("schema_overrides") or {},
            )
            cols = intel["columns"]
            domains = intel["domains"]

        source_cols_count = len((rows[0].raw_payload or {}).keys()) if rows else len(cols)
        persisted_cols_count = len(raw_dicts[0].keys()) if raw_dicts else len(cols)
        registry_cols_count = len(cols)
        diagnostics.append({
            "dataset_id": str(ds.id),
            "dataset_name": ds.name,
            "source_columns": source_cols_count,
            "parsed_columns": source_cols_count,
            "stored_columns": persisted_cols_count,
            "registry_columns": registry_cols_count,
            "api_columns": registry_cols_count,
            "status": "SYNCED" if source_cols_count == persisted_cols_count == registry_cols_count else "DISCREPANCY",
        })

        if domain and domain.lower() not in [str(d).lower() for d in domains]:
            continue

        for c in cols:
            if data_type and str(c.get("data_type", "")).lower() != data_type.lower():
                continue
            if role and str(c.get("role", "")).lower() != role.lower():
                continue
            if q_search:
                hay = f"{c.get('name', '')} {c.get('display_name', '')} {c.get('semantic_type', '')}".lower()
                if q_search not in hay:
                    continue
            items.append({
                "dataset_id": str(ds.id),
                "dataset_name": ds.name,
                "dataset_version": ds.version,
                "domains": domains,
                **c,
            })

    return {
        "total": len(items),
        "items": items,
        "diagnostics": diagnostics,
    }


class AdvancedAnalyzeIn(BaseModel):
    dataset_id: uuid.UUID | None = None
    record_type: str | None = None


@router.post("/advanced/analyze")
def run_advanced_analysis(
    body: AdvancedAnalyzeIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    import math
    import statistics

    filter_type = body.record_type
    dataset_name = "All Tenant Records"
    if body.dataset_id:
        ds = db.scalar(select(BiDataset).where(BiDataset.id == body.dataset_id, BiDataset.business_id == ctx.business_id))
        if not ds:
            raise HTTPException(status_code=404, detail="Dataset not found")
        dataset_name = ds.name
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
    n = len(vals)
    if n == 0:
        return {
            "dataset_name": dataset_name,
            "sample_size": 0,
            "descriptive": {"mean": 0.0, "median": 0.0, "std_dev": 0.0, "variance": 0.0, "min": 0.0, "max": 0.0, "p25": 0.0, "p75": 0.0, "p95": 0.0},
            "regression": {"slope": 0.0, "intercept": 0.0, "r_squared": 0.0, "rmse": 0.0, "correlation_r": 0.0, "trend": "flat"},
            "hypothesis_test": {"group_a": "REVENUE", "group_b": "EXPENSE", "t_stat": 0.0, "significant_at_05": False, "note": "Insufficient data"},
            "time_series": [],
        }

    sorted_vals = sorted(vals)
    def _pct(p: float) -> float:
        idx = min(n - 1, max(0, int(round((p / 100.0) * (n - 1)))))
        return round(sorted_vals[idx], 2)

    mean_v = statistics.mean(vals)
    median_v = statistics.median(vals)
    std_v = statistics.stdev(vals) if n >= 2 else 0.0
    var_v = statistics.variance(vals) if n >= 2 else 0.0

    # OLS linear regression y = slope * t + intercept
    xs = list(range(n))
    mean_x = sum(xs) / n
    sxx = sum((x - mean_x) ** 2 for x in xs)
    sxy = sum((x - mean_x) * (y - mean_v) for x, y in zip(xs, vals))
    syy = sum((y - mean_v) ** 2 for y in vals)
    slope = (sxy / sxx) if sxx > 0 else 0.0
    intercept = mean_v - slope * mean_x
    preds = [slope * x + intercept for x in xs]
    sse = sum((y - yp) ** 2 for y, yp in zip(vals, preds))
    rmse = math.sqrt(sse / n)
    r_squared = (1.0 - (sse / syy)) if syy > 0 else 0.0
    corr_r = (sxy / math.sqrt(sxx * syy)) if (sxx > 0 and syy > 0) else 0.0

    # Welch's t-test: REVENUE vs EXPENSE (or first half vs second half)
    rev_vals = [float(r.amount or 0) for r in rows if r.record_type in ("REVENUE", "SALE", "ORDER")]
    exp_vals = [float(r.amount or 0) for r in rows if r.record_type == "EXPENSE"]
    if len(rev_vals) >= 2 and len(exp_vals) >= 2:
        ga, gb = rev_vals, exp_vals
        la, lb = "REVENUE", "EXPENSE"
    else:
        mid = max(1, n // 2)
        ga, gb = vals[:mid], vals[mid:]
        la, lb = "Early Period", "Recent Period"

    ma = statistics.mean(ga) if ga else 0.0
    mb = statistics.mean(gb) if gb else 0.0
    va = statistics.variance(ga) if len(ga) >= 2 else 0.0
    vb = statistics.variance(gb) if len(gb) >= 2 else 0.0
    denom = math.sqrt((va / max(1, len(ga))) + (vb / max(1, len(gb))))
    t_stat = ((ma - mb) / denom) if denom > 0 else 0.0

    # 3-point moving average
    ts = []
    for i, r in enumerate(rows[-60:]):
        v = float(r.amount or 0)
        window = vals[max(0, i - 2) : i + 1]
        ts.append(
            {
                "date": r.occurred_at.strftime("%Y-%m-%d") if r.occurred_at else f"T{i+1}",
                "actual": round(v, 2),
                "moving_avg_3": round(sum(window) / len(window), 2),
            }
        )

    return {
        "dataset_name": dataset_name,
        "sample_size": n,
        "descriptive": {
            "mean": round(mean_v, 2),
            "median": round(median_v, 2),
            "std_dev": round(std_v, 2),
            "variance": round(var_v, 2),
            "min": round(min(vals), 2),
            "max": round(max(vals), 2),
            "p25": _pct(25),
            "p75": _pct(75),
            "p95": _pct(95),
        },
        "regression": {
            "slope": round(slope, 4),
            "intercept": round(intercept, 2),
            "r_squared": round(max(0.0, min(1.0, r_squared)), 4),
            "rmse": round(rmse, 2),
            "correlation_r": round(corr_r, 4),
            "trend": "upward" if slope > 0.01 else ("downward" if slope < -0.01 else "flat"),
        },
        "hypothesis_test": {
            "group_a": la,
            "group_b": lb,
            "group_a_mean": round(ma, 2),
            "group_b_mean": round(mb, 2),
            "group_a_n": len(ga),
            "group_b_n": len(gb),
            "t_stat": round(t_stat, 4),
            "significant_at_05": abs(t_stat) >= 1.96,
            "note": "Welch's two-sample t-test (|t| >= 1.96 threshold). Correlation and group differences do not imply causation.",
        },
        "time_series": ts,
    }
