/**
 * Helper utilities for Sales Report — Itemwise.
 * Strictly derives report rows dynamically from Sales Invoices (pehnawa_sales_invoices_data).
 */

/**
 * Normalizes and formats voucher type code for sales invoices.
 */
export function getSalesVoucherTypeCode(voucherType, voucherNo = '') {
  const t = (voucherType || '').trim().toUpperCase();
  const n = (voucherNo || '').trim().toUpperCase();
  if (t === 'SALES INVOICE' || t === 'SST' || t === 'SI' || n.startsWith('SI-')) {
    return 'SST';
  }
  return voucherType || 'SST';
}

/**
 * Flattens Sales Invoices into individual item line rows.
 * Preserves historical snapshot values (itemCode, itemName, unit, rate, amount, customerAccountName).
 *
 * @param {Array} invoices - Array of sales invoice records from pehnawa_sales_invoices_data
 * @returns {Array} - Flattened report rows
 */
export function flattenSalesInvoiceLines(invoices = []) {
  const flattened = [];

  invoices.forEach((inv, invIndex) => {
    if (!inv || !Array.isArray(inv.lines)) return;

    const voucherDate = inv.voucherDate || '';
    const dueDate = inv.dueDate || inv.voucherDate || '';
    const voucherNo = inv.voucherNo || `SI-${String(invIndex + 1).padStart(6, '0')}`;
    const voucherUid = inv.voucherUid || String(invIndex + 1);
    const voucherType = getSalesVoucherTypeCode(inv.voucherType, voucherNo);
    const customerAccountId = inv.customerAccountId || '';
    const customerAccountName = inv.customerAccountName || inv.customerAccountId || 'Unknown Customer';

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
        customerAccountId: customerAccountId,
        customerAccountName: customerAccountName,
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
 * Filters and sorts sales report rows based on date mode, date range, customer, and item filters.
 *
 * @param {Array} invoices - Array of sales invoice records
 * @param {Object} filters - Filter criteria
 * @param {string} filters.dateMode - 'Date' | 'DueDate'
 * @param {string} filters.fromDate - ISO date string YYYY-MM-DD
 * @param {string} filters.toDate - ISO date string YYYY-MM-DD
 * @param {string} filters.customerAccountId - Account ID or 'ALL'
 * @param {string} filters.itemId - Item ID or 'ALL'
 * @returns {Object} { rows, totalQuantity, totalAmount }
 */
export function filterAndSortSalesReport(invoices = [], filters = {}) {
  const {
    dateMode = 'Date',
    fromDate = '',
    toDate = '',
    customerAccountId = 'ALL',
    itemId = 'ALL',
  } = filters;

  const allRows = flattenSalesInvoiceLines(invoices);

  const filtered = allRows.filter((row) => {
    // 1. Date Filter (Inclusive)
    const targetDate = dateMode === 'DueDate' ? (row.dueDate || row.date) : row.date;
    if (fromDate && targetDate < fromDate) return false;
    if (toDate && targetDate > toDate) return false;

    // 2. Customer Filter
    if (customerAccountId && customerAccountId !== 'ALL') {
      if (row.customerAccountId !== customerAccountId) return false;
    }

    // 3. Item Filter
    if (itemId && itemId !== 'ALL') {
      if (row.itemId !== itemId && row.itemCode !== itemId) return false;
    }

    return true;
  });

  // Sort primarily by target date ascending, then voucherNo ascending, preserving line order
  filtered.sort((a, b) => {
    const dateA = dateMode === 'DueDate' ? (a.dueDate || a.date) : a.date;
    const dateB = dateMode === 'DueDate' ? (b.dueDate || b.date) : b.date;
    const dateCmp = dateA.localeCompare(dateB);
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
