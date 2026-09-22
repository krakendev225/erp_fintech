import { getAllTransactionalAccounts } from './coaStorage.js';
import { getAllStockItems } from './stockStorage.js';
import { loadLedger } from './voucherStorage.js';

const PURCHASE_INVOICES_KEY = 'pehnawa_purchase_invoices_data';

let isSynchronized = false;
let memoryPurchaseInvoiceCache = [];

export function transformPostgresPurchaseInvoiceToUI(pgInv) {
  const vDate = pgInv.voucher?.voucherDate
    ? (typeof pgInv.voucher.voucherDate === 'string'
        ? pgInv.voucher.voucherDate.split('T')[0]
        : new Date(pgInv.voucher.voucherDate).toISOString().split('T')[0])
    : (typeof pgInv.dueDate === 'string'
        ? pgInv.dueDate.split('T')[0]
        : new Date(pgInv.dueDate).toISOString().split('T')[0]);

  const dDate = pgInv.dueDate
    ? (typeof pgInv.dueDate === 'string'
        ? pgInv.dueDate.split('T')[0]
        : new Date(pgInv.dueDate).toISOString().split('T')[0])
    : vDate;

  const vNo = pgInv.voucherUid || pgInv.voucher?.voucherNumber || pgInv.id;

  return {
    id: pgInv.id,
    pgId: pgInv.id,
    voucherId: pgInv.voucherId,
    voucherUid: pgInv.voucherUid || pgInv.voucher?.voucherNumber || '1001',
    voucherType: 'Purchase Invoice',
    voucherNo: vNo,
    voucherDate: vDate,
    dueDate: dDate,
    billNo: pgInv.billNo || '',
    purchaseAccountId: pgInv.purchaseAccountId,
    purchaseAccountName: pgInv.purchaseAccount?.name || '',
    supplierAccountId: pgInv.supplierAccountId,
    supplierAccountName: pgInv.supplierAccount?.name || '',
    description: pgInv.description || '',
    totalQuantity: Number(pgInv.totalQuantity) || 0,
    totalAmount: Number(pgInv.totalAmount) || 0,
    lines: (pgInv.lines || []).map((l) => ({
      id: l.id,
      itemId: l.itemId,
      itemCode: l.itemCodeSnapshot,
      itemName: l.itemNameSnapshot,
      unit: l.unitSnapshot,
      quantity: Number(l.quantity) || 0,
      rate: Number(l.rate) || 0,
      amount: Number(l.amount) || 0,
    })),
    createdAt: pgInv.createdAt,
  };
}

export function syncPurchaseInvoicesFromPostgres(pgInvoices) {
  memoryPurchaseInvoiceCache = (pgInvoices || []).map(transformPostgresPurchaseInvoiceToUI);
  isSynchronized = true;
  return memoryPurchaseInvoiceCache;
}

