# Aqivo Automate — Complete Verification, Architecture & Operations Guide

## 1. Observed Verification Results (Phases 0–7)

| Check | Command | Observed Result |
|---|---|---|
| **Backend FlowPilot Suite (Phases 0–7)** | `.venv/bin/pytest tests/test_flowpilot*.py -v` | `13 passed, 1 warning in 38.78s` |
| **Frontend Build (`tsc -b && vite build`)** | `npm run build` | `✓ 3754 modules transformed`, `✓ built in 2.48s` (exit code `0`) |

---

## 2. Database Migrations Added (Alembic)

1. `c3d4e5f6a7b9_flowpilot_ai_platform.py` — Core FlowPilot tables (`fp_integrations`, `fp_customer_orders`, `fp_refund_policies`, `fp_customer_cases`, `fp_suppliers`, `fp_purchase_orders`, `fp_supplier_invoices`, `fp_approvals`, `fp_ai_configs`, `fp_ai_execution_logs`, `fp_workflow_definitions`, `fp_workflow_executions`, `fp_outbox_events`, `fp_idempotency_records`).
2. `a2b3c4d5e6f7_flowpilot_phase1_policies_ai_routing.py` — Policy versioning (`version`, `require_approval_above`, `escalate_above`, `escalation_role`, `notes`, `created_by_id`) and AI routing (`fallback_provider`, `temperature`, `max_tokens`, `task_routing`).
3. `b3c4d5e6f7a8_flowpilot_phase2_knowledge_grounding.py` — Supplier verification (`verification_status`, `verified_at`, `verified_by_id`, `payment_terms_days`, `notes`), PO versioning (`version`, `verified`), `fp_knowledge_documents`, and `fp_ai_execution_logs.grounding_sources`.
4. `c4d5e6f7a8b9_flowpilot_phase3_connectors_storage.py` — `fp_integrations.last_sync_at`, `fp_integration_sync_logs`, and `fp_stored_documents` (S3-compatible metadata + signed URL support).
5. `d5e6f7a8b9c0_flowpilot_phase4_metering_billing.py` — `fp_usage_meter_records` (unique `(business_id, action_id)`), `fp_billing_subscriptions`, and `fp_billing_events`.
6. `e6f7a8b9c0d1_flowpilot_phase5_6_outbox_reliability.py` — `fp_outbox_events` reliability columns (`attempts`, `max_attempts`, `next_retry_at`, `processed_at`, `last_error`, `idempotency_key`).

---

## 3. API Endpoint Summary (`/api/v1/flowpilot/*`)

- **Policies & AI Config (Phase 1)**:
  - `GET /customer-ops/policies`, `POST /customer-ops/policies`, `POST /customer-ops/policies/{policy_id}/activate`
  - `GET /ai/config`, `PUT /ai/config`, `POST /ai/health`, `GET /ai/logs`
- **Data Sources & Knowledge (Phase 2)**:
  - `GET /invoice-ops/suppliers`, `POST /invoice-ops/suppliers`, `GET /invoice-ops/suppliers/{supplier_id}`, `POST /invoice-ops/suppliers/{supplier_id}/verify`
  - `GET /invoice-ops/purchase-orders`, `POST /invoice-ops/purchase-orders`
  - `GET /knowledge/documents`, `POST /knowledge/documents`, `POST /knowledge/documents/{doc_id}/verify`, `POST /knowledge/grounding/inspect`
- **Connectors & Storage (Phase 3)**:
  - `GET /integrations`, `POST /integrations`, `POST /integrations/{id}/health`, `POST /integrations/{id}/reconnect`, `POST /integrations/{id}/sync`, `GET /integrations/{id}/history`, `POST /integrations/{id}/webhook`, `DELETE /integrations/{id}`
  - `GET /storage/documents`, `POST /storage/documents/upload`, `GET /storage/documents/{doc_id}/signed-url`, `GET /storage/documents/{doc_id}/download`
- **Usage & Billing (Phase 4)**:
  - `GET /billing`, `POST /billing/plan`, `POST /billing/meter`
- **Operational Analytics & Outbox (Phases 5 & 6)**:
  - `GET /analytics`, `GET /analytics/export`
  - `GET /outbox`, `POST /outbox/dispatch`, `POST /outbox/{event_id}/replay`
- **Operations & Admin**:
  - `GET /overview`, `GET /approvals`, `POST /approvals/{id}/decide`, `GET /workflows`, `POST /workflows`, `PATCH /workflows/{id}`, `POST /workflows/{id}/execute`, `GET /templates`, `GET /exceptions`, `GET /notifications`, `GET /team`, `GET /audit-logs`, `GET/POST/DELETE /api-keys`, `GET /health`.

---

## 4. Environment Configuration & Deployment

Required environment variables (`.env` / `docker-compose.yml`):
- `DATABASE_URL` — PostgreSQL connection string (`postgresql+psycopg://...`)
- `SECRET_KEY` — Used for JWT signing, Fernet credential vault (`app/services/vault.py`), and HMAC signed download URLs
- `REDIS_URL` — Optional Redis cache/rate-limit URL (`redis://redis:6379/0`); degrades gracefully to in-memory fallback if unavailable
- `FLOWPILOT_JWT_SECRET` — Secret for standalone `flowpilot-api` service in Docker Compose

Deployment commands:
1. Run database migrations: `cd backend && .venv/bin/alembic upgrade head`
2. Validate compose configuration: `docker compose config --quiet`
3. Start services: `docker compose up -d --build`

---

## 5. Known Limitations & Outstanding Provider Credentials

- **Live External Credentials**: OpenAI, Anthropic, Groq, Gmail, Microsoft Graph, IMAP, Shopify, WooCommerce, Accounting/CRM API keys, and S3 bucket credentials must be supplied per tenant in `/flowpilot/ai-config` and `/flowpilot/connectors`. Until supplied, adapters accurately report `UNCONFIGURED` or `AWAITING_CREDENTIALS` and AI falls back to deterministic extraction/classification.
- **Background Worker**: Outbox dispatch is currently triggered via `POST /api/v1/flowpilot/outbox/dispatch` (and replay via `POST /api/v1/flowpilot/outbox/{id}/replay`); a dedicated Celery beat/worker schedule can call `dispatch_outbox_batch()` periodically in production.
