# PostgreSQL Accounting Architecture & Database Schema Design Review

**Phase 15A — Deliverable #1: Schema Design & ERD Review (Final Version v4)**

---

## Executive Summary & Core Architectural Rules

This document presents the authoritative relational database architecture for transitioning the ERP system from browser-based `localStorage` persistence to a PostgreSQL relational database layer using Prisma ORM.

### Core Architecture Rules:
1. **Single Accounting Gatekeeper (`PostingEngine`):** No domain service or REST API endpoint can directly create or insert `VoucherLine` records into the database. All financial transactions MUST go through `PostingEngine`.
2. **Transaction Client Context Pattern:** `PostingEngine` accepts an optional transaction client parameter (`tx`). When invoked inside an application transaction, it executes within caller context without creating nested transactions:
   ```javascript
   await prisma.$transaction(async (tx) => {
     await InvoiceService.post(tx, invoiceData);
     // InvoiceService invokes PostingEngine(tx) and InventoryService(tx)
   });
   ```
3. **Derived General Ledger:** The General Ledger is NOT a static database table storing running balances. It is dynamically computed from `OpeningBalance` + `VoucherLine` postings using deterministic ordering (`voucherDate ASC, voucherNumber ASC, lineOrder ASC, id ASC`).
4. **Voucher as Single Source of Truth & 1:1 Mapping:** `Voucher` is the sole source of truth for `voucherType`, `voucherNumber`, and `voucherDate`. Operational headers (`PurchaseInvoice`, `SalesInvoice`, `PurchaseReturn`, `SalesReturn`) link to `Voucher` via `@unique voucherId` (enforcing strict 1:1 operational-to-accounting mapping) and omit redundant voucher number/date fields.
5. **Decoupled Domain Responsibilities:**
   - **Accounting Domain:** `AccountService`, `PostingEngine`, `LedgerService`
   - **Operational Domain:** `InvoiceService`, `ReturnService`, `InventoryService`
   `InvoiceService` and `ReturnService` orchestrate Accounting and Inventory within `prisma.$transaction`, but `PostingEngine` is responsible strictly for double-entry financial posting.
6. **Explicit 4-Level COA Hierarchy & Parent Validation:** Enforces `TYPE` -> `SUB_TYPE` -> `CONTROL` -> `TRANSACTIONAL` account hierarchy. Parent-child links are validated in `AccountService`:
   - `TYPE` -> `parentId` MUST be `null`
   - `SUB_TYPE` -> `parent.level` MUST be `TYPE`
   - `CONTROL` -> `parent.level` MUST be `SUB_TYPE`
   - `TRANSACTIONAL` -> `parent.level` MUST be `CONTROL`
