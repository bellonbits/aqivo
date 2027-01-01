# Aqivo Analytics — Platform Architecture & Production Readiness Guide

## A. Application Architecture
- **Stack**: React 19 + TypeScript + Vite (`frontend/`), FastAPI + SQLAlchemy 2 + PostgreSQL (`backend/`), TanStack Query, React Router v7, Recharts, Tailwind CSS.
- **Entry & Shell**:
  - Routing: `frontend/src/App.tsx` (lazy-loaded route chunks via `page()`).
  - Shell: `frontend/src/layouts/AnalyticsLayout.tsx` (collapsible sidebar, mobile drawer, org/workspace switcher, command palette `⌘K`, breadcrumb trail, profile & logout).
  - Shared UI primitives: `frontend/src/components/analytics/AnalyticsUI.tsx` (`PageHeader`, `MetricCard`, `ChartContainer`, `DataTable`, `StatusIndicator`, `ConfirmationModal`, `EmptyState`, `DateRangePicker`, `SaveDialog`).
- **Feature Modules (`frontend/src/features/` & `frontend/src/pages/analytics-suite/`)**:
  - Phases 1–3: `AnalyticsOverview.tsx`, `AnalyticsLayout.tsx`
  - Phase 2A/2B: `OrganizationAccessPage.tsx`, `AuthContext.tsx`
  - Phase 4 (BI): `BiExplorerPage.tsx`, `ReportsWorkspace.tsx`
  - Phase 5 (Financial Intelligence): `FinancialIntelligencePage.tsx`
  - Phase 6 (Commercial Intelligence): `CommercialIntelligencePage.tsx`
  - Phase 7 (Advanced Analytics): `AdvancedAnalyticsPage.tsx`, `features/advanced/`
  - Phase 8 (Predictive Analytics & ML): `PredictiveAnalyticsPage.tsx`, `features/predictive/`
  - Phase 9 (AI Analyst): `AiAnalystPage.tsx`, `features/ai-analyst/`
  - Phase 10 (Data Management & Engineering): `DataManagementPage.tsx`, `DataIngestionPage.tsx`, `PipelinesPage.tsx`, `features/data/`
  - Phase 11 (Enterprise Governance & Security): `EnterpriseGovernancePage.tsx`, `features/enterprise/`
  - Phase 12 (Usage & Billing): `AnalyticsBillingPage.tsx`, `features/billing/`

## B. API Integration & Tenant Isolation
- Central API client: `frontend/src/lib/api.ts` (cookie + bearer token handling, automatic refresh, file upload support).
- Tenant & workspace isolation:
  - Backend enforces `business_id` scoping via `TenantContext` (`backend/app/api/deps.py`) on all endpoints.
  - Switching organization in `AnalyticsLayout.tsx` invalidates all TanStack Query caches (`qc.invalidateQueries()`).
  - Logging out or switching impersonation in `AuthContext.tsx` clears tokens and calls `qc.clear()`.

## C. Authentication & Permissions
- Centralized in `frontend/src/features/auth/AuthContext.tsx` and `/api/v1/auth/*` + `/api/v1/iam/*`.
- RBAC roles, permissions, sessions, and policies are evaluated authoritatively by the backend.

## D. Testing & Verification
- **Frontend**:
  - TypeScript check: `cd frontend && npx tsc --noEmit`
  - Lint: `cd frontend && npm run lint` (`oxlint`)
  - Production build: `cd frontend && npm run build` (`tsc -b && vite build`)
- **Backend E2E / Integration Suite**:
  - `cd backend && .venv/bin/pytest tests/test_analytics_bi_e2e.py tests/test_aqivo_iam.py tests/test_auth_401_regression.py tests/test_org_and_ingestion.py tests/test_phase4_to_6.py tests/test_flowpilot_billing_api_e2e.py -q`

## E. Deployment
```bash
git pull && docker compose up -d --build
```

## F. Known Limitations & Backend Dependencies
- **Frontend unit/E2E runner**: `frontend/package.json` does not currently include Vitest or Playwright; frontend verification relies on `oxlint`, `tsc -b`, `vite build`, and backend FastAPI `TestClient` E2E suites.
- **Capabilities awaiting dedicated backend endpoints** (explicitly surfaced in UI with honest unavailable notices rather than fabricated data):
  - Phase 6: Marketing campaign ROAS/CAC attribution, dedicated CRM customer churn/renewal tables.
  - Phase 7: Multi-variable correlation matrix (Spearman/Kendall), Polynomial/Ridge/Lasso/Logistic regression, ANOVA/Chi-square/non-parametric tests, ACF/PACF/ADF, Isolation Forest/LOF, server-side analytical workspaces.
  - Phase 8: ARIMA/SARIMA/Prophet, SKU demand/inventory replenishment, customer-level churn/CLV scoring, SHAP/permutation explainability, data/concept drift telemetry.
  - Phase 9: Token-level SSE streaming, server-side AI conversation/knowledge persistence, backend AI settings & token metering UI endpoints.
  - Phase 10: Custom quality rules & issue assignment CRUD endpoints.
  - Phase 11: Column classification/ownership/stewardship CRUD, security risk register & investigation timelines, compliance framework/control/evidence/privacy CRUD, retention rules & governance approvals queue.
  - Phase 12: Byte-level object storage metering (`/billing/usage/storage`) and KRA PIN tax profile endpoint (`/billing/tax-profile`).
