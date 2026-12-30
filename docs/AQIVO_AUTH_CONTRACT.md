# Aqivo Authentication & Authorization Contract

This document defines the unified authentication and authorization contract across **Aqivo IAM**, **Portfolio Product Auth**, **FlowPilot AI (Aqivo Automate) Backend**, and **FlowPilot AI Frontend**.

---

## 1. Token Issuance (`POST /api/v1/portfolio/auth/{product_code}/...`)

Applies to `/register`, `/login`, and `/guest` for all commercial products (`flowpilot-ai`, `aqivo-analytics`, `aqivo-voice`, `aqivo-store`, `unitflow`).

### Response Payload
```json
{
  "access_token": "<JWT>",
  "token_type": "bearer",
  "expires_in": 900,
  "product_code": "flowpilot-ai",
  "account": {
    "id": "<uuid>",
    "email": "user@example.com",
    "full_name": "Jane Doe",
    "organization_name": "Acme Ops",
    "role": "OWNER",
    "email_verified": false
  }
}
```

### Side Effects & Session Persistence
1. Creates a `ProductIdentityAccount` (on register/guest) and a `ProductSession` with `expires_at` (`+7d` for register/login, `+1d` for guest).
2. Calls `_ensure_linked_user_and_set_refresh(db, response, acct)`:
   - Ensures a linked `User` record and an active `Business` + `BusinessMember` (`OWNER`) exist so tenant-scoped endpoints resolve cleanly.
   - Issues the `bz_refresh` `HttpOnly` cookie (`SameSite=Lax`, `path=/`) containing a signed refresh JWT (`typ="refresh"`, `sub=str(user.id)`, `tv=user.token_version`).
3. Signs the access JWT (`typ="access"`, `sub=str(acct.id)`, `tv=acct.token_version`, `aud=product_code`, `sid=str(sess.id)`, `role=acct.role`).

---

## 2. Token Validation (`backend/app/api/deps.py` & `backend/app/core/security.py`)

### JWT Decoding (`decode_token`)
- Verifies signature (`HS256` with `SECRET_KEY`), expiration (`exp`), and token type (`typ == "access"` or `"refresh"`).
- Uses `options={"verify_aud": False}` so product-scoped tokens carrying `"aud": "<product_code>"` are decoded rather than rejected with `InvalidAudienceError`, while `get_auth` enforces session and account validity.

### Principal & Session Resolution (`get_auth`)
1. Extracts `Bearer <token>` from `Authorization` header (or `bz_access` cookie).
2. Looks up `User` by `claims["sub"]`.
3. If `sub` is a `ProductIdentityAccount.id`:
   - Verifies `acct.is_active` and `claims.get("tv") == acct.token_version`.
   - If `sid` is present in claims, verifies `ProductSession` exists, `revoked_at is None`, and `expires_at > now()`.
   - Resolves or provisions the linked `User` and active `Business` + `BusinessMember`.
4. Returns `AuthState(user=user, claims=claims)` where `auth.user.id` is logged on every request (`user_id`).

---

## 3. Refresh & Logout (`POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`)

- **Refresh**: Reads `bz_refresh` HttpOnly cookie, validates `typ == "refresh"`, checks `user.is_active`, `user.deleted_at is None`, and `claims["tv"] == user.token_version`. Issues a fresh `access_token` (`token_type: "bearer"`).
- **Logout**: Increments `user.token_version` and (for product tokens) increments `ProductIdentityAccount.token_version`, sets `ProductSession.revoked_at = now()`, and clears `bz_refresh` cookies. Both the access token and refresh cookie are immediately invalidated (`401`).

---

## 4. Multi-Tenant Workspace Isolation (`get_tenant`)

- Resolves the active `Business` via `X-Business-Id` header (or the user's primary active `BusinessMember`).
- If `X-Business-Id` references a workspace where the authenticated user has no active `BusinessMember` record, returns `403 Forbidden` (never `401` and never cross-tenant data).

---

## 5. Frontend Token & Session Lifecycle (`frontend/src/lib/api.ts`, `AuthContext.tsx`, `FlowPilotLayout.tsx`)

1. **Token Resolution (`resolveActiveToken`)**: Checks in-memory `accessToken`, then route-scoped `localStorage` product token (`flowpilot_product_token` on `/flowpilot*`, `analytics_product_token` on `/analytics-suite*`, `voice_product_token` on `/voice*`, etc.).
2. **Pre-Auth Guard**: `FlowPilotLayout` checks `hasProductToken` alongside `AuthContext.loading` so protected dashboard queries do not redirect prematurely while `AuthProvider` completes initialization.
3. **401 Refresh & Loop Prevention**: On `401`, `api.request` runs a single deduplicated `refresh()` call (`POST /api/v1/auth/refresh` with `credentials: "include"`). If refresh fails, it clears tokens, emits `aqivo:signed-out`, and redirects to the product auth route without infinite retries.
