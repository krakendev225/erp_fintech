# Phase 15B Step 6 — Purchase & Sales Returns PostgreSQL Integration

## Overview
Phase 15B Step 6 completes the migration of Purchase Return (PRT) and Sales Return (SRT) workflows from transient `localStorage` persistence (`pehnawa_purchase_returns_data`, `pehnawa_sales_returns_data`) to PostgreSQL REST API (`/api/returns` and `ReturnService`).

---

## Architectural Principles & Enforced Safeguards

1. **Single Orchestration Authority (`ReturnService`)**
   - All PRT and SRT creations are orchestrated exclusively by `ReturnService` inside a single `prisma.$transaction`.
   - Operations execute atomically across Return Headers, Return Lines, Double-Entry Vouchers (`PostingEngine`), Voucher Lines, and Stock Movements (`InventoryService`).
   - Any failure (e.g. party mismatch, over-return, stock shortage) triggers a complete database rollback, leaving 0 partial records.

2. **Party Account Matching Verification**
   - Server-side validation verifies that `supplierAccountId` (for PRT) or `customerAccountId` (for SRT) matches the original invoice party account recorded in PostgreSQL.
   - Attempts to return items against a mismatched party account are rejected with HTTP 400.

3. **Server-Derived Rates & Snapshots**
   - Return rates are inherited directly from `PurchaseInvoiceLine.rate` / `SalesInvoiceLine.rate` inside `tx`. Client-supplied rates are ignored.
   - Item identity and snapshots (`itemCodeSnapshot`, `itemNameSnapshot`, `unitSnapshot`) are inherited directly from the original invoice line.

4. **Transaction-Safe Cumulative Over-Return Safeguard**
   - Cumulative return quantity is calculated within the transaction across all existing returns for the original invoice:
     `alreadyReturned + newReturnQty <= originalInvoiceLine.quantity`
   - Attempts to return more than the remaining quantity are rejected with HTTP 400.

5. **Physical Stock Availability Check for Purchase Return (Stock OUT)**
   - Server verifies that current physical stock in PostgreSQL (`currentStock >= returnQty`) is available inside `tx` before recording Stock OUT movements.
   - Shortages trigger an `Insufficient Physical Stock` error with HTTP 400.

6. **Accounting Postings**
   - **Purchase Return (PRT):** Debit Supplier Account (Liability), Credit Purchase Returns Account (Expense/Contra-Purchase), Stock OUT movement (`quantityOut > 0`).
   - **Sales Return (SRT):** Debit Sales Returns Account (Income/Contra-Revenue), Credit Customer Account (Asset), Stock IN movement (`quantityIn > 0`).

7. **Single Source of Truth & Compatibility Layer**
   - PostgreSQL is the sole source of truth.
   - `savePurchaseReturns()` and `saveSalesReturns()` are no-ops that preserve data integrity without writing to `localStorage`.
   - Memory compatibility adapters (`syncPurchaseReturnsFromPostgres`, `syncSalesReturnsFromPostgres`) supply structured state to unmigrated reporting modules.

---

## Verified Test Coverage
- **32/32 API Client Unit & Integration Tests Pass** (`tests/apiClient.test.js`)
  - Tests 25-32 specifically validate PRT/SRT posting, double-entry vouchers, sequence allocation, rate/snapshot inheritance, party mismatch rejection, cumulative over-return safeguard, PRT stock OUT physical availability validation, atomic transaction rollback, and compatibility adapter syncing.
- **11/11 Phase 15A Acceptance Tests Pass** (`tests/acceptance.test.js`).
- **Production Build:** Vite build cleanly completes with 0 errors.
