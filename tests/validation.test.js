import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

describe('Phase 16A Step 3 — Centralized Backend Request Validation Suite', () => {
  let adminToken, adminUser;

  beforeAll(async () => {
    // 1. Ensure clean environment and create Admin user
    await prisma.session.deleteMany();
    await prisma.user.deleteMany();

    const hash = await bcrypt.hash('Admin@123456', 10);
    adminUser = await prisma.user.create({
      data: {
        username: 'admin_val',
        passwordHash: hash,
        fullName: 'Validation Admin',
        role: 'ADMIN',
        isActive: true,
      },
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin_val', password: 'Admin@123456' });
    adminToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------
  // Section 1: Standardized Error Payload Format
  // -------------------------------------------------------------
  describe('1. Standardized Error Payload Structure', () => {
    it('Should return HTTP 400 with { success: false, error, details } on validation error', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({}); // Missing username & password

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/^Validation error:/);
      expect(Array.isArray(res.body.details)).toBe(true);
      expect(res.body.details.length).toBeGreaterThan(0);
      expect(res.body.details[0].field).toBeDefined();
      expect(res.body.details[0].message).toBeDefined();
    });
  });

  // -------------------------------------------------------------
  // Section 2: Parameter & Reference ID Validation
  // -------------------------------------------------------------
  describe('2. Parameter & Reference ID Validation', () => {
    it('Should reject invalid UUID params for user endpoints with HTTP 400', async () => {
      const res = await request(app)
        .patch('/api/users/not-a-valid-uuid/deactivate')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/must be a valid UUID/i);
    });

    it('Should reject missing account IDs in invoice posting with HTTP 400', async () => {
      const res = await request(app)
        .post('/api/invoices/purchase')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          invoiceDate: '2026-09-22',
          items: [{ stockItemId: '11111111-1111-1111-1111-111111111111', quantity: 1, rate: 100 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/account ID is required/i);
    });
  });

  // -------------------------------------------------------------
  // Section 3: Date Format Validation
  // -------------------------------------------------------------
  describe('3. ISO 8601 Date Format Validation (YYYY-MM-DD)', () => {
    it('Should reject malformed date strings with HTTP 400', async () => {
      const res = await request(app)
        .get('/api/ledger?startDate=2026/09/22&endDate=invalid-date')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Expected YYYY-MM-DD/i);
    });

    it('Should reject non-existent calendar dates (e.g. 2026-02-31) with HTTP 400', async () => {
      const res = await request(app)
        .get('/api/ledger?startDate=2026-02-31')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Expected YYYY-MM-DD/i);
    });
  });

  // -------------------------------------------------------------
  // Section 4: Monetary Rates, Amounts & Quantities
  // -------------------------------------------------------------
  describe('4. Monetary Rates, Amounts & Quantities Range Validation', () => {
    it('Should reject negative or zero item rate/quantity in invoices with HTTP 400', async () => {
      const validUuid = '11111111-2222-3333-4444-555555555555';
      const res = await request(app)
        .post('/api/invoices/purchase')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          supplierAccountId: validUuid,
          purchaseAccountId: validUuid,
          invoiceDate: '2026-09-22',
          items: [{ stockItemId: validUuid, quantity: 0, rate: -50 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/positive number greater than 0/i);
    });

    it('Should reject negative line amounts in vouchers with HTTP 400', async () => {
      const validUuid = '11111111-2222-3333-4444-555555555555';
      const res = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherType: 'PV',
          voucherDate: '2026-09-22',
          lines: [{ accountId: validUuid, debit: -100, credit: 0 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/non-negative number/i);
    });

    it('Should reject unbalanced debit and credit line postings in vouchers with HTTP 400', async () => {
      const validUuid1 = '11111111-1111-1111-1111-111111111111';
      const validUuid2 = '22222222-2222-2222-2222-222222222222';
      const res = await request(app)
        .post('/api/vouchers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          voucherType: 'PV',
          voucherDate: '2026-09-22',
          lines: [
            { accountId: validUuid1, debit: 500, credit: 0 },
            { accountId: validUuid2, debit: 0, credit: 400 },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Unbalanced voucher posting/i);
    });
  });

  // -------------------------------------------------------------
  // Section 5: Strict Enum Validation & Field Whitelisting
  // -------------------------------------------------------------
  describe('5. Enum Validation & Field Whitelisting', () => {
    it('Should reject invalid UserRole values with HTTP 400', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: 'invalid_role_user',
          password: 'Password@1234',
          fullName: 'Test User',
          role: 'SUPER_ADMIN', // Invalid enum
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Invalid role/i);
    });

    it('Should reject attempts to update prohibited fields on account PATCH with HTTP 400', async () => {
      const validUuid = '11111111-2222-3333-4444-555555555555';
      const res = await request(app)
        .patch(`/api/accounts/${validUuid}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'New Account Name',
          code: '100100', // Prohibited field!
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Only updating the account name is permitted/i);
    });
  });
});
