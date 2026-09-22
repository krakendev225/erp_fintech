import express from 'express';
import { LedgerService } from '../services/LedgerService.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ledgerSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

router.get('/', requireRole('ADMIN', 'ACCOUNTANT', 'VIEWER'), validateRequest(ledgerSchemas.getLedger), asyncHandler(async (req, res) => {
  const { startDate, endDate } = req.query;
  const ledger = await LedgerService.getAllGeneralLedger(
    startDate || null,
    endDate || null
  );
  res.json({ success: true, data: ledger });
}));

router.get('/:accountId', requireRole('ADMIN', 'ACCOUNTANT', 'VIEWER'), validateRequest(ledgerSchemas.getAccountLedger), asyncHandler(async (req, res) => {
  const { startDate, endDate } = req.query;
  const ledger = await LedgerService.getGeneralLedger(
    req.params.accountId,
    startDate || null,
    endDate || null
  );
  res.json({ success: true, data: ledger });
}));

export default router;
