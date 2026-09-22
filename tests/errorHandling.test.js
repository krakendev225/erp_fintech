import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { AuditService } from '../server/services/AuditService.js';

const prisma = new PrismaClient();

describe('Phase 16A Step 4 — Consistent Error Handling & System Audit Suite', () => {
  let adminToken, adminUser;

  beforeAll(async () => {
    await prisma.session.deleteMany();
    await prisma.user.deleteMany();
    await prisma.auditLog.deleteMany();
    await prisma.account.deleteMany({ where: { code: '999100' } });
    await prisma.stockItem.deleteMany({ where: { itemName: 'Audited Stock Item' } });

    const hash = await bcrypt.hash('Admin@123456', 10);
    adminUser = await prisma.user.create({
      data: {
        username: 'admin_err',
        passwordHash: hash,
        fullName: 'Error Test Admin',
        role: 'ADMIN',
        isActive: true,
      },
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin_err', password: 'Admin@123456' });
    adminToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------
  // Section 1: Standardized Error Status Codes & Payloads
  // -------------------------------------------------------------
  describe('1. Standardized Error Response Payloads (400, 401, 403, 404, 409, 500)', () => {
    it('Should return 400 with standardized payload on validation failure', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({});
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/^Validation error:/);
      expect(Array.isArray(res.body.details)).toBe(true);
    });

    it('Should return 401 with standardized payload on unauthenticated request', async () => {
      const res = await request(app).get('/api/accounts');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
    });

    it('Should return 403 with standardized payload on unauthorized role access', async () => {
      const viewUser = await prisma.user.create({
        data: {
          username: 'viewer_err',
          passwordHash: await bcrypt.hash('Password@1234', 10),
          fullName: 'Viewer Err',
          role: 'VIEWER',
          isActive: true,
        },
      });

      const viewLogin = await request(app)
        .post('/api/auth/login')
        .send({ username: 'viewer_err', password: 'Password@1234' });
      const viewToken = viewLogin.body.data.accessToken;

      const res = await request(app)
        .post('/api/accounts')
        .set('Authorization', `Bearer ${viewToken}`)
        .send({ code: '999909', name: 'Test Acc', accountType: 'ASSET', level: 'TYPE', normalBalance: 'DEBIT' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Forbidden/i);
    });

    it('Should return 404 for unknown API routes', async () => {
      const res = await request(app).get('/api/non-existent-endpoint');
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/not found/i);
    });

    it('Should return 400 for duplicate user creation attempts', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: 'admin_err', // Duplicate username
          password: 'Password@1234',
          fullName: 'Duplicate Admin',
          role: 'ADMIN',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/already taken/i);
    });

    it('Should conceal 500 error stack traces in production environment', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const mockReq = { method: 'GET', originalUrl: '/api/test' };
      const mockRes = {
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(data) {
          this.body = data;
          return this;
        },
      };

      const { errorHandler } = await import('../server/middleware/errorHandler.js');
      const error500 = new Error('Sensitive database internal error details');
      errorHandler(error500, mockReq, mockRes, () => {});

      expect(mockRes.statusCode).toBe(500);
      expect(mockRes.body.success).toBe(false);
      expect(mockRes.body.error).toBe('Internal server error. Please contact system administrator.');
      expect(mockRes.body.stack).toBeUndefined();

      process.env.NODE_ENV = originalEnv;
    });
  });

  // -------------------------------------------------------------
  // Section 2: PostgreSQL Audit Logging (AuditService)
  // -------------------------------------------------------------
  describe('2. Audit Logging System (AuditLog Records)', () => {
    it('Should record audit log entries in PostgreSQL for authentication events', async () => {
      const logs = await AuditService.getAuditLogs({ limit: 50 });
      expect(logs.length).toBeGreaterThan(0);
      const loginLog = logs.find((l) => l.action === 'LOGIN_SUCCESS' && l.username === 'admin_err');
      expect(loginLog).toBeDefined();
      expect(loginLog.username).toBe('admin_err');
      expect(loginLog.entity).toBe('User');
    });

    it('Should record audit log entries for User Rights mutations', async () => {
      const createRes = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: 'audited_user',
          password: 'Password@1234',
          fullName: 'Audited User',
          role: 'ACCOUNTANT',
        });
      expect(createRes.status).toBe(201);
      const createdUserId = createRes.body.data.id;

      const logs = await AuditService.getAuditLogs({ limit: 10, action: 'USER_CREATE' });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].entityId).toBe(createdUserId);
      expect(logs[0].username).toBe('admin_err');
    });

    it('Should record audit log entries for Chart of Accounts mutations', async () => {
      const accRes = await request(app)
        .post('/api/accounts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: '999100',
          name: 'Audited Test Account',
          accountType: 'EXPENSE',
          level: 'TYPE',
          normalBalance: 'DEBIT',
        });
      expect(accRes.status).toBe(200);

      const logs = await AuditService.getAuditLogs({ limit: 10, action: 'ACCOUNT_CREATE' });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].entityId).toBe(accRes.body.data.id);
    });

    it('Should record audit log entries for Stock Master mutations', async () => {
      const stockRes = await request(app)
        .post('/api/stock/items')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          itemName: 'Audited Stock Item',
          purchaseRate: 500,
          saleRate: 800,
        });
      expect(stockRes.status).toBe(201);

      const logs = await AuditService.getAuditLogs({ limit: 10, action: 'STOCK_ITEM_CREATE' });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].entityId).toBe(stockRes.body.data.id);
    });
  });
});
