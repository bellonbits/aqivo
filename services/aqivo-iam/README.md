# Aqivo IAM (Standalone Identity & Access Management)

Centralized authentication, session management, scoped RBAC, ABAC authorization, MFA, OAuth2/SSO, API keys, and immutable audit logging for all Aqivo products (`Aqivo Analytics`, `Aqivo Teams`, `Aqivo Store`, `Unitflow`, `Aqivo Voice`, `Aqivo Automate`).

## Local Deployment

### Docker Compose
```bash
cd services/aqivo-iam
cp .env.example .env
docker compose up -d --build
```
- Backend API + OpenAPI docs: `http://localhost:8010/docs`
- Health Check: `http://localhost:8010/health`

### Local Development
```bash
cd services/aqivo-iam/backend
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload --port 8010
```

```bash
cd services/aqivo-iam/frontend
npm install && npm run dev
```
- Admin Dashboard: `http://localhost:3010`

## Product Integration
Aqivo products validate user permissions server-side by calling:
- `POST /api/v1/authorization/check` with `{ action, organization_id, workspace_id, product_code, resource_organization_id }`
- `GET /api/v1/authorization/my-permissions?organization_id=...`
- OAuth2/OIDC SSO via `POST /api/v1/oauth/authorize` and `POST /api/v1/oauth/token`
