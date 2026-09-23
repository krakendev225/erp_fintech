/**
 * Trial Balance calculation helper.
 * Strictly derives balances dynamically from ledger postings up to toDate.
 */

/**
 * Calculates net balance for all transactional accounts up to toDate.
 * Formula: opening balance (< fromDate) + period debit - period credit
 * Which is mathematically identical to total debit (<= toDate) - total credit (<= toDate).
 *
 * @param {Object} coaData - COA data containing controlAccounts and transactionalAccounts
 * @param {Array} ledgerEntries - Array of ledger postings from pehnawa_ledger_data
 * @param {string} fromDate - ISO date string YYYY-MM-DD
 * @param {string} toDate - ISO date string YYYY-MM-DD
 */
export function calculateAccountBalances(coaData, ledgerEntries = [], fromDate = '', toDate = '') {
  const transactionalAccounts = coaData?.transactionalAccounts || [];
  const controlAccounts = coaData?.controlAccounts || [];

  // Map of control accounts for lookup
  const controlMap = {};
  controlAccounts.forEach((c) => {
    controlMap[c.id] = c;
  });

  // Calculate net balances per transactional account up to toDate
  const accountBalances = {};

  transactionalAccounts.forEach((acc) => {
    accountBalances[acc.id] = {
      accountId: acc.id,
      accountName: acc.name,
      controlAccountId: acc.controlAccountId,
      controlAccountName: controlMap[acc.controlAccountId]?.name || 'Unassigned Control',
      openingBalance: 0,
      periodDebit: 0,
      periodCredit: 0,
      netBalance: 0,
      debit: 0,
      credit: 0,
    };
  });

  // Process ledger entries
  ledgerEntries.forEach((entry) => {
    const accId = entry.accountId;
    if (!accountBalances[accId]) {
      // If an entry exists for an account not in initial list, dynamically accommodate it
      const parentControlId = accId.length > 3 ? accId.substring(0, 3) : '';
      accountBalances[accId] = {
        accountId: accId,
        accountName: entry.accountName || accId,
        controlAccountId: parentControlId,
        controlAccountName: controlMap[parentControlId]?.name || 'Other Accounts',
        openingBalance: 0,
        periodDebit: 0,
        periodCredit: 0,
        netBalance: 0,
        debit: 0,
        credit: 0,
      };
    }

    const d = Number(entry.debit) || 0;
    const c = Number(entry.credit) || 0;
    const entryDate = entry.date || '';

    if (fromDate && entryDate < fromDate) {
      accountBalances[accId].openingBalance += d - c;
    } else if ((!fromDate || entryDate >= fromDate) && (!toDate || entryDate <= toDate)) {
      accountBalances[accId].periodDebit += d;
      accountBalances[accId].periodCredit += c;
    }
  });

  // Compute net balance and single-side presentation
  Object.values(accountBalances).forEach((item) => {
    const net = item.openingBalance + item.periodDebit - item.periodCredit;
    item.netBalance = net;
    if (net > 0) {
      item.debit = net;
      item.credit = 0;
    } else if (net < 0) {
      item.debit = 0;
      item.credit = Math.abs(net);
    } else {
      item.debit = 0;
      item.credit = 0;
    }
  });

  return accountBalances;
}

/**
 * Generates Level 4 Trial Balance rows (Individual Transactional Accounts).
 * Preserves COA hierarchy: Control Account Code ASC -> Transactional Account Code ASC.
 */
export function getLevel4TrialBalance(coaData, ledgerEntries = [], fromDate = '', toDate = '') {
  const accountBalances = calculateAccountBalances(coaData, ledgerEntries, fromDate, toDate);
  const controlAccounts = (coaData?.controlAccounts || []).slice().sort((a, b) => a.id.localeCompare(b.id));
  const transactionalAccounts = (coaData?.transactionalAccounts || []).slice().sort((a, b) => a.id.localeCompare(b.id));

  const rows = [];
  const processedAccountIds = new Set();

  controlAccounts.forEach((ctrl) => {
    const children = transactionalAccounts.filter((t) => t.controlAccountId === ctrl.id);
    children.forEach((child) => {
      const bal = accountBalances[child.id] || {
        accountId: child.id,
        accountName: child.name,
        controlAccountId: ctrl.id,
        controlAccountName: ctrl.name,
        debit: 0,
        credit: 0,
        netBalance: 0,
      };

      rows.push({
        controlId: ctrl.code || ctrl.id,
        controlName: ctrl.name,
        accountId: child.code || child.id,
        accountTitle: child.name,
        debit: bal.debit,
        credit: bal.credit,
        netBalance: bal.netBalance,
        isControl: false,
      });
      processedAccountIds.add(child.id);
    });
  });

  // Check if any transactional accounts had non-matching control IDs
  Object.values(accountBalances).forEach((bal) => {
    if (!processedAccountIds.has(bal.accountId)) {
      rows.push({
        controlId: bal.controlAccountId || '—',
        controlName: bal.controlAccountName || 'Other',
        accountId: bal.accountCode || bal.accountId,
        accountTitle: bal.accountName,
        debit: bal.debit,
        credit: bal.credit,
        netBalance: bal.netBalance,
        isControl: false,
      });
    }
  });

  return rows;
}

/**
 * Generates Level 3 Trial Balance rows (Control Accounts aggregated).
 * Aggregates child transactional accounts into parent control accounts without double counting.
 */
export function getLevel3TrialBalance(coaData, ledgerEntries = [], fromDate = '', toDate = '') {
  const level4Rows = getLevel4TrialBalance(coaData, ledgerEntries, fromDate, toDate);
  const controlAccounts = (coaData?.controlAccounts || []).slice().sort((a, b) => a.id.localeCompare(b.id));

  // Group child balances by controlId
  const controlTotals = {};
  controlAccounts.forEach((c) => {
    controlTotals[c.id] = {
      controlId: c.id,
      controlName: c.name,
      childCount: 0,
      netSum: 0,
    };
  });

  level4Rows.forEach((row) => {
    const cId = row.controlId;
    if (!controlTotals[cId]) {
      controlTotals[cId] = {
        controlId: cId,
        controlName: row.controlName || 'Other Control',
        childCount: 0,
        netSum: 0,
      };
    }
    controlTotals[cId].childCount += 1;
    controlTotals[cId].netSum += row.netBalance;
  });

  const rows = [];
  Object.values(controlTotals)
    .sort((a, b) => a.controlId.localeCompare(b.controlId))
    .forEach((ctrl) => {
      const net = ctrl.netSum;
      let debit = 0;
      let credit = 0;

      if (net > 0) {
        debit = net;
      } else if (net < 0) {
        credit = Math.abs(net);
      }

      rows.push({
        controlId: ctrl.controlId,
        controlName: ctrl.controlName,
        accountId: ctrl.controlId, // In Level 3 ACC ID is controlId or dash
        accountTitle: ctrl.controlName,
        childCount: ctrl.childCount,
        debit,
        credit,
        netBalance: net,
        isControl: true,
      });
    });

  return rows;
}
