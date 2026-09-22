import { prisma } from '../db/prismaClient.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'pehnawa-erp-jwt-secret-key-2026';
const VALID_ROLES = ['ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'];

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...sanitized } = user;
  return sanitized;
}

export class AuthService {
  /**
   * Idempotent server-startup Admin bootstrap.
   * Runs on application start. If zero users exist, creates the initial Admin user
   * reading credentials from environment variables (ADMIN_INITIAL_USERNAME, ADMIN_INITIAL_PASSWORD).
   */
  static async bootstrapAdmin() {
    try {
      const userCount = await prisma.user.count();
      if (userCount === 0) {
        const username = process.env.ADMIN_INITIAL_USERNAME || 'admin';
        const rawPassword = process.env.ADMIN_INITIAL_PASSWORD || 'Admin@123456';
        const passwordHash = await bcrypt.hash(rawPassword, 10);

        await prisma.user.create({
          data: {
            username,
            passwordHash,
            fullName: 'System Administrator',
            role: 'ADMIN',
            isActive: true,
          },
        });
        console.log(`[AuthService] Initial Admin user "${username}" bootstrapped successfully.`);
      }
    } catch (err) {
      console.error('[AuthService] Error during admin bootstrap:', err.message);
    }
  }

  /**
   * Authenticate user credentials and create active Session row.
   * Returns short-lived access JWT and opaque refresh token.
   */
  static async login({ username, password }) {
    if (!username || !password) {
      const err = new Error('Username and password are required.');
      err.status = 400;
      throw err;
    }

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || !user.isActive) {
      const err = new Error('Invalid username or password.');
      err.status = 401;
      throw err;
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      const err = new Error('Invalid username or password.');
      err.status = 401;
      throw err;
    }

    // Generate opaque refresh token & tokenHash for PostgreSQL Session
    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    // Sign short-lived access JWT containing sub (userId) and sid (sessionId)
    const accessToken = jwt.sign(
      { sub: user.id, sid: session.id, role: user.role },
      JWT_SECRET,
      { expiresIn: '15m' }
    );

