import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { LedgerService } from '../server/services/LedgerService.js';

const prisma = new PrismaClient();

describe('Opening Balances Management Suite', () => {
  let adminToken;
  let accountantToken;
  let viewerToken;

  let assetAccount;
  let liabilityAccount;
  let controlAccount;

  beforeAll(async () => {
    // Cleanup opening balances, sessions, users created for test
    await prisma.openingBalance.deleteMany();
    await prisma.session.deleteMany();
    await prisma.user.deleteMany({
      where: { username: { in: ['ob_admin', 'ob_accountant', 'ob_viewer'] } },
    });

    const passHash = await bcrypt.hash('TestPass@123', 10);

    // Create Admin user
    const adminUser = await prisma.user.create({
      data: {
        username: 'ob_admin',
        passwordHash: passHash,
        fullName: 'OB Admin',
        role: 'ADMIN',
        isActive: true,
      },
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'ob_admin', password: 'TestPass@123' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    // Create Accountant user
    const accUser = await prisma.user.create({
      data: {
        username: 'ob_accountant',
        passwordHash: passHash,
        fullName: 'OB Accountant',
        role: 'ACCOUNTANT',
        isActive: true,
      },
    });

    const accLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'ob_accountant', password: 'TestPass@123' });
    expect(accLogin.status).toBe(200);
    accountantToken = accLogin.body.data.accessToken;

    // Create Viewer user
    const vUser = await prisma.user.create({
      data: {
        username: 'ob_viewer',
        passwordHash: passHash,
        fullName: 'OB Viewer',
        role: 'VIEWER',
        isActive: true,
      },
    });

    const vLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'ob_viewer', password: 'TestPass@123' });
    expect(vLogin.status).toBe(200);
    viewerToken = vLogin.body.data.accessToken;

    // Ensure control account exists
    controlAccount = await prisma.account.upsert({
      where: { code: '1110000_OB_TEST' },
      update: {},
      create: {
        code: '1110000_OB_TEST',
        name: 'Test Cash Control Account',
        level: 'CONTROL',
        accountType: 'ASSET',
        normalBalance: 'DEBIT',
        isActive: true,
      },
    });

    // Create 2 TRANSACTIONAL accounts
    assetAccount = await prisma.account.upsert({
      where: { code: '1110001_OB_TEST' },
      update: {},
      create: {
        code: '1110001_OB_TEST',
        name: 'Test Cash in Hand Txn',
        level: 'TRANSACTIONAL',
        accountType: 'ASSET',
        normalBalance: 'DEBIT',
        parentId: controlAccount.id,
        isActive: true,
      },
    });

    liabilityAccount = await prisma.account.upsert({
      where: { code: '2110001_OB_TEST' },
      update: {},
      create: {
        code: '2110001_OB_TEST',
        name: 'Test Accounts Payable Txn',
        level: 'TRANSACTIONAL',
        accountType: 'LIABILITY',
        normalBalance: 'CREDIT',
        isActive: true,
      },
    });
  });

  afterAll(async () => {
    await prisma.openingBalance.deleteMany();
    await prisma.session.deleteMany();
    await prisma.user.deleteMany({
      where: { username: { in: ['ob_admin', 'ob_accountant', 'ob_viewer'] } },
    });
    await prisma.account.deleteMany({
      where: { code: { in: ['1110000_OB_TEST', '1110001_OB_TEST', '2110001_OB_TEST'] } },
    });
    await prisma.$disconnect();
  });

  it('1. GET /api/opening-balances should return all transactional accounts with 0 initial balance', async () => {
    const res = await request(app)
      .get('/api/opening-balances?effectiveDate=2026-01-01')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);

    const assetItem = res.body.data.find((a) => a.accountId === assetAccount.id);
    expect(assetItem).toBeDefined();
    expect(assetItem.debit).toBe(0);
    expect(assetItem.credit).toBe(0);
  });

  it('2. POST /api/opening-balances single upsert should set opening balance', async () => {
    const res = await request(app)
      .post('/api/opening-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountId: assetAccount.id,
        effectiveDate: '2026-01-01',
        debit: 1500.5,
        credit: 0,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accountId).toBe(assetAccount.id);
    expect(res.body.data.debit).toBe(1500.5);

    // Verify snapshot replacement on subsequent update
    const updateRes = await request(app)
      .post('/api/opening-balances')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        accountId: assetAccount.id,
        effectiveDate: '2026-01-01',
        debit: 2000.0,
        credit: 0,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.debit).toBe(2000.0);
  });

  it('3. POST /api/opening-balances/bulk should save balanced entries atomically', async () => {
    const bulkRes = await request(app)
      .post('/api/opening-balances/bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        effectiveDate: '2026-01-01',
        entries: [
          { accountId: assetAccount.id, debit: 5000, credit: 0 },
          { accountId: liabilityAccount.id, debit: 0, credit: 5000 },
        ],
      });

    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.success).toBe(true);

    const checkRes = await request(app)
      .get('/api/opening-balances?effectiveDate=2026-01-01')
      .set('Authorization', `Bearer ${viewerToken}`);

    const assetItem = checkRes.body.data.find((a) => a.accountId === assetAccount.id);
    const liabItem = checkRes.body.data.find((a) => a.accountId === liabilityAccount.id);

    expect(assetItem.debit).toBe(5000);
    expect(liabItem.credit).toBe(5000);
  });

  it('4. POST /api/opening-balances/bulk should reject imbalanced total debit !== total credit', async () => {
    const res = await request(app)
      .post('/api/opening-balances/bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        effectiveDate: '2026-01-01',
        entries: [
          { accountId: assetAccount.id, debit: 5000, credit: 0 },
          { accountId: liabilityAccount.id, debit: 0, credit: 4000 },
        ],
      });

    expect(res.status).toBe(500); // Or error response handled by error handler
    expect(res.body.success).toBe(false);
  });

  it('5. Setting opening balance for non-TRANSACTIONAL account must be rejected', async () => {
    const res = await request(app)
      .post('/api/opening-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountId: controlAccount.id,
        effectiveDate: '2026-01-01',
        debit: 100,
        credit: 0,
      });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it('6. Validation failures for invalid date or negative amounts', async () => {
    const badDate = await request(app)
      .post('/api/opening-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountId: assetAccount.id,
        effectiveDate: '01-01-2026',
        debit: 100,
        credit: 0,
      });
    expect(badDate.status).toBe(400);

    const badAmount = await request(app)
      .post('/api/opening-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountId: assetAccount.id,
        effectiveDate: '2026-01-01',
        debit: -100,
        credit: 0,
      });
    expect(badAmount.status).toBe(400);
  });

  it('7. Role-based authorization controls', async () => {
    // VIEWER forbidden from mutation
    const res = await request(app)
      .post('/api/opening-balances')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        accountId: assetAccount.id,
        effectiveDate: '2026-01-01',
        debit: 100,
        credit: 0,
      });
    expect(res.status).toBe(403);
  });

  it('8. Verify Audit Logging for opening balance mutations', async () => {
    const logs = await prisma.auditLog.findMany({
      where: {
        entity: 'OpeningBalance',
      },
    });
    expect(logs.length).toBeGreaterThan(0);
  });

  it('9. Verify integration with LedgerService.getGeneralLedger', async () => {
    const ledger = await LedgerService.getGeneralLedger(
      assetAccount.id,
      '2026-01-01',
      '2026-12-31'
    );

    expect(ledger.account.id).toBe(assetAccount.id);
    expect(ledger.openingBalance.debit).toBe(5000);
    expect(ledger.openingBalance.credit).toBe(0);
  });
});
