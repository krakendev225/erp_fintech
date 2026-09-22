import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

describe('PostgreSQL-Backed Stock Categories & Sub Categories Suite', () => {
  let adminToken, adminUser;
  let inventoryToken, inventoryUser;
  let viewerToken, viewerUser;
  let createdCategoryId, createdSubCategoryId;
  let secondCategoryId;

  beforeAll(async () => {
    // Clean up test sessions, audit logs, subcategories, categories, users
    await prisma.session.deleteMany();
    await prisma.stockSubCategory.deleteMany();
    await prisma.stockCategory.deleteMany();
    await prisma.user.deleteMany();

    // Create Admin User
    const adminHash = await bcrypt.hash('AdminPass@123', 10);
    adminUser = await prisma.user.create({
      data: {
        username: 'cat_admin_test',
        passwordHash: adminHash,
        fullName: 'Category Admin Test',
        role: 'ADMIN',
        isActive: true,
      },
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cat_admin_test', password: 'AdminPass@123' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    // Create Inventory Manager User
    const invRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username: 'cat_inv_mgr',
        password: 'Password@1234',
        fullName: 'Category Inventory Manager',
        role: 'INVENTORY_MANAGER',
      });
    expect(invRes.status).toBe(201);
    inventoryUser = invRes.body.data;

    const invLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cat_inv_mgr', password: 'Password@1234' });
    expect(invLogin.status).toBe(200);
    inventoryToken = invLogin.body.data.accessToken;

    // Create Viewer User
    const viewRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username: 'cat_viewer',
        password: 'Password@1234',
        fullName: 'Category Viewer',
        role: 'VIEWER',
      });
    expect(viewRes.status).toBe(201);
    viewerUser = viewRes.body.data;

    const viewLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cat_viewer', password: 'Password@1234' });
    expect(viewLogin.status).toBe(200);
    viewerToken = viewLogin.body.data.accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // --- CATEGORY TESTS ---

  describe('Stock Category API & Business Rules', () => {
    it('1. GET /api/stock/categories should return empty array initially', async () => {
      const res = await request(app)
        .get('/api/stock/categories')
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(0);
    });

    it('2. POST /api/stock/categories should create category with server-generated code 01', async () => {
      const res = await request(app)
        .post('/api/stock/categories')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({ name: 'Ready-to-Wear (Stitched)' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe('01');
      expect(res.body.data.name).toBe('Ready-to-Wear (Stitched)');
      expect(res.body.data.isActive).toBe(true);
      createdCategoryId = res.body.data.id;
    });

    it('3. Duplicate category name should be rejected with 409', async () => {
      const res = await request(app)
        .post('/api/stock/categories')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({ name: 'ready-to-wear (stitched)' });

      expect(res.status).toBe(409);
    });

    it('4. Create second category should generate code 02', async () => {
      const res = await request(app)
        .post('/api/stock/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Unstitched Fabrics' });

      expect(res.status).toBe(201);
      expect(res.body.data.code).toBe('02');
      secondCategoryId = res.body.data.id;
    });

    it('5. PATCH /api/stock/categories/:id should update category name', async () => {
      const res = await request(app)
        .patch(`/api/stock/categories/${createdCategoryId}`)
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({ name: 'Ready to Wear (Stitched Collection)' });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Ready to Wear (Stitched Collection)');
    });

    it('6. PATCH /api/stock/categories/:id should deactivate and reactivate category', async () => {
      const deact = await request(app)
        .patch(`/api/stock/categories/${secondCategoryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isActive: false });

      expect(deact.status).toBe(200);
      expect(deact.body.data.isActive).toBe(false);

      const react = await request(app)
        .patch(`/api/stock/categories/${secondCategoryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isActive: true });

      expect(react.status).toBe(200);
      expect(react.body.data.isActive).toBe(true);
    });
  });

  // --- SUBCATEGORY TESTS ---

  describe('Stock SubCategory API & Business Rules', () => {
    it('7. GET /api/stock/subcategories should return empty array initially', async () => {
      const res = await request(app)
        .get('/api/stock/subcategories')
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(0);
    });

    it('8. POST /api/stock/subcategories should generate code 0101 under parent category 01', async () => {
      const res = await request(app)
        .post('/api/stock/subcategories')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({
          categoryId: createdCategoryId,
          name: 'Kurtas & Shirts',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.code).toBe('0101');
      expect(res.body.data.name).toBe('Kurtas & Shirts');
      expect(res.body.data.categoryId).toBe(createdCategoryId);
      createdSubCategoryId = res.body.data.id;
    });

    it('9. Reject subcategory creation with nonexistent categoryId', async () => {
      const fakeUuid = '00000000-0000-0000-0000-000000000000';
      const res = await request(app)
        .post('/api/stock/subcategories')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({
          categoryId: fakeUuid,
          name: 'Fake Sub',
        });

      expect(res.status).toBe(404);
    });

    it('10. Reject subcategory creation under inactive parent category', async () => {
      // Deactivate second category
      await request(app)
        .patch(`/api/stock/categories/${secondCategoryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isActive: false });

      const res = await request(app)
        .post('/api/stock/subcategories')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({
          categoryId: secondCategoryId,
          name: 'Lawn Fabrics',
        });

      expect(res.status).toBe(400);

      // Reactivate category
      await request(app)
        .patch(`/api/stock/categories/${secondCategoryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isActive: true });
    });

    it('11. Duplicate subcategory name under same category should be rejected with 409', async () => {
      const res = await request(app)
        .post('/api/stock/subcategories')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({
          categoryId: createdCategoryId,
          name: 'kurtas & shirts',
        });

      expect(res.status).toBe(409);
    });

    it('12. Same subcategory name under a DIFFERENT parent category is allowed', async () => {
      const res = await request(app)
        .post('/api/stock/subcategories')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .send({
          categoryId: secondCategoryId,
          name: 'Kurtas & Shirts',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.code).toBe('0201');
    });

    it('13. DELETE category should be REJECTED with 409 when subcategories exist', async () => {
      const res = await request(app)
        .delete(`/api/stock/categories/${createdCategoryId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(409);
      expect((res.body.error || res.body.message).toLowerCase()).toContain('subcategory');
    });

    it('14. DELETE unused subcategory should succeed', async () => {
      // Delete second subcategory under secondCategoryId
      const sub2 = await prisma.stockSubCategory.findFirst({ where: { categoryId: secondCategoryId } });
      const res = await request(app)
        .delete(`/api/stock/subcategories/${sub2.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.deleted).toBe(true);
    });

    it('15. DELETE category with 0 subcategories should succeed', async () => {
      const res = await request(app)
        .delete(`/api/stock/categories/${secondCategoryId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.deleted).toBe(true);
    });
  });

  // --- AUTHORIZATION TESTS ---

  describe('Authorization Rules', () => {
    it('16. VIEWER role cannot create or mutate categories (403 Forbidden)', async () => {
      const createCat = await request(app)
        .post('/api/stock/categories')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ name: 'Viewer Illegal Category' });

      expect(createCat.status).toBe(403);

      const updateCat = await request(app)
        .patch(`/api/stock/categories/${createdCategoryId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ name: 'Viewer Rename' });

      expect(updateCat.status).toBe(403);

      const delCat = await request(app)
        .delete(`/api/stock/categories/${createdCategoryId}`)
        .set('Authorization', `Bearer ${viewerToken}`);

      expect(delCat.status).toBe(403);
    });

    it('17. ACCOUNTANT role cannot create or mutate categories (403 Forbidden)', async () => {
      // Create Accountant User
      const accRes = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: 'cat_accountant',
          password: 'Password@1234',
          fullName: 'Category Accountant',
          role: 'ACCOUNTANT',
        });
      expect(accRes.status).toBe(201);

      const accLogin = await request(app)
        .post('/api/auth/login')
        .send({ username: 'cat_accountant', password: 'Password@1234' });
      const accToken = accLogin.body.data.accessToken;

      const res = await request(app)
        .post('/api/stock/categories')
        .set('Authorization', `Bearer ${accToken}`)
        .send({ name: 'Accountant Illegal Category' });

      expect(res.status).toBe(403);
    });
  });

  // --- VALIDATION & AUDIT TESTS ---

  describe('Validation and Audit Logging Verification', () => {
    it('18. Empty category name should return 400 Validation Error', async () => {
      const res = await request(app)
        .post('/api/stock/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: '   ' });

      expect(res.status).toBe(400);
    });

    it('19. Invalid UUID for category update/delete should return 400 Validation Error', async () => {
      const res = await request(app)
        .patch('/api/stock/categories/invalid-uuid-123')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Test' });

      expect(res.status).toBe(400);
    });

    it('20. Audit logs should contain event entries for category and subcategory mutations', async () => {
      const logs = await prisma.auditLog.findMany({
        where: {
          action: {
            in: [
              'STOCK_CATEGORY_CREATE',
              'STOCK_CATEGORY_UPDATE',
              'STOCK_SUBCATEGORY_CREATE',
            ],
          },
        },
      });

      expect(logs.length).toBeGreaterThanOrEqual(3);
    });
  });
});
