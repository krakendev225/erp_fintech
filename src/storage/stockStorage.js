const STOCK_STORAGE_KEY = 'pehnawa_stock_data';
const MOVEMENTS_STORAGE_KEY = 'pehnawa_stock_movements';
const CATEGORIES_STORAGE_KEY = 'pehnawa_stock_categories';
const SUBCATEGORIES_STORAGE_KEY = 'pehnawa_stock_subcategories';

export const INITIAL_STOCK_CATEGORIES = [
  { id: '1', code: '01', name: 'Ready-to-Wear (Stitched)' },
  { id: '2', code: '02', name: 'Unstitched Fabrics' },
  { id: '3', code: '03', name: 'Accessories & Shawls' },
  { id: '4', code: '04', name: 'Footwear & Bags' },
];

export const INITIAL_STOCK_SUBCATEGORIES = [
  { id: '11', categoryId: '1', code: '0101', name: 'Kurtas & Shirts' },
  { id: '12', categoryId: '1', code: '0102', name: '2-Piece & 3-Piece Suits' },
  { id: '13', categoryId: '1', code: '0103', name: 'Trousers & Shalwars' },
  { id: '21', categoryId: '2', code: '0201', name: 'Lawn & Cotton' },
  { id: '22', categoryId: '2', code: '0202', name: 'Silk & Chiffon' },
  { id: '23', categoryId: '2', code: '0203', name: 'Wool & Khaddar' },
  { id: '31', categoryId: '3', code: '0301', name: 'Stoles & Dupattas' },
  { id: '32', categoryId: '3', code: '0302', name: 'Shawls' },
  { id: '41', categoryId: '4', code: '0401', name: 'Khussas & Footwear' },
  { id: '42', categoryId: '4', code: '0402', name: 'Clutches & Bags' },
];

export const INITIAL_STOCK_ITEMS = [];

export function loadStockCategories() {
  try {
    const raw = localStorage.getItem(CATEGORIES_STORAGE_KEY);
    if (!raw) {
      saveStockCategories(INITIAL_STOCK_CATEGORIES);
      return INITIAL_STOCK_CATEGORIES;
    }
    const categories = JSON.parse(raw);
    if (!Array.isArray(categories) || categories.length === 0) {
      saveStockCategories(INITIAL_STOCK_CATEGORIES);
      return INITIAL_STOCK_CATEGORIES;
    }
    return categories;
  } catch (err) {
    console.error('Error loading stock categories:', err);
    return INITIAL_STOCK_CATEGORIES;
  }
}

export function saveStockCategories(categories) {
  try {
    localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
  } catch (err) {
    console.error('Error saving stock categories:', err);
    throw err;
  }
}

export function loadStockSubCategories() {
  try {
    const raw = localStorage.getItem(SUBCATEGORIES_STORAGE_KEY);
    if (!raw) {
      saveStockSubCategories(INITIAL_STOCK_SUBCATEGORIES);
      return INITIAL_STOCK_SUBCATEGORIES;
    }
    const subCategories = JSON.parse(raw);
    if (!Array.isArray(subCategories) || subCategories.length === 0) {
      saveStockSubCategories(INITIAL_STOCK_SUBCATEGORIES);
      return INITIAL_STOCK_SUBCATEGORIES;
    }
    return subCategories;
  } catch (err) {
    console.error('Error loading stock subcategories:', err);
    return INITIAL_STOCK_SUBCATEGORIES;
  }
}

export function saveStockSubCategories(subCategories) {
  try {
    localStorage.setItem(SUBCATEGORIES_STORAGE_KEY, JSON.stringify(subCategories));
  } catch (err) {
    console.error('Error saving stock subcategories:', err);
    throw err;
  }
}

let memoryStockCache = null;

