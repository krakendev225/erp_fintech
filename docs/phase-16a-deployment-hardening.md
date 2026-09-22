# Phase 16A Step 6 Documentation: Deployment Hardening

## Executive Summary
Phase 16A Step 6 establishes comprehensive deployment hardening and security configuration for Pehnawa ERP on PostgreSQL. It introduces a multi-stage production Docker container topology (`Dockerfile`, `docker-compose.yml`), proxy-aware IP rate limiting with login-failure resets, strict production environment secret validation (`envValidator.js`), configurable cookie security (`COOKIE_SAME_SITE`), HTTP security headers (`securityHeaders.js`), and production Vite static asset serving with SPA routing fallback.

---

## 1. Production Migration & Deployment Architecture

### Deployment Pipeline Sequence
Primary production deployment follows an explicit sequential pipeline:
```
Backup -> npx prisma migrate deploy -> App Restart -> Health/Readiness Check -> Smoke Test
```
- **Prisma Migration**: Run as a separate CI/CD / Dokploy deployment job prior to container startup.
- **Optional Fallback**: `docker-entrypoint.sh` traps errors (`set -e`) and halts container execution immediately if migration fails.
- **Baseline Integrity**: The existing migration history (`0_init_baseline` and `20260922061608_add_production_indexes`) remains completely untouched without `db push` or migration resets.

---

## 2. Security & Rate Limiting Controls

### Strict Production Environment Validation (`server/config/envValidator.js`)
At server startup, `validateEnv()` validates configuration:
- `TRUST_PROXY_HOPS`: Validates as a non-negative integer (e.g. `1` for Dokploy/Traefik/NGINX).
- `COOKIE_SAME_SITE`: Enforces valid values (`lax`, `strict`, `none`).
- In `production`:
  - `JWT_SECRET`: Minimum 32 characters; rejects default/example placeholders (`pehnawa-erp-jwt-secret-key-2026`, etc.).
  - `CORS_ORIGIN`: Requires explicit absolute `https://` origin.
  - `ADMIN_INITIAL_PASSWORD`: Rejects default example passwords.

### Proxy-Aware Rate Limiter (`server/middleware/rateLimiter.js`)
- `authRateLimiter`: Tracks failed login attempts per client IP (5 failed attempts per 15 min window, `HTTP 429`). Clears/resets counter upon successful authentication.
- `apiRateLimiter`: General API rate limiter (100 requests per 1 min window per IP).
- **Single-Instance Limitation**: Store is process-local memory. Multi-instance clusters require a shared store (e.g. Redis).

### HTTP Security Headers & Cookie Attributes
- **Headers**: `Strict-Transport-Security` (HSTS in production), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy` dynamically incorporating `CORS_ORIGIN`.
- **Cookies**: `HttpOnly: true`, `SameSite: COOKIE_SAME_SITE`, `Secure: true` in production.

---

## 3. Container Topology & Production Assets

### Multi-Stage Dockerfile
- `builder`: Compiles Prisma Client and Vite frontend bundle (`dist/`).
- `runner`: Minimal Node 20 Alpine runtime running as non-root `USER node` on port 5000. Includes Docker `HEALTHCHECK` probing `/api/health`.

### Static Asset Serving & Routing Order
In `production`:
1. `/api/*` endpoints processed by Express routes.
2. `/api/*` 404 fallback handler returns JSON error payload for unknown API endpoints.
3. Express static middleware serves compiled `dist/` bundle.
4. Non-API GET routes (`!req.path.startsWith('/api')`) fall back to `dist/index.html` for client-side React SPA routing.

---

## 4. Verification Acceptance Matrix

| Test Suite / Step | Command | Total Tests | Result |
| :--- | :--- | :--- | :--- |
| **Deployment Hardening Suite** | `npx vitest run tests/deploymentHardening.test.js` | 9 | ✅ Pass |
| **DB Readiness Suite** | `npx vitest run tests/dbReadiness.test.js` | 6 | ✅ Pass |
| **Error Handling & Audit Suite** | `npx vitest run tests/errorHandling.test.js` | 10 | ✅ Pass |
| **Request Validation Suite** | `npx vitest run tests/validation.test.js` | 10 | ✅ Pass |
| **Authorization Matrix Suite** | `npx vitest run tests/authorization.test.js` | 21 | ✅ Pass |
| **Authentication & Session Suite** | `npx vitest run tests/auth.test.js` | 9 | ✅ Pass |
| **API Client Unit Test Suite** | `npx vitest run tests/apiClient.test.js` | 37 | ✅ Pass |
| **Phase 15A Acceptance Suite** | `npm run test:acceptance` | 11 | ✅ Pass |
| **Production Build** | `npm run build` | Vite build | ✅ 0 Errors |
| **Docker Topology & Files** | `Dockerfile`, `docker-compose.yml`, `.dockerignore` | Files created | ✅ Pass |

---

## 5. Invariant & Data Integrity Confirmation
- **Accounting Rules**: Zero changes to double-entry balancing, voucher generation, or trial balance calculations.
- **PostingEngine**: Post voucher logic and sequence generators remain untouched.
- **Invoice & Return Modules**: Snapshot preservation, stock OUT/IN movements, and party matching remain untouched.
- **Inventory Authority**: Stock balance calculation authority remains strictly in PostgreSQL.
- **RBAC Rules**: Admin/Accountant/Inventory Manager/Viewer permissions remain unchanged.
- **Step 5 Migration History**: Baseline and index migrations preserved 100%.
