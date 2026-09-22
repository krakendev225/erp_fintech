import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server/index.js';
import { validateEnv } from '../server/config/envValidator.js';
import { _resetRateLimiterStores } from '../server/middleware/rateLimiter.js';
import { prisma } from '../server/db/prismaClient.js';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

describe('Phase 16A Step 6 — Deployment Hardening Suite', () => {
  let dhUser;

  beforeAll(async () => {
    await prisma.session.deleteMany({ where: { user: { username: 'dh_admin' } } });
    await prisma.user.deleteMany({ where: { username: 'dh_admin' } });
    const passwordHash = await bcrypt.hash('Admin@123456', 10);
    dhUser = await prisma.user.create({
      data: { username: 'dh_admin', passwordHash, fullName: 'DH Admin User', role: 'ADMIN' },
    });
  });

  afterAll(async () => {
    if (dhUser) {
      await prisma.session.deleteMany({ where: { userId: dhUser.id } });
      await prisma.user.deleteMany({ where: { id: dhUser.id } });
    }
  });

  beforeEach(() => {
    _resetRateLimiterStores();
  });

  describe('1. Production Environment Validator (envValidator)', () => {
    it('Should reject weak or placeholder JWT_SECRET in production mode', () => {
      const origEnv = process.env.NODE_ENV;
      const origSecret = process.env.JWT_SECRET;
      const origCors = process.env.CORS_ORIGIN;

      try {
        process.env.NODE_ENV = 'production';
        process.env.JWT_SECRET = 'short_secret';
        process.env.CORS_ORIGIN = 'https://erp.domain.com';

        expect(() => validateEnv()).toThrow(/JWT_SECRET must be at least 32 characters long/i);
      } finally {
        process.env.NODE_ENV = origEnv;
        process.env.JWT_SECRET = origSecret;
        process.env.CORS_ORIGIN = origCors;
      }
    });

    it('Should reject missing or non-HTTPS CORS_ORIGIN in production mode', () => {
      const origEnv = process.env.NODE_ENV;
      const origSecret = process.env.JWT_SECRET;
      const origCors = process.env.CORS_ORIGIN;

      try {
        process.env.NODE_ENV = 'production';
        process.env.JWT_SECRET = 'valid_production_secret_32_characters_long!';
        process.env.CORS_ORIGIN = 'http://insecure-domain.com';

        expect(() => validateEnv()).toThrow(/CORS_ORIGIN must be a valid absolute HTTPS URL/i);
      } finally {
        process.env.NODE_ENV = origEnv;
        process.env.JWT_SECRET = origSecret;
        process.env.CORS_ORIGIN = origCors;
      }
    });

    it('Should reject negative or non-integer TRUST_PROXY_HOPS', () => {
      const origHops = process.env.TRUST_PROXY_HOPS;

      try {
        process.env.TRUST_PROXY_HOPS = '-1';
        expect(() => validateEnv()).toThrow(/TRUST_PROXY_HOPS must be a non-negative integer/i);
      } finally {
        if (origHops !== undefined) {
          process.env.TRUST_PROXY_HOPS = origHops;
        } else {
          delete process.env.TRUST_PROXY_HOPS;
        }
      }
    });

    it('Should reject invalid COOKIE_SAME_SITE options', () => {
      const origSameSite = process.env.COOKIE_SAME_SITE;

      try {
        process.env.COOKIE_SAME_SITE = 'invalid_same_site';
        expect(() => validateEnv()).toThrow(/COOKIE_SAME_SITE must be one of/i);
      } finally {
        if (origSameSite !== undefined) {
          process.env.COOKIE_SAME_SITE = origSameSite;
        } else {
          delete process.env.COOKIE_SAME_SITE;
        }
      }
    });
  });

  describe('2. HTTP Security Headers Middleware', () => {
    it('Should include security response headers on HTTP requests', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['content-security-policy']).toBeDefined();
    });
  });

  describe('3. Proxy-Aware Rate Limiting & Failed Login Reset', () => {
    it('Should trigger HTTP 429 Too Many Requests after 5 failed login attempts', async () => {
      const loginUrl = '/api/auth/login';

      for (let i = 0; i < 5; i++) {
        await request(app).post(loginUrl).send({ username: 'non_existent_user', password: 'wrong_password' });
      }

      // 6th attempt must be rejected with 429
      const rateLimitedRes = await request(app)
        .post(loginUrl)
        .send({ username: 'non_existent_user', password: 'wrong_password' });

      expect(rateLimitedRes.status).toBe(429);
      expect(rateLimitedRes.body.success).toBe(false);
      expect(rateLimitedRes.body.error).toMatch(/Too many failed login attempts/i);
    });

    it('Should reset failed login counter on successful authentication', async () => {
      const loginUrl = '/api/auth/login';

      // 3 failed attempts
      for (let i = 0; i < 3; i++) {
        await request(app).post(loginUrl).send({ username: 'non_existent_user', password: 'wrong_password' });
      }

      // Successful login resets IP counter
      const successRes = await request(app).post(loginUrl).send({ username: 'dh_admin', password: 'Admin@123456' });
      expect(successRes.status).toBe(200);

      // Subsequent 3 failed attempts should NOT be 429 (since counter was reset)
      const postResetRes = await request(app)
        .post(loginUrl)
        .send({ username: 'non_existent_user', password: 'wrong_password' });
      expect(postResetRes.status).toBe(401);
    });
  });

  describe('4. API Route Protection & Static Fallback', () => {
    it('Should return JSON 404 for non-existent /api/* routes and not HTML', async () => {
      const res = await request(app).get('/api/unknown-route-endpoint-xyz');
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/API route.*not found/i);
    });
  });

  describe('5. Step 5 Migration Baseline Preservation', () => {
    it('Should preserve baseline and production index migration history in prisma/migrations', () => {
      const migrationsDir = path.resolve('prisma/migrations');
      expect(fs.existsSync(migrationsDir)).toBe(true);

      const baselineDir = path.join(migrationsDir, '0_init_baseline');
      expect(fs.existsSync(baselineDir)).toBe(true);
      expect(fs.existsSync(path.join(baselineDir, 'migration.sql'))).toBe(true);

      const entries = fs.readdirSync(migrationsDir);
      const indexMigration = entries.find((e) => e.includes('add_production_indexes'));
      expect(indexMigration).toBeDefined();
    });
  });
});
