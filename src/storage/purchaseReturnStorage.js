import { getAllTransactionalAccounts } from './coaStorage.js';
import { loadPurchaseInvoices } from './purchaseInvoiceStorage.js';
import { loadLedger } from './voucherStorage.js';

const PURCHASE_RETURNS_KEY = 'pehnawa_purchase_returns_data';

let isSynchronized = false;
let memoryPurchaseReturnCache = [];

export function transformPostgresPurchaseReturnToUI(pgRet) {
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
    voucherType: 'Purchase Return',
    voucherNo: vNo,
    voucherDate: vDate,
    originalPurchaseInvoiceId: pgRet.originalInvoiceId,
    originalPurchaseInvoiceNo: pgRet.originalInvoice?.voucherUid || pgRet.originalInvoiceId,
    billNo: pgRet.billNo || '',
    purchaseReturnAccountId: pgRet.purchaseReturnAccountId,
    purchaseReturnAccountName: pgRet.purchaseReturnAccount?.name || '',
    supplierAccountId: pgRet.supplierAccountId,
    supplierAccountName: pgRet.supplierAccount?.name || '',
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

export function syncPurchaseReturnsFromPostgres(pgReturns) {
  memoryPurchaseReturnCache = (pgReturns || []).map(transformPostgresPurchaseReturnToUI);
  isSynchronized = true;
  return memoryPurchaseReturnCache;
}

export function loadPurchaseReturns() {
  if (isSynchronized) {
    return memoryPurchaseReturnCache;
  }
  try {
    const raw = localStorage.getItem(PURCHASE_RETURNS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading purchase returns:', err);
    return [];
  }
}

export function savePurchaseReturns(returns) {
  if (isSynchronized) {
    console.warn('savePurchaseReturns: LocalStorage writes are disabled in PostgreSQL mode.');
    return;
  }
  try {
    localStorage.setItem(PURCHASE_RETURNS_KEY, JSON.stringify(returns));
  } catch (err) {
    console.error('Error saving purchase returns:', err);
    throw err;
  }
}

export function getNextPurchaseReturnNumber() {
  const returns = loadPurchaseReturns();
  let maxSeq = 0;
  returns.forEach((r) => {
    if (r.voucherNo) {
      const match = r.voucherNo.match(/(?:PR|PRT)-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  });
  const nextSeq = maxSeq + 1;
  return `PRT-${String(nextSeq).padStart(6, '0')}`;
}

export function getNextPurchaseReturnVoucherUid() {
  const returns = loadPurchaseReturns();
  let maxUid = 1000;
  returns.forEach((r) => {
    const num = parseInt(r.voucherUid, 10);
    if (!isNaN(num) && num > maxUid) {
      maxUid = num;
    }
  });
  return String(maxUid + 1);
}

export function getPurchaseReturnById(id) {
  return loadPurchaseReturns().find((r) => r.id === id || r.voucherNo === id);
}

export function getPurchaseReturnByVoucherNo(voucherNo) {
  return loadPurchaseReturns().find((r) => r.voucherNo === voucherNo);
}

export function getPurchaseReturns() {
  return loadPurchaseReturns().slice().sort((a, b) => a.voucherNo.localeCompare(b.voucherNo));
}

export function getReturnablePurchaseItems(purchaseInvoiceIdOrNo, currentReturnVoucherNo = null) {
  const invoices = loadPurchaseInvoices();
  const originalInvoice = invoices.find(
    (inv) => inv.id === purchaseInvoiceIdOrNo || inv.voucherNo === purchaseInvoiceIdOrNo || inv.pgId === purchaseInvoiceIdOrNo
  );

  if (!originalInvoice) {
    return [];
  }

  const allReturns = loadPurchaseReturns();
  const matchingReturns = allReturns.filter(
    (r) =>
      (r.originalPurchaseInvoiceId === originalInvoice.id || r.originalPurchaseInvoiceNo === originalInvoice.voucherNo) &&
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

export function getReturnablePurchaseInvoices() {
  const invoices = loadPurchaseInvoices();
  return invoices.filter((inv) => {
    const returnableItems = getReturnablePurchaseItems(inv.id);
    return returnableItems.some((it) => it.remainingQuantity > 0);
  });
}