7. **Non-Postable Account Field Applicability:** `normalBalance` (`DEBIT`, `CREDIT`) and `reportRole` (`ASSET`, `LIABILITY`, etc.) are nullable (`NormalBalance?`, `ReportRole?`) for non-postable levels (`TYPE`, `SUB_TYPE`, `CONTROL`) and required only for `TRANSACTIONAL` accounts.
8. **Snapshot Opening Balance Determination Rule:** Effective date based (`effectiveDate DATE`). `OpeningBalance` operates as a snapshot replacement model with DB `CHECK (debit >= 0 AND credit >= 0)` and `CHECK ((debit > 0 AND credit = 0) OR (debit = 0 AND credit > 0))`. For a target `startDate`, the GL engine selects the latest single `OpeningBalance` record where `effectiveDate <= startDate`.
9. **Return Line Relationships & Cumulative Quantity Safeguards:** `PurchaseReturnLine` references `PurchaseInvoiceLine` (`originalInvoiceLineId` FK). `SalesReturnLine` references `SalesInvoiceLine` (`originalInvoiceLineId` FK). `ReturnService` validates that cumulative returned quantities do not exceed the original invoice line quantity.
10. **Monotonic & Concurrency-Safe Voucher Numbering (Gaps Allowed):** Sequences must be unique, monotonically increasing per `voucherType`, and concurrency-safe using row locking on `VoucherSequence`. Sequence gaps resulting from database transaction rollbacks are explicitly permitted to protect transaction safety. Standalone `VoucherSequence` table has zero FK relation to `Voucher`.
11. **Historical Item Snapshots:** All invoice and return detail lines store item snapshots (`itemCodeSnapshot`, `itemNameSnapshot`, `unitSnapshot`) alongside `StockItem` FKs, insulating historical financial reporting from future item renames.
12. **High-Precision Quantities (`NUMERIC(18,4)`):** Stock quantities use `NUMERIC(18,4)` precision across items, movements, and invoice/return lines. Monetary amounts use `NUMERIC(18,2)`. `StockMovement` includes DB `CHECK (quantityIn >= 0 AND quantityOut >= 0)` and `CHECK ((quantityIn > 0 AND quantityOut = 0) OR (quantityIn = 0 AND quantityOut > 0))`.
13. **Non-Cascading Foreign Keys (`ON DELETE RESTRICT`):** Historical entries to `Account` enforce `ON DELETE RESTRICT`. Accounts cannot be physically deleted once referenced in accounting records. Soft deletion (`isActive = false`) is enforced.
14. **Browser Export Migration Boundary & Stable Idempotency:** Migration boundary is defined as `Browser localStorage` -> `JSON Export Payload` -> `Node Migration REST Endpoint` -> `PostgreSQL`. Stable idempotency is guaranteed via a `MigrationMapping` table (`entityType`, `legacyId`, `targetId`).
15. **Production Migration Workflow:** Development environments use `npx prisma db push` for rapid prototyping. Production deployments enforce versioned migrations (`npx prisma migrate dev` / `npx prisma migrate deploy`), generating versioned SQL migration scripts in `prisma/migrations/`.

---

## Complete Entity-Relationship Diagram (ERD)

The relational database architecture contains **16 complete relational models**:

