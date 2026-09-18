import { loadVouchers } from '../storage/voucherStorage.js';
import { loadPurchaseInvoices } from '../storage/purchaseInvoiceStorage.js';
import { loadSalesInvoices } from '../storage/salesInvoiceStorage.js';
import { loadPurchaseReturns } from '../storage/purchaseReturnStorage.js';
import { loadSalesReturns } from '../storage/salesReturnStorage.js';

/**
 * Normalizes voucher type to short standardized code (PV, RV, JV, PST, SST, PRT, SRT)
 */
export function getVoucherTypeCode(voucherType, voucherNo = '') {
  const type = (voucherType || '').trim().toUpperCase();
  const no = (voucherNo || '').trim().toUpperCase();

  if (type === 'PAYMENT VOUCHER' || type === 'PV' || no.startsWith('PV-')) return 'PV';
  if (type === 'RECEIPT VOUCHER' || type === 'RV' || no.startsWith('RV-')) return 'RV';
  if (type === 'JOURNAL VOUCHER' || type === 'JV' || no.startsWith('JV-')) return 'JV';
  if (type === 'PURCHASE INVOICE' || type === 'PST' || type === 'PI' || no.startsWith('PI-')) return 'PST';
  if (type === 'SALES INVOICE' || type === 'SST' || type === 'SI' || no.startsWith('SI-')) return 'SST';
  if (type === 'PURCHASE RETURN' || type === 'PRT' || type === 'PR' || no.startsWith('PR-')) return 'PRT';
  if (type === 'SALES RETURN' || type === 'SRT' || type === 'SR' || no.startsWith('SR-')) return 'SRT';

  return type || 'VOUCHER';
}

/**
 * Maps a ledger entry to its destination screen and checks if the source record exists.
 */
export function getDrilldownDestination(entry) {
  if (!entry || !entry.voucherNo) return null;

  const vCode = getVoucherTypeCode(entry.voucherType, entry.voucherNo);
  const vNo = entry.voucherNo.trim();

  let destination = null;

  switch (vCode) {
    case 'PV':
      destination = { screenId: 'payment', voucherNo: vNo, voucherType: 'PV' };
      break;
    case 'RV':
      destination = { screenId: 'receipt', voucherNo: vNo, voucherType: 'RV' };
      break;
    case 'JV':
      destination = { screenId: 'journal', voucherNo: vNo, voucherType: 'JV' };
      break;
    case 'PST':
      destination = { screenId: 'purchase', voucherNo: vNo, voucherType: 'PST' };
      break;
    case 'SST':
      destination = { screenId: 'sales', voucherNo: vNo, voucherType: 'SST' };
      break;
    case 'PRT':
      destination = { screenId: 'returns', returnTab: 'purchase', voucherNo: vNo, voucherType: 'PRT' };
      break;
    case 'SRT':
      destination = { screenId: 'returns', returnTab: 'sales', voucherNo: vNo, voucherType: 'SRT' };
      break;
    default:
      destination = null;
  }

  return destination;
}

/**
 * Validates that the referenced source voucher actually exists in persisted stores.
 */
export function verifySourceVoucherExists(destination) {
  if (!destination || !destination.voucherNo) return { exists: false, message: 'Invalid voucher reference.' };

  const { voucherNo, voucherType } = destination;

  if (voucherType === 'PV' || voucherType === 'RV' || voucherType === 'JV') {
    const vouchers = loadVouchers();
    const found = vouchers.some((v) => v.voucherNo === voucherNo || v.id === voucherNo);
    if (!found) {
      return { exists: false, message: `Source voucher ${voucherNo} could not be found.` };
    }
  } else if (voucherType === 'PST') {
    const invoices = loadPurchaseInvoices();
    const found = invoices.some((i) => i.voucherNo === voucherNo || i.id === voucherNo);
    if (!found) {
      return { exists: false, message: `Source Purchase Invoice ${voucherNo} could not be found.` };
    }
  } else if (voucherType === 'SST') {
    const invoices = loadSalesInvoices();
    const found = invoices.some((i) => i.voucherNo === voucherNo || i.id === voucherNo);
    if (!found) {
      return { exists: false, message: `Source Sales Invoice ${voucherNo} could not be found.` };
    }
  } else if (voucherType === 'PRT') {
    const returns = loadPurchaseReturns();
    const found = returns.some((r) => r.voucherNo === voucherNo || r.id === voucherNo);
    if (!found) {
      return { exists: false, message: `Source Purchase Return ${voucherNo} could not be found.` };
    }
  } else if (voucherType === 'SRT') {
    const returns = loadSalesReturns();
    const found = returns.some((r) => r.voucherNo === voucherNo || r.id === voucherNo);
    if (!found) {
      return { exists: false, message: `Source Sales Return ${voucherNo} could not be found.` };
    }
  }

  return { exists: true };
}
