# Phase 15B — Step 4: Stock Master PostgreSQL Integration

## Overview

Phase 15B Step 4 completes the migration of Stock Master item persistence and retrieval from `localStorage` (`pehnawa_stock_data`) to the PostgreSQL REST API backed by `InventoryService`.

---

## Architectural & Technical Deliverables

### 1. REST Endpoint Behavior (`server/routes/stockRoutes.js` & `server/services/InventoryService.js`)
- **`GET /api/stock/items`:**
  - Returns all stock items from PostgreSQL sorted by `itemCode ASC`.
- **`POST /api/stock/items`:**
  - Creates a new `StockItem` in PostgreSQL via `InventoryService.createStockItem`.
  - Computes backend-authoritative sequential `itemCode` (e.g. `101006`) derived from the historical max integer. Historical codes are never reused.
- **`PUT /api/stock/items/:id`:**
  - Updates existing `StockItem` via `InventoryService.updateStockItem` using an explicit allowlist of mutable fields (`itemName`, `unit`, `purchaseRate`, `saleRate`, `reorderLevel`, `barcode`, `isActive`).
  - **Opening Stock Immutability:** If an item has 0 movements, `openingQuantity` and `openingRate` may be edited. If 1+ movements exist, alterations to `openingQuantity` or `openingRate` are strictly rejected server-side with an HTTP 400 error.
- **`DELETE /api/stock/items/:id`:**
  - Enforces referential integrity check against `StockMovement`.
  - If 0 movements exist, physical deletion is performed.
  - If 1+ movements exist, physical deletion is rejected and the item is soft-deactivated (`isActive = false`).
- **`GET /api/stock/items/:id/quantity`:**
  - Calculates physical stock dynamically (`openingQuantity + sum(quantityIn) - sum(quantityOut)`). No stored current-quantity state is added.

### 2. Frontend API Client Layer (`src/api/stock.js`)
- Expanded `stockApi` wrapper with typed methods: `getStockItems()`, `createStockItem(data)`, `updateStockItem(id, data)`, `deleteStockItem(id)`, and `getItemQuantity(id)`.

### 3. Compatibility Adapter Layer (`src/storage/stockStorage.js`)
- **Compatibility Flow:** `PostgreSQL -> memory compatibility cache -> unmigrated modules`.
- **`transformPostgresStockToUI(pgItems)`:** Maps PostgreSQL `StockItem` entities into UI stock objects, preserving `pgId` (PostgreSQL `StockItem.id` UUID) alongside `itemCode`, `itemName`, `unit`, `purchaseRate`, `saleRate`, `openingQuantity`, `openingRate`, `reorderLevel`, `isActive`, and UI grouping overlays.
- **Single Source of Truth:** `loadStockItems()`, `getAllStockItems()`, `getActiveStockItems()`, and `getStockItemById(id)` read from `memoryStockCache` once synchronized.
- **Disabled `localStorage` Writes:** `saveStockItems()` operates purely on the in-memory cache, keeping `pehnawa_stock_data` writes disabled.

### 4. Chart of Stocks UI Cutover (`src/pages/ChartOfStocks/ChartOfStocksPage.jsx`)
- Integrated with `stockApi` for loading, creating, updating, and deleting/soft-deactivating stock items in PostgreSQL.
- Displays backend error messages cleanly via alert boxes.

---

## Verification & Test Results

### 1. API Client & Stock Master Unit Tests (`tests/apiClient.test.js`)
- **Status:** 18 / 18 tests passed
- Verifies server-assigned `itemCode`, opening quantity/rate mutation allow (0 movements) vs HTTP 400 rejection (1+ movements), soft-deactivation when movements exist, and compatibility cache identity mapping (`pgId`, `itemCode`, `itemName`, `unit`).

### 2. Phase 15A Acceptance Test Suite (`tests/acceptance.test.js`)
- **Status:** 11 / 11 tests passed
- Confirms zero regressions across backend accounting rules, posting engine transactions, inventory operations, and report reconciliation.

### 3. Vite Production Build (`npm run build`)
- **Status:** Built in 12.86s (0 errors).

---

## Remaining `localStorage` Dependencies

Modules remaining on `localStorage` pending subsequent Phase 15B steps:
- **Step 5:** Purchase & Sales Invoices (`pehnawa_purchase_invoices_data`, `pehnawa_sales_invoices_data`)
- **Step 6:** Purchase & Sales Returns (`pehnawa_purchase_returns_data`, `pehnawa_sales_returns_data`)
- **Step 7:** Reporting Cutover (`GeneralLedgerPage`, `TrialBalancePage`, `BalanceSheetPage`, `ProfitLossPage`, `DashboardPage`)

---

## Next Steps

Phase 15B Step 4 is **COMPLETE**.
Awaiting explicit user review and approval before proceeding to **Phase 15B Step 5 — Purchase & Sales Invoices PostgreSQL Integration**.