export function loadPurchaseInvoices() {
  if (isSynchronized) {
    return memoryPurchaseInvoiceCache;
  }
  try {
    const raw = localStorage.getItem(PURCHASE_INVOICES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading purchase invoices:', err);
    return [];
  }
}

export function savePurchaseInvoices(invoices) {
  // In PostgreSQL mode, localStorage write is a no-op
  if (isSynchronized) {
    console.warn('savePurchaseInvoices: LocalStorage writes are disabled in PostgreSQL mode.');
    return;
  }
  try {
    localStorage.setItem(PURCHASE_INVOICES_KEY, JSON.stringify(invoices));
  } catch (err) {
    console.error('Error saving purchase invoices:', err);
    throw err;
  }
}

export function getNextPurchaseInvoiceNumber() {
  const invoices = loadPurchaseInvoices();
  let maxSeq = 0;
  invoices.forEach((inv) => {
    if (inv.voucherNo) {
      const match = inv.voucherNo.match(/(?:PI|PST)-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  });
  const nextSeq = maxSeq + 1;
  return `PST-${String(nextSeq).padStart(6, '0')}`;
}

export function getNextVoucherUid() {
  const invoices = loadPurchaseInvoices();
  let maxUid = 1000;
  invoices.forEach((inv) => {
    const num = parseInt(inv.voucherUid, 10);
    if (!isNaN(num) && num > maxUid) {
      maxUid = num;
    }
  });
  return String(maxUid + 1);
}

export function getSupplierBalance(supplierAccountId) {
  if (!supplierAccountId) return { balance: 0, display: '0.00' };
  const ledger = loadLedger();
  const postings = ledger.filter((p) => p.accountId === supplierAccountId);
  
  let net = 0;
  postings.forEach((p) => {
    const debit = Number(p.debit) || 0;
    const credit = Number(p.credit) || 0;
    net += debit - credit;
  });

  if (net < 0) {
    return { balance: net, display: `${Math.abs(net).toLocaleString()} Cr` };
  } else if (net > 0) {
    return { balance: net, display: `${net.toLocaleString()} Dr` };
  }
  return { balance: 0, display: '0.00' };
}

export function validatePurchaseInvoiceInput(invoiceInput, isEdit = false, currentVoucherNo = null) {
  if (!invoiceInput.voucherDate) {
    throw new Error('Voucher Date is required.');
  }
  if (!invoiceInput.dueDate) {
    throw new Error('Due Date is required.');
  }
  if (invoiceInput.dueDate < invoiceInput.voucherDate) {
    throw new Error('Due Date cannot be earlier than Voucher Date.');
  }
  if (!invoiceInput.purchaseAccountId) {
    throw new Error('Purchase Account is required.');
  }
  if (!invoiceInput.supplierAccountId) {
    throw new Error('Supplier Account is required.');
  }

  const coaAccounts = getAllTransactionalAccounts();
  const resolvedPurchaseAcc = coaAccounts.find((a) => a.id === invoiceInput.purchaseAccountId);
  if (!resolvedPurchaseAcc) {
    throw new Error(`Purchase Account ID "${invoiceInput.purchaseAccountId}" not found in Chart of Accounts.`);
  }

  const resolvedSupplierAcc = coaAccounts.find((a) => a.id === invoiceInput.supplierAccountId);
  if (!resolvedSupplierAcc) {
    throw new Error(`Supplier Account ID "${invoiceInput.supplierAccountId}" not found in Chart of Accounts.`);
  }

  if (!invoiceInput.lines || invoiceInput.lines.length === 0) {
    throw new Error('At least one item line is required.');
  }

  const stockMasterItems = getAllStockItems();
  const validLines = [];
  let totalQty = 0;
  let totalAmt = 0;

  for (let i = 0; i < invoiceInput.lines.length; i++) {
    const line = invoiceInput.lines[i];
    if (!line.itemId) {
      throw new Error(`Line ${i + 1}: Item is required.`);
    }

    const stockItem = stockMasterItems.find((it) => it.id === line.itemId || it.itemCode === line.itemId);
    if (!stockItem) {
      throw new Error(`Line ${i + 1}: Stock item ID "${line.itemId}" not found in Chart of Stocks.`);
    }

    if (!isEdit && stockItem.isActive === false) {
      throw new Error(`Line ${i + 1}: Item "${stockItem.itemName}" is Inactive and cannot be selected for new invoices.`);
    }

    const qty = parseFloat(line.quantity);
    if (isNaN(qty) || qty <= 0) {
      throw new Error(`Line ${i + 1}: Quantity must be greater than 0.`);
    }

    const rate = parseFloat(line.rate);
    if (isNaN(rate) || rate <= 0) {
      throw new Error(`Line ${i + 1}: Rate must be greater than 0.`);
    }

    const lineAmount = qty * rate;

    validLines.push({
      id: line.id || `line-${Date.now()}-${i}`,
      itemId: stockItem.id,
      itemCode: stockItem.itemCode,
      itemName: stockItem.itemName,
      unit: line.unit || stockItem.unit || 'Pcs',
      quantity: qty,
      rate: rate,
      amount: lineAmount,
    });

    totalQty += qty;
    totalAmt += lineAmount;
  }

  if (totalQty <= 0 || totalAmt <= 0) {
    throw new Error('Total Quantity and Total Amount must be greater than 0.');
  }

  return {
    validLines,
    totalQty,
    totalAmt,
    resolvedPurchaseAcc,
    resolvedSupplierAcc,
  };
}
