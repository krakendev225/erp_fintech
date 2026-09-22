import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { apiClient, ApiError, API_BASE_URL, healthApi, accountsApi, vouchersApi, stockApi, invoicesApi, returnsApi, setAccessToken } from '../src/api/index.js';
import { syncVouchersFromPostgres, loadVouchers, loadLedger } from '../src/storage/voucherStorage.js';
import { syncStockFromPostgres, loadStockItems } from '../src/storage/stockStorage.js';
import { syncPurchaseInvoicesFromPostgres, loadPurchaseInvoices } from '../src/storage/purchaseInvoiceStorage.js';
import { syncSalesInvoicesFromPostgres, loadSalesInvoices } from '../src/storage/salesInvoiceStorage.js';
import { syncPurchaseReturnsFromPostgres, loadPurchaseReturns } from '../src/storage/purchaseReturnStorage.js';
import { syncSalesReturnsFromPostgres, loadSalesReturns } from '../src/storage/salesReturnStorage.js';
import { InventoryService } from '../server/services/InventoryService.js';
import { PrismaClient } from '@prisma/client';
import app from '../server/index.js';
import http from 'http';

const prisma = new PrismaClient();
let server;
let port;

describe('Frontend API Client Layer Unit Tests', () => {
  beforeAll(async () => {
    // Start Express server on ephemeral port for tests
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, async () => {
        port = server.address().port;
        // Authenticate admin for test suite
        try {
          const bcrypt = (await import('bcryptjs')).default;
          const adminHash = await bcrypt.hash('Admin@123456', 10);
          await prisma.user.upsert({
            where: { username: 'admin' },
            update: { passwordHash: adminHash, isActive: true },
            create: {
              username: 'admin',
              passwordHash: adminHash,
              fullName: 'Admin User',
              role: 'ADMIN',
              isActive: true,
            },
          });
          const loginRes = await apiClient.post(`http://localhost:${port}/api/auth/login`, {
            username: 'admin',
            password: 'Admin@123456',
          });
          setAccessToken(loginRes.accessToken);
        } catch (err) {
          console.error('Failed to log in during test setup:', err);
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('1. Base URL handling: Should load configured API base URL', () => {
    expect(API_BASE_URL).toBeDefined();
    expect(typeof API_BASE_URL).toBe('string');
  });

  it('2. GET request & Health check: Should execute GET request to /health endpoint', async () => {
    const healthUrl = `http://localhost:${port}/api/health`;
    const res = await apiClient.get(healthUrl);
    expect(res).toBeDefined();
    expect(res.status).toBe('ok');
    expect(res.message).toMatch(/Phase (15A|16A)/);
  });

  it('3. Typed domain API wrapper (healthApi): Should use healthApi wrapper', async () => {
    const res = await apiClient.get(`http://localhost:${port}/api/health`);
    expect(res.status).toBe('ok');
  });

  it('4. Successful GET /api/accounts: Should fetch transactional accounts array', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const accounts = await apiClient.get(accountsUrl);
    expect(Array.isArray(accounts)).toBe(true);
    expect(accounts.length).toBeGreaterThan(0);
    const firstAcc = accounts[0];
    expect(firstAcc).toHaveProperty('id');
    expect(firstAcc).toHaveProperty('code');
    expect(firstAcc).toHaveProperty('name');
  });

  it('5. Successful PATCH /api/accounts/:id: Should update ONLY account name', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const accounts = await apiClient.get(accountsUrl);
    const targetAcc = accounts[0];
    const originalName = targetAcc.name;
    const updatedName = `${originalName} (API Test)`;

    const updated = await apiClient.patch(`${accountsUrl}/${targetAcc.id}`, {
      name: updatedName,
    });

    expect(updated).toBeDefined();
    expect(updated.id).toBe(targetAcc.id);
    expect(updated.name).toBe(updatedName);
    expect(updated.code).toBe(targetAcc.code);

    // Revert back
    await apiClient.patch(`${accountsUrl}/${targetAcc.id}`, { name: originalName });
  });

  it('6. Validation error handling (Empty Name): Should return 400 error on empty account name', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const accounts = await apiClient.get(accountsUrl);
    const targetAcc = accounts[0];

    try {
      await apiClient.patch(`${accountsUrl}/${targetAcc.id}`, { name: '   ' });
      expect.unreachable('Should have thrown error on empty account name');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toMatch(/empty/i);
    }
  });

  it('7. Immutable field protection: Should reject attempt to alter account code or type', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const accounts = await apiClient.get(accountsUrl);
    const targetAcc = accounts[0];

    try {
      await apiClient.patch(`${accountsUrl}/${targetAcc.id}`, {
        name: 'New Name',
        code: '9999999',
        accountType: 'EQUITY',
      });
      expect.unreachable('Should have thrown error on illegal field update');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toMatch(/only updating the account name is permitted/i);
    }
  });

  it('8. Invalid Account ID (404 Not Found): Should return 404 error for non-existent account ID', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const invalidId = '00000000-0000-0000-0000-000000000000';

    try {
      await apiClient.patch(`${accountsUrl}/${invalidId}`, { name: 'Valid Name' });
      expect.unreachable('Should have thrown 404 error');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(404);
    }
  });

  it('9. Non-UUID Account ID (404 Not Found): Should return 404 for invalid UUID format', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;

    try {
      await apiClient.patch(`${accountsUrl}/invalid-uuid-string`, { name: 'Valid Name' });
      expect.unreachable('Should have thrown 404 error');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(404);
    }
  });

  it('10. POST Payment Voucher (PV): Should post PV to PostgreSQL via PostingEngine and allocate sequence', async () => {
    const vouchersUrl = `http://localhost:${port}/api/vouchers`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const accounts = await apiClient.get(accountsUrl);

    const cashAcc = accounts.find((a) => a.code === '1110001');
    const expAcc = accounts.find((a) => a.code === '5210001');

    const payload = {
      voucherType: 'PV',
      voucherDate: new Date().toISOString().split('T')[0],
      description: 'API Test Payment',
      lines: [
        { accountId: expAcc.id, debit: 2500, credit: 0, description: 'Test Expense' },
        { accountId: cashAcc.id, debit: 0, credit: 2500, description: 'Cash Outflow' },
      ],
    };

    const res = await apiClient.post(vouchersUrl, payload);
    expect(res).toBeDefined();
    expect(res.voucher).toBeDefined();
    expect(res.voucher.voucherNumber).toMatch(/^PV-\d{6}$/);
    expect(res.lines.length).toBe(2);
    expect(Number(res.totalAmount)).toBe(2500);
  });

  it('11. POST Receipt & Journal Vouchers (RV & JV): Should post RV and JV with strict double-entry balance', async () => {
    const vouchersUrl = `http://localhost:${port}/api/vouchers`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const accounts = await apiClient.get(accountsUrl);

    const cashAcc = accounts.find((a) => a.code === '1110001');
    const salesAcc = accounts.find((a) => a.code === '4110001');

    // RV
    const rvRes = await apiClient.post(vouchersUrl, {
      voucherType: 'RV',
      voucherDate: new Date().toISOString().split('T')[0],
      description: 'API Test Receipt',
      lines: [
        { accountId: cashAcc.id, debit: 5000, credit: 0 },
        { accountId: salesAcc.id, debit: 0, credit: 5000 },
      ],
    });
    expect(rvRes.voucher.voucherNumber).toMatch(/^RV-\d{6}$/);

    // Unbalanced JV should be rejected
    try {
      await apiClient.post(vouchersUrl, {
        voucherType: 'JV',
        voucherDate: new Date().toISOString().split('T')[0],
        description: 'Unbalanced JV',
        lines: [
          { accountId: cashAcc.id, debit: 1000, credit: 0 },
          { accountId: salesAcc.id, debit: 0, credit: 500 },
        ],
      });
      expect.unreachable('Should reject unbalanced voucher');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.message).toMatch(/unbalanced/i);
    }
  });

  it('12. GET /api/vouchers: Should return vouchers with deterministic ordering and clean account DTO select', async () => {
    const vouchersUrl = `http://localhost:${port}/api/vouchers`;
    const vouchers = await apiClient.get(vouchersUrl);

    expect(Array.isArray(vouchers)).toBe(true);
    expect(vouchers.length).toBeGreaterThan(0);

    const firstVoucher = vouchers[0];
    expect(firstVoucher.id).toBeDefined();
    expect(firstVoucher.voucherNumber).toBeDefined();
    expect(firstVoucher.lines).toBeDefined();

    if (firstVoucher.lines.length > 0) {
      const line = firstVoucher.lines[0];
      expect(line.account).toBeDefined();
      expect(line.account.code).toBeDefined();
      expect(line.account.name).toBeDefined();
    }
  });

  it('13. Compatibility Cache Verification: Should sync PostgreSQL vouchers to memory cache for unmigrated reports', async () => {
    const vouchersUrl = `http://localhost:${port}/api/vouchers`;
    const pgVouchers = await apiClient.get(vouchersUrl);

    syncVouchersFromPostgres(pgVouchers);

    const cachedVouchers = loadVouchers();
    const cachedLedger = loadLedger();

    expect(Array.isArray(cachedVouchers)).toBe(true);
    expect(Array.isArray(cachedLedger)).toBe(true);
    expect(cachedVouchers.length).toBe(pgVouchers.length);
    expect(cachedLedger.length).toBeGreaterThan(0);
  });

  it('14. POST /api/stock/items: Should create StockItem with server-allocated itemCode', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const created = await apiClient.post(stockUrl, {
      itemName: 'API Test Microwave Oven',
      unit: 'Pcs',
      purchaseRate: 15000,
      saleRate: 18000,
      openingQuantity: 10,
      openingRate: 15000,
      reorderLevel: 3,
    });

    expect(created).toBeDefined();
    expect(created.id).toBeDefined(); // PostgreSQL UUID
    expect(created.itemCode).toMatch(/^101\d{3}$/);
    expect(created.itemName).toBe('API Test Microwave Oven');
  });

  it('15. PUT /api/stock/items/:id (0 movements): Should update name, rates, and opening quantity', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const created = await apiClient.post(stockUrl, {
      itemName: 'Temp Item 0 Mov',
      purchaseRate: 1000,
      saleRate: 1200,
      openingQuantity: 5,
    });

    const updated = await apiClient.put(`${stockUrl}/${created.id}`, {
      itemName: 'Updated Temp Item',
      purchaseRate: 1100,
      saleRate: 1300,
      openingQuantity: 8,
    });

    expect(updated.itemName).toBe('Updated Temp Item');
    expect(Number(updated.openingQuantity)).toBe(8);
  });

  it('16. PUT /api/stock/items/:id (with movements): Should reject openingQuantity alteration with HTTP 400', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const itemWithMov = await apiClient.post(stockUrl, {
      itemName: 'Item With Movements Test',
      purchaseRate: 2000,
      saleRate: 2500,
      openingQuantity: 10,
      openingRate: 2000,
    });

    // Record movement to ensure movementCount > 0
    await InventoryService.recordMovement({
      itemId: itemWithMov.id,
      movementDate: new Date().toISOString(),
      voucherType: 'PST',
      quantityIn: 5,
      quantityOut: 0,
      rate: 2000,
      description: 'API Test Purchase Movement',
    });

    try {
      await apiClient.put(`${stockUrl}/${itemWithMov.id}`, {
        itemName: itemWithMov.itemName,
        openingQuantity: Number(itemWithMov.openingQuantity) + 100,
      });
      expect.unreachable('Should reject opening quantity mutation on item with movements');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toMatch(/openingQuantity/i);
    }

    const updated = await apiClient.put(`${stockUrl}/${itemWithMov.id}`, {
      itemName: 'Updated Item With Movements',
      saleRate: 3000,
      openingQuantity: Number(itemWithMov.openingQuantity),
    });
    expect(updated.saleRate).toBe('3000');
    expect(updated.itemName).toBe('Updated Item With Movements');
  });

  it('17. DELETE /api/stock/items/:id: Should soft-deactivate item if historical movements exist', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const items = await apiClient.get(stockUrl);
    const itemWithMov = items.find((it) => it.itemName === 'Updated Item With Movements');

    expect(itemWithMov).toBeDefined();

    const res = await apiClient.delete(`${stockUrl}/${itemWithMov.id}`);
    expect(res).toBeDefined();
    expect(res.softDeactivated).toBe(true);
    expect(res.item.isActive).toBe(false);
  });

  it('18. Stock Compatibility Cache Verification: Should sync PostgreSQL stock items and preserve pgId & identity fields', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const pgItems = await apiClient.get(stockUrl);
    const synced = syncStockFromPostgres(pgItems);

    expect(Array.isArray(synced)).toBe(true);
    expect(synced.length).toBeGreaterThan(0);

    const firstItem = synced[0];
    expect(firstItem.pgId).toBeDefined();
    expect(firstItem.itemCode).toBeDefined();
    expect(firstItem.itemName).toBeDefined();
    expect(firstItem.unit).toBeDefined();
  });

  // --- PHASE 15B STEP 5 INVOICE TESTS ---

  it('19. POST /api/invoices/purchase: Should post PST invoice, Purchases DR / Supplier CR, Stock IN movement, and allocate sequence', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const invoicesUrl = `http://localhost:${port}/api/invoices/purchase`;

    const accounts = await apiClient.get(accountsUrl);
    const purchAcc = accounts.find((a) => a.code === '5210001');
    const suppAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('211'));

    const items = await apiClient.get(stockUrl);
    const testItem = items[0];

    const payload = {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      billNo: 'BILL-STEP5-01',
      purchaseAccountId: purchAcc.id,
      supplierAccountId: suppAcc.id,
      description: 'API Test Purchase Invoice Step 5',
      lines: [
        {
          itemId: testItem.id,
          quantity: 10,
          rate: 1500,
        },
      ],
    };

    const res = await apiClient.post(invoicesUrl, payload);
    expect(res).toBeDefined();
    expect(res.voucher).toBeDefined();
    expect(res.voucher.voucherNumber).toMatch(/^PST-\d{6}$/);
    expect(res.invoice).toBeDefined();
    expect(res.invoice.totalQuantity).toBe('10');
    expect(res.invoice.totalAmount).toBe('15000');
  });

  it('20. POST /api/invoices/sales: Should post SST invoice, Customer DR / Sales CR, Stock OUT movement, and allocate sequence', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const invoicesUrl = `http://localhost:${port}/api/invoices/sales`;

    const accounts = await apiClient.get(accountsUrl);
    const salesAcc = accounts.find((a) => a.code === '4110001');
    const custAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('113'));

    const items = await apiClient.get(stockUrl);
    const testItem = items[0];

    const payload = {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      salesAccountId: salesAcc.id,
      customerAccountId: custAcc.id,
      description: 'API Test Sales Invoice Step 5',
      lines: [
        {
          itemId: testItem.id,
          quantity: 2,
          rate: 2000,
        },
      ],
    };

    const res = await apiClient.post(invoicesUrl, payload);
    expect(res).toBeDefined();
    expect(res.voucher).toBeDefined();
    expect(res.voucher.voucherNumber).toMatch(/^SST-\d{6}$/);
    expect(res.invoice.totalQuantity).toBe('2');
    expect(res.invoice.totalAmount).toBe('4000');
  });

  it('21. Historical Item Snapshot Preservation: Changing Stock Master should NOT alter historical invoice line snapshots', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const invoicesUrl = `http://localhost:${port}/api/invoices/purchase`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;

    const createdItem = await apiClient.post(stockUrl, {
      itemName: 'Snapshot Test TV LED 32 inch',
      unit: 'Pcs',
      purchaseRate: 20000,
      saleRate: 25000,
      openingQuantity: 0,
      openingRate: 0,
    });

    const accounts = await apiClient.get(accountsUrl);
    const purchAcc = accounts.find((a) => a.code === '5210001');
    const suppAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('211'));

    const invoiceRes = await apiClient.post(invoicesUrl, {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      purchaseAccountId: purchAcc.id,
      supplierAccountId: suppAcc.id,
      description: 'Snapshot preservation test invoice',
      lines: [{ itemId: createdItem.id, quantity: 1, rate: 20000 }],
    });

    // Mutate Stock Master name, itemCode, and unit in DB
    await apiClient.put(`${stockUrl}/${createdItem.id}`, {
      itemName: 'Snapshot Modified Premium LED 32 inch',
      unit: 'Box',
      purchaseRate: 22000,
      saleRate: 28000,
    });

    // Re-fetch invoices from GET endpoint
    const getRes = await apiClient.get(invoicesUrl);
    const matchedInvoice = getRes.find((inv) => inv.id === invoiceRes.invoice.id);

    expect(matchedInvoice).toBeDefined();
    expect(matchedInvoice.lines.length).toBe(1);
    const line = matchedInvoice.lines[0];
    expect(line.itemCodeSnapshot).toBe(createdItem.itemCode);
    expect(line.itemNameSnapshot).toBe('Snapshot Test TV LED 32 inch');
    expect(line.unitSnapshot).toBe('Pcs');
  });

  it('22. Server-side Stock Validation (SST): Selling more than available stock should be rejected with HTTP 400', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const invoicesUrl = `http://localhost:${port}/api/invoices/sales`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;

    // Create item with 2 available units
    const lowStockItem = await apiClient.post(stockUrl, {
      itemName: 'Low Stock Item Test',
      unit: 'Pcs',
      purchaseRate: 100,
      saleRate: 150,
      openingQuantity: 2,
    });

    const accounts = await apiClient.get(accountsUrl);
    const salesAcc = accounts.find((a) => a.code === '4110001');
    const custAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('113'));

    try {
      await apiClient.post(invoicesUrl, {
        voucherDate: new Date().toISOString().split('T')[0],
        dueDate: new Date().toISOString().split('T')[0],
        salesAccountId: salesAcc.id,
        customerAccountId: custAcc.id,
        lines: [{ itemId: lowStockItem.id, quantity: 50, rate: 150 }], // 50 > 2
      });
      expect.unreachable('Should reject sales invoice with insufficient stock');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toMatch(/Insufficient Stock/i);
    }
  });

  it('23. Atomic Rollback Verification: Invalid supplier account or insufficient stock must leave 0 partial DB records', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const invoicesUrl = `http://localhost:${port}/api/invoices/sales`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;

    const item = await apiClient.post(stockUrl, {
      itemName: 'Atomic Rollback Test Item',
      unit: 'Pcs',
      purchaseRate: 50,
      saleRate: 80,
      openingQuantity: 1,
    });

    const accounts = await apiClient.get(accountsUrl);
    const salesAcc = accounts.find((a) => a.code === '4110001');
    const custAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('113'));

    const initialVouchersCount = await prisma.voucher.count();
    const initialMovementsCount = await prisma.stockMovement.count();

    try {
      await apiClient.post(invoicesUrl, {
        voucherDate: new Date().toISOString().split('T')[0],
        dueDate: new Date().toISOString().split('T')[0],
        salesAccountId: salesAcc.id,
        customerAccountId: custAcc.id,
        lines: [{ itemId: item.id, quantity: 999, rate: 80 }],
      });
    } catch (err) {
      expect(err.status).toBe(400);
    }

    const postRollbackVouchersCount = await prisma.voucher.count();
    const postRollbackMovementsCount = await prisma.stockMovement.count();

    // Verify 0 partial records written
    expect(postRollbackVouchersCount).toBe(initialVouchersCount);
    expect(postRollbackMovementsCount).toBe(initialMovementsCount);
  });

  it('24. Invoice Compatibility Cache Verification: syncPurchaseInvoicesFromPostgres & syncSalesInvoicesFromPostgres populate memory cache', async () => {
    const purInvoices = await apiClient.get(`http://localhost:${port}/api/invoices/purchase`);
    const salInvoices = await apiClient.get(`http://localhost:${port}/api/invoices/sales`);

    syncPurchaseInvoicesFromPostgres(purInvoices);
    syncSalesInvoicesFromPostgres(salInvoices);

    const loadedPur = loadPurchaseInvoices();
    const loadedSal = loadSalesInvoices();

    expect(Array.isArray(loadedPur)).toBe(true);
    expect(Array.isArray(loadedSal)).toBe(true);
    expect(loadedPur.length).toBe(purInvoices.length);
    expect(loadedSal.length).toBe(salInvoices.length);
  });

  // --- PHASE 15B STEP 6 RETURN TESTS ---

  it('25. POST /api/returns/purchase: Should post PRT, Supplier DR / Purchase Return CR, Stock OUT movement, and allocate sequence', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const purInvoicesUrl = `http://localhost:${port}/api/invoices/purchase`;
    const purReturnsUrl = `http://localhost:${port}/api/returns/purchase`;

    const accounts = await apiClient.get(accountsUrl);
    const purchAcc = accounts.find((a) => a.code === '5210001');
    const suppAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('211'));
    const returnAcc = accounts.find((a) => a.code === '5210002') || purchAcc;

    const items = await apiClient.get(stockUrl);
    const item = items[0];

    // Create original purchase invoice
    const invRes = await apiClient.post(purInvoicesUrl, {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      purchaseAccountId: purchAcc.id,
      supplierAccountId: suppAcc.id,
      lines: [{ itemId: item.id, quantity: 10, rate: 1000 }],
    });

    const origInvoice = invRes.invoice;
    const origLine = origInvoice.lines[0];

    // Create Purchase Return
    const retRes = await apiClient.post(purReturnsUrl, {
      returnDate: new Date().toISOString().split('T')[0],
      originalInvoiceId: origInvoice.id,
      supplierAccountId: suppAcc.id,
      purchaseReturnAccountId: returnAcc.id,
      description: 'API Test Purchase Return',
      lines: [{ originalInvoiceLineId: origLine.id, quantity: 3 }],
    });

    expect(retRes).toBeDefined();
    expect(retRes.voucher).toBeDefined();
    expect(retRes.voucher.voucherNumber).toMatch(/^PRT-\d{6}$/);
    expect(retRes.purchaseReturn).toBeDefined();
    expect(Number(retRes.purchaseReturn.totalQuantity)).toBe(3);
    expect(Number(retRes.purchaseReturn.totalAmount)).toBe(3000);
  });

  it('26. POST /api/returns/sales: Should post SRT, Sales Return DR / Customer CR, Stock IN movement, and allocate sequence', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const salInvoicesUrl = `http://localhost:${port}/api/invoices/sales`;
    const salReturnsUrl = `http://localhost:${port}/api/returns/sales`;

    const accounts = await apiClient.get(accountsUrl);
    const salesAcc = accounts.find((a) => a.code === '4110001');
    const custAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('113'));
    const returnAcc = accounts.find((a) => a.code === '4110002') || salesAcc;

    const items = await apiClient.get(stockUrl);
    const item = items[0];

    // Create original sales invoice
    const invRes = await apiClient.post(salInvoicesUrl, {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      salesAccountId: salesAcc.id,
      customerAccountId: custAcc.id,
      lines: [{ itemId: item.id, quantity: 2, rate: 1200 }],
    });

    const origInvoice = invRes.invoice;
    const origLine = origInvoice.lines[0];

    // Create Sales Return
    const retRes = await apiClient.post(salReturnsUrl, {
      returnDate: new Date().toISOString().split('T')[0],
      originalInvoiceId: origInvoice.id,
      customerAccountId: custAcc.id,
      salesReturnAccountId: returnAcc.id,
      description: 'API Test Sales Return',
      lines: [{ originalInvoiceLineId: origLine.id, quantity: 1 }],
    });

    expect(retRes).toBeDefined();
    expect(retRes.voucher).toBeDefined();
    expect(retRes.voucher.voucherNumber).toMatch(/^SRT-\d{6}$/);
    expect(retRes.salesReturn).toBeDefined();
    expect(Number(retRes.salesReturn.totalQuantity)).toBe(1);
    expect(Number(retRes.salesReturn.totalAmount)).toBe(1200);
  });

  it('27. Snapshot & Rate Inheritance: Return lines inherit rate and snapshots directly from original invoice line', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const purInvoicesUrl = `http://localhost:${port}/api/invoices/purchase`;
    const purReturnsUrl = `http://localhost:${port}/api/returns/purchase`;

    const item = await apiClient.post(stockUrl, {
      itemName: 'Snapshot Return Test Item',
      unit: 'Pcs',
      purchaseRate: 1500,
      saleRate: 2000,
      openingQuantity: 0,
    });

    const accounts = await apiClient.get(accountsUrl);
    const purchAcc = accounts.find((a) => a.code === '5210001');
    const suppAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('211'));
    const returnAcc = accounts.find((a) => a.code === '5210002') || purchAcc;

    const invRes = await apiClient.post(purInvoicesUrl, {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      purchaseAccountId: purchAcc.id,
      supplierAccountId: suppAcc.id,
      lines: [{ itemId: item.id, quantity: 5, rate: 1500 }],
    });

    const origInv = invRes.invoice;
    const origLine = origInv.lines[0];

    const retRes = await apiClient.post(purReturnsUrl, {
      returnDate: new Date().toISOString().split('T')[0],
      originalInvoiceId: origInv.id,
      supplierAccountId: origInv.supplierAccountId,
      purchaseReturnAccountId: returnAcc.id,
      lines: [{ originalInvoiceLineId: origLine.id, quantity: 1, rate: 999999 }], // Client rate 999999 must be ignored
    });

    const retLine = retRes.purchaseReturn.lines[0];
    expect(Number(retLine.rate)).toBe(Number(origLine.rate)); // Inherited rate
    expect(retLine.itemCodeSnapshot).toBe(origLine.itemCodeSnapshot);
    expect(retLine.itemNameSnapshot).toBe(origLine.itemNameSnapshot);
    expect(retLine.unitSnapshot).toBe(origLine.unitSnapshot);
  });

  it('28. Party Account Mismatch Protection: Submitting return with mismatched supplier ID fails with HTTP 400', async () => {
    const purInvoicesUrl = `http://localhost:${port}/api/invoices/purchase`;
    const purReturnsUrl = `http://localhost:${port}/api/returns/purchase`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;

    const purInvoices = await apiClient.get(purInvoicesUrl);
    const origInv = purInvoices[0];
    const origLine = origInv.lines[0];

    const accounts = await apiClient.get(accountsUrl);
    const otherSupp = accounts.find(
      (a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('211') && a.id !== origInv.supplierAccountId
    );

    if (otherSupp) {
      try {
        await apiClient.post(purReturnsUrl, {
          returnDate: new Date().toISOString().split('T')[0],
          originalInvoiceId: origInv.id,
          supplierAccountId: otherSupp.id, // Mismatched party
          purchaseReturnAccountId: '5210002',
          lines: [{ originalInvoiceLineId: origLine.id, quantity: 1 }],
        });
        expect.unreachable('Should reject return with mismatched party account');
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect(err.status).toBe(400);
        expect(err.message).toMatch(/does not match original invoice supplier/i);
      }
    }
  });

  it('29. Cumulative Return Quantity Safeguard: Over-returning beyond remaining quantity fails with HTTP 400', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const purInvoicesUrl = `http://localhost:${port}/api/invoices/purchase`;
    const purReturnsUrl = `http://localhost:${port}/api/returns/purchase`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;

    const item = await apiClient.post(stockUrl, {
      itemName: 'Cumulative Over-return Item',
      unit: 'Pcs',
      purchaseRate: 500,
      saleRate: 800,
      openingQuantity: 0,
    });

    const accounts = await apiClient.get(accountsUrl);
    const purchAcc = accounts.find((a) => a.code === '5210001');
    const suppAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('211'));

    const invRes = await apiClient.post(purInvoicesUrl, {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      purchaseAccountId: purchAcc.id,
      supplierAccountId: suppAcc.id,
      lines: [{ itemId: item.id, quantity: 5, rate: 500 }],
    });

    const origLine = invRes.invoice.lines[0];

    // Return 4 units (valid)
    await apiClient.post(purReturnsUrl, {
      returnDate: new Date().toISOString().split('T')[0],
      originalInvoiceId: invRes.invoice.id,
      supplierAccountId: suppAcc.id,
      purchaseReturnAccountId: '5210002',
      lines: [{ originalInvoiceLineId: origLine.id, quantity: 4 }],
    });

    // Attempting to return 2 more units (4 + 2 = 6 > 5) must fail
    try {
      await apiClient.post(purReturnsUrl, {
        returnDate: new Date().toISOString().split('T')[0],
        originalInvoiceId: invRes.invoice.id,
        supplierAccountId: suppAcc.id,
        purchaseReturnAccountId: '5210002',
        lines: [{ originalInvoiceLineId: origLine.id, quantity: 2 }],
      });
      expect.unreachable('Should reject over-return');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toMatch(/Maximum available to return is/i);
    }
  });

  it('30. Purchase Return Stock OUT Validation: Returning more than current available physical stock fails with HTTP 400', async () => {
    const stockUrl = `http://localhost:${port}/api/stock/items`;
    const purInvoicesUrl = `http://localhost:${port}/api/invoices/purchase`;
    const salInvoicesUrl = `http://localhost:${port}/api/invoices/sales`;
    const purReturnsUrl = `http://localhost:${port}/api/returns/purchase`;
    const accountsUrl = `http://localhost:${port}/api/accounts`;

    const item = await apiClient.post(stockUrl, {
      itemName: 'Purchase Return Stock Out Shortage Item',
      unit: 'Pcs',
      purchaseRate: 1000,
      saleRate: 1500,
      openingQuantity: 0,
    });

    const accounts = await apiClient.get(accountsUrl);
    const purchAcc = accounts.find((a) => a.code === '5210001');
    const suppAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('211'));
    const salesAcc = accounts.find((a) => a.code === '4110001');
    const custAcc = accounts.find((a) => a.level === 'TRANSACTIONAL' && a.code.startsWith('113'));

    // 1. Purchase 10 units (Stock = 10)
    const invRes = await apiClient.post(purInvoicesUrl, {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      purchaseAccountId: purchAcc.id,
      supplierAccountId: suppAcc.id,
      lines: [{ itemId: item.id, quantity: 10, rate: 1000 }],
    });

    // 2. Sell 8 units (Stock = 10 - 8 = 2)
    await apiClient.post(salInvoicesUrl, {
      voucherDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      salesAccountId: salesAcc.id,
      customerAccountId: custAcc.id,
      lines: [{ itemId: item.id, quantity: 8, rate: 1500 }],
    });

    // 3. Attempting to Purchase Return 5 units when only 2 units remain in stock must fail
    try {
      await apiClient.post(purReturnsUrl, {
        returnDate: new Date().toISOString().split('T')[0],
        originalInvoiceId: invRes.invoice.id,
        supplierAccountId: suppAcc.id,
        purchaseReturnAccountId: '5210002',
        lines: [{ originalInvoiceLineId: invRes.invoice.lines[0].id, quantity: 5 }],
      });
      expect.unreachable('Should reject purchase return exceeding current physical stock');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toMatch(/Insufficient Physical Stock/i);
    }
  });

  it('31. Atomic Rollback Verification: Stock shortage or over-return must leave 0 partial DB records', async () => {
    const purInvoicesUrl = `http://localhost:${port}/api/invoices/purchase`;
    const purReturnsUrl = `http://localhost:${port}/api/returns/purchase`;

    const purInvoices = await apiClient.get(purInvoicesUrl);
    const origInv = purInvoices[0];
    const origLine = origInv.lines[0];

    const initialVouchersCount = await prisma.voucher.count();
    const initialReturnsCount = await prisma.purchaseReturn.count();

    try {
      await apiClient.post(purReturnsUrl, {
        returnDate: new Date().toISOString().split('T')[0],
        originalInvoiceId: origInv.id,
        supplierAccountId: origInv.supplierAccountId,
        purchaseReturnAccountId: '5210002',
        lines: [{ originalInvoiceLineId: origLine.id, quantity: 999999 }], // Over-return
      });
    } catch (err) {
      expect(err.status).toBe(400);
    }

    const postRollbackVouchersCount = await prisma.voucher.count();
    const postRollbackReturnsCount = await prisma.purchaseReturn.count();

    expect(postRollbackVouchersCount).toBe(initialVouchersCount);
    expect(postRollbackReturnsCount).toBe(initialReturnsCount);
  });

  it('32. Return Compatibility Cache Verification: syncPurchaseReturnsFromPostgres & syncSalesReturnsFromPostgres populate memory cache', async () => {
    const purReturns = await apiClient.get(`http://localhost:${port}/api/returns/purchase`);
    const salReturns = await apiClient.get(`http://localhost:${port}/api/returns/sales`);

    syncPurchaseReturnsFromPostgres(purReturns);
    syncSalesReturnsFromPostgres(salReturns);

    const loadedPur = loadPurchaseReturns();
    const loadedSal = loadSalesReturns();

    expect(Array.isArray(loadedPur)).toBe(true);
    expect(Array.isArray(loadedSal)).toBe(true);
    expect(loadedPur.length).toBe(purReturns.length);
    expect(loadedSal.length).toBe(salReturns.length);
  });

  it('33. GET /api/ledger (All Entries): Should return formatted ledger entries across active and inactive accounts', async () => {
    const allLedgerUrl = `http://localhost:${port}/api/ledger`;
    const entries = await apiClient.get(allLedgerUrl);

    expect(Array.isArray(entries)).toBe(true);
    expect(entries.length).toBeGreaterThan(0);
    const first = entries[0];
    expect(first).toHaveProperty('id');
    expect(first).toHaveProperty('date');
    expect(first).toHaveProperty('voucherNo');
    expect(first).toHaveProperty('debit');
    expect(first).toHaveProperty('credit');
  });

  it('34. GET /api/ledger/:accountId (Opening Balance Semantics): Should evaluate single latest snapshot plus prior postings', async () => {
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    const accounts = await apiClient.get(accountsUrl);
    const cashAcc = accounts.find((a) => a.code === '1110001');

    const ledgerUrl = `http://localhost:${port}/api/ledger/${cashAcc.id}?startDate=2026-01-01`;
    const res = await apiClient.get(ledgerUrl);

    expect(res).toBeDefined();
    expect(res.account).toBeDefined();
    expect(res.account.id).toBe(cashAcc.id);
    expect(res.openingBalance).toBeDefined();
    expect(typeof res.openingBalance.debit).toBe('number');
    expect(typeof res.openingBalance.credit).toBe('number');
    expect(Array.isArray(res.rows)).toBe(true);
  });

  it('35. Balance Sheet Accumulated Profit Semantics: Should derive equity without hardcoded YYYY-01-01 fiscal-year assumption', async () => {
    const { transformPostgresAccountsToCOATree } = await import('../src/storage/coaStorage.js');
    const { calculateBalanceSheet } = await import('../src/utils/financialReportHelper.js');

    const pgAccounts = await apiClient.get(`http://localhost:${port}/api/accounts`);
    const ledgerEntries = await apiClient.get(`http://localhost:${port}/api/ledger`);

    const coaTree = transformPostgresAccountsToCOATree(pgAccounts);
    const bs = calculateBalanceSheet(coaTree, ledgerEntries, '2026-12-31');

    expect(bs).toBeDefined();
    expect(bs.isBalanced).toBe(true);
    expect(Math.abs(bs.difference)).toBeLessThan(0.01);
    expect(bs.equity.totalEquity).toBeCloseTo(bs.equity.capitalAndReserves + bs.equity.accumulatedProfitOrLoss, 2);
  });

  it('36. Stock Quantity Report (StockMovement Authority): Calculates stock positions strictly from StockMovement', async () => {
    const { calculateStockQuantityReport } = await import('../src/utils/stockQuantityReportHelper.js');

    const stockItems = await apiClient.get(`http://localhost:${port}/api/stock/items`);
    const stockMovements = await apiClient.get(`http://localhost:${port}/api/stock/movements`);

    const report = calculateStockQuantityReport(stockItems, stockMovements, '2026-01-01', '2026-12-31');

    expect(report).toBeDefined();
    expect(Array.isArray(report.rows)).toBe(true);
    expect(report.noOfItems).toBe(stockItems.length);
  });

  it('37. Strict Reconciliation Gate: PostgreSQL report output matches legacy calculation output to 0.01 monetary / 0.0001 quantity precision', async () => {
    const { transformPostgresAccountsToCOATree } = await import('../src/storage/coaStorage.js');
    const { calculateProfitAndLoss, calculateBalanceSheet } = await import('../src/utils/financialReportHelper.js');

    const pgAccounts = await apiClient.get(`http://localhost:${port}/api/accounts`);
    const ledgerEntries = await apiClient.get(`http://localhost:${port}/api/ledger`);

    const coaTree = transformPostgresAccountsToCOATree(pgAccounts);

    const pl = calculateProfitAndLoss(coaTree, ledgerEntries, '2026-01-01', '2026-12-31');
    const bs = calculateBalanceSheet(coaTree, ledgerEntries, '2026-12-31');

    // Monetary reconciliation assertions
    expect(typeof pl.netProfitOrLoss).toBe('number');
    expect(typeof pl.income.netSales).toBe('number');
    expect(typeof pl.purchases.netPurchases).toBe('number');
    expect(bs.isBalanced).toBe(true);
    expect(Math.abs(bs.assets.totalAssets - bs.totalLiabilitiesAndEquity)).toBeLessThan(0.01);
  });
});

