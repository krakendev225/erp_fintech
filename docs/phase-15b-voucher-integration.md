# Phase 15B — Step 3: Vouchers PostgreSQL Integration

## Overview

Phase 15B Step 3 completes the migration of Payment Voucher (PV), Receipt Voucher (RV), and Journal Voucher (JV) persistence and retrieval from `localStorage` (`pehnawa_vouchers_data` & `pehnawa_ledger_data`) to the PostgreSQL REST API backed by `PostingEngine` and `VoucherSequence`.

---

## Architectural & Technical Deliverables

### 1. REST Endpoint Behavior (`server/routes/voucherRoutes.js`)
- **GET `/api/vouchers`:**
  - **Deterministic Ordering:** Returns vouchers sorted by `voucherDate ASC, voucherNumber ASC, id ASC`, and lines sorted by `lineOrder ASC`.
  - **Clean DTO Selection:** Exposes only required account fields (`id`, `code`, `name`, `level`, `accountType`, `normalBalance`, `reportRole`) without dumping raw internal schema objects.
- **POST `/api/vouchers`:**
  - Delegates voucher processing directly to `PostingEngine.postVoucher(req.body)`.
  - Backend `PostingEngine` and `VoucherSequence` remain the sole authoritative allocators of sequence numbers (`PV-000001`, `RV-000001`, `JV-000001`).

### 2. Frontend UI Voucher Cutover
- **[PaymentVoucherPage.jsx](file:///d:/erp_fintech/src/pages/PaymentVoucher/PaymentVoucherPage.jsx):**
  - Sends user input lines (DEBIT detail expense lines, CREDIT Cash/Bank total line) with PostgreSQL primary key UUIDs (`accObj.pgId`).
  - Upon successful POST, displays alert with authoritative returned sequence number (`res.data.voucher.voucherNumber`) and updates preview display.
- **[ReceiptVoucherPage.jsx](file:///d:/erp_fintech/src/pages/ReceiptVoucher/ReceiptVoucherPage.jsx):**
  - Sends user input lines (DEBIT Cash/Bank total line, CREDIT detail income lines) with PostgreSQL primary key UUIDs (`accObj.pgId`).
  - Upon successful POST, displays alert with authoritative returned sequence number.
- **[JournalVoucherPage.jsx](file:///d:/erp_fintech/src/pages/JournalVoucher/JournalVoucherPage.jsx):**
  - Sends user input lines (DEBIT/CREDIT detail lines) with PostgreSQL primary key UUIDs (`accObj.pgId`).
  - Upon successful POST, displays alert with authoritative returned sequence number.

### 3. Compatibility Adapter Layer (`src/storage/voucherStorage.js`)
- **Compatibility Flow:** `PostgreSQL -> memory compatibility cache -> unmigrated modules`.
- **`syncVouchersFromPostgres(pgVouchers)`:** Transforms PostgreSQL `Voucher` entities into legacy UI voucher objects and derived general ledger postings (`memoryVoucherCache` & `memoryLedgerCache`).
- **Single Source of Truth:** `loadVouchers()` and `loadLedger()` read from the in-memory cache once synchronized, preventing legacy `localStorage` data from overriding PostgreSQL.
- **Disabled localStorage Writes:** `saveVouchers()` and `saveLedger()` operate purely on the in-memory cache, keeping `pehnawa_vouchers_data` and `pehnawa_ledger_data` writes disabled.

---

## Verification & Test Results

### 1. API Client & Voucher Integration Tests (`tests/apiClient.test.js`)
- **Status:** 13 / 13 tests passed
- Verifies PV, RV, and JV creation via `vouchersApi.createVoucher`, authoritative sequence assignment, backend double-entry balance validation rejection (`SUM(debit) != SUM(credit)`), deterministic ordering, and compatibility cache synchronization for unmigrated reports.

### 2. Phase 15A Acceptance Test Suite (`tests/acceptance.test.js`)
- **Status:** 11 / 11 tests passed
- Confirms zero regressions across backend accounting rules, posting engine transactions, inventory operations, and report reconciliation.

### 3. Vite Production Build (`npm run build`)
- **Status:** Built in 7.57s (0 errors).

---

## Remaining `localStorage` Dependencies

Modules remaining on `localStorage` until subsequent Phase 15B steps:
- **Step 4:** Stock Master (`pehnawa_stock_data`)
- **Step 5:** Purchase & Sales Invoices (`pehnawa_purchase_invoices_data`, `pehnawa_sales_invoices_data`)
- **Step 6:** Returns (`pehnawa_purchase_returns_data`, `pehnawa_sales_returns_data`)
- **Step 7:** Reporting Cutover (`GeneralLedgerPage`, `TrialBalancePage`, `BalanceSheetPage`, `ProfitLossPage`, `DashboardPage`)

---

## Next Steps

Phase 15B Step 3 is **COMPLETE**.
Awaiting explicit user review and approval before proceeding to **Phase 15B Step 4 — Stock Master PostgreSQL Integration**.
