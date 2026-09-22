import { getAllTransactionalAccounts } from './coaStorage.js';

const VOUCHERS_STORAGE_KEY = 'pehnawa_vouchers_data';
const LEDGER_STORAGE_KEY = 'pehnawa_ledger_data';

let memoryVoucherCache = null;
let memoryLedgerCache = null;

const TYPE_MAP = {
  PV: 'Payment Voucher',
  RV: 'Receipt Voucher',
  JV: 'Journal Voucher',
  PST: 'Purchase Invoice',
  SST: 'Sales Invoice',
  PRT: 'Purchase Return',
  SRT: 'Sales Return',
};

export function transformPostgresVouchersToUI(pgVouchers = []) {
  const uiVouchers = [];
  const derivedLedger = [];

  pgVouchers.forEach((v) => {
    const vDate = v.voucherDate ? new Date(v.voucherDate).toISOString().split('T')[0] : '';
    const vNum = v.voucherNumber;
    const vTypeLabel = TYPE_MAP[v.voucherType] || v.voucherType;
    const lines = v.lines || [];

    // Derive ledger entries for all lines
    lines.forEach((line) => {
      derivedLedger.push({
        id: line.id || `LP-${vNum}-${line.lineOrder}`,
        date: vDate,
        voucherNo: vNum,
        voucherType: vTypeLabel,
        accountId: line.account ? line.account.code : line.accountId,
        accountName: line.account ? line.account.name : '',
        description: line.description || v.description || vTypeLabel,
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
        createdAt: v.createdAt || new Date().toISOString(),
      });
    });

    if (v.voucherType === 'PV') {
      const creditLine = lines.find((l) => Number(l.credit) > 0);
      const debitLines = lines.filter((l) => Number(l.debit) > 0);
      const formattedLines = debitLines.map((l) => ({
        accountId: l.account ? l.account.code : l.accountId,
        accountName: l.account ? l.account.name : '',
        description: l.description || '',
        amount: Number(l.debit),
      }));
      const totalAmt = formattedLines.reduce((sum, l) => sum + l.amount, 0);

      uiVouchers.push({
        id: vNum,
        voucherNo: vNum,
        voucherType: 'Payment Voucher',
        date: vDate,
        cashBankAccountId: creditLine?.account ? creditLine.account.code : (creditLine?.accountId || ''),
        cashBankAccountName: creditLine?.account ? creditLine.account.name : '',
        description: v.description || '',
        lines: formattedLines,
        totalAmount: totalAmt,
        createdAt: v.createdAt || new Date().toISOString(),
      });
    } else if (v.voucherType === 'RV') {
      const debitLine = lines.find((l) => Number(l.debit) > 0);
      const creditLines = lines.filter((l) => Number(l.credit) > 0);
      const formattedLines = creditLines.map((l) => ({
        accountId: l.account ? l.account.code : l.accountId,
        accountName: l.account ? l.account.name : '',
        description: l.description || '',
        amount: Number(l.credit),
      }));
      const totalAmt = formattedLines.reduce((sum, l) => sum + l.amount, 0);

      uiVouchers.push({
        id: vNum,
        voucherNo: vNum,
        voucherType: 'Receipt Voucher',
        date: vDate,
        cashBankAccountId: debitLine?.account ? debitLine.account.code : (debitLine?.accountId || ''),
        cashBankAccountName: debitLine?.account ? debitLine.account.name : '',
        description: v.description || '',
        lines: formattedLines,
        totalAmount: totalAmt,
        createdAt: v.createdAt || new Date().toISOString(),
      });
    } else {
      // JV and other voucher types
      const formattedLines = lines.map((l) => ({
        accountId: l.account ? l.account.code : l.accountId,
        accountName: l.account ? l.account.name : '',
        description: l.description || '',
        debit: Number(l.debit),
        credit: Number(l.credit),
      }));
      const totalDr = formattedLines.reduce((sum, l) => sum + l.debit, 0);
      const totalCr = formattedLines.reduce((sum, l) => sum + l.credit, 0);

      uiVouchers.push({
        id: vNum,
        voucherNo: vNum,
        voucherType: vTypeLabel,
        date: vDate,
        description: v.description || '',
        lines: formattedLines,
        totalDebit: totalDr,
        totalCredit: totalCr,
        createdAt: v.createdAt || new Date().toISOString(),
      });
    }
  });

  return { uiVouchers, derivedLedger };
}

export function syncVouchersFromPostgres(pgVouchers = []) {
  const { uiVouchers, derivedLedger } = transformPostgresVouchersToUI(pgVouchers);
  memoryVoucherCache = uiVouchers;
  memoryLedgerCache = derivedLedger;
  return { uiVouchers, derivedLedger };
}