```mermaid
erDiagram
    Account ||--o{ Account : "parent (hierarchy)"
    Account ||--o{ VoucherLine : "references (RESTRICT)"
    Account ||--o{ OpeningBalance : "has (RESTRICT)"

    Voucher ||--|{ VoucherLine : "contains (1..*)"

    StockItem ||--o{ StockMovement : "tracks"
    Voucher ||--o{ StockMovement : "links to"

    PurchaseInvoice ||--|| Voucher : "1:1 accounting voucher (UNIQUE)"
    PurchaseInvoice ||--|{ PurchaseInvoiceLine : "contains"
    PurchaseInvoiceLine }|--|| StockItem : "references"

    SalesInvoice ||--|| Voucher : "1:1 accounting voucher (UNIQUE)"
    SalesInvoice ||--|{ SalesInvoiceLine : "contains"
    SalesInvoiceLine }|--|| StockItem : "references"

    PurchaseReturn ||--|| Voucher : "1:1 accounting voucher (UNIQUE)"
    PurchaseReturn }|--|| PurchaseInvoice : "original invoice"
    PurchaseReturn ||--|{ PurchaseReturnLine : "contains"
    PurchaseReturnLine }|--|| StockItem : "references"
    PurchaseReturnLine }|--|| PurchaseInvoiceLine : "original line"

    SalesReturn ||--|| Voucher : "1:1 accounting voucher (UNIQUE)"
    SalesReturn }|--|| SalesInvoice : "original invoice"
    SalesReturn ||--|{ SalesReturnLine : "contains"
    SalesReturnLine }|--|| StockItem : "references"
    SalesReturnLine }|--|| SalesInvoiceLine : "original line"

    VoucherSequence {
        VoucherType voucherType PK
        int currentSequence
        datetime updatedAt
    }

    MigrationMapping {
        uuid id PK
        string entityType
        string legacyId
        uuid targetId
        datetime createdAt
    }

    Account {
        uuid id PK
        string code UK
        string name
        AccountLevel level
        AccountType accountType
        uuid parentId FK
        NormalBalance normalBalance
        ReportRole reportRole
        boolean isActive
        datetime createdAt
        datetime updatedAt
    }

    Voucher {
        uuid id PK
        VoucherType voucherType
        string voucherNumber
        date voucherDate
        string description
        string reference
        datetime createdAt
        datetime updatedAt
    }

    VoucherLine {
        uuid id PK
        uuid voucherId FK
        uuid accountId FK
        string description
        string billReference
        decimal debit
        decimal credit
        int lineOrder
        datetime createdAt
    }

    OpeningBalance {
        uuid id PK
        uuid accountId FK
        date effectiveDate
        decimal debit
        decimal credit
        datetime createdAt
        datetime updatedAt
    }

    StockItem {
        uuid id PK
        string itemCode UK
        string barcode
        string itemName
        string unit
        decimal purchaseRate
        decimal saleRate
        decimal openingQuantity
        decimal openingRate
        decimal reorderLevel
        boolean isActive
        datetime createdAt
        datetime updatedAt
    }

    StockMovement {
        uuid id PK
        uuid itemId FK
        date movementDate
        VoucherType voucherType
        uuid voucherId FK
        decimal quantityIn
        decimal quantityOut
        decimal rate
        decimal amount
        string description
        datetime createdAt
    }

    PurchaseInvoice {
        uuid id PK
        uuid voucherId FK_UK
        string voucherUid
        date dueDate
        string billNo
        uuid purchaseAccountId FK
        uuid supplierAccountId FK
        string description
        decimal totalQuantity
        decimal totalAmount
        datetime createdAt
        datetime updatedAt
    }

    PurchaseInvoiceLine {
        uuid id PK
        uuid invoiceId FK
        uuid itemId FK
        string itemCodeSnapshot
        string itemNameSnapshot
        string unitSnapshot
        decimal quantity
        decimal rate
        decimal amount
        int lineOrder
    }

    SalesInvoice {
        uuid id PK
        uuid voucherId FK_UK
        string voucherUid
        date dueDate
        uuid salesAccountId FK
        uuid customerAccountId FK
        string description
        decimal totalQuantity
        decimal totalAmount
        datetime createdAt
        datetime updatedAt
    }

    SalesInvoiceLine {
        uuid id PK
        uuid invoiceId FK
        uuid itemId FK
        string itemCodeSnapshot
        string itemNameSnapshot
        string unitSnapshot
        decimal quantity
        decimal rate
        decimal amount
        int lineOrder
    }

    PurchaseReturn {
        uuid id PK
        uuid voucherId FK_UK
        string voucherUid
        date returnDate
        uuid originalInvoiceId FK
        uuid purchaseReturnAccountId FK
        uuid supplierAccountId FK
        string description
        decimal totalQuantity
        decimal totalAmount
        datetime createdAt
        datetime updatedAt
    }

    PurchaseReturnLine {
        uuid id PK
        uuid returnId FK
        uuid originalInvoiceLineId FK
        uuid itemId FK
        string itemCodeSnapshot
        string itemNameSnapshot
        string unitSnapshot
        decimal quantity
        decimal rate
        decimal amount
        int lineOrder
    }

    SalesReturn {
        uuid id PK
        uuid voucherId FK_UK
        string voucherUid
        date returnDate
        uuid originalInvoiceId FK
        uuid salesReturnAccountId FK
        uuid customerAccountId FK
        string description
        decimal totalQuantity
        decimal totalAmount
        datetime createdAt
        datetime updatedAt
    }

    SalesReturnLine {
        uuid id PK
        uuid returnId FK
        uuid originalInvoiceLineId FK
        uuid itemId FK
        string itemCodeSnapshot
        string itemNameSnapshot
        string unitSnapshot
        decimal quantity
        decimal rate
        decimal amount
        int lineOrder
    }
```

---

## Detailed Entity & Attribute Specifications

### Enums

