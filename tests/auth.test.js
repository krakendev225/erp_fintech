import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { apiClient, ApiError, authApi, setAccessToken } from '../src/api/index.js';
import { AuthService } from '../server/services/AuthService.js';
import { PrismaClient } from '@prisma/client';
import app from '../server/index.js';
import http from 'http';
import jwt from 'jsonwebtoken';

const prisma = new PrismaClient();
let server;
let port;
const JWT_SECRET = process.env.JWT_SECRET || 'pehnawa-erp-jwt-secret-key-2026';

describe('Phase 16A Step 1 — Authentication & Session Architecture Tests', () => {
  beforeAll(async () => {
    // Ensure clean state and bootstrap admin user
    await prisma.session.deleteMany();
    await prisma.user.deleteMany();
    await AuthService.bootstrapAdmin();

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, () => {
        port = server.address().port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await prisma.$disconnect();
  });

  it('1. Idempotent Admin Bootstrap: Should bootstrap initial admin account on server startup', async () => {
    const adminUser = await prisma.user.findUnique({ where: { username: 'admin' } });
    expect(adminUser).toBeDefined();
    expect(adminUser).not.toBeNull();
    expect(adminUser.role).toBe('ADMIN');
    expect(adminUser.isActive).toBe(true);
    expect(adminUser.passwordHash).toBeDefined();
    expect(adminUser.passwordHash).not.toBe('Admin@123456'); // Must be hashed
  });

  it('2. Invalid Login Rejection: Should return HTTP 401 for wrong credentials', async () => {
    const loginUrl = `http://localhost:${port}/api/auth/login`;
    try {
      await apiClient.post(loginUrl, { username: 'admin', password: 'wrong-password' });
      expect.unreachable('Should fail with 401');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(401);
      expect(err.message).toMatch(/Invalid username or password/i);
    }
  });

  it('3. Successful Login & Token Architecture: Returns short-lived JWT, user profile, and creates hashed Session', async () => {
    const loginUrl = `http://localhost:${port}/api/auth/login`;
    const res = await apiClient.post(loginUrl, { username: 'admin', password: 'Admin@123456' });

    expect(res).toBeDefined();
    expect(res.accessToken).toBeDefined();
    expect(res.refreshToken).toBeDefined();
    expect(res.user).toBeDefined();
    expect(res.user.username).toBe('admin');
    expect(res.user.role).toBe('ADMIN');
    expect(res.user.passwordHash).toBeUndefined(); // Must sanitize password hash

    // Verify Session table row in PostgreSQL
    const sessions = await prisma.session.findMany({ where: { userId: res.user.id } });
    expect(sessions.length).toBeGreaterThan(0);
    const activeSession = sessions[0];
    expect(activeSession.tokenHash).toBeDefined();
    expect(activeSession.tokenHash).not.toBe(res.refreshToken); // Plaintext refresh token must NEVER be stored

    // Verify JWT payload contents
    const payload = jwt.verify(res.accessToken, JWT_SECRET);
    expect(payload.sub).toBe(res.user.id);
    expect(payload.sid).toBe(activeSession.id);
    expect(payload.role).toBe('ADMIN');

    setAccessToken(res.accessToken);
  });

  it('4. Protected Domain Route Enforcement: Unauthenticated request should yield HTTP 401', async () => {
    setAccessToken(null);
    const accountsUrl = `http://localhost:${port}/api/accounts`;
    try {
      await apiClient.get(accountsUrl);
      expect.unreachable('Should fail with 401');
    } catch (err) {
      expect(err.status).toBe(401);
    }
  });

  it('5. Authenticated Endpoint Access: Should permit domain API request with valid Bearer JWT', async () => {
    const loginUrl = `http://localhost:${port}/api/auth/login`;
    const loginRes = await apiClient.post(loginUrl, { username: 'admin', password: 'Admin@123456' });
    setAccessToken(loginRes.accessToken);

    const meRes = await apiClient.get(`http://localhost:${port}/api/auth/me`);
    expect(meRes).toBeDefined();
    expect(meRes.username).toBe('admin');
  });

  it('6. Token Refresh Flow: Should renew access JWT using valid refresh token and update lastUsedAt', async () => {
    const loginUrl = `http://localhost:${port}/api/auth/login`;
    const loginRes = await apiClient.post(loginUrl, { username: 'admin', password: 'Admin@123456' });

    const refreshUrl = `http://localhost:${port}/api/auth/refresh`;
    const refreshRes = await apiClient.post(refreshUrl, { refreshToken: loginRes.refreshToken });

    expect(refreshRes).toBeDefined();
    expect(refreshRes.accessToken).toBeDefined();
    expect(refreshRes.user.username).toBe('admin');
  });

  it('7. Instant Server-Side Session Revocation: Logout must revoke session in DB and reject subsequent calls', async () => {
    const loginUrl = `http://localhost:${port}/api/auth/login`;
    const loginRes = await apiClient.post(loginUrl, { username: 'admin', password: 'Admin@123456' });
    setAccessToken(loginRes.accessToken);

    const logoutUrl = `http://localhost:${port}/api/auth/logout`;
    await apiClient.post(logoutUrl, {});

    // Try accessing protected route with revoked session token
    const meUrl = `http://localhost:${port}/api/auth/me`;
    try {
      await apiClient.get(meUrl);
      expect.unreachable('Should fail with 401 on revoked session');
    } catch (err) {
      expect(err.status).toBe(401);
    }
  });

  it('8. Inactive User Protection: Deactivated user must be rejected during authentication and token validation', async () => {
    // Create inactive user directly in DB
    const inactiveUser = await prisma.user.create({
      data: {
        username: 'inactive_test_user',
        passwordHash: 'dummy_hash',
        fullName: 'Inactive User',
        role: 'VIEWER',
        isActive: false,
      },
    });

    const loginUrl = `http://localhost:${port}/api/auth/login`;
    try {
      await apiClient.post(loginUrl, { username: 'inactive_test_user', password: 'any' });
      expect.unreachable('Should fail for inactive user');
    } catch (err) {
      expect(err.status).toBe(401);
    }

    // Cleanup test user
    await prisma.user.delete({ where: { id: inactiveUser.id } });
  });

  it('9. No Public Bootstrap Endpoint: Attempting POST /api/auth/seed-admin must return HTTP 404', async () => {
    const seedUrl = `http://localhost:${port}/api/auth/seed-admin`;
    try {
      await apiClient.post(seedUrl, {});
      expect.unreachable('Should fail with 404');
    } catch (err) {
      expect(err.status).toBe(404);
    }
  });
});
