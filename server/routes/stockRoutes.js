import express from 'express';
import { InventoryService } from '../services/InventoryService.js';
import { AuditService } from '../services/AuditService.js';
import { prisma } from '../db/prismaClient.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { stockSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

router.get('/items', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), validateRequest(stockSchemas.getStocks), asyncHandler(async (req, res) => {
  const items = await prisma.stockItem.findMany({
    orderBy: { itemCode: 'asc' },
  });
  res.json({ success: true, data: items });
}));

router.get('/movements', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), validateRequest(stockSchemas.getStocks), asyncHandler(async (req, res) => {
  const movements = await prisma.stockMovement.findMany({
    orderBy: [{ movementDate: 'asc' }, { id: 'asc' }],
  });
  res.json({ success: true, data: movements });
}));

router.post('/items', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.createStockItem), asyncHandler(async (req, res) => {
  const item = await InventoryService.createStockItem(req.body);

  await AuditService.logEvent({
    req,
    action: 'STOCK_ITEM_CREATE',
    entity: 'StockItem',
    entityId: item.id,
    details: { itemCode: item.itemCode, itemName: item.itemName },
  });

  res.status(201).json({ success: true, data: item });
}));

router.put('/items/:id', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.updateStockItem), asyncHandler(async (req, res) => {
  const item = await InventoryService.updateStockItem(req.params.id, req.body);

  await AuditService.logEvent({
    req,
    action: 'STOCK_ITEM_UPDATE',
    entity: 'StockItem',
    entityId: item.id,
    details: { itemName: item.itemName },
  });

  res.json({ success: true, data: item });
}));

router.delete('/items/:id', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.deleteStockItem), asyncHandler(async (req, res) => {
  const result = await InventoryService.deleteStockItem(req.params.id);

  await AuditService.logEvent({
    req,
    action: 'STOCK_ITEM_DELETE',
    entity: 'StockItem',
    entityId: req.params.id,
  });

  res.json({ success: true, data: result });
}));

router.get('/items/:id/quantity', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), validateRequest(stockSchemas.getStockQuantity), asyncHandler(async (req, res) => {
  const stock = await InventoryService.getCurrentStock(req.params.id);
  res.json({ success: true, data: stock });
}));

export default router;
