import express from 'express';
import { PostingEngine } from '../services/PostingEngine.js';
import { AuditService } from '../services/AuditService.js';
import { prisma } from '../db/prismaClient.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { voucherSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

router.get('/', requireRole('ADMIN', 'ACCOUNTANT', 'VIEWER'), validateRequest(voucherSchemas.getVouchers), asyncHandler(async (req, res) => {
  const { startDate, endDate, voucherType } = req.query || {};
  const where = {};
  if (voucherType) where.voucherType = voucherType;
  if (startDate || endDate) {
    where.voucherDate = {};
    if (startDate) where.voucherDate.gte = new Date(startDate);
    if (endDate) where.voucherDate.lte = new Date(endDate);
  }

  const vouchers = await prisma.voucher.findMany({
    where,
    include: {
      lines: {
        include: {
          account: {
            select: {
              id: true,
              code: true,
              name: true,
              level: true,
              accountType: true,
              normalBalance: true,
              reportRole: true,
            },
          },
        },
        orderBy: {
          lineOrder: 'asc',
        },
      },
    },
    orderBy: [
      { voucherDate: 'asc' },
      { voucherNumber: 'asc' },
      { id: 'asc' },
    ],
  });
  res.json({ success: true, data: vouchers });
}));

router.post('/', requireRole('ADMIN', 'ACCOUNTANT'), validateRequest(voucherSchemas.postVoucher), asyncHandler(async (req, res) => {
  const result = await PostingEngine.postVoucher(req.body);

  await AuditService.logEvent({
    req,
    action: 'VOUCHER_POST',
    entity: 'Voucher',
    entityId: result.voucher.id,
    details: { voucherNumber: result.voucher.voucherNumber, voucherType: result.voucher.voucherType },
  });

  res.json({ success: true, data: result });
}));

export default router;
