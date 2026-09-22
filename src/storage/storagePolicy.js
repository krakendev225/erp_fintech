export const PREFERENCE_KEYS = [
  'pehnawa_sidebar_collapsed',
];

export const DRAFT_KEYS = [
  'purchase_invoice_draft',
  'sales_invoice_draft',
  'payment_voucher_draft',
  'receipt_voucher_draft',
  'journal_voucher_draft',
];

export const LEGACY_BUSINESS_KEYS = [
  'pehnawa_coa_data',
  'pehnawa_vouchers_data',
  'pehnawa_ledger_data',
  'pehnawa_stock_data',
  'pehnawa_stock_movements',
  'pehnawa_purchase_invoices_data',
  'pehnawa_sales_invoices_data',
  'pehnawa_purchase_returns_data',
  'pehnawa_sales_returns_data',
  'pehnawa_stock_categories',
  'pehnawa_stock_subcategories',
];

export function purgeLegacyBusinessKeys() {
  try {
    LEGACY_BUSINESS_KEYS.forEach((key) => {
      localStorage.removeItem(key);
    });
  } catch (err) {
    console.error('Failed to purge legacy business keys from LocalStorage:', err);
  }
}
