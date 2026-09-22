import express from 'express';
import { InventoryService } from '../services/InventoryService.js';
import { CategoryService } from '../services/CategoryService.js';
import { AuditService } from '../services/AuditService.js';
import { prisma } from '../db/prismaClient.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { stockSchemas } from '../middleware/validationSchemas.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

// --- Stock Category Routes ---

router.get('/categories', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), asyncHandler(async (req, res) => {
  const activeOnly = req.query.activeOnly === 'true';
  const categories = await CategoryService.getCategories({ activeOnly });
  res.json({ success: true, data: categories });
}));

router.post('/categories', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.createCategory), asyncHandler(async (req, res) => {
  const category = await CategoryService.createCategory(req.body);

  await AuditService.logEvent({
    req,
    action: 'STOCK_CATEGORY_CREATE',
    entity: 'StockCategory',
    entityId: category.id,
    details: { code: category.code, name: category.name },
  });

  res.status(201).json({ success: true, data: category });
}));

router.patch('/categories/:id', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.updateCategory), asyncHandler(async (req, res) => {
  const category = await CategoryService.updateCategory(req.params.id, req.body);

  const action = req.body.isActive === false
    ? 'STOCK_CATEGORY_DEACTIVATE'
    : req.body.isActive === true
    ? 'STOCK_CATEGORY_ACTIVATE'
    : 'STOCK_CATEGORY_UPDATE';

  await AuditService.logEvent({
    req,
    action,
    entity: 'StockCategory',
    entityId: category.id,
    details: { code: category.code, name: category.name, isActive: category.isActive },
  });

  res.json({ success: true, data: category });
}));

router.delete('/categories/:id', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.deleteCategory), asyncHandler(async (req, res) => {
  const result = await CategoryService.deleteCategory(req.params.id);

  await AuditService.logEvent({
    req,
    action: 'STOCK_CATEGORY_DELETE',
    entity: 'StockCategory',
    entityId: req.params.id,
    details: { name: result.category.name, code: result.category.code },
  });

  res.json({ success: true, data: result });
}));

// --- Stock SubCategory Routes ---

router.get('/subcategories', requireRole('ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'), asyncHandler(async (req, res) => {
  const activeOnly = req.query.activeOnly === 'true';
  const categoryId = req.query.categoryId || undefined;
  const subCategories = await CategoryService.getSubCategories({ categoryId, activeOnly });
  res.json({ success: true, data: subCategories });
}));

router.post('/subcategories', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.createSubCategory), asyncHandler(async (req, res) => {
  const subCategory = await CategoryService.createSubCategory(req.body);

  await AuditService.logEvent({
    req,
    action: 'STOCK_SUBCATEGORY_CREATE',
    entity: 'StockSubCategory',
    entityId: subCategory.id,
    details: { code: subCategory.code, name: subCategory.name, categoryId: subCategory.categoryId },
  });

  res.status(201).json({ success: true, data: subCategory });
}));

router.patch('/subcategories/:id', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.updateSubCategory), asyncHandler(async (req, res) => {
  const subCategory = await CategoryService.updateSubCategory(req.params.id, req.body);

  const action = req.body.isActive === false
    ? 'STOCK_SUBCATEGORY_DEACTIVATE'
    : req.body.isActive === true
    ? 'STOCK_SUBCATEGORY_ACTIVATE'
    : 'STOCK_SUBCATEGORY_UPDATE';

  await AuditService.logEvent({
    req,
    action,
    entity: 'StockSubCategory',
    entityId: subCategory.id,
    details: { code: subCategory.code, name: subCategory.name, isActive: subCategory.isActive },
  });

  res.json({ success: true, data: subCategory });
}));

router.delete('/subcategories/:id', requireRole('ADMIN', 'INVENTORY_MANAGER'), validateRequest(stockSchemas.deleteSubCategory), asyncHandler(async (req, res) => {
  const result = await CategoryService.deleteSubCategory(req.params.id);

  await AuditService.logEvent({
    req,
    action: 'STOCK_SUBCATEGORY_DELETE',
    entity: 'StockSubCategory',
    entityId: req.params.id,
    details: { name: result.subCategory.name, code: result.subCategory.code },
  });

  res.json({ success: true, data: result });
}));

// --- Existing Stock Item Routes ---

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

