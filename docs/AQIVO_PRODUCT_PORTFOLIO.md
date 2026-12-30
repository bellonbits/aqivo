# Aqivo Product Portfolio Architecture & Governance Registry

> **Final Principle:** Aqivo is one parent technology brand with independently engineered, independently operated, and independently commercialized software products. Each product survives, scales, evolves, and serves customers without relying on the runtime availability of another product.

## 1. Official Commercial Product Portfolio

| # | Product | Domain | Semantic Version | Release Status | API Base / Service | Database Identifier |
|---|---|---|---|---|---|---|
| 1 | **Aqivo Store** | E-commerce & Digital Storefronts | `1.4.0` | `COMMERCIAL_GA` | `/api/v1/commerce` & `store-api:8001` | `aqivo_store_db` |
| 2 | **Unitflow** | Property & Rental Management | `1.2.0` | `COMMERCIAL_GA` | `unitflow-api` (`143.198.30.249:8088`) | `unitflow_db` |
| 3 | **Aqivo Analytics** | Financial & Commercial Intelligence | `1.3.0` | `COMMERCIAL_GA` | `/api/v1/analytics-suite` & `analytics-api:8002` | `aqivo_analytics_db` |
| 4 | **Aqivo Automate** | Governed Workflow Automation | `1.1.0` | `COMMERCIAL_GA` | `/api/v1/flowpilot` & `flowpilot-api:8003` | `aqivo_flowpilot_db` |
| 5 | **Aqivo Voice** | African Conversational Voice AI | `1.0.0` | `COMMERCIAL_GA` | `/api/v1/voice` | `aqivo_voice_db` |

## 2. Future Product Roadmap (Not Yet Commercialized)

| # | Product | Planned Domain | Status |
|---|---|---|---|
| 6 | **Aqivo AI** | Enterprise Knowledge Assistants & Agents | `ROADMAP_INTERNAL` |
| 7 | **Aqivo Cloud** | Hardened Cloud Infrastructure & Containers | `ROADMAP_PLANNED` |
| 8 | **Aqivo Teams** | Engineering Competency & Technical Interviews | `ROADMAP_PLANNED` |

## 3. Independent Authentication & Session Isolation

Every commercial product owns its own identity records, sessions, organization memberships, permissions, email verification, and password recovery:
- Endpoints: `/api/v1/portfolio/auth/{product_code}/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`, `/me`
- JWT tokens are audience-scoped (`aud: "{product_code}"`), so a session issued for `unitflow` is **rejected** by `aqivo-voice` or `aqivo-store`.
- Customers register directly from each product's landing page (`/products/{slug}/auth`) without ever being forced to register for another Aqivo product.

## 4. Cross-Product Integration Contracts (Fault-Isolated)

Integrations are explicit, authenticated, and protected by circuit breakers so an integration failure never compromises the originating product:
- `aqivo-store` -> `aqivo-automate` (`order.complaint_opened`, `order.refund_requested`)
- `unitflow` -> `aqivo-voice` (`tenant.rent_reminder`, `maintenance.dispatch_call`)
- `unitflow` -> `aqivo-analytics` (`portfolio.ledger_sync`)
- `aqivo-voice` -> `aqivo-automate` (`call.escalation_case`)
