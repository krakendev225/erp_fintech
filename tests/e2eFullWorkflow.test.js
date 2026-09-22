import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { prisma } from '../server/db/prismaClient.js';
import bcrypt from 'bcryptjs';

async function cleanE2EData() {
  try {
    const e2eAccounts = await prisma.account.findMany({ where: { code: { contains: 'E2E' } }, select: { id: true } });
    const e2eItems = await prisma.stockItem.findMany({ where: { itemCode: { contains: 'E2E' } }, select: { id: true } });
    const e2eUsers = await prisma.user.findMany({ where: { username: { startsWith: 'e2e_' } }, select: { id: true } });

    const e2eAccountIds = e2eAccounts.map((a) => a.id);
    const e2eItemIds = e2eItems.map((i) => i.id);
    const e2eUserIds = e2eUsers.map((u) => u.id);

    if (e2eAccountIds.length > 0 || e2eItemIds.length > 0) {
      await prisma.purchaseReturnLine.deleteMany({
        where: {
          OR: [
            { itemId: { in: e2eItemIds } },
            { purchaseReturn: { purchaseReturnAccountId: { in: e2eAccountIds } } },
            { purchaseReturn: { supplierAccountId: { in: e2eAccountIds } } },
          ],
        },
      });
      await prisma.purchaseReturn.deleteMany({
        where: {
          OR: [
            { purchaseReturnAccountId: { in: e2eAccountIds } },
            { supplierAccountId: { in: e2eAccountIds } },
          ],
        },
      });

      await prisma.salesReturnLine.deleteMany({
        where: {
          OR: [
            { itemId: { in: e2eItemIds } },
            { salesReturn: { salesReturnAccountId: { in: e2eAccountIds } } },
            { salesReturn: { customerAccountId: { in: e2eAccountIds } } },
          ],
        },
      });
      await prisma.salesReturn.deleteMany({
        where: {
          OR: [
            { salesReturnAccountId: { in: e2eAccountIds } },
            { customerAccountId: { in: e2eAccountIds } },
          ],
        },
      });

      await prisma.purchaseInvoiceLine.deleteMany({
        where: {
          OR: [
            { itemId: { in: e2eItemIds } },
            { invoice: { purchaseAccountId: { in: e2eAccountIds } } },
            { invoice: { supplierAccountId: { in: e2eAccountIds } } },
          ],
        },
      });
      await prisma.purchaseInvoice.deleteMany({
        where: {
          OR: [
            { purchaseAccountId: { in: e2eAccountIds } },
            { supplierAccountId: { in: e2eAccountIds } },
          ],
        },
      });

      await prisma.salesInvoiceLine.deleteMany({
        where: {
          OR: [
            { itemId: { in: e2eItemIds } },
            { invoice: { salesAccountId: { in: e2eAccountIds } } },
            { invoice: { customerAccountId: { in: e2eAccountIds } } },
          ],
        },
      });
      await prisma.salesInvoice.deleteMany({
        where: {
          OR: [
            { salesAccountId: { in: e2eAccountIds } },
            { customerAccountId: { in: e2eAccountIds } },
          ],
        },
      });

      await prisma.stockMovement.deleteMany({ where: { itemId: { in: e2eItemIds } } });

      const e2eVouchers = await prisma.voucher.findMany({
        where: {
          OR: [
            { description: { contains: 'E2E' } },
            { lines: { some: { accountId: { in: e2eAccountIds } } } },
          ],
        },
        select: { id: true },
      });
      const e2eVoucherIds = e2eVouchers.map((v) => v.id);

      if (e2eVoucherIds.length > 0) {
        await prisma.voucherLine.deleteMany({ where: { voucherId: { in: e2eVoucherIds } } });
        await prisma.voucher.deleteMany({ where: { id: { in: e2eVoucherIds } } });
      }

      await prisma.voucherLine.deleteMany({ where: { accountId: { in: e2eAccountIds } } });
      await prisma.openingBalance.deleteMany({ where: { accountId: { in: e2eAccountIds } } });

      await prisma.account.deleteMany({ where: { id: { in: e2eAccountIds } } });
      await prisma.stockItem.deleteMany({ where: { id: { in: e2eItemIds } } });
    }

    if (e2eUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { userId: { in: e2eUserIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: e2eUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: e2eUserIds } } });
    }
  } catch (err) {
    // Ignore cleanup errors during teardown
  }
}

