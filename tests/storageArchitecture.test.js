import { describe, it, expect, beforeEach } from 'vitest';
import {
  PREFERENCE_KEYS,
  DRAFT_KEYS,
  LEGACY_BUSINESS_KEYS,
  purgeLegacyBusinessKeys,
} from '../src/storage/storagePolicy.js';
import { getSidebarCollapsed, setSidebarCollapsed } from '../src/storage/uiStorage.js';
import { saveDraft, loadDraft, clearDraft } from '../src/storage/draftStorage.js';
import { loadCOAData, INITIAL_COA_DATA } from '../src/storage/coaStorage.js';
import { loadVouchers, loadLedger } from '../src/storage/voucherStorage.js';
import { loadStockItems, loadStockMovements, loadStockCategories, loadStockSubCategories, INITIAL_STOCK_CATEGORIES } from '../src/storage/stockStorage.js';
import { loadPurchaseInvoices } from '../src/storage/purchaseInvoiceStorage.js';
import { loadSalesInvoices } from '../src/storage/salesInvoiceStorage.js';
import { loadPurchaseReturns } from '../src/storage/purchaseReturnStorage.js';
import { loadSalesReturns } from '../src/storage/salesReturnStorage.js';

class LocalStorageMock {
  constructor() {
    this.store = {};
  }
  clear() {
    this.store = {};
  }
  getItem(key) {
    return this.store[key] || null;
  }
  setItem(key, value) {
    this.store[key] = String(value);
  }
  removeItem(key) {
    delete this.store[key];
  }
}

globalThis.localStorage = new LocalStorageMock();

describe('Storage Architecture & Boundary Migration Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. Legacy Business Keys Purge Test: Purges all 11 legacy business keys without touching UI preferences or drafts', () => {
    // Populate storage with legacy keys, UI preferences, and drafts
    LEGACY_BUSINESS_KEYS.forEach((key) => {
      localStorage.setItem(key, JSON.stringify({ mock: 'legacy_data' }));
    });
    localStorage.setItem('pehnawa_sidebar_collapsed', 'false');
    localStorage.setItem('purchase_invoice_draft', JSON.stringify({ draft: true }));

    // Execute purge
    purgeLegacyBusinessKeys();

    // Verify all legacy keys are purged
    LEGACY_BUSINESS_KEYS.forEach((key) => {
      expect(localStorage.getItem(key)).toBeNull();
    });

    // Verify UI preference and draft remain intact
    expect(localStorage.getItem('pehnawa_sidebar_collapsed')).toBe('false');
    expect(localStorage.getItem('purchase_invoice_draft')).not.toBeNull();
  });

  it('2. UI Storage Test: Correctly reads and writes sidebar preference', () => {
    setSidebarCollapsed(true);
    expect(localStorage.getItem('pehnawa_sidebar_collapsed')).toBe('true');
    expect(getSidebarCollapsed()).toBe(true);

    setSidebarCollapsed(false);
    expect(localStorage.getItem('pehnawa_sidebar_collapsed')).toBe('false');
    expect(getSidebarCollapsed()).toBe(false);
  });

  it('3. Draft Storage Test: Enforces *_draft namespace and auto-clears on demand', () => {
    const draftPayload = { supplierId: 'test-uuid', items: [{ itemId: 'item-1', quantity: 5 }] };
    
    // Save draft
    saveDraft('purchase_invoice_draft', draftPayload);
    expect(loadDraft('purchase_invoice_draft')).toEqual(draftPayload);

    // Attempt invalid key
    saveDraft('invalid_key_name', draftPayload);
    expect(localStorage.getItem('invalid_key_name')).toBeNull();

    // Clear draft
    clearDraft('purchase_invoice_draft');
    expect(loadDraft('purchase_invoice_draft')).toBeNull();
  });

  it('4. Business Storage Isolation Test: Business helpers do NOT read or fallback to LocalStorage', () => {
    // Plant contaminated legacy data in LocalStorage
    localStorage.setItem('pehnawa_coa_data', JSON.stringify({ controlAccounts: [{ id: '111', name: 'Fake Control' }] }));
    localStorage.setItem('pehnawa_vouchers_data', JSON.stringify([{ id: 'PV-999' }]));
    localStorage.setItem('pehnawa_stock_data', JSON.stringify([{ id: '101999' }]));
    localStorage.setItem('pehnawa_stock_movements', JSON.stringify([{ id: 'm-999' }]));

    // Execute load helpers when memory cache is empty
    const coa = loadCOAData();
    const vouchers = loadVouchers();
    const ledger = loadLedger();
    const stockItems = loadStockItems();
    const stockMovements = loadStockMovements();
    const purchaseInvoices = loadPurchaseInvoices();
    const salesInvoices = loadSalesInvoices();
    const purchaseReturns = loadPurchaseReturns();
    const salesReturns = loadSalesReturns();

    // Verify zero legacy contamination
    expect(coa.controlAccounts).toEqual([]);
    expect(coa.transactionalAccounts).toEqual([]);
    expect(vouchers).toEqual([]);
    expect(ledger).toEqual([]);
    expect(stockItems).toEqual([]);
    expect(stockMovements).toEqual([]);
    expect(purchaseInvoices).toEqual([]);
    expect(salesInvoices).toEqual([]);
    expect(purchaseReturns).toEqual([]);
    expect(salesReturns).toEqual([]);
  });

  it('5. System Metadata Immutability Test: Stock categories & subcategories are frozen in-memory constants', () => {
    const categories = loadStockCategories();
    const subCategories = loadStockSubCategories();

    expect(categories).toEqual(INITIAL_STOCK_CATEGORIES);
    expect(Object.isFrozen(categories)).toBe(true);
    expect(Object.isFrozen(subCategories)).toBe(true);
    expect(localStorage.getItem('pehnawa_stock_categories')).toBeNull();
  });
});