```prisma
enum AccountLevel {
  TYPE
  SUB_TYPE
  CONTROL
  TRANSACTIONAL
}

enum AccountType {
  ASSET
  LIABILITY
  EQUITY
  INCOME
  EXPENSE
}

enum NormalBalance {
  DEBIT
  CREDIT
}

enum ReportRole {
  ASSET
  LIABILITY
  EQUITY
  REVENUE
  CONTRA_REVENUE
  PURCHASE
  CONTRA_PURCHASE
  EXPENSE
  CAPITAL
}

enum VoucherType {
  PV  // Payment Voucher
  RV  // Receipt Voucher
  JV  // Journal Voucher
  PST // Purchase Invoice
  SST // Sales Invoice
  PRT // Purchase Return
  SRT // Sales Return
}
```

---

### 1. Account Model (`accounts`)

| Field | Type | Attributes | Description |
|---|---|---|---|
| `id` | UUID | `@id @default(uuid())` | Primary Key |
| `code` | String | `@unique` | Business code identifier (e.g. `1`, `11`, `111`, `1110001`). |
| `name` | String | | Account name |
| `level` | `AccountLevel` | | Hierarchy level (`TYPE`, `SUB_TYPE`, `CONTROL`, `TRANSACTIONAL`) |
| `accountType` | `AccountType` | | Primary accounting classification |
| `parentId` | UUID? | `@relation(onDelete: Restrict)` | Link to parent account |
| `normalBalance` | `NormalBalance`? | | Nullable for non-postable levels; required for `TRANSACTIONAL` |
| `reportRole` | `ReportRole`? | | Nullable for non-postable levels; required for `TRANSACTIONAL` |
| `isActive` | Boolean | `@default(true)` | Soft deletion flag |
| `createdAt` | DateTime | `@default(now())` | Creation timestamp |
| `updatedAt` | DateTime | `@updatedAt` | Modification timestamp |

---

### 2. Voucher Model (`vouchers`)

Authoritative source of truth for all financial transactions.

| Field | Type | Attributes | Description |
|---|---|---|---|
| `id` | UUID | `@id @default(uuid())` | Primary Key |
| `voucherType` | `VoucherType` | | Transaction category (`PV`, `RV`, `JV`, `PST`, `SST`, `PRT`, `SRT`) |
| `voucherNumber` | String | | Monotonically increasing voucher number string (e.g. `PV-000001`) |
| `voucherDate` | DateTime | `@db.Date` | Authoritative financial transaction date |
| `description` | String? | | General transaction memo/notes |
| `reference` | String? | | External reference / cheque no / bill ref |
| `createdAt` | DateTime | `@default(now())` | Creation timestamp |
| `updatedAt` | DateTime | `@updatedAt` | Modification timestamp |

#### Unique Constraint:
- `@@unique([voucherType, voucherNumber])`

---

### 3. Voucher Line Model (`voucher_lines`)

| Field | Type | Attributes | Description |
|---|---|---|---|
| `id` | UUID | `@id @default(uuid())` | Primary Key |
| `voucherId` | UUID | `@relation(onDelete: Cascade)` | Foreign key to `Voucher` |
| `accountId` | UUID | `@relation(onDelete: Restrict)` | Foreign key to `Account` (Must be `TRANSACTIONAL`) |
| `description` | String? | | Line-specific detail description |
| `billReference` | String? | | Line-level bill/invoice reference |
| `debit` | Decimal | `@db.Decimal(18,2)` | Debit monetary amount (>= 0) |
| `credit` | Decimal | `@db.Decimal(18,2)` | Credit monetary amount (>= 0) |
| `lineOrder` | Int | | Line order index |
| `createdAt` | DateTime | `@default(now())` | Creation timestamp |

#### Database CHECK Constraints:
- `CHECK (debit >= 0 AND credit >= 0)`
- `CHECK ((debit > 0 AND credit = 0) OR (debit = 0 AND credit > 0))`

---

### 4. Opening Balance Model (`opening_balances`)

| Field | Type | Attributes | Description |
|---|---|---|---|
| `id` | UUID | `@id @default(uuid())` | Primary Key |
| `accountId` | UUID | `@relation(onDelete: Restrict)` | Foreign key to `Account` |
| `effectiveDate` | DateTime | `@db.Date` | Date of opening balance snapshot |
| `debit` | Decimal | `@db.Decimal(18,2)` | Opening Debit amount |
| `credit` | Decimal | `@db.Decimal(18,2)` | Opening Credit amount |
| `createdAt` | DateTime | `@default(now())` | Creation timestamp |
| `updatedAt` | DateTime | `@updatedAt` | Update timestamp |

