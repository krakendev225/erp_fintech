import express from 'express';
import { InvoiceService } from '../services/InvoiceService.js';
import { AuditService } from '../services/AuditService.js';
import { prisma } from '../db/prismaClient.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { invoiceSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

router.get('/purchase', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), asyncHandler(async (req, res) => {
  const invoices = await prisma.purchaseInvoice.findMany({
    include: {
      lines: { orderBy: { lineOrder: 'asc' } },
      voucher: true,
      purchaseAccount: true,
      supplierAccount: true,
    },
    orderBy: [
      { voucher: { voucherDate: 'asc' } },
      { voucherUid: 'asc' },
      { id: 'asc' },
    ],
  });
  res.json({ success: true, data: invoices });
}));

router.post('/purchase', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER'), validateRequest(invoiceSchemas.postPurchaseInvoice), asyncHandler(async (req, res) => {
  const result = await InvoiceService.postPurchaseInvoice(req.body);

  await AuditService.logEvent({
    req,
    action: 'PURCHASE_INVOICE_POST',
    entity: 'PurchaseInvoice',
    entityId: result.invoice.id,
    details: { voucherNumber: result.voucher.voucherNumber, totalAmount: result.invoice.totalAmount },
  });

  res.json({ success: true, data: result });
}));

router.get('/sales', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), asyncHandler(async (req, res) => {
  const invoices = await prisma.salesInvoice.findMany({
    include: {
      lines: { orderBy: { lineOrder: 'asc' } },
      voucher: true,
      salesAccount: true,
      customerAccount: true,
    },
    orderBy: [
      { voucher: { voucherDate: 'asc' } },
      { voucherUid: 'asc' },
      { id: 'asc' },
    ],
  });
  res.json({ success: true, data: invoices });
}));

router.post('/sales', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER'), validateRequest(invoiceSchemas.postSalesInvoice), asyncHandler(async (req, res) => {
  const result = await InvoiceService.postSalesInvoice(req.body);

  await AuditService.logEvent({
    req,
    action: 'SALES_INVOICE_POST',
    entity: 'SalesInvoice',
    entityId: result.invoice.id,
    details: { voucherNumber: result.voucher.voucherNumber, totalAmount: result.invoice.totalAmount },
  });

  res.json({ success: true, data: result });
}));

export default router;