export function loadVouchers() {
  if (memoryVoucherCache !== null) {
    return memoryVoucherCache;
  }
  try {
    const raw = localStorage.getItem(VOUCHERS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading vouchers data:', err);
    return [];
  }
}

export function saveVouchers(vouchers) {
  // Voucher mutations are 100% PostgreSQL-backed.
  // Update in-memory cache for unmigrated UI read helpers without mutating localStorage.
  memoryVoucherCache = vouchers;
}

export function loadLedger() {
  if (memoryLedgerCache !== null) {
    return memoryLedgerCache;
  }
  try {
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading ledger data:', err);
    return [];
  }
}

export function saveLedger(ledger) {
  // Ledger entries are derived from PostgreSQL vouchers.
  // Update in-memory cache for unmigrated UI read helpers without mutating localStorage.
  memoryLedgerCache = ledger;
}

export function getNextVoucherNumber(prefix = 'PV') {
  const vouchers = loadVouchers();
  const matching = vouchers.filter(
    (v) => v.voucherNo && v.voucherNo.startsWith(`${prefix}-`)
  );
  let maxSeq = 0;
  matching.forEach((v) => {
    const suffix = v.voucherNo.replace(`${prefix}-`, '');
    const num = parseInt(suffix, 10);
    if (!isNaN(num) && num > maxSeq) {
      maxSeq = num;
    }
  });
  const nextSeq = maxSeq + 1;
  return `${prefix}-${String(nextSeq).padStart(6, '0')}`;
}

export function postPaymentVoucher(voucherInput) {
  // 1. Validation
  if (!voucherInput.date) {
    throw new Error('Voucher Date is required.');
  }
  if (!voucherInput.cashBankAccountId) {
    throw new Error('Cash / Bank Account is required.');
  }
  if (!voucherInput.lines || voucherInput.lines.length === 0) {
    throw new Error('At least one detail line is required.');
  }

  const coaAccounts = getAllTransactionalAccounts();
  const validLines = [];
  let totalDebit = 0;

  for (let i = 0; i < voucherInput.lines.length; i++) {
    const line = voucherInput.lines[i];
    if (!line.accountId) {
      throw new Error(`Line ${i + 1}: Account is required.`);
    }
    const resolved = coaAccounts.find((a) => a.id === line.accountId);
    if (!resolved) {
      throw new Error(`Line ${i + 1}: Account ID "${line.accountId}" does not exist in Chart of Accounts.`);
    }
    const amt = parseFloat(line.amount);
    if (isNaN(amt) || amt <= 0) {
      throw new Error(`Line ${i + 1}: Amount must be greater than 0.`);
    }
    validLines.push({
      accountId: resolved.id,
      accountName: resolved.name,
      description: line.description ? line.description.trim() : '',
      amount: amt,
    });
    totalDebit += amt;
  }

  if (totalDebit <= 0) {
    throw new Error('Total voucher amount must be greater than 0.');
  }

  const resolvedCashBank = coaAccounts.find((a) => a.id === voucherInput.cashBankAccountId);
  if (!resolvedCashBank) {
    throw new Error(`Cash / Bank Account ID "${voucherInput.cashBankAccountId}" does not exist in Chart of Accounts.`);
  }

  // 2. Load current stores
  const existingVouchers = loadVouchers();
  const existingLedger = loadLedger();

  // 3. Generate permanent Voucher Number
  const voucherNo = getNextVoucherNumber('PV');
  const nowIso = new Date().toISOString();

  // 4. Construct complete new Voucher Record
  const voucherRecord = {
    id: voucherNo,
    voucherNo,
    voucherType: 'Payment Voucher',
    date: voucherInput.date,
    cashBankAccountId: resolvedCashBank.id,
    cashBankAccountName: resolvedCashBank.name,
    description: voucherInput.description ? voucherInput.description.trim() : '',
    lines: validLines,
    totalAmount: totalDebit,
    createdAt: nowIso,
  };

  // 5. Construct complete new Immutable Ledger Postings in deterministic order
  // Debit detail lines in order, then Credit Cash/Bank
  const ledgerPostings = [];
  let postingSequence = 1;

  validLines.forEach((line) => {
    ledgerPostings.push({
      id: `LP-${voucherNo}-${postingSequence++}`,
      date: voucherRecord.date,
      voucherNo: voucherRecord.voucherNo,
      voucherType: 'Payment Voucher',
      accountId: line.accountId,
      accountName: line.accountName,
      description: line.description || voucherRecord.description || 'Payment',
      debit: line.amount,
      credit: 0,
      createdAt: nowIso,
    });
  });

  ledgerPostings.push({
    id: `LP-${voucherNo}-${postingSequence++}`,
    date: voucherRecord.date,
    voucherNo: voucherRecord.voucherNo,
    voucherType: 'Payment Voucher',
    accountId: voucherRecord.cashBankAccountId,
    accountName: voucherRecord.cashBankAccountName,
    description: voucherRecord.description || 'Payment Disbursement',
    debit: 0,
    credit: totalDebit,
    createdAt: nowIso,
  });

  const updatedVouchers = [...existingVouchers, voucherRecord];
  const updatedLedger = [...existingLedger, ...ledgerPostings];

  // 6. Safe commit with rollback safeguard
  try {
    saveVouchers(updatedVouchers);
    try {
      saveLedger(updatedLedger);
    } catch (ledgerErr) {
      saveVouchers(existingVouchers);
      throw new Error(`Failed to commit ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction failed: ${err.message}`);
  }

  return {
    success: true,
    voucher: voucherRecord,
    ledgerPostings,
  };
}

export function postReceiptVoucher(voucherInput) {
  // 1. Validation
  if (!voucherInput.date) {
    throw new Error('Voucher Date is required.');
  }
  if (!voucherInput.cashBankAccountId) {
    throw new Error('Cash / Bank Account is required.');
  }
  if (!voucherInput.lines || voucherInput.lines.length === 0) {
    throw new Error('At least one detail line is required.');
  }

  const coaAccounts = getAllTransactionalAccounts();
  const validLines = [];
  let totalCredit = 0;

  for (let i = 0; i < voucherInput.lines.length; i++) {
    const line = voucherInput.lines[i];
    if (!line.accountId) {
      throw new Error(`Line ${i + 1}: Received From Account is required.`);
    }
    const resolved = coaAccounts.find((a) => a.id === line.accountId);
    if (!resolved) {
      throw new Error(`Line ${i + 1}: Account ID "${line.accountId}" does not exist in Chart of Accounts.`);
    }
    const amt = parseFloat(line.amount);
    if (isNaN(amt) || amt <= 0) {
      throw new Error(`Line ${i + 1}: Amount must be greater than 0.`);
    }
    validLines.push({
      accountId: resolved.id,
      accountName: resolved.name,
      description: line.description ? line.description.trim() : '',
      amount: amt,
    });
    totalCredit += amt;
  }

  if (totalCredit <= 0) {
    throw new Error('Total voucher amount must be greater than 0.');
  }

  const resolvedCashBank = coaAccounts.find((a) => a.id === voucherInput.cashBankAccountId);
  if (!resolvedCashBank) {
    throw new Error(`Cash / Bank Account ID "${voucherInput.cashBankAccountId}" does not exist in Chart of Accounts.`);
  }

  // 2. Load current stores
  const existingVouchers = loadVouchers();
  const existingLedger = loadLedger();

  // 3. Generate permanent Voucher Number
  const voucherNo = getNextVoucherNumber('RV');
  const nowIso = new Date().toISOString();

  // 4. Construct complete new Voucher Record
  const voucherRecord = {
    id: voucherNo,
    voucherNo,
    voucherType: 'Receipt Voucher',
    date: voucherInput.date,
    cashBankAccountId: resolvedCashBank.id,
    cashBankAccountName: resolvedCashBank.name,
    description: voucherInput.description ? voucherInput.description.trim() : '',
    lines: validLines,
    totalAmount: totalCredit,
    createdAt: nowIso,
  };

  // 5. Construct complete new Immutable Ledger Postings in deterministic order
  // Debit Cash/Bank first, then Credit Received From detail lines in line order
  const ledgerPostings = [];
  let postingSequence = 1;

  // Debit Cash/Bank
  ledgerPostings.push({
    id: `LP-${voucherNo}-${postingSequence++}`,
    date: voucherRecord.date,
    voucherNo: voucherRecord.voucherNo,
    voucherType: 'Receipt Voucher',
    accountId: voucherRecord.cashBankAccountId,
    accountName: voucherRecord.cashBankAccountName,
    description: voucherRecord.description || 'Receipt Deposit',
    debit: totalCredit,
    credit: 0,
    createdAt: nowIso,
  });

  // Credit detail lines
  validLines.forEach((line) => {
    ledgerPostings.push({
      id: `LP-${voucherNo}-${postingSequence++}`,
      date: voucherRecord.date,
      voucherNo: voucherRecord.voucherNo,
      voucherType: 'Receipt Voucher',
      accountId: line.accountId,
      accountName: line.accountName,
      description: line.description || voucherRecord.description || 'Receipt',
      debit: 0,
      credit: line.amount,
      createdAt: nowIso,
    });
  });

  const updatedVouchers = [...existingVouchers, voucherRecord];
  const updatedLedger = [...existingLedger, ...ledgerPostings];

  // 6. Safe commit with rollback safeguard
  try {
    saveVouchers(updatedVouchers);
    try {
      saveLedger(updatedLedger);
    } catch (ledgerErr) {
      saveVouchers(existingVouchers);
      throw new Error(`Failed to commit ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction failed: ${err.message}`);
  }

  return {
    success: true,
    voucher: voucherRecord,
    ledgerPostings,
  };
}

export function postJournalVoucher(voucherInput) {
  // 1. Validation
  if (!voucherInput.date) {
    throw new Error('Voucher Date is required.');
  }
  if (!voucherInput.lines || voucherInput.lines.length < 2) {
    throw new Error('Journal Voucher must have at least two detail lines.');
  }

  const coaAccounts = getAllTransactionalAccounts();
  const validLines = [];
  let totalDebit = 0;
  let totalCredit = 0;

  for (let i = 0; i < voucherInput.lines.length; i++) {
    const line = voucherInput.lines[i];
    if (!line.accountId) {
      throw new Error(`Line ${i + 1}: Account is required.`);
    }

    // Resolve official account name from centralized COA
    const resolved = coaAccounts.find((a) => a.id === line.accountId);
    if (!resolved) {
      throw new Error(`Line ${i + 1}: Account ID "${line.accountId}" does not exist in Chart of Accounts.`);
    }

    const debitVal = parseFloat(line.debit) || 0;
    const creditVal = parseFloat(line.credit) || 0;

    if (debitVal < 0 || creditVal < 0) {
      throw new Error(`Line ${i + 1}: Negative amounts are not allowed.`);
    }

    if (debitVal > 0 && creditVal > 0) {
      throw new Error(`Line ${i + 1}: A row cannot contain both Debit and Credit amounts.`);
    }

    if (debitVal === 0 && creditVal === 0) {
      throw new Error(`Line ${i + 1}: Row must have either a Debit or Credit amount greater than 0.`);
    }

    validLines.push({
      accountId: resolved.id,
      accountName: resolved.name,
      description: line.description ? line.description.trim() : '',
      debit: debitVal,
      credit: creditVal,
    });

    totalDebit += debitVal;
    totalCredit += creditVal;
  }

  if (totalDebit <= 0 || totalCredit <= 0) {
    throw new Error('Total Debit and Total Credit must both be greater than 0.');
  }

  // Floating-point rounded comparison
  if (Math.abs(totalDebit - totalCredit) > 0.0001) {
    throw new Error(
      `Journal is unbalanced! Total Debit (Rs. ${totalDebit.toLocaleString()}) does not equal Total Credit (Rs. ${totalCredit.toLocaleString()}).`
    );
  }

  // 2. Load current stores
  const existingVouchers = loadVouchers();
  const existingLedger = loadLedger();

  // 3. Generate permanent Voucher Number
  const voucherNo = getNextVoucherNumber('JV');
  const nowIso = new Date().toISOString();

  // 4. Construct complete new Voucher Record
  const voucherRecord = {
    id: voucherNo,
    voucherNo,
    voucherType: 'Journal Voucher',
    date: voucherInput.date,
    description: voucherInput.description ? voucherInput.description.trim() : '',
    lines: validLines,
    totalDebit,
    totalCredit,
    createdAt: nowIso,
  };

  // 5. Construct complete new Immutable Ledger Postings (1 per detail line in exact line order)
  const ledgerPostings = [];
  let postingSequence = 1;

  validLines.forEach((line) => {
    ledgerPostings.push({
      id: `LP-${voucherNo}-${postingSequence++}`,
      date: voucherRecord.date,
      voucherNo: voucherRecord.voucherNo,
      voucherType: 'Journal Voucher',
      accountId: line.accountId,
      accountName: line.accountName,
      description: line.description || voucherRecord.description || 'Journal Entry',
      debit: line.debit,
      credit: line.credit,
      createdAt: nowIso,
    });
  });

  const updatedVouchers = [...existingVouchers, voucherRecord];
  const updatedLedger = [...existingLedger, ...ledgerPostings];

  // 6. Safe commit with rollback safeguard
  try {
    saveVouchers(updatedVouchers);
    try {
      saveLedger(updatedLedger);
    } catch (ledgerErr) {
      saveVouchers(existingVouchers);
      throw new Error(`Failed to commit ledger entries: ${ledgerErr.message}`);
    }
  } catch (err) {
    throw new Error(`Transaction failed: ${err.message}`);
  }

  return {
    success: true,
    voucher: voucherRecord,
    ledgerPostings,
  };
}