#### Unique Constraint & Database CHECK Constraints:
- `@@unique([accountId, effectiveDate])`
- `CHECK (debit >= 0 AND credit >= 0)`
- `CHECK ((debit > 0 AND credit = 0) OR (debit = 0 AND credit > 0))`

---

### 5. Migration Mapping Model (`migration_mappings`)

| Field | Type | Attributes | Description |
|---|---|---|---|
| `id` | UUID | `@id @default(uuid())` | Primary Key |
| `entityType` | String | | Entity type (`ACCOUNT`, `VOUCHER`, `STOCK_ITEM`, `INVOICE`, `RETURN`) |
| `legacyId` | String | | Original string ID from `localStorage` export |
| `targetId` | UUID | | Target PostgreSQL UUID |
| `createdAt` | DateTime | `@default(now())` | Creation timestamp |

#### Unique Constraint:
- `@@unique([entityType, legacyId])`

---

### 6. Stock Models (`stock_items`, `stock_movements`)

#### `stock_items`
- `id` (UUID PK)
- `itemCode` (String `@unique`)
- `barcode` (String?)
- `itemName` (String)
- `unit` (String, default "Pcs")
- `purchaseRate` (`Decimal(18,2)`)
- `saleRate` (`Decimal(18,2)`)
- `openingQuantity` (`Decimal(18,4)`)
- `openingRate` (`Decimal(18,2)`)
- `reorderLevel` (`Decimal(18,4)`)
- `isActive` (`Boolean @default(true)`)

#### `stock_movements`
- `id` (UUID PK)
- `itemId` (UUID FK -> `StockItem`)
- `movementDate` (`DateTime @db.Date`)
- `voucherType` (`VoucherType`)
- `voucherId` (UUID FK -> `Voucher`)
- `quantityIn` (`Decimal(18,4)`)
- `quantityOut` (`Decimal(18,4)`)
- `rate` (`Decimal(18,2)`)
- `amount` (`Decimal(18,2)`) — *Server-validated as quantity * rate*
- `description` (String?)

#### Database CHECK Constraints:
- `CHECK (quantityIn >= 0 AND quantityOut >= 0)`
- `CHECK ((quantityIn > 0 AND quantityOut = 0) OR (quantityIn = 0 AND quantityOut > 0))`

---

### 7. Invoice & Return Operational Models

#### `purchase_invoices`
- `id` (UUID PK)
- `voucherId` (UUID `@unique` FK -> `Voucher`) — *1:1 mapping to accounting Voucher*
- `voucherUid` (String)
- `dueDate` (`DateTime @db.Date`)
- `billNo` (String?)
- `purchaseAccountId` (UUID FK -> `Account`, `onDelete: Restrict`)
- `supplierAccountId` (UUID FK -> `Account`, `onDelete: Restrict`)
- `description` (String?)
- `totalQuantity` (`Decimal(18,4)`)
- `totalAmount` (`Decimal(18,2)`)

#### `purchase_invoice_lines`
- `id` (UUID PK)
- `invoiceId` (UUID FK -> `PurchaseInvoice`, `onDelete: Cascade`)
- `itemId` (UUID FK -> `StockItem`, `onDelete: Restrict`)
- `itemCodeSnapshot` (String)
- `itemNameSnapshot` (String)
- `unitSnapshot` (String)
- `quantity` (`Decimal(18,4)`)
- `rate` (`Decimal(18,2)`)
- `amount` (`Decimal(18,2)`) — *Server-validated as quantity * rate*
- `lineOrder` (Int)

#### `sales_invoices` & `sales_invoice_lines`
- Structured identically to purchase invoices, linking `voucherId` (`@unique` FK -> `Voucher`), `salesAccountId`, `customerAccountId`, and detail line item snapshots.

