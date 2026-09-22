# Phase 16A Step 4 Documentation: Centralized Error Handling & System Audit Log

## Executive Summary
Phase 16A Step 4 establishes a robust, centralized error handling infrastructure and audit logging mechanism for the Pehnawa ERP backend REST API. All exceptions, validation failures, entity conflicts, and unexpected server errors are funneled through a global Express error handler middleware (`errorHandler.js`). Furthermore, administrative actions and financial/inventory mutations are recorded asynchronously in a PostgreSQL-backed audit table (`AuditLog`), ensuring full traceability without impacting transaction throughput.

---

## 1. Global Error Handling Architecture

### `asyncHandler` Higher-Order Route Wrapper
To eliminate repetitive `try...catch` boilerplate in route handlers, all REST endpoint handlers are wrapped with `asyncHandler`:
```javascript
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
```

### Centralized Express Error Middleware (`server/middleware/errorHandler.js`)
All thrown errors land in the global `errorHandler` middleware. Key features include:
1. **Status Mapping**:
   - `400 Bad Request`: Validation errors, domain invariant violations (`Insufficient Stock`, `Unbalanced Voucher`, etc.).
   - `401 Unauthorized`: Unauthenticated access, invalid or expired JWT/session.
   - `403 Forbidden`: Insufficient role permissions.
   - `404 Not Found`: Non-existent routes, accounts, users, stock items, or vouchers.
   - `409 Conflict`: Unique constraint violations (e.g. Prisma `P2002`).
   - `500 Internal Server Error`: Unhandled exceptions.
2. **Production Stack Trace Protection**:
   - In `NODE_ENV === 'production'`, internal 500 error stack traces and internal DB messages are masked:
     `{ success: false, error: 'Internal server error' }`
   - Detailed stack traces are always logged to server logs for debugging.
3. **Standard Payload Structure**:
   ```json
   {
     "success": false,
     "error": "Human readable error message",
     "details": [] // Optional validation details
   }
   ```

---

## 2. System Audit Logging (`AuditLog`)

### PostgreSQL Audit Schema
```prisma
model AuditLog {
  id        String   @id @default(uuid())
  userId    String?  @map("user_id")
  username  String?
  action    String
  entity    String
  entityId  String?  @map("entity_id")
  details   Json?
  ipAddress String?  @map("ip_address")
  userAgent String?  @map("user_agent")
  createdAt DateTime @default(now()) @map("created_at")

  user User? @relation(fields: [userId], references: [id], onDelete: SetNull)

  @@index([userId])
  @@index([action])
  @@index([entity])
  @@index([createdAt])
  @@map("audit_logs")
}
```

### Audited Actions & Mutations
- **Authentication**: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`
- **User Management**: `USER_CREATE`, `USER_ROLE_UPDATE`, `USER_DEACTIVATE`, `PASSWORD_CHANGE`, `PASSWORD_RESET`
- **Chart of Accounts**: `ACCOUNT_CREATE`, `ACCOUNT_NAME_UPDATE`, `ACCOUNT_DEACTIVATE`
- **Vouchers & Posting**: `VOUCHER_POST`
- **Stock Master**: `STOCK_ITEM_CREATE`, `STOCK_ITEM_UPDATE`, `STOCK_ITEM_DELETE`
- **Invoices**: `PURCHASE_INVOICE_POST`, `SALES_INVOICE_POST`
- **Returns**: `PURCHASE_RETURN_POST`, `SALES_RETURN_POST`

---

## 3. Verification & Test Results

| Test Suite | Total Tests | Passed | Result |
| :--- | :--- | :--- | :--- |
| `tests/errorHandling.test.js` | 10 | 10 | ✅ Pass |
| `tests/validation.test.js` | 10 | 10 | ✅ Pass |
| `tests/authorization.test.js` | 21 | 21 | ✅ Pass |
| `tests/auth.test.js` | 9 | 9 | ✅ Pass |
| `tests/apiClient.test.js` | 37 | 37 | ✅ Pass |
| `tests/acceptance.test.js` | 11 | 11 | ✅ Pass |
| **Production Build** | `npm run build` | 0 errors | ✅ Pass |