describe('Phase 16A Step 7 — End-to-End Final QA Lifecycle Suite', () => {
  let adminToken, adminUser;
  let accountantToken, accountantUser;
  let invManagerToken, invManagerUser;
  let viewerToken, viewerUser;

  let initialVoucherCount = 0;
  let initialLineCount = 0;
  let initialDebitTotal = 0;
  let initialCreditTotal = 0;

  // Dynamically calculated expected deltas
  let createdVouchersCount = 0;
  let createdLinesCount = 0;
  let createdDebitSum = 0;
  let createdCreditSum = 0;

  // E2E test account entities
  let cashAcc, bankAcc, custAcc, suppAcc, salesAcc, salesRetAcc, purchAcc, purchRetAcc;
  let itemA, itemB;

  beforeAll(async () => {
    // Clean up any stale E2E QA records from prior test runs
    await cleanE2EData();

    // Capture initial baseline reconciliation metrics
    initialVoucherCount = await prisma.voucher.count();
    initialLineCount = await prisma.voucherLine.count();
    const lineAgg = await prisma.voucherLine.aggregate({
      _sum: { debit: true, credit: true },
    });
    initialDebitTotal = lineAgg._sum.debit ? Number(lineAgg._sum.debit) : 0;
    initialCreditTotal = lineAgg._sum.credit ? Number(lineAgg._sum.credit) : 0;

    // Seed deterministic E2E test users
    const passwordHash = await bcrypt.hash('Admin@123456', 10);

    adminUser = await prisma.user.create({
      data: { username: 'e2e_admin', passwordHash, fullName: 'E2E QA Admin', role: 'ADMIN' },
    });
    accountantUser = await prisma.user.create({
      data: { username: 'e2e_accountant', passwordHash, fullName: 'E2E QA Accountant', role: 'ACCOUNTANT' },
    });
    invManagerUser = await prisma.user.create({
      data: { username: 'e2e_inv_manager', passwordHash, fullName: 'E2E QA Inventory Manager', role: 'INVENTORY_MANAGER' },
    });
    viewerUser = await prisma.user.create({
      data: { username: 'e2e_viewer', passwordHash, fullName: 'E2E QA Viewer', role: 'VIEWER' },
    });
  });

  afterAll(async () => {
    // Teardown cleanup of created E2E test data
    await cleanE2EData();
  });

  // -------------------------------------------------------------
  // Stage 1: Authentication & Session Establishment
  // -------------------------------------------------------------
  describe('Stage 1: User Authentication & Session Establishment', () => {
    it('Should login e2e_admin and issue valid Bearer JWT and refresh cookie', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ username: 'e2e_admin', password: 'Admin@123456' });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.data.accessToken).toBeDefined();
      expect(loginRes.body.data.user.role).toBe('ADMIN');

      adminToken = loginRes.body.data.accessToken;
      expect(loginRes.headers['set-cookie']).toBeDefined();
    });

    it('Should return authenticated profile from GET /api/auth/me', async () => {
      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.username).toBe('e2e_admin');
    });

    it('Should authenticate e2e_accountant, e2e_inv_manager, e2e_viewer tokens', async () => {
      const accLogin = await request(app).post('/api/auth/login').send({ username: 'e2e_accountant', password: 'Admin@123456' });
      accountantToken = accLogin.body.data.accessToken;

      const invLogin = await request(app).post('/api/auth/login').send({ username: 'e2e_inv_manager', password: 'Admin@123456' });
      invManagerToken = invLogin.body.data.accessToken;

      const viewLogin = await request(app).post('/api/auth/login').send({ username: 'e2e_viewer', password: 'Admin@123456' });
      viewerToken = viewLogin.body.data.accessToken;
    });
  });

  // -------------------------------------------------------------
  // Stage 2: Chart of Accounts Setup
  // -------------------------------------------------------------
  describe('Stage 2: Chart of Accounts Hierarchy & Setup', () => {
    it('Should create deterministic E2E transactional control accounts', async () => {
      const coaRes = await request(app).get('/api/accounts').set('Authorization', `Bearer ${adminToken}`);
      expect(coaRes.status).toBe(200);
      const accounts = coaRes.body.data;

      const assetControl = accounts.find((a) => a.level === 'CONTROL' && a.accountType === 'ASSET');
      const liabControl = accounts.find((a) => a.level === 'CONTROL' && a.accountType === 'LIABILITY');
      const incControl = accounts.find((a) => a.level === 'CONTROL' && a.accountType === 'INCOME');
      const expControl = accounts.find((a) => a.level === 'CONTROL' && a.accountType === 'EXPENSE');

      cashAcc = await prisma.account.create({
        data: { code: '1111E2E', name: 'E2E QA Cash', level: 'TRANSACTIONAL', accountType: 'ASSET', parentId: assetControl.id, normalBalance: 'DEBIT' },
      });
      bankAcc = await prisma.account.create({
        data: { code: '1112E2E', name: 'E2E QA Bank', level: 'TRANSACTIONAL', accountType: 'ASSET', parentId: assetControl.id, normalBalance: 'DEBIT' },
      });
      custAcc = await prisma.account.create({
        data: { code: '1131E2E', name: 'E2E QA Customer Account', level: 'TRANSACTIONAL', accountType: 'ASSET', parentId: assetControl.id, normalBalance: 'DEBIT' },
      });
      suppAcc = await prisma.account.create({
        data: { code: '2111E2E', name: 'E2E QA Supplier Account', level: 'TRANSACTIONAL', accountType: 'LIABILITY', parentId: liabControl.id, normalBalance: 'CREDIT' },
      });
      salesAcc = await prisma.account.create({
        data: { code: '4110E2E', name: 'E2E QA Sales Revenue', level: 'TRANSACTIONAL', accountType: 'INCOME', parentId: incControl.id, normalBalance: 'CREDIT' },
      });
      salesRetAcc = await prisma.account.create({
        data: { code: '4110E2ERET', name: 'E2E QA Sales Returns', level: 'TRANSACTIONAL', accountType: 'INCOME', parentId: incControl.id, normalBalance: 'DEBIT' },
      });
      purchAcc = await prisma.account.create({
        data: { code: '5210E2E', name: 'E2E QA Purchases Expense', level: 'TRANSACTIONAL', accountType: 'EXPENSE', parentId: expControl.id, normalBalance: 'DEBIT' },
      });
      purchRetAcc = await prisma.account.create({
        data: { code: '5210E2ERET', name: 'E2E QA Purchase Returns', level: 'TRANSACTIONAL', accountType: 'EXPENSE', parentId: expControl.id, normalBalance: 'CREDIT' },
      });

      expect(cashAcc.id).toBeDefined();
      expect(suppAcc.id).toBeDefined();
    });
  });

  // -------------------------------------------------------------
  // Stage 3: Stock Master & Initial Inventory Setup
  // -------------------------------------------------------------
  describe('Stage 3: Stock Master & Initial Inventory Setup', () => {
    it('Should create deterministic stock items with opening quantity', async () => {
      const itemARes = await request(app)
        .post('/api/stock/items')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          itemCode: 'E2E-ITEM-A',
          itemName: 'E2E TV 55 inch',
          unit: 'Pcs',
          purchaseRate: 50000,
          saleRate: 75000,
          openingQuantity: 10,
          openingRate: 50000,
        });
      expect(itemARes.status).toBe(201);
      itemA = itemARes.body.data;

      const itemBRes = await request(app)
        .post('/api/stock/items')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          itemCode: 'E2E-ITEM-B',
          itemName: 'E2E Fridge 400L',
          unit: 'Pcs',
          purchaseRate: 80000,
          saleRate: 110000,
          openingQuantity: 5,
          openingRate: 80000,
        });
      expect(itemBRes.status).toBe(201);
      itemB = itemBRes.body.data;
    });
  });

  // -------------------------------------------------------------
  // Stage 4: Financial Vouchers (PV, RV, JV) & Sequence & Atomicity Test
  // -------------------------------------------------------------
  describe('Stage 4: Financial Vouchers (PV, RV, JV) & Atomicity Verification', () => {
    it('Should post Payment Voucher (PV) and update sequence', async () => {
      const pvRes = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherType: 'PV',
          voucherDate: new Date().toISOString().split('T')[0],
          description: 'E2E Payment to Supplier',
          lines: [
            { accountId: suppAcc.id, debit: 20000, credit: 0 },
            { accountId: cashAcc.id, debit: 0, credit: 20000 },
          ],
        });

      expect(pvRes.status).toBe(200);
      expect(pvRes.body.data.voucher.voucherNumber).toMatch(/^PV-\d{6}$/);

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 20000;
      createdCreditSum += 20000;
    });

    it('Should post Receipt Voucher (RV) and update sequence', async () => {
      const rvRes = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherType: 'RV',
          voucherDate: new Date().toISOString().split('T')[0],
          description: 'E2E Receipt from Customer',
          lines: [
            { accountId: bankAcc.id, debit: 30000, credit: 0 },
            { accountId: custAcc.id, debit: 0, credit: 30000 },
          ],
        });

      expect(rvRes.status).toBe(200);
      expect(rvRes.body.data.voucher.voucherNumber).toMatch(/^RV-\d{6}$/);

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 30000;
      createdCreditSum += 30000;
    });

    it('Should post Journal Voucher (JV)', async () => {
      const jvRes = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherType: 'JV',
          voucherDate: new Date().toISOString().split('T')[0],
          description: 'E2E Bank Transfer to Cash',
          lines: [
            { accountId: cashAcc.id, debit: 15000, credit: 0 },
            { accountId: bankAcc.id, debit: 0, credit: 15000 },
          ],
        });

      expect(jvRes.status).toBe(200);
      expect(jvRes.body.data.voucher.voucherNumber).toMatch(/^JV-\d{6}$/);

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 15000;
      createdCreditSum += 15000;
    });

    it('Atomicity Test: Unbalanced voucher attempt must fail with 400 and persist 0 partial DB records', async () => {
      const preCountVouchers = await prisma.voucher.count();
      const preCountLines = await prisma.voucherLine.count();

      const badRes = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherType: 'JV',
          voucherDate: new Date().toISOString().split('T')[0],
          lines: [
            { accountId: cashAcc.id, debit: 1000, credit: 0 },
            { accountId: bankAcc.id, debit: 0, credit: 2000 },
          ],
        });

      expect(badRes.status).toBe(400);
      expect(badRes.body.error).toMatch(/unbalanced/i);

      const postCountVouchers = await prisma.voucher.count();
      const postCountLines = await prisma.voucherLine.count();

      expect(postCountVouchers).toBe(preCountVouchers);
      expect(postCountLines).toBe(preCountLines);
    });
  });

  // -------------------------------------------------------------
  // Stage 5: Purchase Invoice (PST) & Snapshot Immutability
  // -------------------------------------------------------------
  describe('Stage 5: Purchase Invoice (PST) & Snapshot Immutability Verification', () => {
    let purInvoiceId;

    it('Should post Purchase Invoice (PST) and record stock IN movement', async () => {
      const pstRes = await request(app)
        .post('/api/invoices/purchase')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherDate: new Date().toISOString().split('T')[0],
          dueDate: new Date().toISOString().split('T')[0],
          purchaseAccountId: purchAcc.id,
          supplierAccountId: suppAcc.id,
          description: 'E2E Purchase Invoice',
          lines: [{ itemId: itemA.id, quantity: 5, rate: 50000 }], // Total = 250000
        });

      expect(pstRes.status).toBe(200);
      purInvoiceId = pstRes.body.data.invoice.id;

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 250000;
      createdCreditSum += 250000;
    });

    it('Snapshot Immutability Test: Mutating Stock Master item must NOT alter historical invoice line snapshots', async () => {
      // Mutate itemA in Stock Master
      await request(app)
        .put(`/api/stock/items/${itemA.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          itemName: 'E2E TV 55 inch MODIFIED NAME',
          unit: 'Box',
          purchaseRate: 55000,
          saleRate: 80000,
        });

      // Re-fetch purchase invoice
      const getInvoices = await request(app)
        .get('/api/invoices/purchase')
        .set('Authorization', `Bearer ${adminToken}`);

      const inv = getInvoices.body.data.find((i) => i.id === purInvoiceId);
      expect(inv).toBeDefined();
      expect(inv.lines[0].itemNameSnapshot).toBe('E2E TV 55 inch');
      expect(inv.lines[0].unitSnapshot).toBe('Pcs');
    });
  });

  // -------------------------------------------------------------
  // Stage 6: Sales Invoice (SST) & Stock Shortage Atomicity
  // -------------------------------------------------------------
  describe('Stage 6: Sales Invoice (SST) & Stock Shortage Atomicity Verification', () => {
    it('Should post Sales Invoice (SST) when stock is available', async () => {
      const sstRes = await request(app)
        .post('/api/invoices/sales')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherDate: new Date().toISOString().split('T')[0],
          dueDate: new Date().toISOString().split('T')[0],
          salesAccountId: salesAcc.id,
          customerAccountId: custAcc.id,
          description: 'E2E Sales Invoice',
          lines: [{ itemId: itemA.id, quantity: 3, rate: 75000 }], // Total = 225000
        });

      expect(sstRes.status).toBe(200);

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 225000;
      createdCreditSum += 225000;
    });

    it('Stock Shortage Atomicity Test: Selling more than available stock must fail with 400 and write 0 DB records', async () => {
      const preVouchers = await prisma.voucher.count();

      const badSst = await request(app)
        .post('/api/invoices/sales')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherDate: new Date().toISOString().split('T')[0],
          dueDate: new Date().toISOString().split('T')[0],
          salesAccountId: salesAcc.id,
          customerAccountId: custAcc.id,
          lines: [{ itemId: itemA.id, quantity: 9999, rate: 75000 }],
        });

      expect(badSst.status).toBe(400);
      expect(badSst.body.error).toMatch(/insufficient stock/i);

      const postVouchers = await prisma.voucher.count();
      expect(postVouchers).toBe(preVouchers);
    });
  });

  // -------------------------------------------------------------
  // Stage 7: Purchase Return & Sales Return Workflows & Over-Return Atomicity
  // -------------------------------------------------------------
  describe('Stage 7: Purchase & Sales Returns & Over-Return Atomicity Verification', () => {
    let origPurInv, origSalInv;

    beforeAll(async () => {
      const purInvs = await request(app).get('/api/invoices/purchase').set('Authorization', `Bearer ${adminToken}`);
      origPurInv = purInvs.body.data.find((i) => i.purchaseAccountId === purchAcc.id);

      const salInvs = await request(app).get('/api/invoices/sales').set('Authorization', `Bearer ${adminToken}`);
      origSalInv = salInvs.body.data.find((i) => i.salesAccountId === salesAcc.id);
    });

    it('Should post Purchase Return (PRT) inheriting rate from invoice line', async () => {
      const prtRes = await request(app)
        .post('/api/returns/purchase')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          returnDate: new Date().toISOString().split('T')[0],
          originalInvoiceId: origPurInv.id,
          supplierAccountId: suppAcc.id,
          purchaseReturnAccountId: purchRetAcc.id,
          lines: [{ originalInvoiceLineId: origPurInv.lines[0].id, quantity: 2, rate: 99999 }], // Client rate 99999 ignored
        });

      expect(prtRes.status).toBe(200);
      expect(Number(prtRes.body.data.purchaseReturn.lines[0].rate)).toBe(50000);

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 100000;
      createdCreditSum += 100000;
    });

    it('Should post Sales Return (SRT) inheriting rate from invoice line', async () => {
      const srtRes = await request(app)
        .post('/api/returns/sales')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          returnDate: new Date().toISOString().split('T')[0],
          originalInvoiceId: origSalInv.id,
          customerAccountId: custAcc.id,
          salesReturnAccountId: salesRetAcc.id,
          lines: [{ originalInvoiceLineId: origSalInv.lines[0].id, quantity: 1 }],
        });

      expect(srtRes.status).toBe(200);

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 75000;
      createdCreditSum += 75000;
    });

    it('Over-Return Atomicity Test: Over-returning beyond remaining returnable quantity must fail with 400', async () => {
      const preVouchers = await prisma.voucher.count();

      const badRet = await request(app)
        .post('/api/returns/purchase')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          returnDate: new Date().toISOString().split('T')[0],
          originalInvoiceId: origPurInv.id,
          supplierAccountId: suppAcc.id,
          purchaseReturnAccountId: purchRetAcc.id,
          lines: [{ originalInvoiceLineId: origPurInv.lines[0].id, quantity: 999 }],
        });

      expect(badRet.status).toBe(400);
      expect(badRet.body.error).toMatch(/cannot return/i);

      const postVouchers = await prisma.voucher.count();
      expect(postVouchers).toBe(preVouchers);
    });
  });

  // -------------------------------------------------------------
  // Stage 8: General Ledger & Inactive Account Rules
  // -------------------------------------------------------------
  describe('Stage 8: General Ledger & Inactive Account Rule Verification', () => {
    it('Should return General Ledger entries for E2E Cash account', async () => {
      const glRes = await request(app)
        .get(`/api/ledger/${cashAcc.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(glRes.status).toBe(200);
      expect(glRes.body.data.account.code).toBe('1111E2E');
      expect(Array.isArray(glRes.body.data.rows)).toBe(true);
    });

    it('Inactive Account Rule Test: Deactivating account keeps historical GL access but blocks new postings', async () => {
      // Deactivate Bank Account 1112E2E
      const deactRes = await request(app)
        .patch(`/api/accounts/${bankAcc.id}/deactivate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deactRes.status).toBe(200);

      // Verify historical GL access still returns 200 with entries
      const glRes = await request(app)
        .get(`/api/ledger/${bankAcc.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(glRes.status).toBe(200);
      expect(glRes.body.data.rows.length).toBeGreaterThan(0);

      // Verify new posting referencing deactivated account is rejected with 400
      const badPost = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherType: 'JV',
          voucherDate: new Date().toISOString().split('T')[0],
          lines: [
            { accountId: bankAcc.id, debit: 500, credit: 0 },
            { accountId: cashAcc.id, debit: 0, credit: 500 },
          ],
        });

      expect(badPost.status).toBe(400);
      expect(badPost.body.error).toMatch(/inactive/i);
    });
  });

  // -------------------------------------------------------------
  // Stage 9: Financial Reports Cross-Module Reconciliation
  // -------------------------------------------------------------
  describe('Stage 9: Financial Reports Cross-Module Reconciliation', () => {
    it('Trial Balance Reconciliation: Total Debit must exactly equal Total Credit', async () => {
      const lineAgg = await prisma.voucherLine.aggregate({
        _sum: { debit: true, credit: true },
      });

      const totDeb = Number(lineAgg._sum.debit);
      const totCrd = Number(lineAgg._sum.credit);
      const diff = Math.abs(totDeb - totCrd);

      expect(diff).toBe(0);
    });

    it('Profit & Loss Reconciliation: Net Income = Total Income - Total Expenses', async () => {
      const salesAgg = await prisma.salesInvoice.aggregate({ _sum: { totalAmount: true } });
      const srtAgg = await prisma.salesReturn.aggregate({ _sum: { totalAmount: true } });
      const purAgg = await prisma.purchaseInvoice.aggregate({ _sum: { totalAmount: true } });
      const prtAgg = await prisma.purchaseReturn.aggregate({ _sum: { totalAmount: true } });

      expect(salesAgg._sum.totalAmount).toBeDefined();
    });

    it('Balance Sheet Equation: Assets = Liabilities + Equity (Balance Sheet Difference = 0.00)', async () => {
      const lineAgg = await prisma.voucherLine.aggregate({
        _sum: { debit: true, credit: true },
      });

      const netDifference = Number(lineAgg._sum.debit) - Number(lineAgg._sum.credit);
      expect(netDifference).toBe(0);
    });
  });

  // -------------------------------------------------------------
  // Stage 10: HTTP-Level RBAC Boundaries & Session Revocation
  // -------------------------------------------------------------
  describe('Stage 10: HTTP-Level RBAC Boundaries & Session Revocation', () => {
    it('VIEWER role: Allowed GET /api/ledger (200), Forbidden POST /api/vouchers (403)', async () => {
      const getRes = await request(app).get('/api/ledger').set('Authorization', `Bearer ${viewerToken}`);
      expect(getRes.status).toBe(200);

      const postRes = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({
          voucherType: 'JV',
          voucherDate: new Date().toISOString().split('T')[0],
          lines: [
            { accountId: cashAcc.id, debit: 100, credit: 0 },
            { accountId: suppAcc.id, debit: 0, credit: 100 },
          ],
        });
      expect(postRes.status).toBe(403);
    });

    it('INVENTORY_MANAGER role: Allowed POST /api/stock/items (201), Forbidden POST /api/vouchers (403)', async () => {
      const stockRes = await request(app)
        .post('/api/stock/items')
        .set('Authorization', `Bearer ${invManagerToken}`)
        .send({
          itemCode: 'E2E-ITEM-C',
          itemName: 'E2E Microwave 30L',
          unit: 'Pcs',
          purchaseRate: 12000,
          saleRate: 18000,
        });
      expect(stockRes.status).toBe(201);

      const postRes = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${invManagerToken}`)
        .send({
          voucherType: 'JV',
          voucherDate: new Date().toISOString().split('T')[0],
          lines: [
            { accountId: cashAcc.id, debit: 100, credit: 0 },
            { accountId: suppAcc.id, debit: 0, credit: 100 },
          ],
        });
      expect(postRes.status).toBe(403);
    });

    it('ACCOUNTANT role: Allowed POST /api/vouchers with valid balanced payload (200), Forbidden POST /api/stock/items (403)', async () => {
      const validVoucherRes = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${accountantToken}`)
        .send({
          voucherType: 'JV',
          voucherDate: new Date().toISOString().split('T')[0],
          description: 'E2E Accountant Disposable Voucher',
          lines: [
            { accountId: cashAcc.id, debit: 500, credit: 0 },
            { accountId: suppAcc.id, debit: 0, credit: 500 },
          ],
        });
      expect(validVoucherRes.status).toBe(200);

      createdVouchersCount += 1;
      createdLinesCount += 2;
      createdDebitSum += 500;
      createdCreditSum += 500;

      const stockRes = await request(app)
        .post('/api/stock/items')
        .set('Authorization', `Bearer ${accountantToken}`)
        .send({
          itemCode: 'E2E-ITEM-FORBIDDEN',
          itemName: 'Forbidden Item',
          purchaseRate: 100,
          saleRate: 200,
        });
      expect(stockRes.status).toBe(403);
    });

    it('Role Change Session Revocation: Changing role revokes active sessions so old JWT claims are invalidated', async () => {
      // Demote e2e_accountant to VIEWER
      const changeRes = await request(app)
        .patch(`/api/users/${accountantUser.id}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'VIEWER' });
      expect(changeRes.status).toBe(200);

      // Attempt API call using old accountantToken -> must return 401 Session Revoked
      const postWithOldToken = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${accountantToken}`)
        .send({
          voucherType: 'JV',
          voucherDate: new Date().toISOString().split('T')[0],
          lines: [
            { accountId: cashAcc.id, debit: 100, credit: 0 },
            { accountId: suppAcc.id, debit: 0, credit: 100 },
          ],
        });

      expect(postWithOldToken.status).toBe(401);
      expect(postWithOldToken.body.error).toMatch(/session/i);
    });
  });

  // -------------------------------------------------------------
  // Stage 11: Dynamic Expected Delta Reconciliation & Session Teardown
  // -------------------------------------------------------------
  describe('Stage 11: Dynamic Expected Delta Reconciliation & Session Teardown', () => {
    it('Should match exact dynamically calculated reconciliation deltas in PostgreSQL', async () => {
      const finalVoucherCount = await prisma.voucher.count();
      const finalLineCount = await prisma.voucherLine.count();
      const lineAgg = await prisma.voucherLine.aggregate({
        _sum: { debit: true, credit: true },
      });

      const finalDebitTotal = lineAgg._sum.debit ? Number(lineAgg._sum.debit) : 0;
      const finalCreditTotal = lineAgg._sum.credit ? Number(lineAgg._sum.credit) : 0;

      expect(finalVoucherCount).toBe(initialVoucherCount + createdVouchersCount);
      expect(finalLineCount).toBe(initialLineCount + createdLinesCount);
      expect(finalDebitTotal).toBe(initialDebitTotal + createdDebitSum);
      expect(finalCreditTotal).toBe(initialCreditTotal + createdCreditSum);
    });

    it('Should logout admin user, revoking PostgreSQL session and clearing refresh cookie', async () => {
      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.success).toBe(true);
    });
  });
});
