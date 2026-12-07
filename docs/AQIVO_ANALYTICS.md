# Aqivo Analytics — 10-Phase Architecture & API Reference

Aqivo Analytics is a multi-tenant commercial intelligence, double-entry financial reporting, forecasting, and AI analytics platform built on FastAPI, SQLAlchemy/PostgreSQL, and React + TypeScript.

## Implemented Phases (1–10)

| Phase | Module | Key Backend Files | Frontend Route |
|---|---|---|---|
| **1** | Executive Dashboard | `analytics-suite` overview aggregation | `/analytics-suite` |
| **2** | Organizations, Branches, Departments, FX & RBAC | `app/models/org_intel.py`, `app/api/v1/org_intel.py` | `/analytics-suite/organization` |
| **3** | Data Ingestion & Extensible ETL (CSV, Excel, REST, Postgres, MySQL) | `app/models/ingestion.py`, `app/services/ingestion_engine.py`, `app/api/v1/ingestion.py` | `/analytics-suite/ingestion` |
| **4** | Financial Intelligence, Double-Entry Ledger, Statements, AR/AP, Budgets & Period Close | `app/models/finance_intel.py`, `app/services/financial_engine.py`, `app/api/v1/finance_intel.py` | `/analytics-suite/financials` |
| **5** | Commercial Intelligence (Sales, Expenses, Statistical Anomaly Detection) | `app/services/commercial_intel.py`, `app/api/v1/commercial_intel.py` | `/analytics-suite/commercial` |
| **6** | Multi-Scenario Forecasting, Risk Alerts, PDF/XLSX/CSV Exports & AI Financial Analyst | `app/models/reporting_intel.py`, `app/services/forecasting_engine.py`, `app/services/report_exporter.py`, `app/services/ai_analyst.py`, `app/api/v1/reporting_intel.py` | `/analytics-suite/forecast-ai` |
| **7** | Multi-Branch FX Consolidation, Inter-Company Eliminations & Scheduled Report Dispatch | `app/services/consolidation_engine.py`, `app/api/v1/enterprise_intel.py` | `/analytics-suite/enterprise` |
| **8** | Threshold Alert Rules, Incident Acknowledgement & Vault-Encrypted Webhooks | `app/models/enterprise_intel.py`, `app/services/governance_engine.py` | `/analytics-suite/enterprise` |
| **9** | Custom Executive KPI Widgets, Scoped API Keys & Compliance Summary | `app/models/enterprise_intel.py`, `app/services/governance_engine.py` | `/analytics-suite/enterprise` |
| **10** | External BI/ERP API (`X-Aqivo-Api-Key`) & Platform Health Diagnostics | `app/api/v1/external_api.py`, `/api/v1/enterprise/health` | Programmatic API |

## Database Migrations
Run Alembic migrations in order from `backend/`:
```bash
.venv/bin/alembic upgrade head
```
Revisions added for Aqivo Analytics:
- `f7a8b9c0d1e2`: Phases 2–3 (`branches`, `departments`, `organization_invitations`, `currency_rates`, `member_scopes`, `data_sources`, `import_jobs`, `ingested_records`)
- `a1b2c3d4e5f7`: Phases 4–6 (`ledger_accounts`, `fiscal_periods`, `journal_entries`, `journal_lines`, `financial_budgets`, `receivables_payables`, `report_definitions`, `report_runs`)
- `b2c3d4e5f6a8`: Phases 7–9 (`intercompany_eliminations`, `report_delivery_logs`, `alert_rules`, `alert_incidents`, `outbound_webhooks`, `custom_kpi_widgets`, `analytics_api_keys`)
