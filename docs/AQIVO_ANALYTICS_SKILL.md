# Aqivo Analytics — Skill & 8-Phase Implementation Reference

## Phase Matrix & Implemented Capabilities

| Phase | Domain | Backend Endpoints | Frontend Routes |
|---|---|---|---|
| **Phase 1: Platform Foundation** | Auth, Org RBAC, Tenant Isolation, Migrations | `/api/v1/portfolio/auth/aqivo-analytics/*`, `/api/v1/org-intel/*` | `/analytics-suite/auth`, `/analytics-suite/organization` |
| **Phase 2: Data Connectivity** | CSV/Excel, Postgres, MySQL, REST, Schema & Jobs | `/api/v1/ingestion/*` | `/analytics-suite/ingestion` |
| **Phase 3: Data Preparation** | Dataset Registry, Profiling, Transforms, Quality | `/api/v1/analytics-bi/datasets/*` | `/analytics-suite/bi?tab=datasets`, `/analytics-suite/pipelines` |
| **Phase 4: Core Analytics** | Semantic Metrics, Safe SQL, Dashboards, Exports | `/api/v1/analytics-bi/metrics`, `/queries/*`, `/dashboards/*` | `/analytics-suite/bi` |
| **Phase 5: Advanced Analytics** | Funnels, Cohorts, Retention, Stats & Anomalies | `/api/v1/analytics-bi/advanced/*` | `/analytics-suite/advanced` |
| **Phase 6: AI Intelligence** | Semantic AI Q&A, Forecasting, Insights | `/api/v1/analytics-bi/ai/ask-semantic`, `/api/v1/analytics-intel/*` | `/analytics-suite/forecast-ai` |
| **Phase 7: Financial Intelligence** | P&L, Balance Sheet, Cash Flow, Budgets, FX, AR/AP | `/api/v1/finance-intel/*` | `/analytics-suite/financials` |
| **Phase 8: Enterprise Readiness** | Consolidation, Lineage, Embedded Tokens, DR, Audit | `/api/v1/enterprise-intel/*`, `/api/v1/analytics-bi/enterprise/lineage-and-dr` | `/analytics-suite/enterprise` |
