"""Enterprise Connectors & Integrations Management API (/api/v1/connectors/*)."""
from __future__ import annotations

from datetime import datetime, timezone
import ipaddress
import secrets
import time
from urllib.parse import urlparse
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import FpIntegrationConnection, FpIntegrationSyncLog
from app.models.platform import AuditLog
from app.services.audit import audit
from app.services.flowpilot_adapters import adapter_registry
from app.services.vault import mask, seal, unseal

router = APIRouter(prefix="/connectors", tags=["connectors"])

CATALOGUE: list[dict[str, Any]] = [
    # Communication
    {
        "provider": "GMAIL",
        "name": "Gmail",
        "category": "Communication",
        "description": "Read inbound customer emails, retrieve attachments, and send authorized replies.",
        "availability": "AVAILABLE",
        "auth_methods": ["OAuth 2.0", "Access Token"],
        "capabilities": ["read_messages", "retrieve_attachments", "send_authorized_replies"],
        "scopes": ["gmail.readonly", "gmail.send"],
        "config_fields": ["account_email", "label_filter"],
    },
    {
        "provider": "OUTLOOK",
        "name": "Microsoft Outlook",
        "category": "Communication",
        "description": "Microsoft Graph inbox ingestion and authorized customer response delivery.",
        "availability": "AVAILABLE",
        "auth_methods": ["OAuth 2.0", "Access Token"],
        "capabilities": ["read_messages", "retrieve_attachments", "send_authorized_replies"],
        "scopes": ["Mail.Read", "Mail.Send"],
        "config_fields": ["account_email", "tenant_id"],
    },
    {
        "provider": "IMAP",
        "name": "IMAP Email",
        "category": "Communication",
        "description": "Standard IMAP mailbox polling for support and AP invoice inboxes.",
        "availability": "AVAILABLE",
        "auth_methods": ["Basic / App Password"],
        "capabilities": ["read_messages", "retrieve_attachments"],
        "scopes": ["mailbox.read"],
        "config_fields": ["host", "port", "username", "use_ssl"],
    },
    {
        "provider": "WHATSAPP_BUSINESS",
        "name": "WhatsApp Business",
        "category": "Communication",
        "description": "Customer notifications and case updates via WhatsApp Cloud API.",
        "availability": "PLANNED",
        "auth_methods": ["Bearer Token"],
        "capabilities": ["send_template_message"],
        "scopes": ["whatsapp_business_messaging"],
        "config_fields": ["phone_number_id"],
    },
    {
        "provider": "SLACK",
        "name": "Slack",
        "category": "Communication",
        "description": "Approval alerts and escalation notifications in Slack channels.",
        "availability": "PLANNED",
        "auth_methods": ["OAuth 2.0"],
        "capabilities": ["post_notifications"],
        "scopes": ["chat:write"],
        "config_fields": ["channel_id"],
    },
    # E-commerce
    {
        "provider": "SHOPIFY",
        "name": "Shopify",
        "category": "E-commerce",
        "description": "Retrieve orders and customer details for automated refund & complaint verification.",
        "availability": "AVAILABLE",
        "auth_methods": ["API Key / Access Token"],
        "capabilities": ["retrieve_orders", "retrieve_customer_details", "verify_fulfillment"],
        "scopes": ["read_orders", "read_customers"],
        "config_fields": ["store_url"],
    },
    {
        "provider": "WOOCOMMERCE",
        "name": "WooCommerce",
        "category": "E-commerce",
        "description": "Connect WooCommerce stores to verify orders, refunds, and shipping status.",
        "availability": "AVAILABLE",
        "auth_methods": ["API Key"],
        "capabilities": ["retrieve_orders", "retrieve_customer_details"],
        "scopes": ["read"],
        "config_fields": ["store_url"],
    },
    # Accounting & Finance
    {
        "provider": "ACCOUNTING",
        "name": "Accounting APIs (QuickBooks / Xero)",
        "category": "Accounting & Finance",
        "description": "Synchronize supplier records, retrieve POs, and export approved invoices.",
        "availability": "AVAILABLE",
        "auth_methods": ["OAuth 2.0", "API Key"],
        "capabilities": ["retrieve_suppliers", "retrieve_invoices", "export_approved_invoice"],
        "scopes": ["accounting.transactions", "accounting.contacts"],
        "config_fields": ["endpoint", "realm_id"],
    },
    # CRM
    {
        "provider": "CRM",
        "name": "CRM Adapter (HubSpot / Salesforce / Zoho)",
        "category": "CRM",
        "description": "Sync customer profiles, tickets, and case resolution outcomes.",
        "availability": "AVAILABLE",
        "auth_methods": ["OAuth 2.0", "API Key"],
        "capabilities": ["retrieve_customer_details", "sync_case_notes"],
        "scopes": ["crm.objects.contacts.read"],
        "config_fields": ["endpoint"],
    },
    # Storage & Documents
    {
        "provider": "S3",
        "name": "Amazon S3 / Cloudflare R2",
        "category": "Storage & Documents",
        "description": "Encrypted document storage for supplier invoices, receipts, and signed downloads.",
        "availability": "AVAILABLE",
        "auth_methods": ["Access Key / IAM"],
        "capabilities": ["upload_documents", "retrieve_documents", "signed_download_urls"],
        "scopes": ["s3:GetObject", "s3:PutObject"],
        "config_fields": ["bucket", "region", "endpoint"],
    },
    {
        "provider": "GOOGLE_DRIVE",
        "name": "Google Drive",
        "category": "Storage & Documents",
        "description": "Ingest and archive operational documents in Google Drive.",
        "availability": "PLANNED",
        "auth_methods": ["OAuth 2.0"],
        "capabilities": ["retrieve_documents"],
        "scopes": ["drive.readonly"],
        "config_fields": ["folder_id"],
    },
    # Databases
    {
        "provider": "POSTGRESQL",
        "name": "PostgreSQL",
        "category": "Databases",
        "description": "Direct read-only SQL ingestion for operational analytics.",
        "availability": "PLANNED",
        "auth_methods": ["Database Credentials"],
        "capabilities": ["query_tables"],
        "scopes": ["select"],
        "config_fields": ["host", "port", "database"],
    },
    # Developer & Infrastructure
    {
        "provider": "REST_API",
        "name": "REST API / Webhooks",
        "category": "Developer & Infrastructure",
        "description": "Connect custom HTTP endpoints with SSRF protection, retries, and webhook signatures.",
        "availability": "AVAILABLE",
        "auth_methods": ["Bearer Token", "API Key", "HMAC Signature"],
        "capabilities": ["http_sync", "inbound_webhooks", "custom_workflow_actions"],
        "scopes": ["api.access"],
        "config_fields": ["endpoint", "timeout_seconds", "rate_limit_rpm"],
    },
]

