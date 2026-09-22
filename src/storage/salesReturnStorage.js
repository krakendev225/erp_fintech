import { getAllTransactionalAccounts } from './coaStorage.js';
import { loadSalesInvoices } from './salesInvoiceStorage.js';
import { loadLedger } from './voucherStorage.js';

const SALES_RETURNS_KEY = 'pehnawa_sales_returns_data';

let isSynchronized = false;
let memorySalesReturnCache = [];

export function transformPostgresSalesReturnToUI(pgRet) {
  const vDate = pgRet.voucher?.voucherDate
    ? (typeof pgRet.voucher.voucherDate === 'string'
        ? pgRet.voucher.voucherDate.split('T')[0]
        : new Date(pgRet.voucher.voucherDate).toISOString().split('T')[0])
    : (typeof pgRet.returnDate === 'string'
        ? pgRet.returnDate.split('T')[0]
        : new Date(pgRet.returnDate).toISOString().split('T')[0]);

  const vNo = pgRet.voucherUid || pgRet.voucher?.voucherNumber || pgRet.id;

  return {
    id: pgRet.id,
    pgId: pgRet.id,
    voucherId: pgRet.voucherId,
    voucherUid: pgRet.voucherUid || pgRet.voucher?.voucherNumber || '1001',
    voucherType: 'Sales Return',
    voucherNo: vNo,
    voucherDate: vDate,
    originalSalesInvoiceId: pgRet.originalInvoiceId,
    originalSalesInvoiceNo: pgRet.originalInvoice?.voucherUid || pgRet.originalInvoiceId,
    salesPerson: pgRet.salesPerson || '',
    location: pgRet.location || '',
    billNo: pgRet.billNo || '',
    salesReturnAccountId: pgRet.salesReturnAccountId,
    salesReturnAccountName: pgRet.salesReturnAccount?.name || '',
    customerAccountId: pgRet.customerAccountId,
    customerAccountName: pgRet.customerAccount?.name || '',
    description: pgRet.description || '',
    totalItems: (pgRet.lines || []).length,
    totalQuantity: Number(pgRet.totalQuantity) || 0,
    totalAmount: Number(pgRet.totalAmount) || 0,
    lines: (pgRet.lines || []).map((l) => ({
      id: l.id,
      originalInvoiceLineId: l.originalInvoiceLineId,
      itemId: l.itemId,
      itemCode: l.itemCodeSnapshot,
      itemName: l.itemNameSnapshot,
      unit: l.unitSnapshot,
      quantity: Number(l.quantity) || 0,
      rate: Number(l.rate) || 0,
      amount: Number(l.amount) || 0,
    })),
    createdAt: pgRet.createdAt,
  };
}

export function syncSalesReturnsFromPostgres(pgReturns) {
  memorySalesReturnCache = (pgReturns || []).map(transformPostgresSalesReturnToUI);
  isSynchronized = true;
  return memorySalesReturnCache;
}

export function loadSalesReturns() {
  if (isSynchronized) {
    return memorySalesReturnCache;
  }
  try {
    const raw = localStorage.getItem(SALES_RETURNS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading sales returns:', err);
    return [];
  }
}

export function saveSalesReturns(returns) {
  if (isSynchronized) {
    console.warn('saveSalesReturns: LocalStorage writes are disabled in PostgreSQL mode.');
    return;
  }
  try {
    localStorage.setItem(SALES_RETURNS_KEY, JSON.stringify(returns));
  } catch (err) {
    console.error('Error saving sales returns:', err);
    throw err;
  }
}

export function getNextSalesReturnNumber() {
  const returns = loadSalesReturns();
  let maxSeq = 0;
  returns.forEach((r) => {
    if (r.voucherNo) {
      const match = r.voucherNo.match(/(?:SR|SRT)-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  });
  const nextSeq = maxSeq + 1;
  return `SRT-${String(nextSeq).padStart(6, '0')}`;
}

export function getNextSalesReturnVoucherUid() {
  const returns = loadSalesReturns();
  let maxUid = 1000;
  returns.forEach((r) => {
    const num = parseInt(r.voucherUid, 10);
    if (!isNaN(num) && num > maxUid) {
      maxUid = num;
    }
  });
  return String(maxUid + 1);
}

export function getSalesReturnById(id) {
  return loadSalesReturns().find((r) => r.id === id || r.voucherNo === id);
}

export function getSalesReturnByVoucherNo(voucherNo) {
  return loadSalesReturns().find((r) => r.voucherNo === voucherNo);
}

export function getSalesReturns() {
  return loadSalesReturns().slice().sort((a, b) => a.voucherNo.localeCompare(b.voucherNo));
}

export function getReturnableSalesItems(salesInvoiceIdOrNo, currentReturnVoucherNo = null) {
  const invoices = loadSalesInvoices();
  const originalInvoice = invoices.find(
    (inv) => inv.id === salesInvoiceIdOrNo || inv.voucherNo === salesInvoiceIdOrNo || inv.pgId === salesInvoiceIdOrNo
  );

  if (!originalInvoice) {
    return [];
  }

  const allReturns = loadSalesReturns();
  const matchingReturns = allReturns.filter(
    (r) =>
      (r.originalSalesInvoiceId === originalInvoice.id || r.originalSalesInvoiceNo === originalInvoice.voucherNo) &&
      (!currentReturnVoucherNo || r.voucherNo !== currentReturnVoucherNo)
  );

  const returnedQtyMap = {};
  matchingReturns.forEach((ret) => {
    (ret.lines || []).forEach((line) => {
      const key = line.originalInvoiceLineId || line.itemId;
      returnedQtyMap[key] = (returnedQtyMap[key] || 0) + (Number(line.quantity) || 0);
    });
  });

  return (originalInvoice.lines || []).map((line) => {
    const originalQty = Number(line.quantity) || 0;
    const prevReturned = returnedQtyMap[line.id] || returnedQtyMap[line.itemId] || 0;
    const remainingQty = Math.max(0, originalQty - prevReturned);

    return {
      originalInvoiceLineId: line.id,
      itemId: line.itemId,
      itemCode: line.itemCode,
      itemName: line.itemName,
      unit: line.unit || 'Pcs',
      rate: Number(line.rate) || 0,
      originalQuantity: originalQty,
      previousReturnedQuantity: prevReturned,
      remainingQuantity: remainingQty,
    };
  });
}

export function getReturnableSalesInvoices() {
  const invoices = loadSalesInvoices();
  return invoices.filter((inv) => {
    const returnableItems = getReturnableSalesItems(inv.id);
    return returnableItems.some((it) => it.remainingQuantity > 0);
  });
}
