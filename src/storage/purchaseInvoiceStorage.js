import { getAllTransactionalAccounts } from './coaStorage.js';
import { getAllStockItems, loadStockMovements, saveStockMovements } from './stockStorage.js';
import { loadLedger, saveLedger } from './voucherStorage.js';

const PURCHASE_INVOICES_KEY = 'pehnawa_purchase_invoices_data';

export function loadPurchaseInvoices() {
  try {
    const raw = localStorage.getItem(PURCHASE_INVOICES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading purchase invoices:', err);
    return [];
  }
}

export function savePurchaseInvoices(invoices) {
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
    if (inv.voucherNo && inv.voucherNo.startsWith('PI-')) {
      const suffix = inv.voucherNo.replace('PI-', '');
      const num = parseInt(suffix, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  });
  const nextSeq = maxSeq + 1;
  return `PI-${String(nextSeq).padStart(6, '0')}`;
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

    // New lines must be active (unless editing historical invoice)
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

  // Referential Integrity: Cannot reduce item quantity below the quantity already returned
  if (isEdit && currentVoucherNo) {
    try {
      const raw = localStorage.getItem('pehnawa_purchase_returns_data');
      const returns = raw ? JSON.parse(raw) : [];
      const linkedReturns = returns.filter((r) => r.originalPurchaseInvoiceNo === currentVoucherNo);
      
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
    resolvedPurchaseAcc,
    resolvedSupplierAcc,
  };
}

export function postPurchaseInvoice(invoiceInput) {
  const { validLines, totalQty, totalAmt, resolvedPurchaseAcc, resolvedSupplierAcc } =
    validatePurchaseInvoiceInput(invoiceInput, false);

  const existingInvoices = loadPurchaseInvoices();
  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const voucherNo = getNextPurchaseInvoiceNumber();
  const voucherUid = invoiceInput.voucherUid || getNextVoucherUid();
  const nowIso = new Date().toISOString();

  // 1. Construct Invoice Record
  const invoiceRecord = {
    id: voucherNo,
    voucherUid,
    voucherType: 'Purchase Invoice',
    voucherNo,
    voucherDate: invoiceInput.voucherDate,
    dueDate: invoiceInput.dueDate,
    billNo: invoiceInput.billNo ? invoiceInput.billNo.trim() : '',
    purchaseAccountId: resolvedPurchaseAcc.id,
    purchaseAccountName: resolvedPurchaseAcc.name,
    supplierAccountId: resolvedSupplierAcc.id,
    supplierAccountName: resolvedSupplierAcc.name,
    description: invoiceInput.description ? invoiceInput.description.trim() : '',
    lines: validLines,
    totalQuantity: totalQty,
    totalAmount: totalAmt,
    createdAt: nowIso,
  };

  // 2. Construct 2 Immutable Ledger Postings
  const newLedgerPostings = [
    {
      id: `LP-${voucherNo}-1`,
      date: invoiceRecord.voucherDate,
      voucherNo: invoiceRecord.voucherNo,
      voucherType: 'Purchase Invoice',
      accountId: resolvedPurchaseAcc.id,
      accountName: resolvedPurchaseAcc.name,
      description: invoiceRecord.description || `Purchase Invoice ${voucherNo}`,
      debit: totalAmt,
      credit: 0,
      createdAt: nowIso,
    },
    {
      id: `LP-${voucherNo}-2`,
      date: invoiceRecord.voucherDate,
      voucherNo: invoiceRecord.voucherNo,
      voucherType: 'Purchase Invoice',
      accountId: resolvedSupplierAcc.id,
      accountName: resolvedSupplierAcc.name,
      description: invoiceRecord.description || `Purchase Invoice ${voucherNo}`,
      debit: 0,
      credit: totalAmt,
      createdAt: nowIso,
    },
  ];

  // 3. Construct Stock Movements (1 per line item)
  const newStockMovements = validLines.map((line, idx) => ({
    id: `SM-${voucherNo}-${idx + 1}`,
    date: invoiceRecord.voucherDate,
    voucherNo: invoiceRecord.voucherNo,
    voucherType: 'Purchase Invoice',
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    quantityIn: line.quantity,
    quantityOut: 0,
    rate: line.rate,
    amount: line.amount,
    description: invoiceRecord.description || `Purchased via ${voucherNo}`,
    createdAt: nowIso,
  }));

  // 4. Multi-store Atomic Commit with Rollback Protection
  try {
    savePurchaseInvoices([...existingInvoices, invoiceRecord]);
    try {
      saveLedger([...existingLedger, ...newLedgerPostings]);
      try {
        saveStockMovements([...existingMovements, ...newStockMovements]);
      } catch (movementErr) {
        // Rollback ledger and invoices
        saveLedger(existingLedger);
        savePurchaseInvoices(existingInvoices);
        throw new Error(`Failed to commit stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      // Rollback invoices
      savePurchaseInvoices(existingInvoices);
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

export function updatePurchaseInvoice(id, invoiceInput) {
  const existingInvoices = loadPurchaseInvoices();
  const index = existingInvoices.findIndex((inv) => inv.id === id || inv.voucherNo === id);
  if (index === -1) {
    throw new Error(`Purchase Invoice with ID "${id}" not found.`);
  }

  const existingInvoice = existingInvoices[index];
  const voucherNo = existingInvoice.voucherNo;

  const { validLines, totalQty, totalAmt, resolvedPurchaseAcc, resolvedSupplierAcc } =
    validatePurchaseInvoiceInput(invoiceInput, true, voucherNo);

  const existingLedger = loadLedger();
  const existingMovements = loadStockMovements();

  const nowIso = new Date().toISOString();

  // 1. Updated Invoice Record
  const updatedInvoice = {
    ...existingInvoice,
    voucherDate: invoiceInput.voucherDate,
    dueDate: invoiceInput.dueDate,
    billNo: invoiceInput.billNo ? invoiceInput.billNo.trim() : '',
    purchaseAccountId: resolvedPurchaseAcc.id,
    purchaseAccountName: resolvedPurchaseAcc.name,
    supplierAccountId: resolvedSupplierAcc.id,
    supplierAccountName: resolvedSupplierAcc.name,
    description: invoiceInput.description ? invoiceInput.description.trim() : '',
    lines: validLines,
    totalQuantity: totalQty,
    totalAmount: totalAmt,
    updatedAt: nowIso,
  };

  // 2. Filter out old ledger entries and stock movements for this voucher
  const filteredLedger = existingLedger.filter(
    (p) => !(p.voucherNo === voucherNo && p.voucherType === 'Purchase Invoice')
  );
  const filteredMovements = existingMovements.filter(
    (m) => !(m.voucherNo === voucherNo && m.voucherType === 'Purchase Invoice')
  );

  // 3. New Ledger Postings
  const newLedgerPostings = [
    {
      id: `LP-${voucherNo}-1`,
      date: updatedInvoice.voucherDate,
      voucherNo: updatedInvoice.voucherNo,
      voucherType: 'Purchase Invoice',
      accountId: resolvedPurchaseAcc.id,
      accountName: resolvedPurchaseAcc.name,
      description: updatedInvoice.description || `Purchase Invoice ${voucherNo}`,
      debit: totalAmt,
      credit: 0,
      createdAt: nowIso,
    },
    {
      id: `LP-${voucherNo}-2`,
      date: updatedInvoice.voucherDate,
      voucherNo: updatedInvoice.voucherNo,
      voucherType: 'Purchase Invoice',
      accountId: resolvedSupplierAcc.id,
      accountName: resolvedSupplierAcc.name,
      description: updatedInvoice.description || `Purchase Invoice ${voucherNo}`,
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
    voucherType: 'Purchase Invoice',
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    quantityIn: line.quantity,
    quantityOut: 0,
    rate: line.rate,
    amount: line.amount,
    description: updatedInvoice.description || `Purchased via ${voucherNo}`,
    createdAt: nowIso,
  }));

  const updatedInvoicesList = [...existingInvoices];
  updatedInvoicesList[index] = updatedInvoice;

  // 5. Multi-store Atomic Commit with Rollback Protection
  try {
    savePurchaseInvoices(updatedInvoicesList);
    try {
      saveLedger([...filteredLedger, ...newLedgerPostings]);
      try {
        saveStockMovements([...filteredMovements, ...newStockMovements]);
      } catch (movementErr) {
        saveLedger(existingLedger);
        savePurchaseInvoices(existingInvoices);
        throw new Error(`Failed to commit updated stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      savePurchaseInvoices(existingInvoices);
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

export function deletePurchaseInvoice(id) {
  const existingInvoices = loadPurchaseInvoices();
  const invoiceToDelete = existingInvoices.find((inv) => inv.id === id || inv.voucherNo === id);
  if (!invoiceToDelete) {
    throw new Error(`Purchase Invoice with ID "${id}" not found.`);
  }

  const voucherNo = invoiceToDelete.voucherNo;

  // Referential Integrity: Cannot delete invoice if linked returns exist
  try {
    const raw = localStorage.getItem('pehnawa_purchase_returns_data');
    const returns = raw ? JSON.parse(raw) : [];
    const linkedReturns = returns.filter(
      (r) => r.originalPurchaseInvoiceNo === voucherNo || r.originalPurchaseInvoiceId === invoiceToDelete.id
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
    (p) => !(p.voucherNo === voucherNo && p.voucherType === 'Purchase Invoice')
  );
  const filteredMovements = existingMovements.filter(
    (m) => !(m.voucherNo === voucherNo && m.voucherType === 'Purchase Invoice')
  );

  try {
    savePurchaseInvoices(filteredInvoices);
    try {
      saveLedger(filteredLedger);
      try {
        saveStockMovements(filteredMovements);
      } catch (movementErr) {
        saveLedger(existingLedger);
        savePurchaseInvoices(existingInvoices);
        throw new Error(`Failed to remove stock movements: ${movementErr.message}`);
      }
    } catch (ledgerErr) {
      savePurchaseInvoices(existingInvoices);
      throw new Error(`Failed to remove ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction delete failed: ${err.message}`);
  }

  return true;
}