CATALOGUE_BY_PROVIDER = {c["provider"]: c for c in CATALOGUE}


def _validate_external_url(url: str) -> None:
    if not url:
        return
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endpoint URL must use http or https")
    host = (parsed.hostname or "").lower()
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "169.254.169.254") or host.endswith(".local"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Internal/localhost endpoints are blocked (SSRF protection)")
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Private network IPs are blocked (SSRF protection)")
    except ValueError:
        pass


def _serialize_connector(c: FpIntegrationConnection) -> dict[str, Any]:
    creds = unseal(c.credentials_encrypted) if c.credentials_encrypted else {}
    raw_tok = creds.get("token") or creds.get("api_key") or ""
    cfg = dict(c.config or {})
    cat_meta = CATALOGUE_BY_PROVIDER.get(c.provider.upper(), {})
    return {
        "id": str(c.id),
        "name": c.name,
        "provider": c.provider,
        "category": cat_meta.get("category", c.category),
        "status": c.status,
        "has_credentials": bool(c.credentials_encrypted),
        "credential_hint": mask(raw_tok) if raw_tok else "",
        "config": {k: v for k, v in cfg.items() if k != "webhooks"},
        "webhooks_count": len(cfg.get("webhooks") or []),
        "capabilities": cat_meta.get("capabilities", []),
        "auth_methods": cat_meta.get("auth_methods", ["API Key"]),
        "last_health_check_at": c.last_health_check_at.isoformat() if c.last_health_check_at else None,
        "last_sync_at": c.last_sync_at.isoformat() if c.last_sync_at else None,
        "last_error": c.last_error or "",
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


@router.get("/catalogue")
def get_connectors_catalogue(
    category: str = Query(default="ALL"),
    search: str = Query(default=""),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    installed = list(
        db.scalars(
            select(FpIntegrationConnection).where(
                FpIntegrationConnection.business_id == ctx.business_id,
                FpIntegrationConnection.deleted_at.is_(None),
            )
        ).all()
    )
    inst_by_prov = {i.provider.upper(): i for i in installed}

    items = []
    for entry in CATALOGUE:
        if category != "ALL" and entry["category"] != category:
            continue
        if search.strip():
            q = search.strip().lower()
            if q not in entry["name"].lower() and q not in entry["description"].lower() and q not in entry["provider"].lower():
                continue
        inst = inst_by_prov.get(entry["provider"])
        items.append({
            **entry,
            "installed_connector_id": str(inst.id) if inst else None,
            "installed_status": inst.status if inst else None,
        })
    return {"items": items}


@router.get("")
def list_connectors(
    category: str = Query(default="ALL"),
    status_filter: str = Query(default="ALL", alias="status"),
    search: str = Query(default=""),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(FpIntegrationConnection)
            .where(
                FpIntegrationConnection.business_id == ctx.business_id,
                FpIntegrationConnection.deleted_at.is_(None),
            )
            .order_by(desc(FpIntegrationConnection.created_at))
        ).all()
    )
    all_ser = [_serialize_connector(r) for r in rows]

    summary = {
        "total": len(all_ser),
        "connected": sum(1 for r in all_ser if r["status"] == "CONNECTED"),
        "disconnected": sum(1 for r in all_ser if r["status"] == "DISCONNECTED"),
        "errors": sum(1 for r in all_ser if r["status"] == "ERROR"),
        "auth_required": sum(1 for r in all_ser if r["status"] == "AWAITING_CREDENTIALS"),
        "active_integrations": sum(1 for r in all_ser if r["status"] in ("CONNECTED", "AWAITING_CREDENTIALS")),
    }

    filtered = all_ser
    if category != "ALL":
        filtered = [r for r in filtered if r["category"] == category]
    if status_filter != "ALL":
        filtered = [r for r in filtered if r["status"] == status_filter]
    if search.strip():
        q = search.strip().lower()
        filtered = [r for r in filtered if q in r["name"].lower() or q in r["provider"].lower()]

    return {"summary": summary, "items": filtered}


class ConnectorCreateIn(BaseModel):
    name: str
    provider: str
    category: str = "Developer & Infrastructure"
    config: dict[str, Any] = Field(default_factory=dict)
    credentials: dict[str, Any] = Field(default_factory=dict)


class ConnectorPatchIn(BaseModel):
    name: str | None = None
    config: dict[str, Any] | None = None
    credentials: dict[str, Any] | None = None


@router.post("", status_code=status.HTTP_201_CREATED)
def create_connector(
    body: ConnectorCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    prov = body.provider.upper()
    cat_meta = CATALOGUE_BY_PROVIDER.get(prov)
    if cat_meta and cat_meta["availability"] != "AVAILABLE":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"{cat_meta['name']} adapter is planned and not yet available for live connection.",
        )
    for url_key in ("endpoint", "store_url", "base_url"):
        if body.config.get(url_key):
            _validate_external_url(str(body.config[url_key]))

    has_creds = any(bool(v) for v in body.credentials.values())
    conn = FpIntegrationConnection(
        business_id=ctx.business_id,
        name=body.name,
        provider=prov,
        category=cat_meta["category"] if cat_meta else body.category,
        status="AWAITING_CREDENTIALS" if not has_creds else "DISCONNECTED",
        config=body.config,
        credentials_encrypted=seal(body.credentials) if has_creds else "",
    )
    db.add(conn)
    db.flush()
    audit(db, "flowpilot.connector.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()
    return _serialize_connector(conn)


@router.get("/{connector_id}")
def get_connector_detail(
    connector_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    return _serialize_connector(conn)


@router.patch("/{connector_id}")
def update_connector(
    connector_id: uuid.UUID,
    body: ConnectorPatchIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    if body.name is not None:
        conn.name = body.name
    if body.config is not None:
        for url_key in ("endpoint", "store_url", "base_url"):
            if body.config.get(url_key):
                _validate_external_url(str(body.config[url_key]))
        existing_webhooks = (conn.config or {}).get("webhooks", [])
        conn.config = {**body.config, "webhooks": existing_webhooks}
    if body.credentials is not None and any(bool(v) for v in body.credentials.values()):
        conn.credentials_encrypted = seal(body.credentials)
    audit(db, "flowpilot.connector.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()
    return _serialize_connector(conn)


@router.post("/{connector_id}/test")
def test_connector(
    connector_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    t0 = time.perf_counter()
    creds = unseal(conn.credentials_encrypted) if conn.credentials_encrypted else {}
    res = adapter_registry.get(conn.provider).verify_connection(conn.config or {}, creds)
    lat = int((time.perf_counter() - t0) * 1000)

    conn.last_health_check_at = datetime.now(timezone.utc)
    if res.status == "ERROR":
        conn.last_error = res.message[:255]
    elif res.status == "SYNCED":
        conn.last_error = ""

    db.add(
        FpIntegrationSyncLog(
            business_id=ctx.business_id,
            integration_id=conn.id,
            provider=conn.provider,
            action="HEALTH_CHECK",
            status=res.status,
            records_synced=res.records_synced,
            latency_ms=lat,
            message=res.message,
        )
    )
    db.commit()
    return {"status": res.status, "latency_ms": lat, "message": res.message}


@router.post("/{connector_id}/connect")
def connect_connector(
    connector_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    creds = unseal(conn.credentials_encrypted) if conn.credentials_encrypted else {}
    res = adapter_registry.get(conn.provider).verify_connection(conn.config or {}, creds)
    conn.last_health_check_at = datetime.now(timezone.utc)
    if res.status in ("AWAITING_CREDENTIALS", "ERROR"):
        conn.status = res.status
        conn.last_error = res.message[:255]
        db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, res.message)
    conn.status = "CONNECTED"
    conn.last_sync_at = datetime.now(timezone.utc)
    conn.last_error = ""
    audit(db, "flowpilot.connector.connect", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()
    return _serialize_connector(conn)


class ReauthIn(BaseModel):
    credentials: dict[str, Any]


@router.post("/{connector_id}/reauthorize")
def reauthorize_connector(
    connector_id: uuid.UUID,
    body: ReauthIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    if not any(bool(v) for v in body.credentials.values()):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "New credentials are required")
    conn.credentials_encrypted = seal(body.credentials)
    conn.last_error = ""
    res = adapter_registry.get(conn.provider).verify_connection(conn.config or {}, body.credentials)
    conn.status = "CONNECTED" if res.status == "SYNCED" else res.status
    conn.last_health_check_at = datetime.now(timezone.utc)
    audit(db, "flowpilot.connector.reauthorize", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()
    return _serialize_connector(conn)


@router.post("/{connector_id}/disconnect")
def disconnect_connector(
    connector_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    conn.status = "DISCONNECTED"
    audit(db, "flowpilot.connector.disconnect", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()
    return _serialize_connector(conn)


@router.get("/{connector_id}/health")
def get_connector_health(
    connector_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    latest_log = db.scalar(
        select(FpIntegrationSyncLog)
        .where(FpIntegrationSyncLog.business_id == ctx.business_id, FpIntegrationSyncLog.integration_id == conn.id)
        .order_by(desc(FpIntegrationSyncLog.created_at))
        .limit(1)
    )
    return {
        "status": conn.status,
        "circuit_breaker": adapter_registry.health_snapshot().get(conn.provider.upper(), "CLOSED"),
        "last_health_check_at": conn.last_health_check_at.isoformat() if conn.last_health_check_at else None,
        "latency_ms": latest_log.latency_ms if latest_log else None,
        "last_error": conn.last_error or "",
    }


@router.get("/{connector_id}/activity")
@router.get("/{connector_id}/logs")
def get_connector_activity(
    connector_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    sync_logs = db.scalars(
        select(FpIntegrationSyncLog)
        .where(FpIntegrationSyncLog.business_id == ctx.business_id, FpIntegrationSyncLog.integration_id == conn.id)
        .order_by(desc(FpIntegrationSyncLog.created_at))
        .limit(30)
    ).all()
    audit_logs = db.scalars(
        select(AuditLog)
        .where(AuditLog.business_id == ctx.business_id, AuditLog.resource_id == str(conn.id))
        .order_by(desc(AuditLog.created_at))
        .limit(30)
    ).all()
    return {
        "sync_logs": [
            {
                "id": str(l.id),
                "operation": l.action,
                "status": l.status,
                "latency_ms": l.latency_ms,
                "message": l.message,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in sync_logs
        ],
        "audit_events": [
            {
                "id": str(a.id),
                "action": a.action,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in audit_logs
        ],
    }


class WebhookCreateIn(BaseModel):
    endpoint_url: str
    event_types: list[str] = Field(default_factory=lambda: ["record.created"])
    enabled: bool = True


class WebhookPatchIn(BaseModel):
    enabled: bool | None = None
    rotate_secret: bool = False
    event_types: list[str] | None = None


@router.get("/{connector_id}/webhooks")
def list_connector_webhooks(
    connector_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    hooks = (conn.config or {}).get("webhooks") or []
    return {
        "items": [
            {
                "id": h["id"],
                "endpoint_url": h["endpoint_url"],
                "event_types": h.get("event_types", []),
                "enabled": h.get("enabled", True),
                "secret_hint": h.get("secret_hint", "whsec_****"),
                "created_at": h.get("created_at"),
            }
            for h in hooks
        ]
    }


@router.post("/{connector_id}/webhooks", status_code=status.HTTP_201_CREATED)
def create_connector_webhook(
    connector_id: uuid.UUID,
    body: WebhookCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    _validate_external_url(body.endpoint_url)
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    raw_secret = f"whsec_{secrets.token_hex(16)}"
    cfg = dict(conn.config or {})
    hooks = list(cfg.get("webhooks") or [])
    hook = {
        "id": str(uuid.uuid4()),
        "endpoint_url": body.endpoint_url,
        "event_types": body.event_types,
        "enabled": body.enabled,
        "secret_encrypted": seal({"secret": raw_secret}),
        "secret_hint": mask(raw_secret),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    hooks.append(hook)
    cfg["webhooks"] = hooks
    conn.config = cfg
    audit(db, "flowpilot.connector.webhook_create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()
    return {
        "id": hook["id"],
        "endpoint_url": hook["endpoint_url"],
        "event_types": hook["event_types"],
        "enabled": hook["enabled"],
        "secret_hint": hook["secret_hint"],
    }


@router.patch("/{connector_id}/webhooks/{webhook_id}")
def update_connector_webhook(
    connector_id: uuid.UUID,
    webhook_id: str,
    body: WebhookPatchIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(
        select(FpIntegrationConnection).where(
            FpIntegrationConnection.id == connector_id,
            FpIntegrationConnection.business_id == ctx.business_id,
            FpIntegrationConnection.deleted_at.is_(None),
        )
    )
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connector not found")
    cfg = dict(conn.config or {})
    hooks = list(cfg.get("webhooks") or [])
    target = next((h for h in hooks if h["id"] == webhook_id), None)
    if not target:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Webhook not found")
    if body.enabled is not None:
        target["enabled"] = body.enabled
    if body.event_types is not None:
        target["event_types"] = body.event_types
    if body.rotate_secret:
        new_sec = f"whsec_{secrets.token_hex(16)}"
        target["secret_encrypted"] = seal({"secret": new_sec})
        target["secret_hint"] = mask(new_sec)
    cfg["webhooks"] = hooks
    conn.config = cfg
    audit(db, "flowpilot.connector.webhook_update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="fp_integration", resource_id=conn.id)
    db.commit()
    return {"id": target["id"], "enabled": target["enabled"], "secret_hint": target["secret_hint"]}
