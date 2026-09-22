# Phase 15B Step 5 — Purchase & Sales Invoices PostgreSQL Integration

## Overview
Phase 15B Step 5 completes the migration of Purchase Invoices (PST) and Sales Invoices (SST) from legacy `localStorage` persistence (`pehnawa_purchase_invoices_data`, `pehnawa_sales_invoices_data`) to the PostgreSQL REST API (`/api/invoices` & `InvoiceService`).

---

## Architectural Boundaries & Invariants

1. **Server-Side Sole Authority:**
   `InvoiceService` executing within `prisma.$transaction` is the single orchestration authority for invoice creation. It receives raw business input (date, due date, party account IDs, item lines) and independently calculates line amounts (`quantity * rate`), allocates backend sequence numbers (`PST-000001`, `SST-000001`), posts accounting vouchers (`PostingEngine`), and records stock movements (`InventoryService`).

2. **Server-Side Party & Account Validation:**
   The backend validates server-side that:
   - `purchaseAccountId`: exists, active (`isActive === true`), `TRANSACTIONAL` level, and `EXPENSE` type or `PURCHASE` role.
   - `supplierAccountId`: exists, active (`isActive === true`), `TRANSACTIONAL` level, and `LIABILITY` type.
   - `salesAccountId`: exists, active (`isActive === true`), `TRANSACTIONAL` level, and `INCOME` type or `REVENUE` role.
   - `customerAccountId`: exists, active (`isActive === true`), `TRANSACTIONAL` level, and `ASSET` type.

3. **Server-Side Stock Availability Validation (SST):**
   `postSalesInvoice` checks requested item quantities against calculated PostgreSQL stock balances inside the transaction. If requested quantity exceeds available stock, the transaction is rejected with HTTP 400.

4. **Immutable Historical Item Snapshots:**
   Line items store `itemCodeSnapshot`, `itemNameSnapshot`, and `unitSnapshot` in `purchase_invoice_lines` and `sales_invoice_lines` at posting time. Later Stock Master edits do not alter historical invoice lines.

5. **Atomic Transaction & Rollback Protection:**
   Creation of `Invoice + Lines + Voucher + VoucherLines + StockMovement` is fully atomic. Validation failures or stock shortages leave 0 partial records in the database.

6. **Single Source of Truth & Compatibility Layer:**
   PostgreSQL is the sole source of truth. The compatibility adapter pattern (`PostgreSQL -> syncInvoicesFromPostgres() -> memory cache -> unmigrated modules`) supplies invoice data to secondary modules. `savePurchaseInvoices()` and `saveSalesInvoices()` are `localStorage` write no-ops.

7. **Immutable Posted Documents:**
   Posted invoices are immutable accounting records to ensure referential integrity for the upcoming Step 6 Return module (`PurchaseReturnLine -> PurchaseInvoiceLine`, `SalesReturnLine -> SalesInvoiceLine`).

---

## Automated Verification Suite

- **Unit & Integration Tests:** 24/24 passing (`tests/apiClient.test.js`)
- **Phase 15A Acceptance Suite:** 11/11 passing (`tests/acceptance.test.js`)
- **Production Application Build:** Clean (0 errors)
