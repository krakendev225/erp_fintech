# Phase 16A Step 3 — Centralized Backend Request Validation

## 1. Executive Summary
Phase 16A Step 3 establishes server-authoritative request validation across all REST API endpoints in Pehnawa ERP. The validation middleware (`validateRequest`) intercepts incoming requests between authentication/authorization and domain service execution, evaluating request bodies, URL parameters, query strings, UUID formats, ISO 8601 dates, monetary rates/amounts, item quantities, and enum types. Invalid requests are halted immediately with standardized `HTTP 400 Bad Request` responses.

---

## 2. Validation Architecture

```
┌─────────────────────────┐
│     Incoming Request    │
└────────────┬────────────┘
             │
┌────────────▼────────────┐
│  requireAuth Middleware │
└────────────┬────────────┘
             │
┌────────────▼────────────┐
│  requireRole Middleware │
└────────────┬────────────┘
             │
┌────────────▼────────────┐
│ validateRequest Schema  │  Validation Failure ──► HTTP 400 Bad Request
│  (Body / Params / Query)│                         { success: false, error, details }
└────────────┬────────────┘
             │ Valid Input
┌────────────▼────────────┐
│ Execute Domain Service  │
│  (Invoice / Voucher...) │
└─────────────────────────┘
```

---

## 3. Standardized Error Payload

Validation failures return HTTP 400 with a structured payload:

```json
{
  "success": false,
  "error": "Validation error: Invoice date is required and must be formatted as YYYY-MM-DD.",
  "details": [
    {
      "field": "invoiceDate",
      "message": "Invoice date is required and must be formatted as YYYY-MM-DD."
    }
  ]
}
```

---

## 4. Key Validation Invariants

1. **UUID Parameter Validation:** Route parameters (`:id`, `:accountId`) and reference IDs (`supplierAccountId`, `customerAccountId`, `stockItemId`, `originalInvoiceId`) must be valid UUID v4 strings.
2. **ISO 8601 Date Validation:** Dates (`invoiceDate`, `returnDate`, `voucherDate`, `startDate`, `endDate`) must be formatted as `YYYY-MM-DD` and represent real calendar dates.
3. **Monetary Amounts & Rates:** Rates and line item amounts must be positive numbers (`> 0`). Line debits/credits must be non-negative (`>= 0`). Vouchers enforce double-entry total debit == total credit.
4. **Item Quantities:** Line item quantities for invoices and returns must be positive numbers (`> 0`).
5. **Strict Enum Values:** Fields with enum constraints (`role`, `accountType`, `level`, `normalBalance`, `voucherType`) must strictly match allowed enum variants.
6. **Field Whitelisting:** Extra prohibited fields on account updates (e.g. attempting to change `code` or `accountType` on `PATCH /api/accounts/:id`) are rejected.
7. **Business Service Preservation:** Complex domain rules (e.g., inside-transaction stock availability checks, cumulative return limits, account-role rules) remain untouched inside domain services.

---

## 5. Verification Results

| Test Suite | Command | Result |
|---|---|---|
| **Request Validation Suite** | `npx vitest run tests/validation.test.js` | **10 / 10 Pass** |
| **Authorization Matrix Suite** | `npx vitest run tests/authorization.test.js` | **21 / 21 Pass** |
| **Authentication & Session Suite** | `npx vitest run tests/auth.test.js` | **9 / 9 Pass** |
| **API Client Unit Test Suite** | `npx vitest run tests/apiClient.test.js` | **37 / 37 Pass** |
| **Phase 15A Acceptance Suite** | `npm run test:acceptance` | **11 / 11 Pass** |
| **Production Build** | `npm run build` | **0 Errors** |
