# Aqivo Analytics — System Architecture, PRD & Engineering Specification

> **Turn business data into intelligence.**

## 1. Existing System Assessment & Gap Analysis

### Already Implemented in Repository
- **Data Ingestion (`app/api/v1/ingestion.py`, `DataIngestionPage.tsx`)**: CSV/Excel upload, PostgreSQL/MySQL/REST connector configs, job status tracking, SHA-256 deduplication, `IngestedRecord` storage.
- **Financial Intelligence (`app/api/v1/finance_intel.py`, `FinancialIntelligencePage.tsx`)**: Chart of Accounts, double-entry journal entries, P&L / Balance Sheet / Cash Flow statements, AR/AP aging, budgets, period closing.
- **Commercial, Forecasting, Reports & AI (`commercial_intel.py`, `reporting_intel.py`, `enterprise_intel.py`)**: Sales/Expense intelligence, forecasting, PDF/XLSX/CSV export, `/ai/ask`, multi-branch consolidation, alerts, webhooks, API keys.
- **Independent Auth (`portfolio.py`, `AnalyticsAuthPage.tsx`)**: Standalone registration, login, password recovery, guest mode, and `aud == aqivo-analytics` JWT isolation.

### Identified Gaps (Addressed in This Delivery)
1. **Dataset Registry & Data Profiling (`bi_datasets`)**: Transparent row/column profiling, null/duplicate counts, freshness, and quality score calculation.
2. **Non-Destructive Transformations (`bi_transformations`)**: Immutable raw-data preservation with versioned transformation steps and lineage.
3. **Governed Semantic Layer (`bi_semantic_metrics`)**: Unique metric keys per tenant, formulas, aggregation rules, ownership, and approval status preventing conflicting metric definitions.
4. **Safe Analytical SQL Workspace (`bi_saved_queries`)**: Read-only `SELECT` validation, DDL/DML blocking, tenant-scoped execution, and timing telemetry.
5. **Interactive Dashboard Builder (`bi_dashboards`, `bi_dashboard_widgets`)**: Persistent custom dashboards with configurable charts, KPIs, and tables.

## 2. System & Data Flow Architecture

```mermaid
flowchart TB
    User["Analyst / Executive / Admin"] --> UI["Aqivo Analytics Frontend (React + TypeScript)"]
    UI --> API["FastAPI Gateway (/api/v1)"]
    API --> Auth["Tenant & RBAC Guard"]
    Auth --> BI["BI Engine (Datasets, Semantic Layer, SQL, Dashboards)"]
    Auth --> Ing["Ingestion & Connectors"]
    Auth --> Fin["Financial Ledger & Statements"]
    Auth --> AI["AI Decision Intelligence"]
    BI --> PG["PostgreSQL (Tenant-Isolated)"]
    Ing --> PG
    Fin --> PG
    AI --> BI
```

## 3. Data Ingestion & AI Question-Answering Sequence

```mermaid
sequenceDiagram
    participant U as User
    participant API as Aqivo Analytics API
    participant Prof as Dataset Profiler
    participant Sem as Semantic Metric Registry
    participant SQL as Safe Query Engine
    U->>API: Upload CSV / Sync Source
    API->>Prof: Profile rows, nulls, duplicates
    Prof-->>API: Dataset Quality Score + Schema
    U->>API: Define & Approve Metric (e.g. gross_margin)
    API->>Sem: Validate unique metric_key per tenant
    U->>API: Ask AI Question
    API->>Sem: Resolve approved metric definitions
    API->>SQL: Execute validated tenant-scoped query
    SQL-->>API: Deterministic numbers + row count
    API-->>U: Grounded answer traceable to query
```

## 4. Security, Threat Model & Failure Modes

- **SQL Injection / Arbitrary Execution**: SQL Workspace enforces single-statement `SELECT` allowlisting, blocks `DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `GRANT`, `COPY`, and scopes queries to `ctx.business_id`.
- **Cross-Tenant Leakage**: Every `bi_*` table carries `business_id` FK (`businesses.id`), and all queries filter strictly by `ctx.business_id` verified from the JWT session.
- **Credential Exposure**: Source credentials are sealed in the backend vault and never returned to the frontend.
- **AI Hallucination Guard**: AI answers resolve approved `bi_semantic_metrics` and deterministic SQL/ledger aggregations; recommendations are separated from factual figures.
- **Failure Modes**:
  - *Database/Redis outage*: Circuit breakers & health probes return structured `503` without corrupting partial transactions.
  - *Corrupted CSV/Excel*: Rejected rows are isolated in `IngestionJob` error logs without dropping valid records.
  - *Query timeout*: Statement timeouts protect operational database latency.

## 5. Phased Roadmap

- **Phases 1–4 (Delivered)**: Auth & Tenancy, CSV/Excel/DB Ingestion, Dataset Registry & Profiling, Non-Destructive Transformations, Governed Semantic Layer, Safe SQL Engine, Interactive Dashboard Builder, Financial Statements, Forecasting, Exports, and Semantic AI Q&A.
- **Phases 5–8 (Enterprise Scale)**: Cohort/Funnel builders, DuckDB/Parquet columnar offload for >10M row tables, OpenTelemetry tracing, and scheduled email report delivery workers.
