import express from 'express';
import { OpeningBalanceService } from '../services/OpeningBalanceService.js';
import { AuditService } from '../services/AuditService.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { openingBalanceSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

// GET /api/opening-balances
router.get(
  '/',
  requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'),
  validateRequest(openingBalanceSchemas.getOpeningBalances),
  asyncHandler(async (req, res) => {
    const { effectiveDate, accountId } = req.query;
    const data = await OpeningBalanceService.getOpeningBalances({ effectiveDate, accountId });
    res.json({ success: true, data });
  })
);

// POST /api/opening-balances (Single upsert)
router.post(
  '/',
  requireRole('ADMIN', 'ACCOUNTANT'),
  validateRequest(openingBalanceSchemas.setOpeningBalance),
  asyncHandler(async (req, res) => {
    const result = await OpeningBalanceService.setOpeningBalance(req.body);

    await AuditService.logEvent({
      req,
      action: 'OPENING_BALANCE_SET',
      entity: 'OpeningBalance',
      entityId: result.id,
      details: {
        accountId: result.accountId,
        effectiveDate: result.effectiveDate,
        debit: result.debit,
        credit: result.credit,
      },
    });

    res.json({ success: true, data: result });
  })
);

// POST /api/opening-balances/bulk (Atomic bulk save)
router.post(
  '/bulk',
  requireRole('ADMIN', 'ACCOUNTANT'),
  validateRequest(openingBalanceSchemas.bulkSetOpeningBalances),
  asyncHandler(async (req, res) => {
    const data = await OpeningBalanceService.bulkSetOpeningBalances(req.body);

    await AuditService.logEvent({
      req,
      action: 'OPENING_BALANCE_BULK_SET',
      entity: 'OpeningBalance',
      details: {
        effectiveDate: req.body.effectiveDate,
        entryCount: req.body.entries.length,
      },
    });

    res.json({ success: true, data });
  })
);

export default router;
