"""Phase 3: Centralized Data Ingestion, Connectors, ETL Pipelines, and Import History API."""
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models import DataSource, ImportJob, IngestedRecord
from app.services.audit import audit
from app.services.data_sync import emit_sync_event
from app.services.ingestion_engine import (
    ConnectorError,
    ai_analyze_and_clean_schema,
    registry,
    run_ingestion_pipeline,
    validate_ingestion_rows,
    reprocess_import_job,
)
from app.services.vault import seal, unseal

router = APIRouter(prefix="/ingestion", tags=["data-ingestion"])


class DataSourceIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    connector_type: str = Field(min_length=2, max_length=32)
    branch_id: uuid.UUID | None = None
    config: dict[str, Any] = Field(default_factory=dict)
    mapping_schema: dict[str, str] = Field(default_factory=dict)
    schedule_cron: str | None = Field(default=None, max_length=64)


class DataSourcePatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    mapping_schema: dict[str, str] | None = None
    schedule_cron: str | None = Field(default=None, max_length=64)
    status: str | None = Field(default=None, pattern="^(ACTIVE|PAUSED)$")


def _serialize_source(s: DataSource) -> dict:
    return {
        "id": str(s.id),
        "name": s.name,
        "connector_type": s.connector_type,
        "branch_id": str(s.branch_id) if s.branch_id else None,
        "mapping_schema": s.mapping_schema or {},
        "schedule_cron": s.schedule_cron,
        "status": s.status,
        "last_synced_at": s.last_synced_at.isoformat() if s.last_synced_at else None,
        "last_error": s.last_error,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


def _serialize_job(j: ImportJob) -> dict:
    return {
        "id": str(j.id),
        "data_source_id": str(j.data_source_id) if j.data_source_id else None,
        "connector_type": j.connector_type,
        "filename": j.filename,
        "status": j.status,
        "total_rows": j.total_rows,
        "valid_rows": j.valid_rows,
        "duplicate_rows": j.duplicate_rows,
        "error_rows": j.error_rows,
        "error_summary": j.error_summary or [],
        "started_at": j.started_at.isoformat() if j.started_at else None,
        "finished_at": j.finished_at.isoformat() if j.finished_at else None,
    }


@router.get("/connectors")
def list_connectors(_ctx: TenantContext = Depends(require("ingestion:read"))):
    return {"items": registry.list_connectors()}


@router.get("/sources")
def list_sources(
    ctx: TenantContext = Depends(require("ingestion:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(DataSource)
        .where(DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None))
        .order_by(desc(DataSource.created_at))
    ).all()
    return {"items": [_serialize_source(s) for s in rows]}


@router.post("/sources", status_code=status.HTTP_201_CREATED)
def create_source(
    body: DataSourceIn,
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    try:
        connector = registry.get(body.connector_type)
    except ConnectorError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    sealed = seal(body.config) if body.config else ""
    src = DataSource(
        business_id=ctx.business_id,
        name=body.name.strip(),
        connector_type=connector.connector_type,
        branch_id=body.branch_id,
        config_encrypted=sealed,
        mapping_schema=body.mapping_schema,
        schedule_cron=body.schedule_cron,
        status="ACTIVE",
    )
    db.add(src)
    db.flush()
    audit(db, "data_source.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=src.id, meta={"type": src.connector_type})
    db.commit()
    db.refresh(src)
    return _serialize_source(src)


@router.patch("/sources/{source_id}")
def update_source(
    source_id: uuid.UUID,
    body: DataSourcePatch,
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    src = db.scalar(
        select(DataSource).where(
            DataSource.id == source_id, DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None)
        )
    )
    if not src:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Data source not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(src, k, v)
    audit(db, "data_source.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=src.id)
    db.commit()
    db.refresh(src)
    return _serialize_source(src)


@router.delete("/sources/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_source(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    src = db.scalar(
        select(DataSource).where(
            DataSource.id == source_id, DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None)
        )
    )
    if not src:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Data source not found")
    src.deleted_at = datetime.now(timezone.utc)
    src.status = "PAUSED"
    audit(db, "data_source.delete", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=src.id)
    db.commit()


def _infer_type(val: Any) -> str:
    import re

    if val is None or str(val).strip() == "":
        return "null"
    s = str(val).strip()
    if s.lower() in {"true", "false"}:
        return "boolean"
    try:
        float(s.replace(",", ""))
        return "number"
    except ValueError:
        pass
    if re.match(r"^(\d{4}[-/]\d{1,2}([-/]\d{1,2})?([T ]\d{1,2}:\d{2})?|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})", s):
        return "date"
    return "string"


def _summarize_schema(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    sample = rows[:50]
    keys = list(dict.fromkeys(k for r in sample for k in r.keys()))
    cols = []
    for k in keys:
        vals = [r.get(k) for r in sample if r.get(k) is not None and str(r.get(k)).strip() != ""]
        inferred = _infer_type(vals[0]) if vals else "string"
        cols.append({
            "column": k,
            "inferred_type": inferred,
            "non_null_count": len(vals),
            "sample": str(vals[0])[:80] if vals else "",
        })
    return cols


@router.post("/sources/{source_id}/test")
def test_source_connection(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("ingestion:read")),
    db: Session = Depends(get_db),
):
    src = db.scalar(
        select(DataSource).where(
            DataSource.id == source_id, DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None)
        )
    )
    if not src:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Data source not found")
    if src.connector_type in {"CSV", "EXCEL"}:
        return {"ok": True, "connector_type": src.connector_type, "message": "File-based connector ready for upload"}

    config = unseal(src.config_encrypted) if src.config_encrypted else {}
    try:
        connector = registry.get(src.connector_type)
        rows = connector.extract(config)
        return {
            "ok": True,
            "connector_type": src.connector_type,
            "sample_rows": len(rows),
            "message": f"Connection verified ({len(rows)} rows reachable)",
        }
    except ConnectorError as exc:
        return {"ok": False, "connector_type": src.connector_type, "message": str(exc)}


@router.get("/sources/{source_id}/schema")
def discover_source_schema(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("ingestion:read")),
    db: Session = Depends(get_db),
):
    src = db.scalar(
        select(DataSource).where(
            DataSource.id == source_id, DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None)
        )
    )
    if not src:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Data source not found")
    if src.connector_type in {"CSV", "EXCEL"}:
        return {
            "source_id": str(src.id),
            "connector_type": src.connector_type,
            "columns": [
                {"column": k, "inferred_type": "string", "non_null_count": 0, "sample": f"mapped -> {v}"}
                for k, v in (src.mapping_schema or {}).items()
            ],
        }

    config = unseal(src.config_encrypted) if src.config_encrypted else {}
    try:
        connector = registry.get(src.connector_type)
        rows = connector.extract(config)
    except ConnectorError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    return {
        "source_id": str(src.id),
        "connector_type": src.connector_type,
        "row_count_sampled": min(len(rows), 50),
        "columns": _summarize_schema(rows),
    }


@router.post("/discover-file-schema")
async def discover_file_schema(
    file: UploadFile = File(...),
    _ctx: TenantContext = Depends(require("ingestion:read")),
):
    filename = (file.filename or "import.csv").strip()
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in {"csv", "xlsx"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only .csv and .xlsx files are supported")
    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File size exceeds 10 MB limit")
    connector_type = "EXCEL" if ext == "xlsx" else "CSV"
    try:
        rows = registry.get(connector_type).extract({}, payload)
    except ConnectorError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return {
        "filename": filename,
        "connector_type": connector_type,
        "total_rows": len(rows),
        "columns": _summarize_schema(rows),
        "preview_rows": rows[:5],
    }


@router.post("/ai-analyze")
async def ai_analyze_file(
    file: UploadFile = File(...),
    _ctx: TenantContext = Depends(require("ingestion:read")),
):
    filename = (file.filename or "import.csv").strip()
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in {"csv", "xlsx"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only .csv and .xlsx files are supported")
    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File size exceeds 10 MB limit")
    connector_type = "EXCEL" if ext == "xlsx" else "CSV"
    try:
        rows = registry.get(connector_type).extract({}, payload)
    except ConnectorError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return ai_analyze_and_clean_schema(rows, filename)


@router.post("/sources/{source_id}/sync")
def sync_source(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    src = db.scalar(
        select(DataSource).where(
            DataSource.id == source_id, DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None)
        )
    )
    if not src:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Data source not found")
    if src.connector_type in {"CSV", "EXCEL"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "File-based connectors require uploading a file via /ingestion/upload")

    config = unseal(src.config_encrypted) if src.config_encrypted else {}
    try:
        connector = registry.get(src.connector_type)
        raw_rows = connector.extract(config)
    except ConnectorError as exc:
        job = ImportJob(
            business_id=ctx.business_id,
            data_source_id=src.id,
            connector_type=src.connector_type,
            status="FAILED",
            error_rows=1,
            error_summary=[{"row": 0, "error": str(exc)}],
            started_at=datetime.now(timezone.utc),
            finished_at=datetime.now(timezone.utc),
            created_by_id=ctx.user.id,
        )
        src.status = "ERROR"
        src.last_error = str(exc)
        db.add(job)
        db.commit()
        db.refresh(job)
        return _serialize_job(job)

    job = run_ingestion_pipeline(
        db,
        business_id=ctx.business_id,
        user_id=ctx.user.id,
        connector_type=src.connector_type,
        raw_rows=raw_rows,
        mapping=src.mapping_schema or {},
        default_currency=ctx.business.currency,
        data_source=src,
    )
    return _serialize_job(job)


@router.post("/validate-file")
async def validate_file_import(
    file: UploadFile = File(...),
    default_record_type: str = Form(default="GENERAL"),
    dataset_domain: str | None = Form(default=None),
    primary_measure: str | None = Form(default=None),
    mapping_json: str = Form(default="{}"),
    column_schema_json: str = Form(default="{}"),
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    filename = (file.filename or "import.csv").strip()
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in {"csv", "xlsx"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only .csv and .xlsx files are supported")

    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File size exceeds 10 MB limit")

    try:
        mapping = json.loads(mapping_json) if mapping_json.strip() else {}
        schema_cfg = json.loads(column_schema_json) if column_schema_json.strip() else {}
    except json.JSONDecodeError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid mapping_json or column_schema_json") from exc

    connector_type = "EXCEL" if ext == "xlsx" else "CSV"
    try:
        raw_rows = registry.get(connector_type).extract({}, payload)
    except ConnectorError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    return validate_ingestion_rows(
        db,
        business_id=ctx.business_id,
        raw_rows=raw_rows,
        mapping=mapping if isinstance(mapping, dict) else {},
        schema_config=schema_cfg if isinstance(schema_cfg, dict) else {},
        default_currency=ctx.business.currency,
        default_record_type=default_record_type.upper(),
        dataset_domain=dataset_domain,
        primary_measure=primary_measure,
    )


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_file_import(
    file: UploadFile = File(...),
    default_record_type: str = Form(default="GENERAL"),
    dataset_domain: str | None = Form(default=None),
    dataset_name: str | None = Form(default=None),
    dataset_description: str | None = Form(default=None),
    primary_measure: str | None = Form(default=None),
    mapping_json: str = Form(default="{}"),
    column_schema_json: str = Form(default="{}"),
    branch_id: str | None = Form(default=None),
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    filename = (file.filename or "import.csv").strip()
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in {"csv", "xlsx"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only .csv and .xlsx files are supported")

    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File size exceeds 10 MB limit")

    try:
        mapping = json.loads(mapping_json) if mapping_json.strip() else {}
        schema_cfg = json.loads(column_schema_json) if column_schema_json.strip() else {}
        if not isinstance(mapping, dict):
            mapping = {}
        if not isinstance(schema_cfg, dict):
            schema_cfg = {}
    except json.JSONDecodeError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid mapping_json or column_schema_json") from exc

    parsed_branch: uuid.UUID | None = None
    if branch_id:
        try:
            parsed_branch = uuid.UUID(branch_id)
        except ValueError as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid branch_id") from exc

    connector_type = "EXCEL" if ext == "xlsx" else "CSV"
    try:
        raw_rows = registry.get(connector_type).extract({}, payload)
    except ConnectorError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    job = run_ingestion_pipeline(
        db,
        business_id=ctx.business_id,
        user_id=ctx.user.id,
        connector_type=connector_type,
        raw_rows=raw_rows,
        mapping=mapping,
        schema_config=schema_cfg,
        default_currency=ctx.business.currency,
        default_record_type=default_record_type.upper(),
        dataset_domain=dataset_domain,
        primary_measure=primary_measure,
        filename=filename,
        branch_id=parsed_branch,
    )

    actual_rt = (
        db.scalar(select(IngestedRecord.record_type).where(IngestedRecord.import_job_id == job.id).limit(1))
        or default_record_type.upper()[:24]
    )

    created_dataset_id: str | None = None
    intel: dict[str, Any] | None = None
    if dataset_name and dataset_name.strip() and job.valid_rows > 0:
        from app.models.analytics_bi import BiDataset
        from app.services.dataset_intelligence import infer_dataset_schema_and_profile

        intel = infer_dataset_schema_and_profile(
            raw_rows[:2000],
            dataset_name=dataset_name.strip()[:120],
            record_type_filter=actual_rt,
        )
        ds = BiDataset(
            business_id=ctx.business_id,
            name=dataset_name.strip()[:120],
            description=(dataset_description or f"{dataset_domain or 'General'} dataset imported from {filename}")[:400],
            source_type=connector_type,
            record_type_filter=actual_rt,
            row_count=job.valid_rows,
            column_count=max(1, intel["column_count"]),
            quality_score=round(float(intel["quality"]["overall_score"]), 2),
            profile_json={
                "import_job_id": str(job.id),
                "domain": dataset_domain or "General",
                "domains": intel["domains"],
                "columns": intel["columns"],
                "quality": intel["quality"],
                "capabilities": intel["capabilities"],
                "recommended_charts": intel["recommended_charts"],
                "financial_interpretation": intel["financial_interpretation"],
                "primary_measure": primary_measure,
                "schema": schema_cfg,
                "mapping": mapping,
            },
            owner_id=ctx.user.id,
        )
        db.add(ds)
        db.commit()
        created_dataset_id = str(ds.id)

    fin_cols = [
        c["name"]
        for c in (intel["columns"] if intel else [])
        if c.get("semantic_type") in ("financial_measure", "cost_measure", "profitability_measure", "currency_measure")
    ]
    semantic_complete = not fin_cols or bool(primary_measure) or any(c.lower() == "amount" for c in fin_cols)
    missing_mappings = [] if semantic_complete else ["primary_financial_measure (select Gross Sales, Net Order Value, Recognized Revenue, or Gross Profit)"]

    out = _serialize_job(job)
    out["record_type"] = actual_rt
    out["primary_measure"] = primary_measure
    out["semantic_mapping_complete"] = semantic_complete
    out["missing_mappings"] = missing_mappings
    out["detected_financial_measures"] = fin_cols
    out["stages"] = {
        "file_uploaded": True,
        "file_parsed": len(raw_rows) > 0,
        "schema_inferred": bool(intel),
        "records_validated": job.error_rows == 0,
        "records_persisted": job.valid_rows > 0,
        "semantic_mapping_completed": semantic_complete,
        "dataset_profiled": bool(created_dataset_id),
        "dataset_ready_for_analysis": bool(created_dataset_id and job.valid_rows > 0),
    }
    emit_sync_event(
        db,
        business_id=ctx.business_id,
        user_id=ctx.user.id,
        event_type="dataset.ingestion.completed" if job.status == "COMPLETED" else "dataset.ingestion.failed",
        dataset_id=uuid.UUID(created_dataset_id) if created_dataset_id else None,
        details={"filename": filename, "valid_rows": job.valid_rows, "record_type": actual_rt},
        commit=True,
    )
    if created_dataset_id:
        out["dataset_id"] = created_dataset_id
    return out


@router.get("/jobs")
def list_import_jobs(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=30, ge=1, le=100),
    ctx: TenantContext = Depends(require("ingestion:read")),
    db: Session = Depends(get_db),
):
    stmt = select(ImportJob).where(ImportJob.business_id == ctx.business_id)
    if status_filter:
        stmt = stmt.where(ImportJob.status == status_filter.upper())
    rows = db.scalars(stmt.order_by(desc(ImportJob.created_at)).limit(limit)).all()
    return {"items": [_serialize_job(j) for j in rows]}


@router.get("/jobs/{job_id}")
def get_import_job(
    job_id: uuid.UUID,
    ctx: TenantContext = Depends(require("ingestion:read")),
    db: Session = Depends(get_db),
):
    job = db.scalar(select(ImportJob).where(ImportJob.id == job_id, ImportJob.business_id == ctx.business_id))
    if not job:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Import job not found")
    return _serialize_job(job)


@router.post("/jobs/{job_id}/reprocess")
def reprocess_job_endpoint(
    job_id: uuid.UUID,
    primary_measure: str | None = Query(default=None),
    default_record_type: str | None = Query(default=None),
    dataset_domain: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    job = db.scalar(select(ImportJob).where(ImportJob.id == job_id, ImportJob.business_id == ctx.business_id))
    if not job:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Import job not found")
    res = reprocess_import_job(
        db,
        job=job,
        user_id=ctx.user.id,
        primary_measure=primary_measure,
        default_record_type=default_record_type,
        dataset_domain=dataset_domain,
    )
    emit_sync_event(
        db,
        business_id=ctx.business_id,
        user_id=ctx.user.id,
        event_type="dataset.updated",
        details={"job_id": str(job_id), "reprocessed": res.get("reprocessed", 0)},
        commit=True,
    )
    return res


@router.get("/records")
def list_ingested_records(
    record_type: str | None = Query(default=None),
    dataset_id: uuid.UUID | None = Query(default=None),
    import_job_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    sort_dir: str = Query(default="desc", pattern="^(asc|desc)$"),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    ctx: TenantContext = Depends(require("ingestion:read")),
    db: Session = Depends(get_db),
):
    from sqlalchemy import func
    from app.models.analytics_bi import BiDataset
    from app.services.dataset_intelligence import extract_row_dict, infer_dataset_schema_and_profile

    effective_rt = record_type.upper() if record_type else None
    if dataset_id and not effective_rt:
        ds = db.scalar(
            select(BiDataset).where(
                BiDataset.id == dataset_id,
                BiDataset.business_id == ctx.business_id,
                BiDataset.is_archived.is_(False),
            )
        )
        if ds and ds.record_type_filter:
            effective_rt = ds.record_type_filter.upper()

    stmt = select(IngestedRecord).where(IngestedRecord.business_id == ctx.business_id)
    count_stmt = select(func.count(IngestedRecord.id)).where(IngestedRecord.business_id == ctx.business_id)
    if effective_rt:
        stmt = stmt.where(IngestedRecord.record_type == effective_rt)
        count_stmt = count_stmt.where(IngestedRecord.record_type == effective_rt)
    if import_job_id:
        stmt = stmt.where(IngestedRecord.import_job_id == import_job_id)
        count_stmt = count_stmt.where(IngestedRecord.import_job_id == import_job_id)
    if search and search.strip():
        pat = f"%{search.strip()}%"
        cond = (
            IngestedRecord.external_id.ilike(pat)
            | IngestedRecord.category.ilike(pat)
            | IngestedRecord.description.ilike(pat)
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    order_col = IngestedRecord.occurred_at.asc() if sort_dir == "asc" else IngestedRecord.occurred_at.desc()
    total = int(db.scalar(count_stmt) or 0)
    rows = list(db.scalars(stmt.order_by(order_col).offset(offset).limit(limit)).all())

    raw_dicts = [extract_row_dict(r) for r in rows]
    schema_intel = infer_dataset_schema_and_profile(raw_dicts, record_type_filter=effective_rt)
    schema_cols = [
        {
            "name": c["name"],
            "display_name": c["display_name"],
            "data_type": c["data_type"],
            "semantic_type": c["semantic_type"],
            "role": c["role"],
            "unit": c.get("unit"),
            "currency": c.get("currency"),
            "allowed_aggregations": c.get("allowed_aggregations", []),
        }
        for c in schema_intel["columns"]
    ]

    return {
        "total": total,
        "offset": offset,
        "limit": limit,
        "dataset_id": str(dataset_id) if dataset_id else None,
        "schema": {"columns": schema_cols},
        "items": [
            {
                "id": str(r.id),
                "import_job_id": str(r.import_job_id),
                "record_type": r.record_type,
                "external_id": r.external_id,
                "occurred_at": r.occurred_at.isoformat(),
                "amount": float(r.amount) if r.amount is not None else None,
                "primary_measure": (r.normalized_payload or {}).get("_primary_measure"),
                "currency": r.currency,
                "category": r.category,
                "description": r.description,
                "validation_status": r.validation_status,
                "normalized_payload": r.normalized_payload or {},
                "raw_payload": r.raw_payload or {},
            }
            for r in rows
        ],
    }


@router.delete("/jobs/{job_id}")
def delete_import_job(
    job_id: uuid.UUID,
    delete_records: bool = Query(default=True),
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    job = db.scalar(select(ImportJob).where(ImportJob.id == job_id, ImportJob.business_id == ctx.business_id))
    if not job:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Import job not found")

    deleted_records = 0
    if delete_records:
        res = db.execute(
            delete(IngestedRecord).where(
                IngestedRecord.import_job_id == job_id,
                IngestedRecord.business_id == ctx.business_id,
            )
        )
        deleted_records = int(res.rowcount or 0)
    else:
        has_records = db.scalar(
            select(IngestedRecord.id).where(
                IngestedRecord.import_job_id == job_id,
                IngestedRecord.business_id == ctx.business_id,
            ).limit(1)
        )
        if has_records:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "Import job still has ingested records; pass delete_records=true to remove both.",
            )

    db.delete(job)
    audit(
        db,
        "ingestion.job.delete",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="import_job",
        resource_id=job_id,
        meta={"deleted_records": deleted_records, "filename": job.filename},
    )
    db.commit()
    return {"deleted_job_id": str(job_id), "deleted_records": deleted_records}


@router.delete("/records/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ingested_record(
    record_id: uuid.UUID,
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    rec = db.scalar(
        select(IngestedRecord).where(IngestedRecord.id == record_id, IngestedRecord.business_id == ctx.business_id)
    )
    if not rec:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ingested record not found")
    db.delete(rec)
    audit(
        db,
        "ingestion.record.delete",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="ingested_record",
        resource_id=record_id,
    )
    db.commit()
    return None


@router.delete("/records")
def clear_ingested_records(
    record_type: str | None = Query(default=None),
    import_job_id: uuid.UUID | None = Query(default=None),
    ctx: TenantContext = Depends(require("ingestion:write")),
    db: Session = Depends(get_db),
):
    stmt = delete(IngestedRecord).where(IngestedRecord.business_id == ctx.business_id)
    if record_type:
        stmt = stmt.where(IngestedRecord.record_type == record_type.upper())
    if import_job_id:
        stmt = stmt.where(IngestedRecord.import_job_id == import_job_id)
    res = db.execute(stmt)
    deleted_count = int(res.rowcount or 0)
    audit(
        db,
        "ingestion.records.clear",
        user_id=ctx.user.id,
        business_id=ctx.business_id,
        resource_type="ingested_record",
        meta={"deleted": deleted_count, "record_type": record_type, "import_job_id": str(import_job_id) if import_job_id else None},
    )
    db.commit()
    return {"deleted": deleted_count}
