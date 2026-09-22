# Phase 16A Step 2 — Authorization & User Rights Enforcement

## 1. Executive Summary
Phase 16A Step 2 establishes server-authoritative role-based access control (RBAC) across all Pehnawa ERP backend REST API endpoints, introduces user management capabilities for administrators, provides self-service and admin password management, enforces immediate session revocation on role/deactivation changes, and updates the frontend UI with a centralized capability map.

---

## 2. Role Authorization Matrix

The system enforces 4 strict roles: `ADMIN`, `ACCOUNTANT`, `INVENTORY_MANAGER`, and `VIEWER`.

| Capability / Endpoint | Method | Allowed Roles | Description |
|---|---|---|---|
| **Public Auth** | | | |
| `/api/auth/login`, `/api/auth/refresh` | `POST` | Public | Unauthenticated credentials auth & token renewal |
| **Profile & Self-Service** | | | |
| `/api/auth/logout`, `/api/auth/me` | `POST`, `GET` | All Authenticated | Session logout & profile retrieval |
| `/api/auth/password` | `PATCH` | All Authenticated | Change own password (revokes other active sessions) |
| **User Management (Admin Only)** | | | |
| `/api/users` | `GET`, `POST` | `ADMIN` | List users / Create user (strict validation, bcrypt hash) |
| `/api/users/:id/role` | `PATCH` | `ADMIN` | Update user role (transactional last-admin check & session revocation) |
| `/api/users/:id/deactivate` | `PATCH` | `ADMIN` | Deactivate account (transactional last-admin check & session revocation) |
| `/api/users/:id/password` | `PATCH` | `ADMIN` | Admin password reset (revokes target user sessions) |
| **Chart of Accounts (COA)** | | | |
| `/api/accounts` | `GET` | All Authenticated | View Chart of Accounts |
| `/api/accounts`, `/api/accounts/:id` | `POST`, `PATCH` | `ADMIN`, `ACCOUNTANT` | Create account / Update account name |
| `/api/accounts/:id/deactivate` | `PATCH` | `ADMIN` | Deactivate account (Admin restricted) |
| **Vouchers (PV, RV, JV)** | | | |
| `/api/vouchers` | `GET` | `ADMIN`, `ACCOUNTANT`, `VIEWER` | View accounting vouchers |
| `/api/vouchers` | `POST` | `ADMIN`, `ACCOUNTANT` | Post accounting voucher |
| **Stock & Inventory** | | | |
| `/api/stock/items`, `/movements`, `/:id/quantity` | `GET` | All Authenticated | View stock master, movement logs, quantity |
| `/api/stock/items`, `/:id` | `POST`, `PUT`, `DELETE` | `ADMIN`, `INVENTORY_MANAGER` | Maintain Stock Master |
| **Invoices** | | | |
| `/api/invoices/purchase`, `/sales` | `GET` | All Authenticated | View purchase & sales invoices |
| `/api/invoices/purchase`, `/sales` | `POST` | `ADMIN`, `ACCOUNTANT`, `INVENTORY_MANAGER` | Post purchase & sales invoices |
| **Returns** | | | |
| `/api/returns/purchase`, `/sales` | `GET` | All Authenticated | View purchase & sales returns |
| `/api/returns/purchase`, `/sales` | `POST` | `ADMIN`, `ACCOUNTANT`, `INVENTORY_MANAGER` | Post purchase & sales returns |
| **Ledger & Reports** | | | |
| `/api/ledger`, `/api/ledger/:accountId` | `GET` | `ADMIN`, `ACCOUNTANT`, `VIEWER` | View General Ledger & account history |

---

## 3. Key Security & Architectural Invariants

1. **Database-Backed `req.user.role`:** `requireAuth` queries PostgreSQL on every request and attaches `req.user.role` directly from the database record, preventing reliance on stale JWT claims.
2. **Immediate Session Revocation:**
   - User account deactivation (`PATCH /api/users/:id/deactivate`) revokes all active sessions (`revokedAt = NOW()`).
   - User role change (`PATCH /api/users/:id/role`) revokes active sessions to invalidate outdated JWT claims.
   - Password change (`PATCH /api/auth/password`) revokes all *other* active sessions.
   - Admin password reset (`PATCH /api/users/:id/password`) revokes all active sessions for the target user.
3. **Transactional Last-Admin Protection:** Role demotion and account deactivation execute inside `prisma.$transaction` with row-level active admin checks to guarantee at least 1 active `ADMIN` remains. Self-deactivation and self-demotion are blocked.
4. **No Direct Stock Movement Editing:** Stock movements are strictly created as side-effects of posted invoices and returns by `InventoryService`.
5. **No Logic Alterations:** Zero accounting rules, posting engine transactions, inventory calculations, or database schemas were altered.

---

## 4. Verification

| Test Suite | Command | Result |
|---|---|---|
| **Authorization Suite** | `npx vitest run tests/authorization.test.js` | **21/21 Pass** |
| **Authentication Suite** | `npx vitest run tests/auth.test.js` | **9/9 Pass** |
| **API Client Suite** | `npx vitest run tests/apiClient.test.js` | **37/37 Pass** |
| **Phase 15A Acceptance Suite** | `npm run test:acceptance` | **11/11 Pass** |
| **Production Build** | `npm run build` | **0 Errors** |
