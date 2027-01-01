"""Extensible ETL & Data Ingestion Engine for Aqivo Analytics."""
from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import uuid
import xml.etree.ElementTree as ET
import zipfile
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import DataSource, ImportJob, IngestedRecord
from app.services.audit import audit

FINANCIAL_RECORD_TYPES = {"REVENUE", "EXPENSE", "TRANSACTION", "INVOICE", "PAYMENT", "BUDGET", "RECEIVABLE", "PAYABLE"}
VALID_RECORD_TYPES = FINANCIAL_RECORD_TYPES | {
    "CUSTOMER",
    "PRODUCT",
    "ORDER",
    "SALES",
    "LEAD",
    "SERVICE",
    "MARKETING",
    "CAMPAIGN",
    "INVENTORY",
    "SUPPLIER",
    "OPERATIONS",
    "EMPLOYEE",
    "HR",
    "PAYROLL",
    "SUPPORT",
    "GENERAL",
    "CUSTOM",
}


class ConnectorError(Exception):
    """Raised when a data connector fails validation or extraction."""


class BaseConnector(ABC):
    connector_type: str
    display_name: str
    config_fields: list[dict[str, Any]]

    @abstractmethod
    def extract(self, config: dict[str, Any], payload: bytes | None = None) -> list[dict[str, Any]]:
        """Extract raw row dictionaries from the source."""


class CsvConnector(BaseConnector):
    connector_type = "CSV"
    display_name = "CSV File Import"
    config_fields = [
        {"name": "delimiter", "label": "Delimiter", "type": "text", "default": ","},
    ]

    def extract(self, config: dict[str, Any], payload: bytes | None = None) -> list[dict[str, Any]]:
        if not payload:
            raise ConnectorError("CSV payload is empty")
        delimiter = str(config.get("delimiter") or ",")[:1]
        text = payload.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
        if not reader.fieldnames:
            raise ConnectorError("CSV header row is missing")
        return [dict(row) for row in reader if any((v or "").strip() for v in row.values())]