    return {
      accessToken,
      rawRefreshToken,
      user: sanitizeUser(user),
    };
  }

  /**
   * Validate refresh token, verify active session state, and issue new short-lived access JWT.
   */
  static async refresh(rawRefreshToken) {
    if (!rawRefreshToken) {
      const err = new Error('Refresh token is required.');
      err.status = 400;
      throw err;
    }

    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      !session.user ||
      !session.user.isActive
    ) {
      const err = new Error('Invalid, expired, or revoked refresh token.');
      err.status = 401;
      throw err;
    }

    // Update lastUsedAt timestamp on active session
    await prisma.session.update({
      where: { id: session.id },
      data: { lastUsedAt: new Date() },
    });

    const accessToken = jwt.sign(
      { sub: session.user.id, sid: session.id, role: session.user.role },
      JWT_SECRET,
      { expiresIn: '15m' }
    );

    return {
      accessToken,
      user: sanitizeUser(session.user),
    };
  }

  /**
   * Validate access JWT signature and verify active server-side session state in PostgreSQL.
   */
  static async validateToken(accessToken) {
    if (!accessToken) {
      const err = new Error('Access token is required.');
      err.status = 401;
      throw err;
    }

    let payload;
    try {
      payload = jwt.verify(accessToken, JWT_SECRET);
    } catch (e) {
      const err = new Error('Invalid or expired access token.');
      err.status = 401;
      throw err;
    }

    const session = await prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      !session.user ||
      !session.user.isActive
    ) {
      const err = new Error('Session revoked, expired, or user account inactive.');
      err.status = 401;
      throw err;
    }

    return {
      user: sanitizeUser(session.user),
      sessionId: session.id,
    };
  }

  /**
   * Revoke active user session in PostgreSQL upon logout.
   */
  static async logout(sessionId) {
    if (!sessionId) return;
    await prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Fetch current authenticated user profile.
   */
  static async getCurrentUser(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) return null;
    return sanitizeUser(user);
  }

  /**
   * Create a new user (Admin Only).
   * Performs strict validation: username uniqueness, valid UserRole, password length >= 8.
   */
  static async createUser({ username, password, fullName, role }) {
    if (!username || typeof username !== 'string' || !username.trim()) {
      const err = new Error('Username is required and cannot be empty.');
      err.status = 400;
      throw err;
    }

    if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
      const err = new Error('Full name is required and cannot be empty.');
      err.status = 400;
      throw err;
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      const err = new Error('Password must be at least 8 characters long.');
      err.status = 400;
      throw err;
    }

    const selectedRole = role || 'VIEWER';
    if (!VALID_ROLES.includes(selectedRole)) {
      const err = new Error(`Invalid role '${role}'. Allowed roles: ${VALID_ROLES.join(', ')}.`);
      err.status = 400;
      throw err;
    }

    const existingUser = await prisma.user.findUnique({ where: { username: username.trim() } });
    if (existingUser) {
      const err = new Error(`Username '${username.trim()}' is already taken.`);
      err.status = 400;
      throw err;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        username: username.trim(),
        passwordHash,
        fullName: fullName.trim(),
        role: selectedRole,
        isActive: true,
      },
    });

    return sanitizeUser(user);
  }

  /**
   * List all users sanitized (Admin Only).
   */
  static async getUsers() {
    const users = await prisma.user.findMany({
      orderBy: { username: 'asc' },
    });
    return users.map(sanitizeUser);
  }

  /**
   * Update a user's role (Admin Only).
   * Enforces transactional last-admin protection, blocks self-demotion, and revokes target user's active sessions.
   */
  static async updateUserRole(adminUserId, targetUserId, newRole) {
    if (!VALID_ROLES.includes(newRole)) {
      const err = new Error(`Invalid role '${newRole}'. Allowed roles: ${VALID_ROLES.join(', ')}.`);
      err.status = 400;
      throw err;
    }

    if (adminUserId === targetUserId && newRole !== 'ADMIN') {
      const err = new Error('Admins cannot demote their own account.');
      err.status = 400;
      throw err;
    }

    return await prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!targetUser) {
        const err = new Error('User not found.');
        err.status = 404;
        throw err;
      }

      if (targetUser.role === 'ADMIN' && newRole !== 'ADMIN') {
        const activeAdminCount = await tx.user.count({
          where: { role: 'ADMIN', isActive: true },
        });
        if (activeAdminCount <= 1) {
          const err = new Error('Cannot demote the last active admin.');
          err.status = 400;
          throw err;
        }
      }

      const updatedUser = await tx.user.update({
        where: { id: targetUserId },
        data: { role: newRole },
      });

      // Revoke all active sessions for the target user to eliminate stale JWT claims
      await tx.session.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      return sanitizeUser(updatedUser);
    });
  }

  /**
   * Deactivate a user (Admin Only).
   * Enforces transactional last-admin protection, blocks self-deactivation, and revokes active sessions.
   */
  static async deactivateUser(adminUserId, targetUserId) {
    if (adminUserId === targetUserId) {
      const err = new Error('Admins cannot deactivate their own account.');
      err.status = 400;
      throw err;
    }

    return await prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!targetUser) {
        const err = new Error('User not found.');
        err.status = 404;
        throw err;
      }

      if (targetUser.role === 'ADMIN') {
        const activeAdminCount = await tx.user.count({
          where: { role: 'ADMIN', isActive: true },
        });
        if (activeAdminCount <= 1) {
          const err = new Error('Cannot deactivate the last active admin.');
          err.status = 400;
          throw err;
        }
      }

      const updatedUser = await tx.user.update({
        where: { id: targetUserId },
        data: { isActive: false },
      });

      // Revoke all active sessions for immediate access cut-off
      await tx.session.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      return sanitizeUser(updatedUser);
    });
  }

  /**
   * Self-service password change for authenticated users.
   * Verifies current password, updates hash, and revokes all OTHER active sessions.
   */
  static async changePassword(userId, currentPassword, newPassword, currentSessionId) {
    if (!currentPassword || !newPassword) {
      const err = new Error('Current password and new password are required.');
      err.status = 400;
      throw err;
    }

    if (newPassword.length < 8) {
      const err = new Error('New password must be at least 8 characters long.');
      err.status = 400;
      throw err;
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      const err = new Error('User account not found or inactive.');
      err.status = 401;
      throw err;
    }

    const match = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!match) {
      const err = new Error('Current password is incorrect.');
      err.status = 400;
      throw err;
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });

    // Revoke all OTHER sessions for this user
    await prisma.session.updateMany({
      where: {
        userId,
        id: { not: currentSessionId },
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    return { success: true, message: 'Password changed successfully.' };
  }

  /**
   * Admin password reset for any user account.
   * Updates password hash and revokes ALL active sessions for that user.
   */
  static async resetUserPassword(adminUserId, targetUserId, newPassword) {
    if (!newPassword || newPassword.length < 8) {
      const err = new Error('New password must be at least 8 characters long.');
      err.status = 400;
      throw err;
    }

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) {
      const err = new Error('User not found.');
      err.status = 404;
      throw err;
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: targetUserId },
      data: { passwordHash: newHash },
    });

    // Revoke all active sessions for the target user
    await prisma.session.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return { success: true, message: `Password for '${targetUser.username}' reset successfully.` };
  }
}
