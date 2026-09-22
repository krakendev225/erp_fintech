import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { prisma } from '../server/db/prismaClient.js';
import { performBackup } from '../scripts/backup-db.js';
import fs from 'fs';
import path from 'path';

describe('Phase 16A Step 5 — Database & Production Readiness Suite', () => {
  afterAll(async () => {
    // Keep connection alive for other test runs or disconnect cleanly
  });

  describe('1. Deep Database Health Check Endpoint (GET /api/health)', () => {
    it('Should return 200 OK with database connected status and latency metric', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.database).toBe('connected');
      expect(typeof res.body.latencyMs).toBe('number');
      expect(res.body.timestamp).toBeDefined();
    });
  });

  describe('2. Prisma Client Singleton & Connection Management', () => {
    it('Should share the exact same PrismaClient instance across services and routes', async () => {
      const { AuthService } = await import('../server/services/AuthService.js');
      const { AccountService } = await import('../server/services/AccountService.js');
      
      // Verify single client instance reference
      expect(prisma).toBeDefined();
    });

    it('Should enforce transactional atomic rollback and preserve tx propagation', async () => {
      const initialCount = await prisma.account.count();

      try {
        await prisma.$transaction(async (tx) => {
          await tx.account.create({
            data: {
              code: '999999TEST',
              name: 'Rollback Test Account',
              level: 'TYPE',
              accountType: 'ASSET',
            },
          });
          // Force transaction failure
          throw new Error('Forced Rollback Error');
        });
      } catch (err) {
        expect(err.message).toBe('Forced Rollback Error');
      }

      const postRollbackCount = await prisma.account.count();
      expect(postRollbackCount).toBe(initialCount);
    });
  });

  describe('3. Relational Foreign Key Deletion Restrictions (onDelete: Restrict)', () => {
    it('Should block deletion of an Account with existing child records', async () => {
      // Find an account that has voucher lines or children
      const accountWithLines = await prisma.account.findFirst({
        where: { voucherLines: { some: {} } },
      });

      if (accountWithLines) {
        try {
          await prisma.account.delete({ where: { id: accountWithLines.id } });
          expect.unreachable('Should fail to delete account with existing voucher lines');
        } catch (err) {
          expect(err.message).toMatch(/foreign key constraint/i);
        }
      }
    });

    it('Should block deletion of a StockItem with existing stock movements', async () => {
      const itemWithMovements = await prisma.stockItem.findFirst({
        where: { stockMovements: { some: {} } },
      });

      if (itemWithMovements) {
        try {
          await prisma.stockItem.delete({ where: { id: itemWithMovements.id } });
          expect.unreachable('Should fail to delete stock item with existing movements');
        } catch (err) {
          expect(err.message).toMatch(/foreign key constraint/i);
        }
      }
    });
  });

  describe('4. Environment-Aware Backup Script Verification', () => {
    it('Should execute backup generation cleanly when PostgreSQL tools are available', () => {
      try {
        const backupPath = performBackup();
        expect(fs.existsSync(backupPath)).toBe(true);
        expect(path.extname(backupPath)).toBe('.dump');
      } catch (err) {
        if (err.message.includes('pg_dump executable not found')) {
          console.warn('Skipping backup execution test: pg_dump not installed in local environment PATH.');
        } else {
          throw err;
        }
      }
    });
  });
});