export function transformPostgresStockToUI(pgItems = []) {
  return pgItems.map((item) => ({
    pgId: item.id,
    id: item.itemCode,
    itemCode: item.itemCode,
    barcode: item.barcode || item.itemCode,
    itemName: item.itemName,
    unit: item.unit || 'Pcs',
    purchaseRate: Number(item.purchaseRate) || 0,
    saleRate: Number(item.saleRate) || 0,
    openingQuantity: Number(item.openingQuantity) || 0,
    openingRate: Number(item.openingRate) || 0,
    reorderLevel: Number(item.reorderLevel) || 5,
    isActive: item.isActive !== false,
    categoryId: '1',
    subCategoryId: '11',
  }));
}

export function syncStockFromPostgres(pgItems = []) {
  const transformed = transformPostgresStockToUI(pgItems);
  memoryStockCache = transformed;
  return transformed;
}

export function loadStockItems() {
  if (memoryStockCache !== null) {
    return memoryStockCache;
  }
  try {
    const raw = localStorage.getItem(STOCK_STORAGE_KEY);
    if (!raw) {
      return INITIAL_STOCK_ITEMS;
    }
    const items = JSON.parse(raw);
    const normalized = items.map((item) => ({
      pgId: item.pgId || item.id,
      id: item.id || item.itemCode,
      itemCode: item.itemCode,
      barcode: item.barcode || item.itemCode,
      itemName: item.itemName,
      unit: item.unit || 'Pcs',
      purchaseRate: Number(item.purchaseRate) || 0,
      saleRate: Number(item.saleRate) || 0,
      openingQuantity: Number(item.openingQuantity) || 0,
      openingRate: Number(item.openingRate) || 0,
      reorderLevel: Number(item.reorderLevel) || 5,
      isActive: item.isActive !== false,
      categoryId: item.categoryId || '1',
      subCategoryId: item.subCategoryId || '11',
    }));
    return normalized;
  } catch (err) {
    console.error('Error loading stock items:', err);
    return INITIAL_STOCK_ITEMS;
  }
}

export function saveStockItems(items) {
  // Stock Master writes are 100% PostgreSQL-backed.
  // Update in-memory cache for unmigrated UI read helpers without mutating localStorage.
  memoryStockCache = items;
}

