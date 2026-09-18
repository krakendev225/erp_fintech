import { INITIAL_COA_DATA, saveCOAData } from '../storage/coaStorage.js';
import {
  INITIAL_STOCK_ITEMS,
  INITIAL_STOCK_CATEGORIES,
  INITIAL_STOCK_SUBCATEGORIES,
  saveStockItems,
  saveStockMovements,
  saveStockCategories,
  saveStockSubCategories,
} from '../storage/stockStorage.js';
import { saveVouchers, saveLedger } from '../storage/voucherStorage.js';
import { savePurchaseInvoices } from '../storage/purchaseInvoiceStorage.js';
import { saveSalesInvoices } from '../storage/salesInvoiceStorage.js';
import { savePurchaseReturns } from '../storage/purchaseReturnStorage.js';
import { saveSalesReturns } from '../storage/salesReturnStorage.js';

export const ALL_STORAGE_KEYS = [
  'pehnawa_coa_data',
  'pehnawa_stock_data',
  'pehnawa_stock_categories',
  'pehnawa_stock_subcategories',
  'pehnawa_stock_movements',
  'pehnawa_vouchers_data',
  'pehnawa_ledger_data',
  'pehnawa_purchase_invoices_data',
  'pehnawa_sales_invoices_data',
  'pehnawa_purchase_returns_data',
  'pehnawa_sales_returns_data',
];

/**
 * Completely clears all mock/seeded data, transactions, items, vouchers, returns,
 * and resets Chart of Accounts and Stock Categories to a clean baseline ready for fresh organization setup.
 */
export function clearAllOrganizationData() {
  saveCOAData(INITIAL_COA_DATA);
  saveStockCategories(INITIAL_STOCK_CATEGORIES);
  saveStockSubCategories(INITIAL_STOCK_SUBCATEGORIES);
  saveStockItems(INITIAL_STOCK_ITEMS);
  saveStockMovements([]);
  saveVouchers([]);
  saveLedger([]);
  savePurchaseInvoices([]);
  saveSalesInvoices([]);
  savePurchaseReturns([]);
  saveSalesReturns([]);
  return true;
}

/**
 * Exports complete ERP state to a JSON string.
 */
export function exportAllData() {
  const data = {};
  ALL_STORAGE_KEYS.forEach((key) => {
    const raw = localStorage.getItem(key);
    data[key] = raw ? JSON.parse(raw) : null;
  });
  return JSON.stringify(data, null, 2);
}

/**
 * Restores complete ERP state from a JSON backup.
 */
export function importAllData(jsonString) {
  try {
    const parsed = JSON.parse(jsonString);
    if (parsed.pehnawa_coa_data) saveCOAData(parsed.pehnawa_coa_data);
    if (parsed.pehnawa_stock_categories) saveStockCategories(parsed.pehnawa_stock_categories);
    if (parsed.pehnawa_stock_subcategories) saveStockSubCategories(parsed.pehnawa_stock_subcategories);
    if (parsed.pehnawa_stock_data) saveStockItems(parsed.pehnawa_stock_data);
    if (parsed.pehnawa_stock_movements) saveStockMovements(parsed.pehnawa_stock_movements);
    if (parsed.pehnawa_vouchers_data) saveVouchers(parsed.pehnawa_vouchers_data);
    if (parsed.pehnawa_ledger_data) saveLedger(parsed.pehnawa_ledger_data);
    if (parsed.pehnawa_purchase_invoices_data) savePurchaseInvoices(parsed.pehnawa_purchase_invoices_data);
    if (parsed.pehnawa_sales_invoices_data) saveSalesInvoices(parsed.pehnawa_sales_invoices_data);
    if (parsed.pehnawa_purchase_returns_data) savePurchaseReturns(parsed.pehnawa_purchase_returns_data);
    if (parsed.pehnawa_sales_returns_data) saveSalesReturns(parsed.pehnawa_sales_returns_data);
    return true;
  } catch (err) {
    console.error('Failed to import backup data:', err);
    throw err;
  }
}
