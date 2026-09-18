import { getAllTransactionalAccounts } from './coaStorage.js';
import { loadPurchaseInvoices } from './purchaseInvoiceStorage.js';
import {
  loadStockMovements,
  saveStockMovements,
  getCurrentStockQuantity,
} from './stockStorage.js';
import { loadLedger, saveLedger } from './voucherStorage.js';

const PURCHASE_RETURNS_KEY = 'pehnawa_purchase_returns_data';
const PURCHASE_RETURN_SEQ_KEY = 'pehnawa_purchase_return_seq_data';

export function loadPurchaseReturns() {
  try {
    const raw = localStorage.getItem(PURCHASE_RETURNS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading purchase returns:', err);
    return [];
  }
}

export function savePurchaseReturns(returns) {
  try {
    localStorage.setItem(PURCHASE_RETURNS_KEY, JSON.stringify(returns));
  } catch (err) {
    console.error('Error saving purchase returns:', err);
    throw err;
  }
}

function loadPurchaseReturnSequence() {
  try {
    const raw = localStorage.getItem(PURCHASE_RETURN_SEQ_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Error loading purchase return sequence:', e);
  }
  return { nextReturnSeq: 1, nextVoucherUid: 1001 };
}

function savePurchaseReturnSequence(seq) {
  try {
    localStorage.setItem(PURCHASE_RETURN_SEQ_KEY, JSON.stringify(seq));
  } catch (e) {
    console.error('Error saving purchase return sequence:', e);
  }
}

export function getNextPurchaseReturnNumber() {
  const returns = loadPurchaseReturns();
  let maxSeq = 0;
  returns.forEach((r) => {
    if (r.voucherNo && r.voucherNo.startsWith('PR-')) {
      const suffix = r.voucherNo.replace('PR-', '');
      const num = parseInt(suffix, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  });

  const seq = loadPurchaseReturnSequence();
  const nextNum = Math.max(maxSeq + 1, seq.nextReturnSeq || 1);
  return `PR-${String(nextNum).padStart(6, '0')}`;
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

  const seq = loadPurchaseReturnSequence();
  const nextUid = Math.max(maxUid + 1, seq.nextVoucherUid || 1001);
  return String(nextUid);
}

function advancePurchaseReturnSequence(usedVoucherNo, usedVoucherUid) {
  const seq = loadPurchaseReturnSequence();
  if (usedVoucherNo && usedVoucherNo.startsWith('PR-')) {
    const num = parseInt(usedVoucherNo.replace('PR-', ''), 10);
    if (!isNaN(num) && num >= (seq.nextReturnSeq || 1)) {
      seq.nextReturnSeq = num + 1;
    }
  }
  if (usedVoucherUid) {
    const uidNum = parseInt(usedVoucherUid, 10);
    if (!isNaN(uidNum) && uidNum >= (seq.nextVoucherUid || 1001)) {
      seq.nextVoucherUid = uidNum + 1;
    }
  }
  savePurchaseReturnSequence(seq);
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

/**
 * Computes returnable status and remaining quantities for items in a specific purchase invoice.
 */
export function getReturnablePurchaseItems(purchaseInvoiceIdOrNo, currentReturnVoucherNo = null) {
  const invoices = loadPurchaseInvoices();
  const originalInvoice = invoices.find(
    (inv) => inv.id === purchaseInvoiceIdOrNo || inv.voucherNo === purchaseInvoiceIdOrNo
  );

  if (!originalInvoice) {
    return [];
  }

  const allReturns = loadPurchaseReturns();
  const matchingReturns = allReturns.filter(
    (r) =>
      r.originalPurchaseInvoiceNo === originalInvoice.voucherNo &&
      (!currentReturnVoucherNo || r.voucherNo !== currentReturnVoucherNo)
  );

  // Calculate previously returned quantities per itemId
  const returnedQtyMap = {};
  matchingReturns.forEach((ret) => {
    (ret.lines || []).forEach((line) => {
      returnedQtyMap[line.itemId] = (returnedQtyMap[line.itemId] || 0) + (Number(line.quantity) || 0);
    });
  });

  return (originalInvoice.lines || []).map((line) => {
    const originalQty = Number(line.quantity) || 0;
    const prevReturned = returnedQtyMap[line.itemId] || 0;
    const remainingQty = Math.max(0, originalQty - prevReturned);

    return {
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

/**
 * Returns all purchase invoices that still have at least one returnable item.
 */
export function getReturnablePurchaseInvoices() {
  const invoices = loadPurchaseInvoices();
  return invoices.filter((inv) => {
    const returnableItems = getReturnablePurchaseItems(inv.voucherNo);
    return returnableItems.some((it) => it.remainingQuantity > 0);
  });
}

export function validatePurchaseReturnInput(returnInput, isEdit = false, currentVoucherNo = null) {
  if (!returnInput.voucherDate) {
    throw new Error('Voucher Date is required.');
  }
  if (!returnInput.originalPurchaseInvoiceNo) {
    throw new Error('Original Purchase Invoice is required.');
  }

  const invoices = loadPurchaseInvoices();
  const originalInvoice = invoices.find(
    (inv) =>
      inv.voucherNo === returnInput.originalPurchaseInvoiceNo ||
      inv.id === returnInput.originalPurchaseInvoiceNo
  );

  if (!originalInvoice) {
    throw new Error(
      `Original Purchase Invoice "${returnInput.originalPurchaseInvoiceNo}" was not found.`
    );
  }

  const coaAccounts = getAllTransactionalAccounts();
  const resolvedSupplierAcc = coaAccounts.find(
    (a) => a.id === (returnInput.supplierAccountId || originalInvoice.supplierAccountId)
  );
  if (!resolvedSupplierAcc) {
    throw new Error('Supplier Account not found in Chart of Accounts.');
  }

  // Resolve Purchase Returns Account (default 5210002)
  const returnAccId = returnInput.purchaseReturnAccountId || '5210002';
  const resolvedReturnAcc =
    coaAccounts.find((a) => a.id === returnAccId) ||
    coaAccounts.find((a) => a.name.toLowerCase().includes('purchase return')) ||
    coaAccounts.find((a) => a.id === '5210001');

  if (!resolvedReturnAcc) {
    throw new Error('Purchase Returns Account not found in Chart of Accounts.');
  }

  if (!returnInput.lines || returnInput.lines.length === 0) {
    throw new Error('At least one return item line is required.');
  }

  const returnableItems = getReturnablePurchaseItems(originalInvoice.voucherNo, currentVoucherNo);
  const returnableMap = {};
  returnableItems.forEach((it) => {
    returnableMap[it.itemId] = it;
  });

  const validLines = [];
  let totalQty = 0;
  let totalAmt = 0;
  const itemQtyMap = {};

  for (let i = 0; i < returnInput.lines.length; i++) {
    const line = returnInput.lines[i];
    if (!line.itemId) {
      throw new Error(`Line ${i + 1}: Item is required.`);
    }

    const returnableItem = returnableMap[line.itemId];
    if (!returnableItem) {
      throw new Error(
        `Line ${i + 1}: Item ID "${line.itemId}" does not exist in the referenced Purchase Invoice.`
      );
    }

    const qty = parseFloat(line.quantity);
    if (isNaN(qty) || qty <= 0) {
      throw new Error(`Line ${i + 1}: Return quantity must be greater than 0.`);
    }

    // Rate is locked to the original invoice rate
    const lockedRate = returnableItem.rate;
    const lineAmount = qty * lockedRate;

    validLines.push({
      id: line.id || `line-${Date.now()}-${i}`,
      itemId: returnableItem.itemId,
      itemCode: returnableItem.itemCode,
      itemName: returnableItem.itemName,
      unit: returnableItem.unit,
      quantity: qty,
      rate: lockedRate,
      amount: lineAmount,
    });

    totalQty += qty;
    totalAmt += lineAmount;

    // Aggregate for validation against remaining returnable limit
    itemQtyMap[returnableItem.itemId] = (itemQtyMap[returnableItem.itemId] || 0) + qty;
  }

  if (totalQty <= 0 || totalAmt <= 0) {
    throw new Error('Total Return Quantity and Total Amount must be greater than 0.');
  }

  // Enforce remaining quantity limits per item
  for (const itemId of Object.keys(itemQtyMap)) {
    const requestedQty = itemQtyMap[itemId];
    const returnableItem = returnableMap[itemId];
    const remaining = returnableItem ? returnableItem.remainingQuantity : 0;

    if (requestedQty > remaining) {
      const itemName = returnableItem ? returnableItem.itemName : itemId;
      throw new Error(
        `Return quantity for "${itemName}" exceeds the remaining returnable quantity. Remaining: ${remaining}, Requested: ${requestedQty}.`
      );
    }
  }

  // Physical Available Stock Validation (prevents return from driving physical stock negative)
  for (const itemId of Object.keys(itemQtyMap)) {
    const requestedQty = itemQtyMap[itemId];
    const availablePhysicalStock = getCurrentStockQuantity(itemId, {
      excludeVoucherNo: currentVoucherNo,
      excludeVoucherType: 'Purchase Return',
    });

    if (requestedQty > availablePhysicalStock) {
      const returnableItem = returnableMap[itemId];
      const itemName = returnableItem ? returnableItem.itemName : itemId;
      throw new Error(
        `Insufficient Physical Stock: Cannot return ${requestedQty} units of "${itemName}". Only ${availablePhysicalStock} units currently available in stock.`
      );
    }
  }

  return {
    validLines,
    totalQty,
    totalAmt,
    originalInvoice,
    resolvedSupplierAcc,
    resolvedReturnAcc,
  };
}

export function postPurchaseReturn(returnInput) {
  const {
    validLines,
    totalQty,
    totalAmt,
    originalInvoice,
    resolvedSupplierAcc,
    resolvedReturnAcc,
  } = validatePurchaseReturnInput(returnInput, false);

  const existingReturns = loadPurchaseReturns();
  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const voucherNo = getNextPurchaseReturnNumber();
  const voucherUid = returnInput.voucherUid || getNextPurchaseReturnVoucherUid();
  const nowIso = new Date().toISOString();

  // 1. Construct Purchase Return Document Record
  const returnRecord = {
    id: voucherNo,
    voucherUid,
    voucherType: 'Purchase Return',
    voucherNo,
    voucherDate: returnInput.voucherDate,
    originalPurchaseInvoiceId: originalInvoice.id,
    originalPurchaseInvoiceNo: originalInvoice.voucherNo,
    billNo: returnInput.billNo || originalInvoice.billNo || '',
    purchaseAccountId: originalInvoice.purchaseAccountId,
    purchaseAccountName: originalInvoice.purchaseAccountName,
    purchaseReturnAccountId: resolvedReturnAcc.id,
    purchaseReturnAccountName: resolvedReturnAcc.name,
    supplierAccountId: resolvedSupplierAcc.id,
    supplierAccountName: resolvedSupplierAcc.name,
    description: returnInput.description ? returnInput.description.trim() : '',
    lines: validLines,
    totalItems: validLines.length,
    totalQuantity: totalQty,
    totalAmount: totalAmt,
    createdAt: nowIso,
  };

  // 2. Construct 2 Immutable Ledger Postings
  // Supplier DR totalAmt, Purchase Returns CR totalAmt
  const newLedgerPostings = [
    {
      id: `LP-${voucherNo}-1`,
      date: returnRecord.voucherDate,
      voucherNo: returnRecord.voucherNo,
      voucherType: 'Purchase Return',
      accountId: resolvedSupplierAcc.id,
      accountName: resolvedSupplierAcc.name,
      description:
        returnRecord.description ||
        `Purchase Return ${voucherNo} for ${originalInvoice.voucherNo}`,
      debit: totalAmt,
      credit: 0,
      createdAt: nowIso,
    },
    {
      id: `LP-${voucherNo}-2`,
      date: returnRecord.voucherDate,
      voucherNo: returnRecord.voucherNo,
      voucherType: 'Purchase Return',
      accountId: resolvedReturnAcc.id,
      accountName: resolvedReturnAcc.name,
      description:
        returnRecord.description ||
        `Purchase Return ${voucherNo} for ${originalInvoice.voucherNo}`,
      debit: 0,
      credit: totalAmt,
      createdAt: nowIso,
    },
  ];

  // 3. Construct Stock Movements (quantityOut per line item => reduces stock)
  const newStockMovements = validLines.map((line, idx) => ({
    id: `SM-${voucherNo}-${idx + 1}`,
    date: returnRecord.voucherDate,
    voucherNo: returnRecord.voucherNo,
    voucherType: 'Purchase Return',
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    quantityIn: 0,
    quantityOut: line.quantity,
    rate: line.rate,
    amount: line.amount,
    description:
      returnRecord.description ||
      `Returned via ${voucherNo} (orig: ${originalInvoice.voucherNo})`,
    createdAt: nowIso,
  }));

  // 4. Multi-store Atomic Commit with Rollback Protection
  try {
    savePurchaseReturns([...existingReturns, returnRecord]);
    try {
      saveLedger([...existingLedger, ...newLedgerPostings]);
      try {
        saveStockMovements([...existingMovements, ...newStockMovements]);
        advancePurchaseReturnSequence(voucherNo, voucherUid);
      } catch (movementErr) {
        saveLedger(existingLedger);
        savePurchaseReturns(existingReturns);
        throw new Error(`Failed to commit stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      savePurchaseReturns(existingReturns);
      throw new Error(`Failed to commit ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction failed: ${err.message}`);
  }

  return {
    success: true,
    purchaseReturn: returnRecord,
    ledgerPostings: newLedgerPostings,
    stockMovements: newStockMovements,
  };
}

export function updatePurchaseReturn(id, returnInput) {
  const existingReturns = loadPurchaseReturns();
  const index = existingReturns.findIndex((r) => r.id === id || r.voucherNo === id);
  if (index === -1) {
    throw new Error(`Purchase Return with ID "${id}" not found.`);
  }

  const existingReturn = existingReturns[index];
  const voucherNo = existingReturn.voucherNo;

  const {
    validLines,
    totalQty,
    totalAmt,
    originalInvoice,
    resolvedSupplierAcc,
    resolvedReturnAcc,
  } = validatePurchaseReturnInput(returnInput, true, voucherNo);

  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const nowIso = new Date().toISOString();

  // 1. Updated Return Record
  const updatedReturn = {
    ...existingReturn,
    voucherDate: returnInput.voucherDate,
    billNo: returnInput.billNo || originalInvoice.billNo || '',
    purchaseAccountId: originalInvoice.purchaseAccountId,
    purchaseAccountName: originalInvoice.purchaseAccountName,
    purchaseReturnAccountId: resolvedReturnAcc.id,
    purchaseReturnAccountName: resolvedReturnAcc.name,
    supplierAccountId: resolvedSupplierAcc.id,
    supplierAccountName: resolvedSupplierAcc.name,
    description: returnInput.description ? returnInput.description.trim() : '',
    lines: validLines,
    totalItems: validLines.length,
    totalQuantity: totalQty,
    totalAmount: totalAmt,
    updatedAt: nowIso,
  };

  // 2. Filter out old ledger entries and stock movements
  const filteredLedger = existingLedger.filter(
    (p) => !(p.voucherNo === voucherNo && p.voucherType === 'Purchase Return')
  );
  const filteredMovements = existingMovements.filter(
    (m) => !(m.voucherNo === voucherNo && m.voucherType === 'Purchase Return')
  );

  // 3. New Ledger Postings
  const newLedgerPostings = [
    {
      id: `LP-${voucherNo}-1`,
      date: updatedReturn.voucherDate,
      voucherNo: updatedReturn.voucherNo,
      voucherType: 'Purchase Return',
      accountId: resolvedSupplierAcc.id,
      accountName: resolvedSupplierAcc.name,
      description:
        updatedReturn.description ||
        `Purchase Return ${voucherNo} for ${originalInvoice.voucherNo}`,
      debit: totalAmt,
      credit: 0,
      createdAt: nowIso,
    },
    {
      id: `LP-${voucherNo}-2`,
      date: updatedReturn.voucherDate,
      voucherNo: updatedReturn.voucherNo,
      voucherType: 'Purchase Return',
      accountId: resolvedReturnAcc.id,
      accountName: resolvedReturnAcc.name,
      description:
        updatedReturn.description ||
        `Purchase Return ${voucherNo} for ${originalInvoice.voucherNo}`,
      debit: 0,
      credit: totalAmt,
      createdAt: nowIso,
    },
  ];

  // 4. New Stock Movements
  const newStockMovements = validLines.map((line, idx) => ({
    id: `SM-${voucherNo}-${idx + 1}`,
    date: updatedReturn.voucherDate,
    voucherNo: updatedReturn.voucherNo,
    voucherType: 'Purchase Return',
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    quantityIn: 0,
    quantityOut: line.quantity,
    rate: line.rate,
    amount: line.amount,
    description:
      updatedReturn.description ||
      `Returned via ${voucherNo} (orig: ${originalInvoice.voucherNo})`,
    createdAt: nowIso,
  }));

  const updatedReturnsList = [...existingReturns];
  updatedReturnsList[index] = updatedReturn;

  // 5. Multi-store Atomic Commit with Rollback Protection
  try {
    savePurchaseReturns(updatedReturnsList);
    try {
      saveLedger([...filteredLedger, ...newLedgerPostings]);
      try {
        saveStockMovements([...filteredMovements, ...newStockMovements]);
      } catch (movementErr) {
        saveLedger(existingLedger);
        savePurchaseReturns(existingReturns);
        throw new Error(`Failed to commit updated stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      savePurchaseReturns(existingReturns);
      throw new Error(`Failed to commit updated ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction update failed: ${err.message}`);
  }

  return {
    success: true,
    purchaseReturn: updatedReturn,
  };
}

export function deletePurchaseReturn(id) {
  const existingReturns = loadPurchaseReturns();
  const returnToDelete = existingReturns.find((r) => r.id === id || r.voucherNo === id);
  if (!returnToDelete) {
    throw new Error(`Purchase Return with ID "${id}" not found.`);
  }

  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const voucherNo = returnToDelete.voucherNo;

  const filteredReturns = existingReturns.filter((r) => r.id !== returnToDelete.id);
  const filteredLedger = existingLedger.filter(
    (p) => !(p.voucherNo === voucherNo && p.voucherType === 'Purchase Return')
  );
  const filteredMovements = existingMovements.filter(
    (m) => !(m.voucherNo === voucherNo && m.voucherType === 'Purchase Return')
  );

  try {
    savePurchaseReturns(filteredReturns);
    try {
      saveLedger(filteredLedger);
      try {
        saveStockMovements(filteredMovements);
      } catch (movementErr) {
        saveLedger(existingLedger);
        savePurchaseReturns(existingReturns);
        throw new Error(`Failed to remove stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      savePurchaseReturns(existingReturns);
      throw new Error(`Failed to remove ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction delete failed: ${err.message}`);
  }

  return true;
}