export function loadStockMovements() {
  try {
    const raw = localStorage.getItem(MOVEMENTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading stock movements:', err);
    return [];
  }
}

export function saveStockMovements(movements) {
  try {
    localStorage.setItem(MOVEMENTS_STORAGE_KEY, JSON.stringify(movements));
  } catch (err) {
    console.error('Error saving stock movements:', err);
    throw err;
  }
}

export function getAllStockItems() {
  return loadStockItems().slice().sort((a, b) => String(a.itemCode).localeCompare(String(b.itemCode)));
}

export function getActiveStockItems() {
  return getAllStockItems().filter((item) => item.isActive !== false);
}

export function getStockItemById(id) {
  return loadStockItems().find((item) => item.id === id || item.itemCode === id);
}

export function getCurrentStockQuantity(itemId, options = {}) {
  const item = getStockItemById(itemId);
  if (!item) return 0;

  const movements = loadStockMovements();
  let stock = item.openingQuantity || 0;

  movements.forEach((m) => {
    if (m.itemId === item.id || m.itemCode === item.itemCode) {
      if (
        options.excludeVoucherNo &&
        m.voucherNo === options.excludeVoucherNo &&
        (!options.excludeVoucherType || m.voucherType === options.excludeVoucherType)
      ) {
        // Skip excluded voucher movement (used when editing an existing invoice)
        return;
      }
      const qtyIn = Number(m.quantityIn) || 0;
      const qtyOut = Number(m.quantityOut) || 0;
      stock += qtyIn - qtyOut;
    }
  });

  return stock;
}

export function getNextItemCode() {
  const items = loadStockItems();
  let maxCode = 101000;
  items.forEach((item) => {
    const num = parseInt(item.itemCode, 10);
    if (!isNaN(num) && num > maxCode) {
      maxCode = num;
    }
  });
  return String(maxCode + 1);
}

export function addStockItem(itemInput) {
  if (!itemInput.itemName || !itemInput.itemName.trim()) {
    throw new Error('Item Name is required.');
  }

  const items = loadStockItems();
  const nextCode = getNextItemCode();
  const nowIso = new Date().toISOString();

  const newItem = {
    id: nextCode,
    itemCode: nextCode,
    barcode: itemInput.barcode ? itemInput.barcode.trim() : nextCode,
    itemName: itemInput.itemName.trim(),
    categoryId: itemInput.categoryId || '1',
    subCategoryId: itemInput.subCategoryId || '11',
    unit: itemInput.unit ? itemInput.unit.trim() : 'Pcs',
    purchaseRate: parseFloat(itemInput.purchaseRate) || 0,
    saleRate: parseFloat(itemInput.saleRate) || 0,
    openingQuantity: parseFloat(itemInput.openingQuantity) || 0,
    openingRate: parseFloat(itemInput.openingRate) || 0,
    reorderLevel: parseFloat(itemInput.reorderLevel) !== undefined && !isNaN(parseFloat(itemInput.reorderLevel)) ? parseFloat(itemInput.reorderLevel) : 5,
    isActive: itemInput.isActive !== undefined ? itemInput.isActive : true,
    createdAt: nowIso,
  };

  const updatedItems = [...items, newItem];
  saveStockItems(updatedItems);
  return newItem;
}

export function updateStockItem(id, itemInput) {
  const items = loadStockItems();
  const index = items.findIndex((it) => it.id === id || it.itemCode === id);
  if (index === -1) {
    throw new Error(`Item with ID "${id}" not found.`);
  }

  if (!itemInput.itemName || !itemInput.itemName.trim()) {
    throw new Error('Item Name is required.');
  }

  const existing = items[index];
  const movements = loadStockMovements();
  const hasMovements = movements.some((m) => m.itemId === existing.id || m.itemCode === existing.itemCode);

  // If item has movements, preserve opening stock integrity
  const openingQty = hasMovements ? existing.openingQuantity : (parseFloat(itemInput.openingQuantity) || 0);
  const openingRt = hasMovements ? existing.openingRate : (parseFloat(itemInput.openingRate) || 0);

  const updatedItem = {
    ...existing,
    itemName: itemInput.itemName.trim(),
    barcode: itemInput.barcode !== undefined ? itemInput.barcode.trim() : existing.barcode || existing.itemCode,
    categoryId: itemInput.categoryId || existing.categoryId || '1',
    subCategoryId: itemInput.subCategoryId || existing.subCategoryId || '11',
    unit: itemInput.unit ? itemInput.unit.trim() : existing.unit,
    purchaseRate: parseFloat(itemInput.purchaseRate) || 0,
    saleRate: parseFloat(itemInput.saleRate) || 0,
    openingQuantity: openingQty,
    openingRate: openingRt,
    reorderLevel: parseFloat(itemInput.reorderLevel) !== undefined && !isNaN(parseFloat(itemInput.reorderLevel)) ? parseFloat(itemInput.reorderLevel) : (existing.reorderLevel || 5),
    isActive: itemInput.isActive !== undefined ? itemInput.isActive : existing.isActive,
    updatedAt: new Date().toISOString(),
  };

  items[index] = updatedItem;
  saveStockItems(items);
  return updatedItem;
}

export function deleteStockItem(id) {
  const items = loadStockItems();
  const itemToDelete = items.find((it) => it.id === id || it.itemCode === id);
  if (!itemToDelete) {
    throw new Error(`Item with ID "${id}" not found.`);
  }

  // Deletion Safeguard: Check if item has stock movements
  const movements = loadStockMovements();
  const hasMovements = movements.some(
    (m) => m.itemId === itemToDelete.id || m.itemCode === itemToDelete.itemCode
  );

  if (hasMovements) {
    throw new Error(
      `Cannot delete item "${itemToDelete.itemName}" (${itemToDelete.itemCode}) because it has historical stock movements. Please toggle its status to "Inactive" instead.`
    );
  }

  const updated = items.filter((it) => it.id !== itemToDelete.id && it.itemCode !== itemToDelete.itemCode);
  saveStockItems(updated);
  return true;
}
