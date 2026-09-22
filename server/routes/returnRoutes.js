import express from 'express';
import { ReturnService } from '../services/ReturnService.js';
import { AuditService } from '../services/AuditService.js';
import { prisma } from '../db/prismaClient.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { returnSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

router.get('/purchase', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), asyncHandler(async (req, res) => {
  const returns = await prisma.purchaseReturn.findMany({
    include: {
      lines: { orderBy: { lineOrder: 'asc' } },
      voucher: true,
      purchaseReturnAccount: true,
      supplierAccount: true,
      originalInvoice: true,
    },
    orderBy: [
      { voucher: { voucherDate: 'asc' } },
      { voucherUid: 'asc' },
      { id: 'asc' },
    ],
  });
  res.json({ success: true, data: returns });
}));

router.post('/purchase', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER'), validateRequest(returnSchemas.postPurchaseReturn), asyncHandler(async (req, res) => {
  const result = await ReturnService.postPurchaseReturn(req.body);

  await AuditService.logEvent({
    req,
    action: 'PURCHASE_RETURN_POST',
    entity: 'PurchaseReturn',
    entityId: result.purchaseReturn.id,
    details: { voucherNumber: result.voucher.voucherNumber, totalAmount: result.purchaseReturn.totalAmount },
  });

  res.json({ success: true, data: result });
}));

router.get('/sales', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), asyncHandler(async (req, res) => {
  const returns = await prisma.salesReturn.findMany({
    include: {
      lines: { orderBy: { lineOrder: 'asc' } },
      voucher: true,
      salesReturnAccount: true,
      customerAccount: true,
      originalInvoice: true,
    },
    orderBy: [
      { voucher: { voucherDate: 'asc' } },
      { voucherUid: 'asc' },
      { id: 'asc' },
    ],
  });
  res.json({ success: true, data: returns });
}));

router.post('/sales', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER'), validateRequest(returnSchemas.postSalesReturn), asyncHandler(async (req, res) => {
  const result = await ReturnService.postSalesReturn(req.body);

  await AuditService.logEvent({
    req,
    action: 'SALES_RETURN_POST',
    entity: 'SalesReturn',
    entityId: result.salesReturn.id,
    details: { voucherNumber: result.voucher.voucherNumber, totalAmount: result.salesReturn.totalAmount },
  });

  res.json({ success: true, data: result });
}));

export default router;
