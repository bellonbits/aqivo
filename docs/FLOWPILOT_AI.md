# FlowPilot AI — Architecture & Operations Guide

> **Positioning:** *Automate business operations. Keep humans in control.*

FlowPilot AI is a multi-tenant operations automation platform integrated into this repository, automating **Customer Complaint Handling** and **Supplier Invoice & Purchase Order Reconciliation** with deterministic policies, human-in-the-loop approvals, provider-independent AI, and append-only audit logs.

## 1. Backend Architecture (`/api/v1/flowpilot/*`)
- **Models**: [flowpilot.py](file:///Users/mac/bazorafrica/backend/app/models/flowpilot.py) (`fp_integrations`, `fp_customer_orders`, `fp_refund_policies`, `fp_customer_cases`, `fp_case_messages`, `fp_case_attachments`, `fp_suppliers`, `fp_purchase_orders`, `fp_purchase_order_items`, `fp_supplier_invoices`, `fp_invoice_line_items`, `fp_invoice_attachments`, `fp_approvals`, `fp_ai_configs`, `fp_ai_execution_logs`, `fp_workflow_definitions`, `fp_workflow_executions`, `fp_outbox_events`, `fp_idempotency_records`).
- **Migration**: [c3d4e5f6a7b9_flowpilot_ai_platform.py](file:///Users/mac/bazorafrica/backend/alembic/versions/c3d4e5f6a7b9_flowpilot_ai_platform.py).
- **Provider-Independent AI Engine**: [flowpilot_ai.py](file:///Users/mac/bazorafrica/backend/app/services/flowpilot_ai.py) — supports OpenAI, Anthropic, and Groq adapters with prompt-injection sanitization, strict Pydantic schema validation, deterministic fallback when awaiting credentials, and full `FpAiExecutionLog` telemetry.
- **Customer Operations Engine**: [flowpilot_customer.py](file:///Users/mac/bazorafrica/backend/app/services/flowpilot_customer.py) — message deduplication, order matching, deterministic refund policy evaluation, and approval-gated `EMAIL_SEND` outbox events.
- **Invoice & PO Reconciliation Engine**: [flowpilot_invoice.py](file:///Users/mac/bazorafrica/backend/app/services/flowpilot_invoice.py) — PDF/text extraction, duplicate detection, date & arithmetic/VAT validation, PO tolerance matching, and approval-gated `ACCOUNTING_SYNC` outbox events.
- **API Router**: [flowpilot.py](file:///Users/mac/bazorafrica/backend/app/api/v1/flowpilot.py).

## 2. Frontend Workspace (`/flowpilot/*`)
- **Shell**: [FlowPilotLayout.tsx](file:///Users/mac/bazorafrica/frontend/src/layouts/FlowPilotLayout.tsx)
- **Pages**:
  - `/flowpilot` — [FlowPilotOverview.tsx](file:///Users/mac/bazorafrica/frontend/src/pages/flowpilot/FlowPilotOverview.tsx)
  - `/flowpilot/customer-ops` — [CustomerOpsPage.tsx](file:///Users/mac/bazorafrica/frontend/src/pages/flowpilot/CustomerOpsPage.tsx)
  - `/flowpilot/invoice-ops` — [InvoiceOpsPage.tsx](file:///Users/mac/bazorafrica/frontend/src/pages/flowpilot/InvoiceOpsPage.tsx)
  - `/flowpilot/approvals` — [ApprovalsPage.tsx](file:///Users/mac/bazorafrica/frontend/src/pages/flowpilot/ApprovalsPage.tsx)
  - `/flowpilot/automations` — [AutomationsIntegrationsPage.tsx](file:///Users/mac/bazorafrica/frontend/src/pages/flowpilot/AutomationsIntegrationsPage.tsx)
  - `/flowpilot/settings` & `/flowpilot/audit` — [FlowPilotSettingsAuditPage.tsx](file:///Users/mac/bazorafrica/frontend/src/pages/flowpilot/FlowPilotSettingsAuditPage.tsx)
