import express from 'express';
import { AccountService } from '../services/AccountService.js';
import { AuditService } from '../services/AuditService.js';
import { prisma } from '../db/prismaClient.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { accountSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

router.get('/', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), asyncHandler(async (req, res) => {
  const accounts = await prisma.account.findMany({
    orderBy: { code: 'asc' },
  });
  res.json({ success: true, data: accounts });
}));

router.post('/', requireRole('ADMIN', 'ACCOUNTANT'), validateRequest(accountSchemas.createAccount), asyncHandler(async (req, res) => {
  const account = await AccountService.createAccount(req.body);

  await AuditService.logEvent({
    req,
    action: 'ACCOUNT_CREATE',
    entity: 'Account',
    entityId: account.id,
    details: { code: account.code, name: account.name },
  });

  res.json({ success: true, data: account });
}));

router.patch('/:id/deactivate', requireRole('ADMIN'), validateRequest(accountSchemas.deactivateAccount), asyncHandler(async (req, res) => {
  const account = await AccountService.deactivateAccount(req.params.id);

  await AuditService.logEvent({
    req,
    action: 'ACCOUNT_DEACTIVATE',
    entity: 'Account',
    entityId: account.id,
  });

  res.json({ success: true, data: account });
}));

router.patch('/:id', requireRole('ADMIN', 'ACCOUNTANT'), validateRequest(accountSchemas.updateAccount), asyncHandler(async (req, res) => {
  const { name } = req.body || {};
  const account = await AccountService.updateAccountName(req.params.id, name);

  await AuditService.logEvent({
    req,
    action: 'ACCOUNT_NAME_UPDATE',
    entity: 'Account',
    entityId: account.id,
    details: { newName: name },
  });

  res.json({ success: true, data: account });
}));

export default router;
