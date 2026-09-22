import express from 'express';
import { AuthService } from '../services/AuthService.js';
import { AuditService } from '../services/AuditService.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { authSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { authRateLimiter, recordFailedLogin, resetFailedLogin } from '../middleware/rateLimiter.js';

const router = express.Router();

/**
 * PUBLIC: Authenticate user credentials and establish session
 */
router.post('/login', authRateLimiter, validateRequest(authSchemas.login), asyncHandler(async (req, res) => {
  const { username, password } = req.body || {};
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';

  try {
    const { accessToken, rawRefreshToken, user } = await AuthService.login({ username, password });

    // Reset failed login rate limit counter on successful authentication
    resetFailedLogin(clientIp);

    await AuditService.logEvent({
      req,
      userId: user.id,
      username: user.username,
      action: 'LOGIN_SUCCESS',
      entity: 'User',
      entityId: user.id,
    });

    const sameSiteMode = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();

    res.cookie('refreshToken', rawRefreshToken, {
      httpOnly: true,
      sameSite: sameSiteMode,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: rawRefreshToken,
        user,
      },
    });
  } catch (err) {
    // Record failed login attempt to increment rate limit counter for client IP
    recordFailedLogin(clientIp);

    await AuditService.logEvent({
      req,
      username,
      action: 'LOGIN_FAILED',
      entity: 'User',
      details: err.message,
    });
    throw err;
  }
}));

/**
 * PUBLIC: Renew short-lived access JWT using valid refresh token
 */
router.post('/refresh', asyncHandler(async (req, res) => {
  const rawRefreshToken =
    (req.cookies && req.cookies.refreshToken) ||
    req.headers['x-refresh-token'] ||
    (req.body && req.body.refreshToken);

  const { accessToken, user } = await AuthService.refresh(rawRefreshToken);

  res.json({
    success: true,
    data: {
      accessToken,
      user,
    },
  });
}));

/**
 * AUTHENTICATED: Revoke session in PostgreSQL and clear cookie
 */
router.post('/logout', requireAuth, asyncHandler(async (req, res) => {
  if (req.user && req.user.sessionId) {
    await AuthService.logout(req.user.sessionId);
    await AuditService.logEvent({
      req,
      action: 'LOGOUT',
      entity: 'Session',
      entityId: req.user.sessionId,
    });
  }

  res.clearCookie('refreshToken');
  res.json({ success: true, message: 'Logged out successfully.' });
}));

/**
 * AUTHENTICATED: Fetch active user profile
 */
router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json({ success: true, data: req.user });
}));

/**
 * AUTHENTICATED: Self-service password change
 */
router.patch('/password', requireAuth, validateRequest(authSchemas.changePassword), asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const sessionId = req.user.sessionId;
  const { currentPassword, newPassword } = req.body || {};

  const result = await AuthService.changePassword(userId, currentPassword, newPassword, sessionId);

  await AuditService.logEvent({
    req,
    action: 'PASSWORD_CHANGE',
    entity: 'User',
    entityId: userId,
  });

  res.json({ success: true, message: result.message });
}));

export default router;
