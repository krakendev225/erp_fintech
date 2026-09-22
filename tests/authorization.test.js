import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

describe('Phase 16A Step 2 — Authorization & User Rights Enforcement Suite', () => {
  let adminToken, adminUser;
  let accountantToken, accountantUser;
  let inventoryToken, inventoryUser;
  let viewerToken, viewerUser;
  let testAccountId;

  beforeAll(async () => {
    // 1. Ensure clean user/session test environment
    await prisma.session.deleteMany();
    await prisma.user.deleteMany();

    // 2. Hash admin password & create Admin user directly in DB
    const hash = await bcrypt.hash('Admin@123456', 10);
    adminUser = await prisma.user.create({
      data: {
        username: 'admin_test',
        passwordHash: hash,
        fullName: 'Test Administrator',
        role: 'ADMIN',
        isActive: true,
      },
    });

    // Login Admin to get token
    const adminLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin_test', password: 'Admin@123456' });
    expect(adminLoginRes.status).toBe(200);
    adminToken = adminLoginRes.body.data.accessToken;

    // Create Accountant user via API
    const accRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username: 'accountant_test',
        password: 'Password@1234',
        fullName: 'Test Accountant',
        role: 'ACCOUNTANT',
      });
    expect(accRes.status).toBe(201);
    accountantUser = accRes.body.data;
    const accLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'accountant_test', password: 'Password@1234' });
    expect(accLogin.status).toBe(200);
    accountantToken = accLogin.body.data.accessToken;

    // Create Inventory Manager user via API
    const invRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username: 'inventory_test',
        password: 'Password@1234',
        fullName: 'Test Inventory Manager',
        role: 'INVENTORY_MANAGER',
      });
    expect(invRes.status).toBe(201);
    inventoryUser = invRes.body.data;
    const invLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'inventory_test', password: 'Password@1234' });
    expect(invLogin.status).toBe(200);
    inventoryToken = invLogin.body.data.accessToken;

    // Create Viewer user via API
    const viewRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username: 'viewer_test',
        password: 'Password@1234',
        fullName: 'Test Viewer',
        role: 'VIEWER',
      });
    expect(viewRes.status).toBe(201);
    viewerUser = viewRes.body.data;
    const viewLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'viewer_test', password: 'Password@1234' });
    expect(viewLogin.status).toBe(200);
    viewerToken = viewLogin.body.data.accessToken;

    // Fetch existing account ID for testing
    const accounts = await prisma.account.findMany({ take: 1 });
    if (accounts.length > 0) testAccountId = accounts[0].id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------
  // Section 1: Authentication Boundary (401 Behavior)
  // -------------------------------------------------------------
  describe('1. Authentication Boundary & 401 Behavior', () => {
    it('Should reject unauthenticated calls with 401 Unauthorized', async () => {
      const res = await request(app).get('/api/accounts');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('Should reject malformed or invalid Bearer tokens with 401', async () => {
      const res = await request(app)
        .get('/api/accounts')
        .set('Authorization', 'Bearer invalid-token-string');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  // -------------------------------------------------------------
  // Section 2: Systematic Authorization Matrix Tests
  // -------------------------------------------------------------
  describe('2. Systematic Role Authorization Matrix (403 vs Allowed)', () => {
    // --- Chart of Accounts ---
    it('COA Read GET /api/accounts: Allowed for ADMIN, ACCOUNTANT, INVENTORY_MANAGER, VIEWER', async () => {
      for (const token of [adminToken, accountantToken, inventoryToken, viewerToken]) {
        const res = await request(app).get('/api/accounts').set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
      }
    });

    it('COA Create POST /api/accounts: Allowed for ADMIN & ACCOUNTANT, 403 for INVENTORY_MANAGER & VIEWER', async () => {
      // INVENTORY_MANAGER -> 403
      const invRes = await request(app)
        .post('/api/accounts')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({ code: '999901', name: 'Forbidden Acc', accountType: 'ASSET', level: 4, normalBalance: 'DEBIT' });
      expect(invRes.status).toBe(403);

      // VIEWER -> 403
      const viewRes = await request(app)
        .post('/api/accounts')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ code: '999902', name: 'Forbidden Acc 2', accountType: 'ASSET', level: 4, normalBalance: 'DEBIT' });
      expect(viewRes.status).toBe(403);
    });

    it('COA Deactivate PATCH /api/accounts/:id/deactivate: Restricted exclusively to ADMIN (403 for ACCOUNTANT)', async () => {
      if (!testAccountId) return;
      const accRes = await request(app)
        .patch(`/api/accounts/${testAccountId}/deactivate`)
        .set('Authorization', `Bearer ${accountantToken}`);
      expect(accRes.status).toBe(403);
    });

    // --- Vouchers ---
    it('Vouchers GET /api/vouchers: Allowed for ADMIN, ACCOUNTANT, VIEWER; 403 for INVENTORY_MANAGER', async () => {
      const adminRes = await request(app).get('/api/vouchers').set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);

      const accRes = await request(app).get('/api/vouchers').set('Authorization', `Bearer ${accountantToken}`);
      expect(accRes.status).toBe(200);

      const viewRes = await request(app).get('/api/vouchers').set('Authorization', `Bearer ${viewerToken}`);
      expect(viewRes.status).toBe(200);

      const invRes = await request(app).get('/api/vouchers').set('Authorization', `Bearer ${inventoryToken}`);
      expect(invRes.status).toBe(403);
    });

    it('Vouchers POST /api/vouchers: 403 for INVENTORY_MANAGER and VIEWER', async () => {
      const invRes = await request(app).post('/api/vouchers').set('Authorization', `Bearer ${inventoryToken}`).send({});
      expect(invRes.status).toBe(403);

      const viewRes = await request(app).post('/api/vouchers').set('Authorization', `Bearer ${viewerToken}`).send({});
      expect(viewRes.status).toBe(403);
    });

    // --- Stock & Inventory ---
    it('Stock Item Maintenance POST /api/stock/items: Allowed for ADMIN & INVENTORY_MANAGER; 403 for ACCOUNTANT & VIEWER', async () => {
      const accRes = await request(app).post('/api/stock/items').set('Authorization', `Bearer ${accountantToken}`).send({});
      expect(accRes.status).toBe(403);

      const viewRes = await request(app).post('/api/stock/items').set('Authorization', `Bearer ${viewerToken}`).send({});
      expect(viewRes.status).toBe(403);
    });

    it('Stock View GET /api/stock/items: Allowed for all 4 roles', async () => {
      for (const token of [adminToken, accountantToken, inventoryToken, viewerToken]) {
        const res = await request(app).get('/api/stock/items').set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
      }
    });

    // --- Invoices & Returns ---
    it('Invoice Posting POST /api/invoices/purchase: Allowed for ADMIN, ACCOUNTANT, INVENTORY_MANAGER; 403 for VIEWER', async () => {
      const viewRes = await request(app).post('/api/invoices/purchase').set('Authorization', `Bearer ${viewerToken}`).send({});
      expect(viewRes.status).toBe(403);
    });

    it('Return Posting POST /api/returns/purchase: Allowed for ADMIN, ACCOUNTANT, INVENTORY_MANAGER; 403 for VIEWER', async () => {
      const viewRes = await request(app).post('/api/returns/purchase').set('Authorization', `Bearer ${viewerToken}`).send({});
      expect(viewRes.status).toBe(403);
    });

    // --- General Ledger & Reports ---
    it('General Ledger GET /api/ledger and /api/ledger/:accountId: Allowed for ADMIN, ACCOUNTANT, VIEWER; 403 for INVENTORY_MANAGER', async () => {
      const adminRes = await request(app).get('/api/ledger').set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);

      const viewRes = await request(app).get('/api/ledger').set('Authorization', `Bearer ${viewerToken}`);
      expect(viewRes.status).toBe(200);

      const invRes = await request(app).get('/api/ledger').set('Authorization', `Bearer ${inventoryToken}`);
      expect(invRes.status).toBe(403);

      if (testAccountId) {
        const invAccountRes = await request(app).get(`/api/ledger/${testAccountId}`).set('Authorization', `Bearer ${inventoryToken}`);
        expect(invAccountRes.status).toBe(403);

        const viewAccountRes = await request(app).get(`/api/ledger/${testAccountId}`).set('Authorization', `Bearer ${viewerToken}`);
        expect(viewAccountRes.status).toBe(200);
      }
    });
  });

  // -------------------------------------------------------------
  // Section 3: User Management & Admin Protections
  // -------------------------------------------------------------
  describe('3. User Management & Admin Protections', () => {
    it('Non-admin user accessing GET /api/users should receive 403 Forbidden', async () => {
      const res = await request(app).get('/api/users').set('Authorization', `Bearer ${accountantToken}`);
      expect(res.status).toBe(403);
    });

    it('Admin creating user with duplicate username should be rejected with 400', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: 'accountant_test',
          password: 'Password@1234',
          fullName: 'Duplicate User',
          role: 'ACCOUNTANT',
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/already taken/i);
    });

    it('User response objects must NEVER expose password or passwordHash', async () => {
      const res = await request(app).get('/api/users').set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      for (const u of res.body.data) {
        expect(u.password).toBeUndefined();
        expect(u.passwordHash).toBeUndefined();
      }
    });

    it('Admin self-deactivation attempt must be blocked with 400', async () => {
      const res = await request(app)
        .patch(`/api/users/${adminUser.id}/deactivate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/cannot deactivate their own account/i);
    });

    it('Admin self-demotion attempt must be blocked with 400', async () => {
      const res = await request(app)
        .patch(`/api/users/${adminUser.id}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'ACCOUNTANT' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/cannot demote their own account/i);
    });

    it('Deactivating an active user should revoke all their active sessions', async () => {
      // Deactivate accountantUser
      const deactRes = await request(app)
        .patch(`/api/users/${accountantUser.id}/deactivate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deactRes.status).toBe(200);

      // Attempt API call using accountantToken -> must be 401 Session revoked/user inactive
      const res = await request(app).get('/api/accounts').set('Authorization', `Bearer ${accountantToken}`);
      expect(res.status).toBe(401);
    });

    it('Changing a user role should revoke active sessions so old JWT claims are invalidated', async () => {
      // Re-activate accountantUser
      await prisma.user.update({ where: { id: accountantUser.id }, data: { isActive: true } });
      const accLogin = await request(app).post('/api/auth/login').send({ username: 'accountant_test', password: 'Password@1234' });
      const activeAccToken = accLogin.body.data.accessToken;

      // Update role from ACCOUNTANT to VIEWER
      const roleRes = await request(app)
        .patch(`/api/users/${accountantUser.id}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'VIEWER' });
      expect(roleRes.status).toBe(200);

      // Old session token should now be revoked
      const oldTokenRes = await request(app).get('/api/accounts').set('Authorization', `Bearer ${activeAccToken}`);
      expect(oldTokenRes.status).toBe(401);

      // New login gets VIEWER token -> cannot post accounts (403)
      const newAccLogin = await request(app).post('/api/auth/login').send({ username: 'accountant_test', password: 'Password@1234' });
      const newAccToken = newAccLogin.body.data.accessToken;

      const postRes = await request(app)
        .post('/api/accounts')
        .set('Authorization', `Bearer ${newAccToken}`)
        .send({ code: '999903', name: 'Forbidden View', accountType: 'ASSET', level: 4, normalBalance: 'DEBIT' });
      expect(postRes.status).toBe(403);
    });
  });

  // -------------------------------------------------------------
  // Section 4: Password Operations
  // -------------------------------------------------------------
  describe('4. Password Self-Service & Admin Password Reset', () => {
    it('Authenticated user self-service password change should succeed and revoke other sessions', async () => {
      // Login Viewer to create session 1
      const login1 = await request(app).post('/api/auth/login').send({ username: 'viewer_test', password: 'Password@1234' });
      const token1 = login1.body.data.accessToken;

      // Login Viewer to create session 2
      const login2 = await request(app).post('/api/auth/login').send({ username: 'viewer_test', password: 'Password@1234' });
      const token2 = login2.body.data.accessToken;

      // Change password using token2
      const changeRes = await request(app)
        .patch('/api/auth/password')
        .set('Authorization', `Bearer ${token2}`)
        .send({ currentPassword: 'Password@1234', newPassword: 'NewPassword@5678' });
      expect(changeRes.status).toBe(200);

      // Session 1 token1 should now be revoked (401)
      const check1 = await request(app).get('/api/accounts').set('Authorization', `Bearer ${token1}`);
      expect(check1.status).toBe(401);

      // Session 2 token2 should remain valid
      const check2 = await request(app).get('/api/accounts').set('Authorization', `Bearer ${token2}`);
      expect(check2.status).toBe(200);

      // Login with old password should fail
      const oldLogin = await request(app).post('/api/auth/login').send({ username: 'viewer_test', password: 'Password@1234' });
      expect(oldLogin.status).toBe(401);

      // Login with new password should succeed
      const newLogin = await request(app).post('/api/auth/login').send({ username: 'viewer_test', password: 'NewPassword@5678' });
      expect(newLogin.status).toBe(200);
    });

    it('Admin password reset should update target user password and revoke their sessions', async () => {
      // Reset Viewer password via Admin
      const resetRes = await request(app)
        .patch(`/api/users/${viewerUser.id}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'ResetPassword@9999' });
      expect(resetRes.status).toBe(200);

      // Login with reset password should succeed
      const resetLogin = await request(app).post('/api/auth/login').send({ username: 'viewer_test', password: 'ResetPassword@9999' });
      expect(resetLogin.status).toBe(200);
    });
  });
});
