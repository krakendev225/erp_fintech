import { getAllTransactionalAccounts } from './coaStorage.js';
import { getAllStockItems, getCurrentStockQuantity } from './stockStorage.js';
import { loadLedger } from './voucherStorage.js';

const SALES_INVOICES_KEY = 'pehnawa_sales_invoices_data';

let isSynchronized = false;
let memorySalesInvoiceCache = [];

export function transformPostgresSalesInvoiceToUI(pgInv) {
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
    voucherType: 'Sales Invoice',
    voucherNo: vNo,
    voucherDate: vDate,
    dueDate: dDate,
    billNo: pgInv.billNo || '',
    salesAccountId: pgInv.salesAccountId,
    salesAccountName: pgInv.salesAccount?.name || '',
    customerAccountId: pgInv.customerAccountId,
    customerAccountName: pgInv.customerAccount?.name || '',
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

export function syncSalesInvoicesFromPostgres(pgInvoices) {
  memorySalesInvoiceCache = (pgInvoices || []).map(transformPostgresSalesInvoiceToUI);
  isSynchronized = true;
  return memorySalesInvoiceCache;
}

export function loadSalesInvoices() {
  if (isSynchronized) {
    return memorySalesInvoiceCache;
  }
  try {
    const raw = localStorage.getItem(SALES_INVOICES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading sales invoices:', err);
    return [];
  }
}

export function saveSalesInvoices(invoices) {
  if (isSynchronized) {
    console.warn('saveSalesInvoices: LocalStorage writes are disabled in PostgreSQL mode.');
    return;
  }
  try {
    localStorage.setItem(SALES_INVOICES_KEY, JSON.stringify(invoices));
  } catch (err) {
    console.error('Error saving sales invoices:', err);
    throw err;
  }
}

export function getNextSalesInvoiceNumber() {
  const invoices = loadSalesInvoices();
  let maxSeq = 0;
  invoices.forEach((inv) => {
    if (inv.voucherNo) {
      const match = inv.voucherNo.match(/(?:SI|SST)-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  });
  const nextSeq = maxSeq + 1;
  return `SST-${String(nextSeq).padStart(6, '0')}`;
}

export function getNextSalesVoucherUid() {
  const invoices = loadSalesInvoices();
  let maxUid = 1000;
  invoices.forEach((inv) => {
    const num = parseInt(inv.voucherUid, 10);
    if (!isNaN(num) && num > maxUid) {
      maxUid = num;
    }
  });
  return String(maxUid + 1);
}

export function getCustomerBalance(customerAccountId) {
  if (!customerAccountId) return { balance: 0, display: '0.00' };
  const ledger = loadLedger();
  const postings = ledger.filter((p) => p.accountId === customerAccountId);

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

export function validateSalesInvoiceInput(invoiceInput, isEdit = false, currentVoucherNo = null) {
  if (!invoiceInput.voucherDate) {
    throw new Error('Voucher Date is required.');
  }
  if (!invoiceInput.salesAccountId) {
    throw new Error('Sales Account is required.');
  }
  if (!invoiceInput.customerAccountId) {
    throw new Error('Customer Account is required.');
  }

  const coaAccounts = getAllTransactionalAccounts();
  const resolvedSalesAcc = coaAccounts.find((a) => a.id === invoiceInput.salesAccountId);
  if (!resolvedSalesAcc) {
    throw new Error(`Sales Account ID "${invoiceInput.salesAccountId}" not found in Chart of Accounts.`);
  }

  const resolvedCustomerAcc = coaAccounts.find((a) => a.id === invoiceInput.customerAccountId);
  if (!resolvedCustomerAcc) {
    throw new Error(`Customer Account ID "${invoiceInput.customerAccountId}" not found in Chart of Accounts.`);
  }

  if (!invoiceInput.lines || invoiceInput.lines.length === 0) {
    throw new Error('At least one item line is required.');
  }

  const stockMasterItems = getAllStockItems();
  const validLines = [];
  let totalQty = 0;
  let totalAmt = 0;
  const itemQtyMap = {};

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

    itemQtyMap[stockItem.id] = (itemQtyMap[stockItem.id] || 0) + qty;
  }

  if (totalQty <= 0 || totalAmt <= 0) {
    throw new Error('Total Quantity and Total Amount must be greater than 0.');
  }

  for (const itemId of Object.keys(itemQtyMap)) {
    const requestedQty = itemQtyMap[itemId];
    const availableStock = getCurrentStockQuantity(itemId, {
      excludeVoucherNo: currentVoucherNo,
      excludeVoucherType: 'Sales Invoice',
    });

    if (requestedQty > availableStock) {
      const stockItem = stockMasterItems.find((it) => it.id === itemId || it.itemCode === itemId);
      const itemName = stockItem ? stockItem.itemName : itemId;
      throw new Error(
        `Insufficient Stock: Cannot sell ${requestedQty} units of "${itemName}". Only ${availableStock} units available in stock.`
      );
    }
  }

  return {
    validLines,
    totalQty,
    totalAmt,
    resolvedSalesAcc,
    resolvedCustomerAcc,
  };
}
