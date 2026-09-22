import express from 'express';
import { AuthService } from '../services/AuthService.js';
import { AuditService } from '../services/AuditService.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { userSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

router.use(requireRole('ADMIN'));

/**
 * GET /api/users - List all users sanitized
 */
router.get('/', asyncHandler(async (req, res) => {
  const users = await AuthService.getUsers();
  res.json({ success: true, data: users });
}));

/**
 * POST /api/users - Create a new user account
 */
router.post('/', validateRequest(userSchemas.createUser), asyncHandler(async (req, res) => {
  const user = await AuthService.createUser(req.body || {});

  await AuditService.logEvent({
    req,
    action: 'USER_CREATE',
    entity: 'User',
    entityId: user.id,
    details: { username: user.username, role: user.role },
  });

  res.status(201).json({ success: true, data: user });
}));

/**
 * PATCH /api/users/:id/role - Update user role
 */
router.patch('/:id/role', validateRequest(userSchemas.updateRole), asyncHandler(async (req, res) => {
  const adminUserId = req.user.id;
  const targetUserId = req.params.id;
  const { role } = req.body || {};

  const user = await AuthService.updateUserRole(adminUserId, targetUserId, role);

  await AuditService.logEvent({
    req,
    action: 'USER_ROLE_UPDATE',
    entity: 'User',
    entityId: targetUserId,
    details: { newRole: role },
  });

  res.json({ success: true, data: user });
}));

/**
 * PATCH /api/users/:id/deactivate - Deactivate user account
 */
router.patch('/:id/deactivate', validateRequest(userSchemas.deactivateUser), asyncHandler(async (req, res) => {
  const adminUserId = req.user.id;
  const targetUserId = req.params.id;

  const user = await AuthService.deactivateUser(adminUserId, targetUserId);

  await AuditService.logEvent({
    req,
    action: 'USER_DEACTIVATE',
    entity: 'User',
    entityId: targetUserId,
  });

  res.json({ success: true, data: user });
}));

/**
 * PATCH /api/users/:id/password - Admin reset of user password
 */
router.patch('/:id/password', validateRequest(userSchemas.resetPassword), asyncHandler(async (req, res) => {
  const adminUserId = req.user.id;
  const targetUserId = req.params.id;
  const { newPassword } = req.body || {};

  const result = await AuthService.resetUserPassword(adminUserId, targetUserId, newPassword);

  await AuditService.logEvent({
    req,
    action: 'PASSWORD_RESET',
    entity: 'User',
    entityId: targetUserId,
  });

  res.json({ success: true, message: result.message });
}));

export default router;
