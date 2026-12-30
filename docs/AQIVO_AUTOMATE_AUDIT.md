# Aqivo Automate (FlowPilot) — Phase 1 Repository Audit & Phase 2 Architecture Foundation

## 1. Repository Map (Verified)

### Frontend (`frontend/src/`)
- **Shell & Navigation**: `layouts/FlowPilotLayout.tsx` (Workspace, Operations, Administration groups; WebMCP tool registration; search & notifications).
- **Operational Pages**:
  - `pages/flowpilot/FlowPilotOverview.tsx` (`/flowpilot`) — Executive KPIs, trends, pending approvals, integration health.
  - `pages/flowpilot/CustomerOpsPage.tsx` (`/flowpilot/customer-ops`) — Customer complaint cases, order matching, refund policy evaluation, AI reply approval/rejection.
  - `pages/flowpilot/InvoiceOpsPage.tsx` (`/flowpilot/invoice-ops`) — Supplier invoice upload, extraction, PO matching, duplicate/VAT validation, approval.
  - `pages/flowpilot/ApprovalsPage.tsx` (`/flowpilot/approvals`) — Centralized human-in-the-loop review queue.
  - `pages/flowpilot/AutomationsIntegrationsPage.tsx` (`/flowpilot/workflows`, `/flowpilot/automations`) — Deterministic quote builder, workflow definitions, run/toggle controls, integration connections & health checks.
  - `pages/flowpilot/FlowPilotOperationsPages.tsx` (`/flowpilot/templates`, `/runs`, `/exceptions`, `/connectors`, `/data-sources`).
  - `pages/flowpilot/FlowPilotAdminPages.tsx` (`/flowpilot/team`, `/notifications`, `/billing`).
  - `pages/flowpilot/FlowPilotSettingsAuditPage.tsx` (`/flowpilot/ai-config`, `/audit`, `/settings`).

### Backend (`backend/app/`)
- **API Router**: `api/v1/flowpilot.py` (`/api/v1/flowpilot/*`).
- **Models & Migrations**: `models/flowpilot.py` + Alembic `c3d4e5f6a7b9_flowpilot_ai_platform.py` (`fp_customer_orders`, `fp_refund_policies`, `fp_customer_cases`, `fp_case_messages`, `fp_case_attachments`, `fp_suppliers`, `fp_purchase_orders`, `fp_supplier_invoices`, `fp_approvals`, `fp_workflow_definitions`, `fp_workflow_executions`, `fp_integration_connections`, `fp_ai_configs`, `fp_ai_execution_logs`, `fp_outbox_events`).
- **Domain Services**: `services/flowpilot_ai.py`, `services/flowpilot_customer.py`, `services/flowpilot_invoice.py`, `services/audit.py`, `services/vault.py`.
- **Core Infrastructure**: `core/db.py`, `core/config.py`, `core/security.py`, `core/permissions.py`, `core/circuit_breaker.py`, `core/rate_limit.py`, `core/metrics.py`.
- **Repositories**: `repositories/base.py` (`TenantRepository[T]`), `repositories/flowpilot.py` (`FlowPilotUnitOfWork` & domain repositories).

### Infrastructure & Auxiliary Services
- `docker-compose.yml`, `Caddyfile`, `infra/`, and `services/rust-platform/` (`flowpilot-api`).

---

## 2. Identified Gaps & Duplications
1. **Direct ORM queries in `api/v1/flowpilot.py`**: Route handlers previously executed raw `select(...)` queries and `db.commit()` directly instead of delegating to `TenantRepository[T]` and a `UnitOfWork` transaction boundary.
2. **DI Standardization**: Need a dedicated `get_flowpilot_uow` FastAPI dependency wrapping `TenantContext` + `FlowPilotUnitOfWork` so tenant scoping and commit/rollback boundaries are enforced uniformly.
3. **Provider Credentials Pending**: Live OAuth/API keys for Gmail, Microsoft Graph, OpenAI, Anthropic, Groq, Shopify, and S3 are encrypted via `vault.py` when supplied; deterministic fallbacks handle local/uncredentialed execution.

---

## 3. Evidence-Based Implementation Checklist
- [x] **Phase 1**: Complete repository audit & architecture mapping (`docs/AQIVO_AUTOMATE_AUDIT.md`).
- [x] **Phase 2**: `TenantRepository` domain subclasses + `FlowPilotUnitOfWork` + `get_flowpilot_uow` DI (`backend/app/repositories/flowpilot.py`).
- [x] **Phase 3**: Customer Ops, Invoice Ops, Approval Engine, Workflow Engine (`flowpilot.py`, `flowpilot_customer.py`, `flowpilot_invoice.py`).
- [x] **Phase 4**: Provider-independent AI engine (`flowpilot_ai.py`), OCR/extraction, Vault-encrypted integration adapters.
- [x] **Phase 5**: Multi-tenancy (`TenantContext`), RBAC (`require(...)`), Billing/Team endpoints.
- [x] **Phase 6**: Idempotent workflow execution, `FpOutboxEvent`, `AuditLog` append-only trail, `circuit_breaker.py`.
- [x] **Phase 7**: Frontend workspaces (`FlowPilotOverview`, `CustomerOpsPage`, `InvoiceOpsPage`, `ApprovalsPage`, `AutomationsIntegrationsPage`, `FlowPilotSettingsAuditPage`).
- [x] **Phase 8**: Automated E2E tests (`backend/tests/test_flowpilot.py`) & frontend Vite/TypeScript build verification.