class ExcelConnector(BaseConnector):
    connector_type = "EXCEL"
    display_name = "Excel (.xlsx) Import"
    config_fields = [
        {"name": "sheet_index", "label": "Sheet Index (0-based)", "type": "number", "default": 0},
    ]

    def extract(self, config: dict[str, Any], payload: bytes | None = None) -> list[dict[str, Any]]:
        if not payload:
            raise ConnectorError("Excel payload is empty")
        sheet_idx = int(config.get("sheet_index") or 0)
        try:
            with zipfile.ZipFile(io.BytesIO(payload)) as zf:
                shared_strings: list[str] = []
                if "xl/sharedStrings.xml" in zf.namelist():
                    root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                    for si in root:
                        parts = [t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t"]
                        shared_strings.append("".join(parts))

                sheets = sorted(n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
                if not sheets or sheet_idx >= len(sheets):
                    raise ConnectorError("Worksheet not found in Excel archive")

                sheet_root = ET.fromstring(zf.read(sheets[sheet_idx]))
                rows_raw: list[list[str]] = []
                for row_el in sheet_root.iter():
                    if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                        continue
                    cells: list[str] = []
                    for c in row_el:
                        t_attr = c.attrib.get("t", "")
                        val = ""
                        for child in c:
                            if child.tag.endswith("}v") or child.tag == "v":
                                val = child.text or ""
                                if t_attr == "s" and val.isdigit():
                                    idx = int(val)
                                    val = shared_strings[idx] if idx < len(shared_strings) else val
                            elif child.tag.endswith("}is") or child.tag == "is":
                                val = "".join(t.text or "" for t in child.iter() if t.tag.endswith("}t") or t.tag == "t")
                        cells.append(val.strip())
                    if any(cells):
                        rows_raw.append(cells)

                if len(rows_raw) < 2:
                    raise ConnectorError("Excel sheet must include header and at least one data row")
                headers = [h or f"col_{i}" for i, h in enumerate(rows_raw[0])]
                return [
                    {headers[i]: (row[i] if i < len(row) else "") for i in range(len(headers))}
                    for row in rows_raw[1:]
                ]
        except zipfile.BadZipFile as exc:
            raise ConnectorError("Invalid .xlsx file format") from exc


class RestApiConnector(BaseConnector):
    connector_type = "REST_API"
    display_name = "REST API Integration"
    config_fields = [
        {"name": "url", "label": "Endpoint URL (https://...)", "type": "text", "required": True},
        {"name": "data_key", "label": "JSON Array Key (optional)", "type": "text", "default": "items"},
        {"name": "auth_header", "label": "Authorization Header (optional)", "type": "password"},
    ]

    def extract(self, config: dict[str, Any], payload: bytes | None = None) -> list[dict[str, Any]]:
        url = str(config.get("url") or "").strip()
        if not (url.startswith("https://") or url.startswith("http://")):
            raise ConnectorError("REST API URL must start with https:// or http://")
        headers = {"Accept": "application/json"}
        if config.get("auth_header"):
            headers["Authorization"] = str(config["auth_header"])
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.get(url, headers=headers)
                resp.raise_for_status()
                body = resp.json()
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 451:
                raise ConnectorError(
                    "REST API returned HTTP 451 (geo-blocked from the server region). "
                    "For Binance public market data, use https://data-api.binance.vision/api/v3/trades?symbol=BTCUSDT&limit=50"
                ) from exc
            raise ConnectorError(f"REST API fetch failed: {exc}") from exc
        except Exception as exc:  # noqa: BLE001
            raise ConnectorError(f"REST API fetch failed: {exc}") from exc

        if isinstance(body, list):
            return [r for r in body if isinstance(r, dict)]
        data_key = str(config.get("data_key") or "items")
        if isinstance(body, dict) and isinstance(body.get(data_key), list):
            return [r for r in body[data_key] if isinstance(r, dict)]
        raise ConnectorError("REST API response did not contain a list of records")


class PostgresConnector(BaseConnector):
    connector_type = "POSTGRESQL"
    display_name = "PostgreSQL Connection"
    config_fields = [
        {"name": "dsn", "label": "Connection String (postgresql://...)", "type": "password", "required": True},
        {"name": "query", "label": "Read-Only SELECT Query", "type": "text", "required": True},
    ]

    def extract(self, config: dict[str, Any], payload: bytes | None = None) -> list[dict[str, Any]]:
        dsn = str(config.get("dsn") or "").strip()
        query = str(config.get("query") or "").strip()
        if not dsn.startswith(("postgresql://", "postgres://")):
            raise ConnectorError("Invalid PostgreSQL DSN")
        if not re.match(r"^\s*SELECT\b", query, re.IGNORECASE) or ";" in query.rstrip(";"):
            raise ConnectorError("Only single read-only SELECT queries are permitted")
        import psycopg

        try:
            with psycopg.connect(dsn, connect_timeout=8) as conn:
                with conn.cursor() as cur:
                    cur.execute(query)
                    cols = [d.name for d in cur.description or []]
                    return [dict(zip(cols, row)) for row in cur.fetchmany(5000)]
        except Exception as exc:  # noqa: BLE001
            raise ConnectorError(f"PostgreSQL extraction failed: {exc}") from exc


class MySqlConnector(BaseConnector):
    connector_type = "MYSQL"
    display_name = "MySQL Connection"
    config_fields = [
        {"name": "host", "label": "Host", "type": "text", "required": True},
        {"name": "port", "label": "Port", "type": "number", "default": 3306},
        {"name": "database", "label": "Database", "type": "text", "required": True},
        {"name": "username", "label": "Username", "type": "text", "required": True},
        {"name": "password", "label": "Password", "type": "password"},
        {"name": "query", "label": "Read-Only SELECT Query", "type": "text", "required": True},
    ]

    def extract(self, config: dict[str, Any], payload: bytes | None = None) -> list[dict[str, Any]]:
        query = str(config.get("query") or "").strip()
        if not re.match(r"^\s*SELECT\b", query, re.IGNORECASE):
            raise ConnectorError("Only read-only SELECT queries are permitted")
        raise ConnectorError("MySQL driver (pymysql) is not installed in this runtime")


class ConnectorRegistry:
    """Extensible registry so new data connectors can be registered without modifying core pipelines."""

    def __init__(self) -> None:
        self._connectors: dict[str, BaseConnector] = {}

    def register(self, connector: BaseConnector) -> None:
        self._connectors[connector.connector_type.upper()] = connector

    def get(self, connector_type: str) -> BaseConnector:
        key = connector_type.upper()
        if key not in self._connectors:
            raise ConnectorError(f"Unsupported connector type: {connector_type}")
        return self._connectors[key]

    def list_connectors(self) -> list[dict[str, Any]]:
        return [
            {
                "connector_type": c.connector_type,
                "display_name": c.display_name,
                "config_fields": c.config_fields,
            }
            for c in self._connectors.values()
        ]


registry = ConnectorRegistry()
for _c in (CsvConnector(), ExcelConnector(), RestApiConnector(), PostgresConnector(), MySqlConnector()):
    registry.register(_c)


def _parse_decimal(raw: Any) -> Decimal:
    if raw is None or str(raw).strip() == "":
        raise ValueError("Missing amount")
    cleaned = re.sub(r"[^\d.\-]", "", str(raw).replace(",", "").strip())
    if not cleaned or cleaned in {"-", "."}:
        raise ValueError(f"Invalid monetary amount: {raw!r}")
    try:
        return Decimal(cleaned).quantize(Decimal("0.0001"))
    except InvalidOperation as exc:
        raise ValueError(f"Invalid monetary amount: {raw!r}") from exc


def _parse_datetime(raw: Any) -> datetime:
    if isinstance(raw, datetime):
        return raw if raw.tzinfo else raw.replace(tzinfo=timezone.utc)
    s = str(raw or "").strip()
    if not s:
        return datetime.now(timezone.utc)
    for fmt in ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%Y/%m/%d", "%d/%m/%Y", "%m/%d/%Y", "%d-%m-%Y", "%Y-%m"):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError as exc:
        raise ValueError(f"Invalid date format: {raw!r}") from exc


def _compute_fingerprint(
    business_id: uuid.UUID,
    record_type: str,
    external_id: str | None,
    occurred_at: datetime,
    amount: Decimal | None,
    currency: str,
    description: str,
) -> str:
    if external_id:
        base = f"{business_id}:{record_type}:{external_id.strip()}"
    else:
        amt_str = str(amount) if amount is not None else "NULL"
        base = f"{business_id}:{record_type}:{occurred_at.date().isoformat()}:{amt_str}:{currency}:{description.strip().lower()}"
    return hashlib.sha256(base.encode("utf-8")).hexdigest()


def _validate_typed_value(raw: Any, field_type: str, required: bool = False) -> Any:
    val_str = "" if raw is None else str(raw).strip()
    if val_str == "":
        if required:
            raise ValueError("Missing required field")
        return None
    ft = field_type.lower()
    if ft in ("integer", "int"):
        try:
            return int(float(val_str.replace(",", "")))
        except ValueError as exc:
            raise ValueError(f"Invalid integer: {raw!r}") from exc
    if ft in ("decimal", "number", "float", "currency"):
        return str(_parse_decimal(raw))
    if ft == "percentage":
        return str(_parse_decimal(val_str.rstrip("%").strip()))
    if ft in ("boolean", "bool"):
        low = val_str.lower()
        if low in ("true", "1", "yes", "y"):
            return True
        if low in ("false", "0", "no", "n"):
            return False
        raise ValueError(f"Invalid boolean: {raw!r}")
    if ft in ("date", "datetime"):
        return _parse_datetime(raw).isoformat()
    if ft == "email":
        cleaned_email = val_str.lower()
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", cleaned_email):
            raise ValueError(f"Invalid email: {raw!r}")
        return cleaned_email
    if ft == "url":
        if not re.match(r"^https?://", val_str, re.IGNORECASE):
            raise ValueError(f"Invalid URL: {raw!r}")
        return val_str
    if ft == "json":
        try:
            return json.loads(val_str)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON: {raw!r}") from exc
    return re.sub(r"\s+", " ", val_str).strip()


def _infer_entity_record_type(norm_keys: set[str], fallback_type: str) -> str:
    """Distinguish entity type from relationship fields (e.g. order_id + customer_id -> ORDER, not CUSTOMER)."""
    if "orderid" in norm_keys:
        return "ORDER"
    if "invoiceid" in norm_keys and fallback_type in ("GENERAL", "CUSTOM", "CUSTOMER"):
        return "INVOICE"
    if "employeeid" in norm_keys and fallback_type in ("GENERAL", "CUSTOM", "CUSTOMER"):
        return "EMPLOYEE"
    if ("productid" in norm_keys or "sku" in norm_keys) and fallback_type in ("GENERAL", "CUSTOM"):
        return "PRODUCT"
    if "customerid" in norm_keys and fallback_type in ("GENERAL", "CUSTOM"):
        return "CUSTOMER"
    return fallback_type


def _prepare_universal_rows(
    *,
    business_id: uuid.UUID,
    raw_rows: list[dict[str, Any]],
    mapping: dict[str, str],
    schema_config: dict[str, dict[str, Any]],
    existing_fps: set[str],
    default_currency: str,
    default_record_type: str,
    dataset_domain: str | None = None,
    primary_measure: str | None = None,
) -> tuple[list[dict[str, Any]], int, int, list[dict[str, Any]]]:
    def _norm_key(k: str) -> str:
        return re.sub(r"[^a-z0-9]", "", k.lower())

    def field(row: dict[str, Any], target: str, *fallbacks: str) -> Any:
        mapped_col = mapping.get(target)
        if mapped_col and mapped_col in row:
            return row[mapped_col]
        norm_row = {_norm_key(rk): rv for rk, rv in row.items()}
        for key in (target, *fallbacks):
            if key in row:
                return row[key]
            nk = _norm_key(key)
            if nk in norm_row:
                return norm_row[nk]
        return None

    record_type_aliases = {
        "SALE": "REVENUE",
        "SALES": "SALES",
        "ORDER": "ORDER",
        "ORDERS": "ORDER",
        "INCOME": "REVENUE",
        "CREDIT": "REVENUE",
        "COST": "EXPENSE",
        "SPEND": "EXPENSE",
        "PURCHASE": "EXPENSE",
        "DEBIT": "EXPENSE",
        "BILL": "EXPENSE",
        "TX": "TRANSACTION",
        "TXN": "TRANSACTION",
    }

    prepared: list[dict[str, Any]] = []
    dup_count = 0
    err_count = 0
    errors: list[dict[str, Any]] = []
    seen_fps = set(existing_fps)

    clean_default_rt = re.sub(r"[^A-Z0-9_]", "_", default_record_type.strip().upper())[:24] or "GENERAL"
    clean_primary = primary_measure.strip() if primary_measure and primary_measure.strip() else None

    for idx, row in enumerate(raw_rows, start=1):
        try:
            norm_keys = {_norm_key(rk) for rk in row.keys()}
            explicit_row_type = field(row, "record_type", "type", "kind")
            if explicit_row_type is not None and str(explicit_row_type).strip() != "":
                raw_rec_type = str(explicit_row_type).strip().upper()
                rec_type = record_type_aliases.get(raw_rec_type, raw_rec_type)
            else:
                inferred_rt = _infer_entity_record_type(norm_keys, clean_default_rt)
                rec_type = record_type_aliases.get(inferred_rt, inferred_rt)

            is_financial = rec_type in FINANCIAL_RECORD_TYPES and (not dataset_domain or dataset_domain.lower() == "financial")

            # Explicit primary measure or explicit amount column only — never silently replace unmapped amount with 0
            raw_amount: Any = None
            if clean_primary and clean_primary in row:
                raw_amount = row.get(clean_primary)
            elif "amount" in mapping and mapping["amount"] in row:
                raw_amount = row.get(mapping["amount"])
            else:
                raw_amount = field(row, "amount", "total_amount", "net_amount", "gross_amount", "amount_usd", "amount_kes")

            if raw_amount is not None and str(raw_amount).strip() != "":
                amount: Decimal | None = _parse_decimal(raw_amount)
            elif is_financial:
                raise ValueError("Missing amount")
            else:
                amount = None

            currency = str(field(row, "currency", "curr") or default_currency).strip().upper()[:8]
            occurred_at = _parse_datetime(
                field(
                    row,
                    "occurred_at",
                    "order_date",
                    "date",
                    "timestamp",
                    "created_at",
                    "transaction_date",
                    "invoice_date",
                    "signup_date",
                    "hire_date",
                    "period",
                )
            )
            if rec_type == "ORDER":
                ext_id_raw = field(row, "external_id", "order_id", "id", "reference", "ref")
            else:
                ext_id_raw = field(row, "external_id", "id", "reference", "ref", "order_id", "customer_id", "employee_id", "sku")
            external_id = str(ext_id_raw).strip() if ext_id_raw is not None and str(ext_id_raw).strip() else None
            category = str(
                field(row, "category", "account", "dept", "department", "product", "product_name", "segment", "channel", "location")
                or (dataset_domain or "General")
            ).strip()[:80]
            description = str(
                field(row, "description", "memo", "note", "notes", "title", "name", "product", "customer_name", "full_name", "email")
                or ""
            ).strip()[:255]

            # Build normalized payload preserving all original columns; never inject fake amount=0
            source_cols = list(row.keys())
            normalized: dict[str, Any] = {
                "_source_columns": source_cols,
                "record_type": rec_type,
                "dataset_domain": dataset_domain or ("Financial" if is_financial else "General"),
                "currency": currency,
                "occurred_at": occurred_at.isoformat(),
                "category": category,
                "description": description,
            }
            if amount is not None:
                normalized["amount"] = str(amount)
            if clean_primary:
                normalized["_primary_measure"] = clean_primary

            for src_col, val in row.items():
                if src_col not in normalized:
                    normalized[src_col] = val

            # Apply explicit mapping + schema type validation (including unmapped schema_config columns present in row)
            applied_targets: set[str] = set()
            for target_field, src_col in mapping.items():
                if not src_col:
                    continue
                applied_targets.add(target_field)
                spec = schema_config.get(target_field, {})
                ft = str(spec.get("type") or "string")
                req = bool(spec.get("required", False))
                validated = _validate_typed_value(row.get(src_col), ft, req)
                if validated is not None:
                    normalized[target_field] = validated
                elif target_field in row:
                    normalized[target_field] = None

            for target_field, spec in schema_config.items():
                if target_field in applied_targets or target_field not in row:
                    continue
                ft = str(spec.get("type") or "string")
                req = bool(spec.get("required", False))
                validated = _validate_typed_value(row.get(target_field), ft, req)
                normalized[target_field] = validated

            if is_financial:
                fp = _compute_fingerprint(business_id, rec_type, external_id, occurred_at, amount, currency, description)
            else:
                if external_id:
                    fp = hashlib.sha256(f"{business_id}:{rec_type}:{external_id}".encode("utf-8")).hexdigest()
                else:
                    fp = hashlib.sha256(f"{business_id}:{rec_type}:{json.dumps(row, sort_keys=True, default=str)}".encode("utf-8")).hexdigest()

            if fp in seen_fps:
                dup_count += 1
                continue
            seen_fps.add(fp)

            prepared.append(
                {
                    "rec_type": rec_type,
                    "external_id": external_id,
                    "fp": fp,
                    "occurred_at": occurred_at,
                    "amount": amount,
                    "currency": currency,
                    "category": category,
                    "description": description,
                    "raw_payload": json.loads(json.dumps(row, default=str)),
                    "normalized_payload": json.loads(json.dumps(normalized, default=str)),
                }
            )
        except Exception as exc:  # noqa: BLE001
            err_count += 1
            if len(errors) < 50:
                errors.append({"row": idx, "error": str(exc)})

    return prepared, dup_count, err_count, errors


def validate_ingestion_rows(
    db: Session,
    *,
    business_id: uuid.UUID,
    raw_rows: list[dict[str, Any]],
    mapping: dict[str, str] | None = None,
    schema_config: dict[str, dict[str, Any]] | None = None,
    default_currency: str = "KES",
    default_record_type: str = "GENERAL",
    dataset_domain: str | None = None,
    primary_measure: str | None = None,
) -> dict[str, Any]:
    existing_fps = set(
        db.scalars(select(IngestedRecord.fingerprint).where(IngestedRecord.business_id == business_id)).all()
    )
    prepared, dup_count, err_count, errors = _prepare_universal_rows(
        business_id=business_id,
        raw_rows=raw_rows,
        mapping=mapping or {},
        schema_config=schema_config or {},
        existing_fps=existing_fps,
        default_currency=default_currency,
        default_record_type=default_record_type,
        dataset_domain=dataset_domain,
        primary_measure=primary_measure,
    )
    return {
        "total_rows": len(raw_rows),
        "valid_rows": len(prepared),
        "duplicate_rows": dup_count,
        "error_rows": err_count,
        "errors": errors,
        "sample_mapped": [p["normalized_payload"] for p in prepared[:10]],
    }


_AI_SUPPORTED_TYPES = {
    "string",
    "integer",
    "float",
    "currency",
    "boolean",
    "date",
    "datetime",
    "email",
    "url",
    "categorical",
    "json",
}

_PREFIXED_ID_RE = re.compile(r"^[A-Za-z]{1,10}[-_][0-9A-Za-z]+$")


def _deterministic_ai_fallback(raw_rows: list[dict[str, Any]], filename: str | None = None) -> dict[str, Any]:
    """Deterministic fallback when no LLM provider is configured or returns invalid output."""
    headers = list(raw_rows[0].keys()) if raw_rows else []
    sample = raw_rows[:25]
    columns: list[dict[str, Any]] = []
    issues: list[str] = []

    for col in headers:
        vals = [str(r.get(col)).strip() for r in sample if r.get(col) is not None and str(r.get(col)).strip() != ""]
        lower_col = col.strip().lower()
        target_field = re.sub(r"[^a-z0-9]+", "_", lower_col).strip("_") or "field"
        dtype = "string"
        cleaning_action = "Trim whitespace"

        if vals and all(_PREFIXED_ID_RE.match(v) for v in vals):
            dtype = "string"
            cleaning_action = "Preserve prefixed identifier as string"
        elif any(k in lower_col for k in ("email", "e_mail")):
            dtype = "email"
            cleaning_action = "Trim and lowercase email"
        elif any(k in lower_col for k in ("url", "website", "link")):
            dtype = "url"
            cleaning_action = "Trim and validate URL scheme"
        elif any(k in lower_col for k in ("amount", "price", "revenue", "cost", "total", "balance", "salary")):
            dtype = "currency"
            cleaning_action = "Strip currency symbols and commas"
        elif any(k in lower_col for k in ("date", "created", "updated", "timestamp")) and not any(
            k in lower_col for k in ("id", "code", "sku", "ref")
        ):
            dtype = "date"
            cleaning_action = "Standardize to ISO-8601 date"
        elif vals and all(re.match(r"^-?\d+$", v.replace(",", "")) for v in vals):
            dtype = "integer"
            cleaning_action = "Parse integer and strip commas"
        elif vals and all(re.match(r"^-?\d+(\.\d+)?$", v.replace(",", "")) for v in vals):
            dtype = "float"
            cleaning_action = "Parse decimal number"
        elif vals and all(v.lower() in ("true", "false", "yes", "no", "1", "0") for v in vals):
            dtype = "boolean"
            cleaning_action = "Normalize boolean values"

        if any("  " in str(r.get(col, "")) for r in sample):
            issues.append(f"Column '{col}' contains extra internal whitespace that will be normalized.")

        columns.append(
            {
                "source_col": col,
                "target_field": target_field,
                "data_type": dtype,
                "required": target_field in {"id", "external_id", "email", "date", "amount"},
                "cleaning_action": cleaning_action,
            }
        )

    col_names = " ".join(c["target_field"] for c in columns)
    domain = "general"
    record_type = "CUSTOM"
    if any(k in col_names for k in ("order_id", "order_date", "gross_sales", "net_order_value", "recognized_revenue")):
        domain = "sales_commercial"
        record_type = "ORDER"
    elif any(k in col_names for k in ("amount", "invoice", "revenue", "expense")):
        domain = "financial"
        record_type = "REVENUE" if "revenue" in col_names else "TRANSACTION"
    elif any(k in col_names for k in ("customer", "lead", "product")):
        domain = "sales_commercial"
        record_type = "CUSTOMER" if "customer" in col_names else "PRODUCT"
    elif any(k in col_names for k in ("employee", "staff", "department", "salary")):
        domain = "operations_hr"
        record_type = "EMPLOYEE"

    return {
        "engine": "deterministic_fallback",
        "domain": domain,
        "record_type": record_type,
        "summary": f"Analyzed {len(headers)} columns from {filename or 'uploaded dataset'} using deterministic schema rules.",
        "issues": issues[:6],
        "columns": columns,
    }


def ai_analyze_and_clean_schema(raw_rows: list[dict[str, Any]], filename: str | None = None) -> dict[str, Any]:
    """Use configured LLM (Groq/Anthropic) to infer schema, domain, and cleaning rules with safe fallback."""
    if not raw_rows:
        return {
            "engine": "deterministic_fallback",
            "domain": "general",
            "record_type": "CUSTOM",
            "summary": "No sample rows provided.",
            "issues": [],
            "columns": [],
        }

    fallback = _deterministic_ai_fallback(raw_rows, filename)
    headers = list(raw_rows[0].keys())
    sample_rows = raw_rows[:12]

    system = (
        "You are an enterprise data engineering and data quality assistant. "
        "Analyze the CSV/Excel sample rows and return ONLY valid JSON with keys: "
        "domain (one of: financial, sales_commercial, operations_hr, marketing, product_analytics, general), "
        "record_type (short uppercase identifier like CUSTOMERS, ORDERS, EMPLOYEES, INVENTORY, REVENUE, CUSTOM), "
        "summary (1-2 concise sentences), "
        "issues (array of up to 5 concrete data-quality observations), "
        "columns (array of objects with keys: source_col, target_field, data_type, required, cleaning_action). "
        "Allowed data_type values: string, integer, float, currency, boolean, date, datetime, email, url, categorical, json. "
        "CRITICAL: Never classify prefixed IDs like AQV-01106, ORD-102, INV-2025 as date or datetime; classify them as string."
    )
    prompt = json.dumps(
        {
            "filename": filename or "dataset.csv",
            "headers": headers,
            "sample_rows": sample_rows,
        },
        ensure_ascii=False,
        default=str,
    )

    try:
        from app.services.llm import call_llm_json

        ai_resp = call_llm_json(system=system, prompt=prompt, max_tokens=2000)
    except Exception:
        ai_resp = None

    if not isinstance(ai_resp, dict) or not isinstance(ai_resp.get("columns"), list):
        return fallback

    sample_by_col = {
        h: [str(r.get(h)).strip() for r in sample_rows if r.get(h) is not None and str(r.get(h)).strip() != ""]
        for h in headers
    }
    ai_col_map = {
        str(c.get("source_col")): c
        for c in ai_resp.get("columns", [])
        if isinstance(c, dict) and c.get("source_col")
    }

    merged_columns: list[dict[str, Any]] = []
    for fb_col in fallback["columns"]:
        src = fb_col["source_col"]
        ai_col = ai_col_map.get(src, {})
        dtype = str(ai_col.get("data_type") or fb_col["data_type"]).strip().lower()
        if dtype not in _AI_SUPPORTED_TYPES:
            dtype = fb_col["data_type"]
        # Guardrail: never allow prefixed IDs like AQV-01106 to be classified as date/datetime
        vals = sample_by_col.get(src, [])
        if dtype in ("date", "datetime") and vals and all(_PREFIXED_ID_RE.match(v) for v in vals):
            dtype = "string"

        target_field = re.sub(
            r"[^a-z0-9]+",
            "_",
            str(ai_col.get("target_field") or fb_col["target_field"]).strip().lower(),
        ).strip("_") or fb_col["target_field"]

        merged_columns.append(
            {
                "source_col": src,
                "target_field": target_field,
                "data_type": dtype,
                "required": bool(ai_col.get("required", fb_col["required"])),
                "cleaning_action": str(ai_col.get("cleaning_action") or fb_col["cleaning_action"]),
            }
        )

    issues = [str(i) for i in (ai_resp.get("issues") or []) if i][:6]
    return {
        "engine": "ai",
        "domain": str(ai_resp.get("domain") or fallback["domain"]),
        "record_type": str(ai_resp.get("record_type") or fallback["record_type"]).upper(),
        "summary": str(ai_resp.get("summary") or fallback["summary"]),
        "issues": issues,
        "columns": merged_columns,
    }


def run_ingestion_pipeline(
    db: Session,
    *,
    business_id: uuid.UUID,
    user_id: uuid.UUID | None,
    connector_type: str,
    raw_rows: list[dict[str, Any]],
    mapping: dict[str, str] | None = None,
    schema_config: dict[str, dict[str, Any]] | None = None,
    default_currency: str = "KES",
    default_record_type: str = "REVENUE",
    dataset_domain: str | None = None,
    primary_measure: str | None = None,
    data_source: DataSource | None = None,
    filename: str | None = None,
    branch_id: uuid.UUID | None = None,
    department_id: uuid.UUID | None = None,
) -> ImportJob:
    """Validate, map, deduplicate, and persist ingested records with full ImportJob tracking."""
    job = ImportJob(
        business_id=business_id,
        data_source_id=data_source.id if data_source else None,
        connector_type=connector_type.upper(),
        filename=filename,
        status="PROCESSING",
        total_rows=len(raw_rows),
        started_at=datetime.now(timezone.utc),
        created_by_id=user_id,
    )
    db.add(job)
    db.flush()

    existing_fps = set(
        db.scalars(select(IngestedRecord.fingerprint).where(IngestedRecord.business_id == business_id)).all()
    )
    prepared, dup_count, err_count, errors = _prepare_universal_rows(
        business_id=business_id,
        raw_rows=raw_rows,
        mapping=mapping or {},
        schema_config=schema_config or {},
        existing_fps=existing_fps,
        default_currency=default_currency,
        default_record_type=default_record_type,
        dataset_domain=dataset_domain,
        primary_measure=primary_measure,
    )

    branch_resolved = branch_id or (data_source.branch_id if data_source else None)
    ds_id = data_source.id if data_source else None
    batch_rows = [
        {
            "id": uuid.uuid4(),
            "business_id": business_id,
            "import_job_id": job.id,
            "data_source_id": ds_id,
            "branch_id": branch_resolved,
            "department_id": department_id,
            "record_type": p["rec_type"],
            "external_id": p["external_id"],
            "fingerprint": p["fp"],
            "occurred_at": p["occurred_at"],
            "amount": p["amount"],
            "currency": p["currency"],
            "category": p["category"],
            "description": p["description"],
            "raw_payload": p["raw_payload"],
            "normalized_payload": p["normalized_payload"],
            "validation_status": "VALID",
        }
        for p in prepared
    ]
    for i in range(0, len(batch_rows), 500):
        db.bulk_insert_mappings(IngestedRecord, batch_rows[i : i + 500])
    valid_count = len(prepared)

    job.valid_rows = valid_count
    job.duplicate_rows = dup_count
    job.error_rows = err_count
    job.error_summary = errors
    job.finished_at = datetime.now(timezone.utc)
    job.status = "FAILED" if (valid_count == 0 and err_count > 0) else "COMPLETED"

    if data_source:
        data_source.last_synced_at = job.finished_at
        data_source.status = "ERROR" if job.status == "FAILED" else "ACTIVE"
        data_source.last_error = errors[0]["error"] if job.status == "FAILED" and errors else None

    audit(
        db,
        "ingestion.job_complete",
        user_id=user_id,
        business_id=business_id,
        resource_type="import_job",
        resource_id=job.id,
        meta={"connector": job.connector_type, "valid": valid_count, "duplicates": dup_count, "errors": err_count},
    )
    db.commit()
    db.refresh(job)
    return job


def reprocess_import_job(
    db: Session,
    *,
    job: ImportJob,
    user_id: uuid.UUID | None,
    primary_measure: str | None = None,
    default_record_type: str | None = None,
    dataset_domain: str | None = None,
) -> dict[str, Any]:
    """Safely reprocess persisted records for a job from their preserved raw_payload without losing history."""
    records = list(
        db.scalars(
            select(IngestedRecord).where(
                IngestedRecord.import_job_id == job.id,
                IngestedRecord.business_id == job.business_id,
            )
        ).all()
    )
    if not records:
        return {"job_id": str(job.id), "reprocessed": 0, "errors": 0}

    raw_rows = [dict(r.raw_payload or {}) for r in records]
    prepared, _, err_count, errors = _prepare_universal_rows(
        business_id=job.business_id,
        raw_rows=raw_rows,
        mapping={},
        schema_config={},
        existing_fps=set(),
        default_currency=records[0].currency or "KES",
        default_record_type=default_record_type or records[0].record_type or "GENERAL",
        dataset_domain=dataset_domain,
        primary_measure=primary_measure,
    )
    updated = 0
    for rec, p in zip(records, prepared):
        rec.record_type = p["rec_type"]
        rec.external_id = p["external_id"]
        rec.amount = p["amount"]
        rec.currency = p["currency"]
        rec.occurred_at = p["occurred_at"]
        rec.category = p["category"]
        rec.description = p["description"]
        rec.normalized_payload = p["normalized_payload"]
        updated += 1

    audit(
        db,
        "ingestion.job.reprocess",
        user_id=user_id,
        business_id=job.business_id,
        resource_type="import_job",
        resource_id=job.id,
        meta={"reprocessed": updated, "errors": err_count, "primary_measure": primary_measure},
    )
    db.commit()
    return {"job_id": str(job.id), "reprocessed": updated, "errors": err_count, "error_summary": errors[:10]}