#### `purchase_returns`
- `id` (UUID PK)
- `voucherId` (UUID `@unique` FK -> `Voucher`) — *1:1 mapping to accounting Voucher (PRT)*
- `voucherUid` (String)
- `returnDate` (`DateTime @db.Date`)
- `originalInvoiceId` (UUID FK -> `PurchaseInvoice`, `onDelete: Restrict`)
- `purchaseReturnAccountId` (UUID FK -> `Account`, `onDelete: Restrict`)
- `supplierAccountId` (UUID FK -> `Account`, `onDelete: Restrict`)
- `description` (String?)
- `totalQuantity` (`Decimal(18,4)`)
- `totalAmount` (`Decimal(18,2)`)

#### `purchase_return_lines`
- `id` (UUID PK)
- `returnId` (UUID FK -> `PurchaseReturn`, `onDelete: Cascade`)
- `originalInvoiceLineId` (UUID FK -> `PurchaseInvoiceLine`, `onDelete: Restrict`)
- `itemId` (UUID FK -> `StockItem`, `onDelete: Restrict`)
- `itemCodeSnapshot` (String)
- `itemNameSnapshot` (String)
- `unitSnapshot` (String)
- `quantity` (`Decimal(18,4)`)
- `rate` (`Decimal(18,2)`)
- `amount` (`Decimal(18,2)`) — *Server-validated as quantity * rate*
- `lineOrder` (Int)

#### `sales_returns` & `sales_return_lines`
- Structured identically to purchase returns, linking `voucherId` (`@unique` FK -> `Voucher`), `originalInvoiceId` (FK -> `SalesInvoice`), `originalInvoiceLineId` (FK -> `SalesInvoiceLine`), `salesReturnAccountId`, `customerAccountId`, and detail line item snapshots.

---

## Database Constraints vs. Service Invariants

| Rule / Invariant | Enforced At | Implementation Mechanism |
|---|---|---|
| Non-negative debit/credit | **Database Level** | `CHECK (debit >= 0 AND credit >= 0)` |
| Debit XOR Credit per line | **Database Level** | `CHECK ((debit > 0 AND credit = 0) OR (debit = 0 AND credit > 0))` |
| OpeningBalance debit/credit XOR | **Database Level** | `CHECK ((debit > 0 AND credit = 0) OR (debit = 0 AND credit > 0))` |
| StockMovement quantityIn/out XOR | **Database Level** | `CHECK ((quantityIn > 0 AND quantityOut = 0) OR (quantityIn = 0 AND quantityOut > 0))` |
| Non-cascading Account deletion | **Database Level** | `FOREIGN KEY ... ON DELETE RESTRICT` |
| 1:1 Voucher to Operational Header | **Database Level** | `voucherId` `@unique` FK constraint |
| Unique Voucher Number | **Database Level** | `@@unique([voucherType, voucherNumber])` |
| Unique Account Code | **Database Level** | `@@unique([code])` |
| Unique Stock Item Code | **Database Level** | `@@unique([itemCode])` |
| Unique Opening Balance Date | **Database Level** | `@@unique([accountId, effectiveDate])` |
| Unique Migration Mapping | **Database Level** | `@@unique([entityType, legacyId])` |
| **Voucher Double-Entry Balance** | **PostingEngine Level** | `SUM(debit) == SUM(credit)` check before commit |
| Active Account Selection | **Service Level** | Rejects inactive accounts (`isActive == false`) for new vouchers |
| Parent Hierarchy Level Rules | **AccountService Level** | Validates `SUB_TYPE` -> `TYPE`, `CONTROL` -> `SUB_TYPE`, `TRANSACTIONAL` -> `CONTROL` |
| Cumulative Return Qty Safeguard | **ReturnService Level** | Rejects returns exceeding original invoice line quantity |
| Server-Validated Line Amounts | **Service Level** | Validates `amount = quantity * rate` before persisting |
| Monotonic Voucher Numbering | **Service Level** | `SELECT ... FOR UPDATE` on `VoucherSequence` |
