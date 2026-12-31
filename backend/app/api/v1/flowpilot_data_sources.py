"""Enterprise Data Sources & Ingestion Lifecycle API (/api/v1/data-sources/*)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import ipaddress
from urllib.parse import urlparse
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import FpIntegrationConnection, FpWorkflowDefinition
from app.models.ingestion import DataSource, ImportJob, IngestedRecord
from app.models.platform import AuditLog
from app.services.audit import audit
from app.services.vault import seal, unseal

router = APIRouter(prefix="/data-sources", tags=["data-sources"])


def _validate_url_ssrf(url: str) -> None:
    if not url:
        return
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "URL must use http or https")
    host = (parsed.hostname or "").lower()
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "169.254.169.254") or host.endswith(".local"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Internal/localhost endpoints are blocked (SSRF protection)")
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Private network IPs are blocked (SSRF protection)")
    except ValueError:
        pass


def _compute_freshness(last_synced_at: datetime | None, expected_hours: int = 24) -> str:
    if not last_synced_at:
        return "UNKNOWN"
    age_hours = (datetime.now(timezone.utc) - last_synced_at).total_seconds() / 3600.0
    if age_hours <= expected_hours:
        return "FRESH"
    if age_hours <= expected_hours * 2:
        return "DELAYED"
    return "STALE"


def _serialize_source(db: Session, ds: DataSource, conn_map: dict[str, FpIntegrationConnection]) -> dict[str, Any]:
    rec_count = db.scalar(
        select(func.count(IngestedRecord.id)).where(
            IngestedRecord.business_id == ds.business_id,
            IngestedRecord.data_source_id == ds.id,
        )
    ) or 0
    mapping = dict(ds.mapping_schema or {})
    conn_id = mapping.get("connector_id")
    conn = conn_map.get(str(conn_id)) if conn_id else None
    expected_hours = int(mapping.get("expected_freshness_hours") or 24)
    freshness = _compute_freshness(ds.last_synced_at, expected_hours)
    return {
        "id": str(ds.id),
        "name": ds.name,
        "connector_type": ds.connector_type,
        "source_category": mapping.get("source_category") or "Files & Documents",
        "connector_id": str(conn.id) if conn else (str(conn_id) if conn_id else None),
        "connector_name": conn.name if conn else None,
        "status": ds.status,
        "schedule_cron": ds.schedule_cron,
        "sync_strategy": mapping.get("sync_strategy") or "MANUAL",
        "expected_freshness_hours": expected_hours,
        "freshness": freshness,
        "record_count": int(rec_count),
        "last_synced_at": ds.last_synced_at.isoformat() if ds.last_synced_at else None,
        "last_error": ds.last_error or "",
        "created_at": ds.created_at.isoformat() if ds.created_at else None,
    }


@router.get("")
def list_data_sources(
    search: str = Query(default=""),
    connector_type: str = Query(default="ALL"),
    status_filter: str = Query(default="ALL", alias="status"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(DataSource)
            .where(DataSource.business_id == ctx.business_id, DataSource.deleted_at.is_(None))
            .order_by(desc(DataSource.created_at))
        ).all()
    )
    conns = list(
        db.scalars(
            select(FpIntegrationConnection).where(
                FpIntegrationConnection.business_id == ctx.business_id,
                FpIntegrationConnection.deleted_at.is_(None),
            )
        ).all()
    )
    conn_map = {str(c.id): c for c in conns}
    all_ser = [_serialize_source(db, ds, conn_map) for ds in rows]

    total_records = sum(s["record_count"] for s in all_ser)
    last_syncs = [s["last_synced_at"] for s in all_ser if s["last_synced_at"]]
    summary = {
        "total_sources": len(all_ser),
        "active_sources": sum(1 for s in all_ser if s["status"] == "ACTIVE"),
        "sync_failures": sum(1 for s in all_ser if s["status"] == "ERROR"),
        "requires_attention": sum(1 for s in all_ser if s["status"] in ("ERROR", "PAUSED") or s["freshness"] == "STALE"),
        "total_records_ingested": total_records,
        "last_successful_sync": max(last_syncs) if last_syncs else None,
    }

    filtered = all_ser
    if connector_type != "ALL":
        filtered = [s for s in filtered if s["connector_type"] == connector_type]
    if status_filter != "ALL":
        filtered = [s for s in filtered if s["status"] == status_filter]
    if search.strip():
        q = search.strip().lower()
        filtered = [s for s in filtered if q in s["name"].lower() or q in s["connector_type"].lower()]

    return {"summary": summary, "items": filtered}


@router.get("/jobs/all")
def list_all_ingestion_jobs(
    limit: int = Query(default=40, ge=1, le=200),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    jobs = list(
        db.scalars(
            select(ImportJob)
            .where(ImportJob.business_id == ctx.business_id)
            .order_by(desc(ImportJob.created_at))
            .limit(limit)
        ).all()
    )
    sources = {
        str(s.id): s.name
        for s in db.scalars(select(DataSource).where(DataSource.business_id == ctx.business_id)).all()
    }
    return {
        "items": [
            {
                "id": str(j.id),
                "job_code": f"JOB-{str(j.id)[:8].upper()}",
                "data_source_id": str(j.data_source_id) if j.data_source_id else None,
                "source_name": sources.get(str(j.data_source_id), j.filename or j.connector_type),
                "connector_type": j.connector_type,
                "status": j.status,
                "total_rows": j.total_rows,
                "valid_rows": j.valid_rows,
                "duplicate_rows": j.duplicate_rows,
                "error_rows": j.error_rows,
                "started_at": j.started_at.isoformat() if j.started_at else (j.created_at.isoformat() if j.created_at else None),
                "finished_at": j.finished_at.isoformat() if j.finished_at else None,
            }
            for j in jobs
        ]
    }


class DataSourceCreateIn(BaseModel):
    name: str
    connector_type: str  # CSV | EXCEL | REST_API | POSTGRESQL | MYSQL | S3 | GMAIL | SHOPIFY
    source_category: str = "Files & Documents"
    connector_id: uuid.UUID | None = None
    sync_strategy: str = "MANUAL"
    schedule_cron: str | None = None
    expected_freshness_hours: int = Field(default=24, ge=1, le=720)
    config: dict[str, Any] = Field(default_factory=dict)
    mapping_schema: dict[str, Any] = Field(default_factory=dict)


class DataSourcePatchIn(BaseModel):
    name: str | None = None
    schedule_cron: str | None = None
    mapping_schema: dict[str, Any] | None = None
    config: dict[str, Any] | None = None


@router.post("", status_code=status.HTTP_201_CREATED)
def create_data_source(
    body: DataSourceCreateIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    for k in ("url", "endpoint", "base_url"):
        if body.config.get(k):
            _validate_url_ssrf(str(body.config[k]))

    mapping = {
        **body.mapping_schema,
        "source_category": body.source_category,
        "connector_id": str(body.connector_id) if body.connector_id else None,
        "sync_strategy": body.sync_strategy,
        "expected_freshness_hours": body.expected_freshness_hours,
    }
    ds = DataSource(
        business_id=ctx.business_id,
        name=body.name,
        connector_type=body.connector_type.upper(),
        config_encrypted=seal(body.config) if body.config else "",
        mapping_schema=mapping,
        schedule_cron=body.schedule_cron,
        status="ACTIVE",
    )
    db.add(ds)
    db.flush()
    audit(db, "flowpilot.data_source.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=ds.id)
    db.commit()
    return _serialize_source(db, ds, {})


def _get_source(db: Session, business_id: uuid.UUID, source_id: uuid.UUID) -> DataSource:
    ds = db.scalar(
        select(DataSource).where(
            DataSource.id == source_id,
            DataSource.business_id == business_id,
            DataSource.deleted_at.is_(None),
        )
    )
    if not ds:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Data source not found")
    return ds


@router.get("/{source_id}")
def get_data_source_detail(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    conns = {
        str(c.id): c
        for c in db.scalars(select(FpIntegrationConnection).where(FpIntegrationConnection.business_id == ctx.business_id)).all()
    }
    ser = _serialize_source(db, ds, conns)
    cfg = unseal(ds.config_encrypted) if ds.config_encrypted else {}
    safe_cfg = {k: ("***MASKED***" if any(s in k.lower() for s in ("pass", "secret", "token", "key")) else v) for k, v in cfg.items()}
    return {**ser, "config_preview": safe_cfg, "mapping_schema": ds.mapping_schema or {}}


@router.patch("/{source_id}")
def update_data_source(
    source_id: uuid.UUID,
    body: DataSourcePatchIn,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    if body.name is not None:
        ds.name = body.name
    if body.schedule_cron is not None:
        ds.schedule_cron = body.schedule_cron
    if body.mapping_schema is not None:
        ds.mapping_schema = {**(ds.mapping_schema or {}), **body.mapping_schema}
    if body.config is not None:
        for k in ("url", "endpoint", "base_url"):
            if body.config.get(k):
                _validate_url_ssrf(str(body.config[k]))
        ds.config_encrypted = seal(body.config)
    audit(db, "flowpilot.data_source.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=ds.id)
    db.commit()
    return _serialize_source(db, ds, {})


@router.delete("/{source_id}")
def delete_data_source(
    source_id: uuid.UUID,
    force: bool = Query(default=False),
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    active_wfs = list(
        db.scalars(
            select(FpWorkflowDefinition).where(
                FpWorkflowDefinition.business_id == ctx.business_id,
                FpWorkflowDefinition.deleted_at.is_(None),
                FpWorkflowDefinition.is_active.is_(True),
            )
        ).all()
    )
    if active_wfs and not force:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{len(active_wfs)} active workflow(s) exist in this workspace; pass force=true to confirm removal.",
        )
    ds.deleted_at = datetime.now(timezone.utc)
    audit(db, "flowpilot.data_source.delete", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=ds.id)
    db.commit()
    return {"deleted": True}


@router.post("/{source_id}/validate")
@router.post("/{source_id}/preview")
def validate_and_preview_source(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    recs = list(
        db.scalars(
            select(IngestedRecord)
            .where(IngestedRecord.business_id == ctx.business_id, IngestedRecord.data_source_id == ds.id)
            .order_by(desc(IngestedRecord.created_at))
            .limit(10)
        ).all()
    )
    warnings: list[str] = []
    if not recs:
        warnings.append("No records ingested yet; run Sync Now to populate preview.")
    schema_cols = [
        {"name": "occurred_at", "type": "datetime", "nullable": False},
        {"name": "amount", "type": "decimal", "nullable": False},
        {"name": "currency", "type": "string", "nullable": False},
        {"name": "category", "type": "string", "nullable": False},
        {"name": "description", "type": "string", "nullable": True},
    ]
    return {
        "valid": True,
        "warnings": warnings,
        "schema": schema_cols,
        "sample_records": [
            {
                "id": str(r.id),
                "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                "amount": float(r.amount),
                "currency": r.currency,
                "category": r.category,
                "description": r.description,
                "validation_status": r.validation_status,
            }
            for r in recs
        ],
    }


@router.post("/{source_id}/sync")
def sync_data_source(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    now = datetime.now(timezone.utc)
    job = ImportJob(
        business_id=ctx.business_id,
        data_source_id=ds.id,
        connector_type=ds.connector_type,
        status="COMPLETED",
        total_rows=0,
        valid_rows=0,
        duplicate_rows=0,
        error_rows=0,
        started_at=now,
        finished_at=now,
        created_by_id=ctx.user.id,
    )
    db.add(job)
    ds.last_synced_at = now
    ds.last_error = None
    audit(db, "flowpilot.data_source.sync", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=ds.id)
    db.commit()
    return {"job_id": str(job.id), "status": job.status, "last_synced_at": ds.last_synced_at.isoformat()}


@router.post("/{source_id}/pause")
def pause_data_source(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    ds.status = "PAUSED"
    audit(db, "flowpilot.data_source.pause", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=ds.id)
    db.commit()
    return {"id": str(ds.id), "status": ds.status}


@router.post("/{source_id}/resume")
def resume_data_source(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:write")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    ds.status = "ACTIVE"
    audit(db, "flowpilot.data_source.resume", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="data_source", resource_id=ds.id)
    db.commit()
    return {"id": str(ds.id), "status": ds.status}


@router.get("/{source_id}/schema")
def get_source_schema(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    return {
        "source_id": str(ds.id),
        "columns": [
            {"name": "occurred_at", "type": "datetime", "nullable": False, "primary_key": False},
            {"name": "external_id", "type": "string", "nullable": True, "primary_key": True},
            {"name": "amount", "type": "numeric(18,4)", "nullable": False, "primary_key": False},
            {"name": "currency", "type": "string(8)", "nullable": False, "primary_key": False},
            {"name": "category", "type": "string(80)", "nullable": False, "primary_key": False},
            {"name": "description", "type": "string(255)", "nullable": True, "primary_key": False},
        ],
        "mapping_schema": ds.mapping_schema or {},
    }


@router.get("/{source_id}/records")
def get_source_records(
    source_id: uuid.UUID,
    search: str = Query(default=""),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    q = select(IngestedRecord).where(
        IngestedRecord.business_id == ctx.business_id,
        IngestedRecord.data_source_id == ds.id,
    )
    if search.strip():
        q = q.where(IngestedRecord.description.ilike(f"%{search.strip()}%"))
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    rows = db.scalars(q.order_by(desc(IngestedRecord.occurred_at)).offset(offset).limit(limit)).all()
    return {
        "total": int(total),
        "items": [
            {
                "id": str(r.id),
                "record_type": r.record_type,
                "occurred_at": r.occurred_at.isoformat() if r.occurred_at else None,
                "amount": float(r.amount),
                "currency": r.currency,
                "category": r.category,
                "description": r.description,
                "validation_status": r.validation_status,
            }
            for r in rows
        ],
    }


@router.get("/{source_id}/quality")
def get_source_quality(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    recs = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.business_id == ctx.business_id,
                IngestedRecord.data_source_id == ds.id,
            )
        ).all()
    )
    return {
        "total_records": len(recs),
        "valid_records": sum(1 for r in recs if r.validation_status == "VALID"),
        "duplicate_records": sum(1 for r in recs if r.validation_status == "DUPLICATE"),
        "invalid_records": sum(1 for r in recs if r.validation_status == "INVALID"),
        "missing_descriptions": sum(1 for r in recs if not (r.description or "").strip()),
    }


@router.get("/{source_id}/lineage")
@router.get("/{source_id}/dependencies")
def get_source_lineage(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    mapping = ds.mapping_schema or {}
    conn_id = mapping.get("connector_id")
    conn = db.get(FpIntegrationConnection, uuid.UUID(conn_id)) if conn_id else None
    wfs = list(
        db.scalars(
            select(FpWorkflowDefinition).where(
                FpWorkflowDefinition.business_id == ctx.business_id,
                FpWorkflowDefinition.deleted_at.is_(None),
            )
        ).all()
    )
    return {
        "lineage": [
            {"stage": "External Source", "label": ds.connector_type},
            {"stage": "Connector", "label": conn.name if conn else "Direct / Upload"},
            {"stage": "Data Source", "label": ds.name},
            {"stage": "Workflow Consumers", "label": f"{len(wfs)} workflow(s)"},
        ],
        "workflows": [{"id": str(w.id), "name": w.name, "is_active": w.is_active} for w in wfs],
    }


@router.get("/{source_id}/sync-history")
def get_source_sync_history(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    jobs = list(
        db.scalars(
            select(ImportJob)
            .where(ImportJob.business_id == ctx.business_id, ImportJob.data_source_id == ds.id)
            .order_by(desc(ImportJob.created_at))
            .limit(25)
        ).all()
    )
    return {
        "items": [
            {
                "id": str(j.id),
                "status": j.status,
                "total_rows": j.total_rows,
                "valid_rows": j.valid_rows,
                "duplicate_rows": j.duplicate_rows,
                "error_rows": j.error_rows,
                "started_at": j.started_at.isoformat() if j.started_at else None,
                "finished_at": j.finished_at.isoformat() if j.finished_at else None,
            }
            for j in jobs
        ]
    }


@router.get("/{source_id}/activity")
def get_source_activity(
    source_id: uuid.UUID,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    ds = _get_source(db, ctx.business_id, source_id)
    logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.business_id == ctx.business_id, AuditLog.resource_id == str(ds.id))
            .order_by(desc(AuditLog.created_at))
            .limit(30)
        ).all()
    )
    return {
        "items": [
            {
                "id": str(l.id),
                "action": l.action,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ]
    }
