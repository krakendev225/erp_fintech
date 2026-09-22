# Phase 15B — Step 1: Frontend API Client Layer Architecture

**Documentation for Phase 15B Step 1 Deliverable**

---

## Executive Summary

Phase 15B Step 1 establishes a clean, modular, central HTTP API client abstraction in the React frontend (`src/api/`). This layer enables the React application to communicate with the Express REST API and PostgreSQL database without modifying any existing UI pages, business logic, or `localStorage` persistence mechanisms.

During this step:
- **`localStorage` remains 100% operational as the active frontend persistence layer.**
- **No UI pages or components have been migrated yet.**
- **The browser connects strictly to the REST API via HTTP/JSON; no PostgreSQL credentials or direct database connections are exposed.**

---

## Targeted Communication Flow

```mermaid
flowchart TD
    subgraph Browser ["React Application (Client)"]
        ReactUI["React ERP UI (Untouched)"]
        LocalStorage[("localStorage (Active)")]
        ApiClient["src/api Client Layer (New)"]
    end

    subgraph Backend ["Express REST API (Port 5000)"]
        Routes["Express API Routes (/api/*)"]
        Services["Domain & Posting Engines"]
        Prisma["Prisma ORM"]
        PG[("PostgreSQL DB (erp_fintech)")]
    end

    ReactUI <--> LocalStorage
    ApiClient <--> Routes
    Routes --> Services
    Services --> Prisma
    Prisma --> PG
```

---

## Environment Configuration

Central configuration is defined in **[src/api/config.js](file:///d:/erp_fintech/src/api/config.js)**:
```javascript
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
```

Documented in **[.env.example](file:///d:/erp_fintech/.env.example)**:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/erp_fintech?schema=public"
PORT=5000
NODE_ENV=development
VITE_API_BASE_URL=http://localhost:5000/api
```

---

## Central HTTP Client Abstraction (`src/api/client.js`)

The `apiClient` utility wraps standard browser `fetch` with essential HTTP capabilities:
1. **Base URL Resolution:** Automatically prepends `API_BASE_URL` to relative endpoint paths.
2. **JSON Serialization:** Automatically stringifies Javascript objects passed as request bodies and sets `Content-Type: application/json`.
3. **JSON Response Parsing:** Automatically parses JSON responses and extracts `data` payloads.
4. **Timeout & Abort Handling:** Configured with a default 15-second timeout using `AbortController`.
5. **Backend Error Preservation:** Custom `ApiError` class extracts explicit validation messages returned by Express services (e.g. inactive accounts, duplicate codes, unbalanced vouchers, over-return quantity errors) rather than swallowing errors with generic text.

```javascript
export class ApiError extends Error {
  constructor(message, status = 500, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}
```

---

## Discovered Backend Endpoint Mapping

The domain API modules in `src/api/` strictly wrap the backend REST endpoints discovered during inspection:

| Domain Module | File | Method & Path | Description |
|---|---|---|---|
| **Health** | [src/api/health.js](file:///d:/erp_fintech/src/api/health.js) | `GET /api/health` | Service health status check |
| **Accounts** | [src/api/accounts.js](file:///d:/erp_fintech/src/api/accounts.js) | `GET /api/accounts` | List all accounts |
| | | `POST /api/accounts` | Create account with hierarchy validation |
| | | `PATCH /api/accounts/:id/deactivate` | Soft-delete account (`isActive = false`) |
| **Vouchers** | [src/api/vouchers.js](file:///d:/erp_fintech/src/api/vouchers.js) | `GET /api/vouchers` | List accounting vouchers & lines |
| | | `POST /api/vouchers` | Post balanced voucher via `PostingEngine` |
| **Ledger** | [src/api/ledger.js](file:///d:/erp_fintech/src/api/ledger.js) | `GET /api/ledger/:accountId` | Get derived General Ledger & running balance |
| **Stock** | [src/api/stock.js](file:///d:/erp_fintech/src/api/stock.js) | `GET /api/stock/items` | List stock master items |
| | | `GET /api/stock/items/:id/quantity` | Get calculated current stock quantity |
| **Invoices** | [src/api/invoices.js](file:///d:/erp_fintech/src/api/invoices.js) | `GET /api/invoices/purchase` | List purchase invoices |
| | | `POST /api/invoices/purchase` | Post purchase invoice (Accounting + Stock) |
| | | `GET /api/invoices/sales` | List sales invoices |
| | | `POST /api/invoices/sales` | Post sales invoice (Accounting + Stock) |
| **Returns** | [src/api/returns.js](file:///d:/erp_fintech/src/api/returns.js) | `GET /api/returns/purchase` | List purchase returns |
| | | `POST /api/returns/purchase` | Post purchase return |
| | | `GET /api/returns/sales` | List sales returns |
| | | `POST /api/returns/sales` | Post sales return |

---

## Test Verification Summary

1. **API Client Unit Tests (`tests/apiClient.test.js`):**
   - 6/6 tests passed (Base URL config, GET health check, GET accounts, POST JSON serialization, backend validation error extraction, network failure handling).
2. **Phase 15A Acceptance Test Suite (`tests/acceptance.test.js`):**
   - 11/11 tests passed (Phase 15A backend accounting rules frozen & intact).
3. **Production Build (`npm run build`):**
   - Vite production build succeeded in 8.40s with 0 errors.

---

## Completion Status & Readiness for Step 2

Phase 15B Step 1 is complete. No frontend pages have been modified to switch data source. The application is ready for Phase 15B Step 2 — Chart of Accounts PostgreSQL integration upon explicit user approval.
