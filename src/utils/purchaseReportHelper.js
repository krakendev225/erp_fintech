/**
 * Helper utilities for Purchase Report — Itemwise.
 * Strictly derives report rows dynamically from Purchase Invoices (pehnawa_purchase_invoices_data).
 */

/**
 * Normalizes and formats voucher type code for purchase invoices.
 */
export function getPurchaseVoucherTypeCode(voucherType, voucherNo = '') {
  const t = (voucherType || '').trim().toUpperCase();
  const n = (voucherNo || '').trim().toUpperCase();
  if (t === 'PURCHASE INVOICE' || t === 'PST' || t === 'PI' || n.startsWith('PI-')) {
    return 'PST';
  }
  return voucherType || 'PST';
}

/**
 * Flattens Purchase Invoices into individual item line rows.
 * Preserves historical snapshot values (itemCode, itemName, unit, rate, amount, supplierAccountName).
 *
 * @param {Array} invoices - Array of purchase invoice records from pehnawa_purchase_invoices_data
 * @returns {Array} - Flattened report rows
 */
export function flattenPurchaseInvoiceLines(invoices = []) {
  const flattened = [];

  invoices.forEach((inv, invIndex) => {
    if (!inv || !Array.isArray(inv.lines)) return;

    const voucherDate = inv.voucherDate || '';
    const dueDate = inv.dueDate || inv.voucherDate || '';
    const voucherNo = inv.voucherNo || `PI-${String(invIndex + 1).padStart(6, '0')}`;
    const voucherUid = inv.voucherUid || String(invIndex + 1);
    const voucherType = getPurchaseVoucherTypeCode(inv.voucherType, voucherNo);
    const supplierAccountId = inv.supplierAccountId || '';
    const supplierAccountName = inv.supplierAccountName || inv.supplierAccountId || 'Unknown Supplier';

    inv.lines.forEach((line, lineIndex) => {
      if (!line) return;

      const qty = Number(line.quantity) || 0;
      const rate = Number(line.rate) || 0;
      const amount = line.amount !== undefined && line.amount !== null && !isNaN(Number(line.amount))
        ? Number(line.amount)
        : qty * rate;

      flattened.push({
        id: `${voucherNo}-${line.id || lineIndex}`,
        invIndex,
        lineIndex,
        date: voucherDate,
        dueDate: dueDate,
        voucherNo: voucherNo,
        voucherUid: voucherUid,
        voucherType: voucherType,
        supplierAccountId: supplierAccountId,
        supplierAccountName: supplierAccountName,
        itemId: line.itemId || line.itemCode || '',
        itemCode: line.itemCode || line.itemId || '',
        itemName: line.itemName || line.itemCode || line.itemId || 'Unnamed Item',
        unit: line.unit || 'Pcs',
        quantity: qty,
        rate: rate,
        amount: amount,
      });
    });
  });

  return flattened;
}

/**
 * Filters and sorts purchase report rows based on date range and supplier account filters.
 *
 * @param {Array} invoices - Array of purchase invoice records
 * @param {Object} filters - Filter criteria
 * @param {string} filters.fromDate - ISO date string YYYY-MM-DD
 * @param {string} filters.toDate - ISO date string YYYY-MM-DD
 * @param {string} filters.supplierAccountId - Account ID or 'ALL'
 * @returns {Object} { rows, totalQuantity, totalAmount }
 */
export function filterAndSortPurchaseReport(invoices = [], filters = {}) {
  const {
    fromDate = '',
    toDate = '',
    supplierAccountId = 'ALL',
  } = filters;

  const allRows = flattenPurchaseInvoiceLines(invoices);

  const filtered = allRows.filter((row) => {
    // 1. Date Filter on Voucher Date (Inclusive)
    if (fromDate && row.date < fromDate) return false;
    if (toDate && row.date > toDate) return false;

    // 2. Supplier Account Filter
    if (supplierAccountId && supplierAccountId !== 'ALL') {
      if (row.supplierAccountId !== supplierAccountId) return false;
    }

    return true;
  });

  // Sort primarily by voucherDate ascending, then voucher sequence, preserving line order
  filtered.sort((a, b) => {
    const dateCmp = (a.date || '').localeCompare(b.date || '');
    if (dateCmp !== 0) return dateCmp;

    const invCmp = a.invIndex - b.invIndex;
    if (invCmp !== 0) return invCmp;

    return a.lineIndex - b.lineIndex;
  });

  const totalQuantity = filtered.reduce((sum, r) => sum + (r.quantity || 0), 0);
  const totalAmount = filtered.reduce((sum, r) => sum + (r.amount || 0), 0);

  return {
    rows: filtered,
    totalQuantity,
    totalAmount,
  };
}
