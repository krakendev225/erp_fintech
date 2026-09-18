import { getAllTransactionalAccounts } from './coaStorage.js';
import {
  getAllStockItems,
  loadStockMovements,
  saveStockMovements,
  getCurrentStockQuantity,
} from './stockStorage.js';
import { loadLedger, saveLedger } from './voucherStorage.js';

const SALES_INVOICES_KEY = 'pehnawa_sales_invoices_data';
const SALES_SEQ_KEY = 'pehnawa_sales_seq_data';

export function loadSalesInvoices() {
  try {
    const raw = localStorage.getItem(SALES_INVOICES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading sales invoices:', err);
    return [];
  }
}

export function saveSalesInvoices(invoices) {
  try {
    localStorage.setItem(SALES_INVOICES_KEY, JSON.stringify(invoices));
  } catch (err) {
    console.error('Error saving sales invoices:', err);
    throw err;
  }
}

function loadSalesSequence() {
  try {
    const raw = localStorage.getItem(SALES_SEQ_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Error loading sales sequence:', e);
  }
  return { nextInvoiceSeq: 1, nextVoucherUid: 1001 };
}

function saveSalesSequence(seq) {
  try {
    localStorage.setItem(SALES_SEQ_KEY, JSON.stringify(seq));
  } catch (e) {
    console.error('Error saving sales sequence:', e);
  }
}

export function getNextSalesInvoiceNumber() {
  const invoices = loadSalesInvoices();
  let maxSeq = 0;
  invoices.forEach((inv) => {
    if (inv.voucherNo && inv.voucherNo.startsWith('SI-')) {
      const suffix = inv.voucherNo.replace('SI-', '');
      const num = parseInt(suffix, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  });

  const seq = loadSalesSequence();
  const nextNum = Math.max(maxSeq + 1, seq.nextInvoiceSeq || 1);
  return `SI-${String(nextNum).padStart(6, '0')}`;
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

  const seq = loadSalesSequence();
  const nextUid = Math.max(maxUid + 1, seq.nextVoucherUid || 1001);
  return String(nextUid);
}

function advanceSalesSequence(usedVoucherNo, usedVoucherUid) {
  const seq = loadSalesSequence();
  if (usedVoucherNo && usedVoucherNo.startsWith('SI-')) {
    const num = parseInt(usedVoucherNo.replace('SI-', ''), 10);
    if (!isNaN(num) && num >= (seq.nextInvoiceSeq || 1)) {
      seq.nextInvoiceSeq = num + 1;
    }
  }
  if (usedVoucherUid) {
    const uidNum = parseInt(usedVoucherUid, 10);
    if (!isNaN(uidNum) && uidNum >= (seq.nextVoucherUid || 1001)) {
      seq.nextVoucherUid = uidNum + 1;
    }
  }
  saveSalesSequence(seq);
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

  // Track aggregated quantities per item to validate availability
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

    // Inactive items cannot be added in new invoices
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

    // Aggregate for stock check
    itemQtyMap[stockItem.id] = (itemQtyMap[stockItem.id] || 0) + qty;
  }

  if (totalQty <= 0 || totalAmt <= 0) {
    throw new Error('Total Quantity and Total Amount must be greater than 0.');
  }

  // Stock Availability Validation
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

  // Referential Integrity: Cannot reduce item quantity below the quantity already returned
  if (isEdit && currentVoucherNo) {
    try {
      const raw = localStorage.getItem('pehnawa_sales_returns_data');
      const returns = raw ? JSON.parse(raw) : [];
      const linkedReturns = returns.filter((r) => r.originalSalesInvoiceNo === currentVoucherNo);

      if (linkedReturns.length > 0) {
        const returnedMap = {};
        linkedReturns.forEach((ret) => {
          (ret.lines || []).forEach((l) => {
            returnedMap[l.itemId] = (returnedMap[l.itemId] || 0) + (Number(l.quantity) || 0);
          });
        });

        for (const itemId of Object.keys(returnedMap)) {
          const alreadyReturned = returnedMap[itemId];
          const matchingLine = validLines.find((l) => l.itemId === itemId);
          const newQty = matchingLine ? Number(matchingLine.quantity) || 0 : 0;

          if (newQty < alreadyReturned) {
            const stockItem = stockMasterItems.find((it) => it.id === itemId || it.itemCode === itemId);
            const itemName = stockItem ? stockItem.itemName : itemId;
            throw new Error(
              `Cannot reduce quantity of "${itemName}" below the quantity already returned (${alreadyReturned}).`
            );
          }
        }
      }
    } catch (e) {
      if (e.message.startsWith('Cannot reduce quantity')) {
        throw e;
      }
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

export function postSalesInvoice(invoiceInput) {
  const { validLines, totalQty, totalAmt, resolvedSalesAcc, resolvedCustomerAcc } =
    validateSalesInvoiceInput(invoiceInput, false);

  const existingInvoices = loadSalesInvoices();
  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const voucherNo = getNextSalesInvoiceNumber();
  const voucherUid = invoiceInput.voucherUid || getNextSalesVoucherUid();
  const nowIso = new Date().toISOString();

  // 1. Construct Invoice Record
  const invoiceRecord = {
    id: voucherNo,
    voucherUid,
    voucherType: 'Sales Invoice',
    voucherNo,
    voucherDate: invoiceInput.voucherDate,
    salesPerson: invoiceInput.salesPerson ? invoiceInput.salesPerson.trim() : '',
    location: invoiceInput.location ? invoiceInput.location.trim() : '',
    billNo: invoiceInput.billNo ? invoiceInput.billNo.trim() : '',
    salesAccountId: resolvedSalesAcc.id,
    salesAccountName: resolvedSalesAcc.name,
    customerAccountId: resolvedCustomerAcc.id,
    customerAccountName: resolvedCustomerAcc.name,
    description: invoiceInput.description ? invoiceInput.description.trim() : '',
    lines: validLines,
    totalQuantity: totalQty,
    totalAmount: totalAmt,
    createdAt: nowIso,
  };

  // 2. Construct 2 Immutable Ledger Postings
  // Customer DR totalAmt, Sales Account CR totalAmt
  const newLedgerPostings = [
    {
      id: `LP-${voucherNo}-1`,
      date: invoiceRecord.voucherDate,
      voucherNo: invoiceRecord.voucherNo,
      voucherType: 'Sales Invoice',
      accountId: resolvedCustomerAcc.id,
      accountName: resolvedCustomerAcc.name,
      description: invoiceRecord.description || `Sales Invoice ${voucherNo}`,
      debit: totalAmt,
      credit: 0,
      createdAt: nowIso,
    },
    {
      id: `LP-${voucherNo}-2`,
      date: invoiceRecord.voucherDate,
      voucherNo: invoiceRecord.voucherNo,
      voucherType: 'Sales Invoice',
      accountId: resolvedSalesAcc.id,
      accountName: resolvedSalesAcc.name,
      description: invoiceRecord.description || `Sales Invoice ${voucherNo}`,
      debit: 0,
      credit: totalAmt,
      createdAt: nowIso,
    },
  ];

  // 3. Construct Stock Movements (quantityOut per line item)
  const newStockMovements = validLines.map((line, idx) => ({
    id: `SM-${voucherNo}-${idx + 1}`,
    date: invoiceRecord.voucherDate,
    voucherNo: invoiceRecord.voucherNo,
    voucherType: 'Sales Invoice',
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    quantityIn: 0,
    quantityOut: line.quantity,
    rate: line.rate,
    amount: line.amount,
    description: invoiceRecord.description || `Sold via ${voucherNo}`,
    createdAt: nowIso,
  }));

  // 4. Multi-store Atomic Commit with Rollback Protection
  try {
    saveSalesInvoices([...existingInvoices, invoiceRecord]);
    try {
      saveLedger([...existingLedger, ...newLedgerPostings]);
      try {
        saveStockMovements([...existingMovements, ...newStockMovements]);
        // Update permanent sequence
        advanceSalesSequence(voucherNo, voucherUid);
      } catch (movementErr) {
        // Rollback ledger and invoices
        saveLedger(existingLedger);
        saveSalesInvoices(existingInvoices);
        throw new Error(`Failed to commit stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      // Rollback invoices
      saveSalesInvoices(existingInvoices);
      throw new Error(`Failed to commit ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction failed: ${err.message}`);
  }

  return {
    success: true,
    invoice: invoiceRecord,
    ledgerPostings: newLedgerPostings,
    stockMovements: newStockMovements,
  };
}

export function updateSalesInvoice(id, invoiceInput) {
  const existingInvoices = loadSalesInvoices();
  const index = existingInvoices.findIndex((inv) => inv.id === id || inv.voucherNo === id);
  if (index === -1) {
    throw new Error(`Sales Invoice with ID "${id}" not found.`);
  }

  const existingInvoice = existingInvoices[index];
  const voucherNo = existingInvoice.voucherNo;

  const { validLines, totalQty, totalAmt, resolvedSalesAcc, resolvedCustomerAcc } =
    validateSalesInvoiceInput(invoiceInput, true, voucherNo);

  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const nowIso = new Date().toISOString();

  // 1. Updated Invoice Record
  const updatedInvoice = {
    ...existingInvoice,
    voucherDate: invoiceInput.voucherDate,
    salesPerson: invoiceInput.salesPerson ? invoiceInput.salesPerson.trim() : '',
    location: invoiceInput.location ? invoiceInput.location.trim() : '',
    billNo: invoiceInput.billNo ? invoiceInput.billNo.trim() : '',
    salesAccountId: resolvedSalesAcc.id,
    salesAccountName: resolvedSalesAcc.name,
    customerAccountId: resolvedCustomerAcc.id,
    customerAccountName: resolvedCustomerAcc.name,
    description: invoiceInput.description ? invoiceInput.description.trim() : '',
    lines: validLines,
    totalQuantity: totalQty,
    totalAmount: totalAmt,
    updatedAt: nowIso,
  };

  // 2. Filter out old ledger entries and stock movements for this voucher
  const filteredLedger = existingLedger.filter(
    (p) => !(p.voucherNo === voucherNo && p.voucherType === 'Sales Invoice')
  );
  const filteredMovements = existingMovements.filter(
    (m) => !(m.voucherNo === voucherNo && m.voucherType === 'Sales Invoice')
  );

  // 3. New Ledger Postings
  const newLedgerPostings = [
    {
      id: `LP-${voucherNo}-1`,
      date: updatedInvoice.voucherDate,
      voucherNo: updatedInvoice.voucherNo,
      voucherType: 'Sales Invoice',
      accountId: resolvedCustomerAcc.id,
      accountName: resolvedCustomerAcc.name,
      description: updatedInvoice.description || `Sales Invoice ${voucherNo}`,
      debit: totalAmt,
      credit: 0,
      createdAt: nowIso,
    },
    {
      id: `LP-${voucherNo}-2`,
      date: updatedInvoice.voucherDate,
      voucherNo: updatedInvoice.voucherNo,
      voucherType: 'Sales Invoice',
      accountId: resolvedSalesAcc.id,
      accountName: resolvedSalesAcc.name,
      description: updatedInvoice.description || `Sales Invoice ${voucherNo}`,
      debit: 0,
      credit: totalAmt,
      createdAt: nowIso,
    },
  ];

  // 4. New Stock Movements
  const newStockMovements = validLines.map((line, idx) => ({
    id: `SM-${voucherNo}-${idx + 1}`,
    date: updatedInvoice.voucherDate,
    voucherNo: updatedInvoice.voucherNo,
    voucherType: 'Sales Invoice',
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    quantityIn: 0,
    quantityOut: line.quantity,
    rate: line.rate,
    amount: line.amount,
    description: updatedInvoice.description || `Sold via ${voucherNo}`,
    createdAt: nowIso,
  }));

  const updatedInvoicesList = [...existingInvoices];
  updatedInvoicesList[index] = updatedInvoice;

  // 5. Multi-store Atomic Commit with Rollback Protection
  try {
    saveSalesInvoices(updatedInvoicesList);
    try {
      saveLedger([...filteredLedger, ...newLedgerPostings]);
      try {
        saveStockMovements([...filteredMovements, ...newStockMovements]);
      } catch (movementErr) {
        saveLedger(existingLedger);
        saveSalesInvoices(existingInvoices);
        throw new Error(`Failed to commit updated stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      saveSalesInvoices(existingInvoices);
      throw new Error(`Failed to commit updated ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction update failed: ${err.message}`);
  }

  return {
    success: true,
    invoice: updatedInvoice,
  };
}

export function deleteSalesInvoice(id) {
  const existingInvoices = loadSalesInvoices();
  const invoiceToDelete = existingInvoices.find((inv) => inv.id === id || inv.voucherNo === id);
  if (!invoiceToDelete) {
    throw new Error(`Sales Invoice with ID "${id}" not found.`);
  }

  const voucherNo = invoiceToDelete.voucherNo;

  // Referential Integrity: Cannot delete invoice if linked returns exist
  try {
    const raw = localStorage.getItem('pehnawa_sales_returns_data');
    const returns = raw ? JSON.parse(raw) : [];
    const linkedReturns = returns.filter(
      (r) => r.originalSalesInvoiceNo === voucherNo || r.originalSalesInvoiceId === invoiceToDelete.id
    );
    if (linkedReturns.length > 0) {
      throw new Error('Cannot delete this invoice because one or more returns are linked to it.');
    }
  } catch (e) {
    if (e.message.startsWith('Cannot delete this invoice')) {
      throw e;
    }
  }

  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const filteredInvoices = existingInvoices.filter((inv) => inv.id !== invoiceToDelete.id);
  const filteredLedger = existingLedger.filter(
    (p) => !(p.voucherNo === voucherNo && p.voucherType === 'Sales Invoice')
  );
  const filteredMovements = existingMovements.filter(
    (m) => !(m.voucherNo === voucherNo && m.voucherType === 'Sales Invoice')
  );

  try {
    saveSalesInvoices(filteredInvoices);
    try {
      saveLedger(filteredLedger);
      try {
        saveStockMovements(filteredMovements);
      } catch (movementErr) {
        saveLedger(existingLedger);
        saveSalesInvoices(existingInvoices);
        throw new Error(`Failed to remove stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      saveSalesInvoices(existingInvoices);
      throw new Error(`Failed to remove ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction delete failed: ${err.message}`);
  }

  return true;
}
