/**
 * Financial Report Calculation Engine.
 * Shared utility for Profit & Loss and Balance Sheet reporting in Pehnawa ERP.
 * 
 * Strictly derives financial statement figures dynamically from:
 * - pehnawa_ledger_data (Unified General Ledger)
 * - coaStorage.js (Chart of Accounts hierarchy)
 * 
 * IMPORTANT ACCOUNTING CONSTRAINTS:
 * - Monetary inventory valuation and automated COGS are intentionally not calculated in this phase.
 * - P&L uses the Purchases / Purchase Returns model derived from actual ledger entries.
 * - Balance Sheet dynamically computes Retained Earnings and Current Period Profit/(Loss) from historical ledger entries without creating artificial journal vouchers or suspense entries.
 */

/**
 * Formats a monetary number into standard Pehnawa ERP currency presentation.
 * Example: 1375000 -> "1,375,000.00" or -50000 -> "(50,000.00)" / "-50,000.00"
 *
 * @param {number} amount
 * @param {boolean} useParenthesesForNegative - whether to format negative as (xxx) or -xxx
 * @returns {string}
 */
export function formatCurrency(amount, useParenthesesForNegative = false) {
  if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
  const num = Number(amount);
  const isNeg = num < 0;
  const absFormatted = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (isNeg) {
    return useParenthesesForNegative ? `(${absFormatted})` : `-${absFormatted}`;
  }
  return absFormatted;
}

/**
 * Calculates raw account activity (debit, credit, opening, period net) from ledger entries.
 *
 * @param {Object} coaData - COA data containing accountTypes, subTypes, controlAccounts, transactionalAccounts
 * @param {Array} ledgerEntries - Array of ledger postings from pehnawa_ledger_data
 * @param {string} fromDate - ISO date YYYY-MM-DD
 * @param {string} toDate - ISO date YYYY-MM-DD
 * @returns {Object} map of accountId -> account summary object
 */
export function calculateAccountActivity(coaData, ledgerEntries = [], fromDate = '', toDate = '') {
  const transactionalAccounts = coaData?.transactionalAccounts || [];
  const controlAccounts = coaData?.controlAccounts || [];
  const subTypes = coaData?.subTypes || [];
  const accountTypes = coaData?.accountTypes || [];

  const controlMap = {};
  controlAccounts.forEach((c) => { controlMap[c.id] = c; });

  const subTypeMap = {};
  subTypes.forEach((s) => { subTypeMap[s.id] = s; });

  const typeMap = {};
  accountTypes.forEach((t) => { typeMap[t.id] = t; });

  const accountsMap = {};

  transactionalAccounts.forEach((acc) => {
    const parentControl = controlMap[acc.controlAccountId] || {};
    const parentSub = subTypeMap[acc.subTypeId || parentControl.subTypeId] || {};
    const accTypeId = acc.accountTypeId || parentSub.accountTypeId || (acc.id ? acc.id.charAt(0) : '1');

    accountsMap[acc.id] = {
      id: acc.id,
      name: acc.name,
      controlAccountId: acc.controlAccountId,
      controlAccountName: parentControl.name || 'General Control',
      subTypeId: acc.subTypeId || parentControl.subTypeId || '',
      subTypeName: parentSub.name || 'General',
      accountTypeId: accTypeId,
      accountTypeName: typeMap[accTypeId]?.name || 'Account',
      priorDebit: 0,
      priorCredit: 0,
      periodDebit: 0,
      periodCredit: 0,
      totalDebit: 0,
      totalCredit: 0,
    };
  });

  // Process all ledger entries
  ledgerEntries.forEach((entry) => {
    const accId = entry.accountId;
    if (!accountsMap[accId]) {
      // Accommodate dynamically created accounts or legacy entries
      const firstChar = accId ? accId.charAt(0) : '1';
      const parentControlId = accId && accId.length >= 3 ? accId.substring(0, 3) : '';
      const parentControl = controlMap[parentControlId] || {};
      const parentSub = subTypeMap[parentControl.subTypeId] || {};

      accountsMap[accId] = {
        id: accId,
        name: entry.accountName || accId,
        controlAccountId: parentControlId,
        controlAccountName: parentControl.name || 'General Control',
        subTypeId: parentControl.subTypeId || '',
        subTypeName: parentSub.name || 'General',
        accountTypeId: firstChar,
        accountTypeName: typeMap[firstChar]?.name || 'Account',
        priorDebit: 0,
        priorCredit: 0,
        periodDebit: 0,
        periodCredit: 0,
        totalDebit: 0,
        totalCredit: 0,
      };
    }

    const d = Number(entry.debit) || 0;
    const c = Number(entry.credit) || 0;
    const entryDate = entry.date || '';

    if (fromDate && entryDate < fromDate) {
      accountsMap[accId].priorDebit += d;
      accountsMap[accId].priorCredit += c;
    } else if ((!fromDate || entryDate >= fromDate) && (!toDate || entryDate <= toDate)) {
      accountsMap[accId].periodDebit += d;
      accountsMap[accId].periodCredit += c;
    }

    if (!toDate || entryDate <= toDate) {
      accountsMap[accId].totalDebit += d;
      accountsMap[accId].totalCredit += c;
    }
  });

  return accountsMap;
}

/**
 * Computes the Profit & Loss Statement for a given period.
 * 
 * Rules:
 * - Income (Type 4):
 *   - Sales accounts: normal credit (credit - debit)
 *   - Sales Returns: presented as deduction "Less: Sales Returns" (debit - credit)
 *   - Net Sales = Sales - Sales Returns
 *   - Other Income accounts (Type 4 not in sales group): (credit - debit)
 *   - Total Income = Net Sales + Other Income
 * - Purchases / Direct Costs (Type 5 under Purchases/Cost of Sales, e.g. SubType 52 or Purchases Control):
 *   - Purchases accounts: normal debit (debit - credit)
 *   - Purchase Returns: presented as deduction "Less: Purchase Returns" (credit - debit)
 *   - Net Purchases = Purchases - Purchase Returns
 * - Operating Expenses (Other Type 5 accounts):
 *   - Grouped dynamically by control account (e.g. General & Admin Expenses)
 *   - Normal debit: (debit - credit)
 *   - Total Operating Expenses = sum of all operating expenses
 * - Total Expenses = Net Purchases + Total Operating Expenses
 * - Net Profit / (Loss) = Total Income - Total Expenses
 *
 * @param {Object} coaData
 * @param {Array} ledgerEntries
 * @param {string} fromDate
 * @param {string} toDate
 * @returns {Object} P&L breakdown structure
 */
export function calculateProfitAndLoss(coaData, ledgerEntries = [], fromDate = '', toDate = '') {
  const accountsMap = calculateAccountActivity(coaData, ledgerEntries, fromDate, toDate);
  const allAccounts = Object.values(accountsMap);

  // Filter Income Accounts (Type 4)
  const incomeAccounts = allAccounts.filter((a) => a.accountTypeId === '4');

  // Categorize Sales vs Sales Returns vs Other Income
  const salesItems = [];
  const salesReturnItems = [];
  const otherIncomeItems = [];

  incomeAccounts.forEach((acc) => {
    const isReturn =
      acc.name.toLowerCase().includes('return') ||
      acc.id === '4110002';

    const isSalesControl =
      acc.controlAccountId === '411' ||
      acc.subTypeId === '41' ||
      acc.name.toLowerCase().includes('sales');

    const periodDebit = acc.periodDebit;
    const periodCredit = acc.periodCredit;

    if (isReturn) {
      // Sales Return is contra-revenue (normal debit in ledger)
      const amount = periodDebit - periodCredit;
      salesReturnItems.push({
        id: acc.id,
        name: acc.name,
        amount: amount,
        controlAccountId: acc.controlAccountId,
      });
    } else if (isSalesControl) {
      // Normal sales revenue (normal credit in ledger)
      const amount = periodCredit - periodDebit;
      salesItems.push({
        id: acc.id,
        name: acc.name,
        amount: amount,
        controlAccountId: acc.controlAccountId,
      });
    } else {
      // Other income
      const amount = periodCredit - periodDebit;
      otherIncomeItems.push({
        id: acc.id,
        name: acc.name,
        amount: amount,
        controlAccountId: acc.controlAccountId,
      });
    }
  });

  const grossSales = salesItems.reduce((sum, item) => sum + item.amount, 0);
  const totalSalesReturns = salesReturnItems.reduce((sum, item) => sum + item.amount, 0);
  const netSales = grossSales - totalSalesReturns;
  const totalOtherIncome = otherIncomeItems.reduce((sum, item) => sum + item.amount, 0);
  const totalIncome = netSales + totalOtherIncome;

  // Filter Expense Accounts (Type 5)
  const expenseAccounts = allAccounts.filter((a) => a.accountTypeId === '5');

  // Separate Purchases (Cost of Sales) from Operating Expenses
  const purchaseItems = [];
  const purchaseReturnItems = [];
  const operatingExpenseGroups = {};

  expenseAccounts.forEach((acc) => {
    const isPurchaseRelated =
      acc.subTypeId === '52' ||
      acc.controlAccountId === '521' ||
      acc.name.toLowerCase().includes('purchase') ||
      acc.controlAccountName.toLowerCase().includes('purchase') ||
      acc.controlAccountName.toLowerCase().includes('cost of sales');

    const isPurchaseReturn =
      isPurchaseRelated &&
      (acc.name.toLowerCase().includes('return') || acc.id === '5210002');

    const periodDebit = acc.periodDebit;
    const periodCredit = acc.periodCredit;

    if (isPurchaseReturn) {
      // Purchase return is contra-expense (normal credit in ledger)
      const amount = periodCredit - periodDebit;
      purchaseReturnItems.push({
        id: acc.id,
        name: acc.name,
        amount: amount,
        controlAccountId: acc.controlAccountId,
      });
    } else if (isPurchaseRelated) {
      // Normal purchases (normal debit in ledger)
      const amount = periodDebit - periodCredit;
      purchaseItems.push({
        id: acc.id,
        name: acc.name,
        amount: amount,
        controlAccountId: acc.controlAccountId,
      });
    } else {
      // Operating expense (normal debit in ledger)
      const amount = periodDebit - periodCredit;
      const groupKey = acc.controlAccountId || 'OTHER';
      const groupName = acc.controlAccountName || 'General & Admin Expenses';

      if (!operatingExpenseGroups[groupKey]) {
        operatingExpenseGroups[groupKey] = {
          controlAccountId: groupKey,
          controlAccountName: groupName,
          items: [],
          groupTotal: 0,
        };
      }

      operatingExpenseGroups[groupKey].items.push({
        id: acc.id,
        name: acc.name,
        amount: amount,
        controlAccountId: acc.controlAccountId,
      });
      operatingExpenseGroups[groupKey].groupTotal += amount;
    }
  });

  const grossPurchases = purchaseItems.reduce((sum, item) => sum + item.amount, 0);
  const totalPurchaseReturns = purchaseReturnItems.reduce((sum, item) => sum + item.amount, 0);
  const netPurchases = grossPurchases - totalPurchaseReturns;

  const operatingGroupsArray = Object.values(operatingExpenseGroups).sort((a, b) =>
    a.controlAccountId.localeCompare(b.controlAccountId)
  );

  const totalOperatingExpenses = operatingGroupsArray.reduce(
    (sum, grp) => sum + grp.groupTotal,
    0
  );

  const totalExpenses = netPurchases + totalOperatingExpenses;
  const netProfitOrLoss = totalIncome - totalExpenses;

  return {
    income: {
      salesItems,
      salesReturnItems,
      grossSales,
      totalSalesReturns,
      netSales,
      otherIncomeItems,
      totalOtherIncome,
      totalIncome,
    },
    purchases: {
      purchaseItems,
      purchaseReturnItems,
      grossPurchases,
      totalPurchaseReturns,
      netPurchases,
    },
    operatingExpenses: {
      groups: operatingGroupsArray,
      totalOperatingExpenses,
    },
    totalExpenses,
    netProfitOrLoss,
    isNetProfit: netProfitOrLoss >= 0,
  };
}

/**
 * Computes the Balance Sheet as of a specific date (As At Date).
 * 
 * Rules:
 * - Point-in-time calculation (all transactions <= asAtDate)
 * - Period convention:
 *   - Current period starts at YYYY-01-01 of asAtDate.
 *   - Retained Earnings = Cumulative Net Income - Expenses for transactions strictly before YYYY-01-01.
 *   - Current Period Profit / (Loss) = Net Income - Expenses for transactions between YYYY-01-01 and asAtDate.
 * - Assets (Type 1): Debit - Credit
 * - Liabilities (Type 2): Credit - Debit
 * - Equity (Type 3): Credit - Debit + Retained Earnings + Current Period Profit / (Loss)
 * - Balance Check: Difference = Total Assets - (Total Liabilities + Total Equity)
 * - Notice: Inventory monetary valuation is not calculated.
 *
 * @param {Object} coaData
 * @param {Array} ledgerEntries
 * @param {string} asAtDate - ISO date YYYY-MM-DD
 * @returns {Object} Balance Sheet breakdown structure
 */
export function calculateBalanceSheet(coaData, ledgerEntries = [], asAtDate = '') {
  const currentYear = asAtDate ? asAtDate.substring(0, 4) : String(new Date().getFullYear());
  const periodStartDate = `${currentYear}-01-01`;

  // Calculate activity up to asAtDate
  const accountsMap = calculateAccountActivity(coaData, ledgerEntries, periodStartDate, asAtDate);
  const allAccounts = Object.values(accountsMap);

  // Group Assets (Type 1)
  const assetGroups = {};
  const liabilityGroups = {};
  const equityGroups = {};

  allAccounts.forEach((acc) => {
    // Only balance sheet account types belong here — skip Income (4) and Expense (5)
    if (!['1', '2', '3'].includes(acc.accountTypeId)) return;

    // Cumulative balance up to asAtDate
    const cumDebit = acc.totalDebit;
    const cumCredit = acc.totalCredit;

    if (acc.accountTypeId === '1') {
      // Normal Debit
      const balance = cumDebit - cumCredit;
      const grpKey = acc.subTypeId || acc.controlAccountId || '11';
      const grpName = acc.subTypeName || acc.controlAccountName || 'Current Assets';

      if (!assetGroups[grpKey]) {
        assetGroups[grpKey] = {
          subTypeId: grpKey,
          subTypeName: grpName,
          items: [],
          groupTotal: 0,
        };
      }
      assetGroups[grpKey].items.push({
        id: acc.id,
        name: acc.name,
        balance,
        controlAccountId: acc.controlAccountId,
      });
      assetGroups[grpKey].groupTotal += balance;
    } else if (acc.accountTypeId === '2') {
      // Normal Credit
      const balance = cumCredit - cumDebit;
      const grpKey = acc.subTypeId || acc.controlAccountId || '21';
      const grpName = acc.subTypeName || acc.controlAccountName || 'Current Liabilities';

      if (!liabilityGroups[grpKey]) {
        liabilityGroups[grpKey] = {
          subTypeId: grpKey,
          subTypeName: grpName,
          items: [],
          groupTotal: 0,
        };
      }
      liabilityGroups[grpKey].items.push({
        id: acc.id,
        name: acc.name,
        balance,
        controlAccountId: acc.controlAccountId,
      });
      liabilityGroups[grpKey].groupTotal += balance;
    } else if (acc.accountTypeId === '3') {
      // Normal Credit
      const balance = cumCredit - cumDebit;
      const grpKey = acc.subTypeId || acc.controlAccountId || '31';
      const grpName = acc.subTypeName || acc.controlAccountName || 'Capital & Reserves';

      if (!equityGroups[grpKey]) {
        equityGroups[grpKey] = {
          subTypeId: grpKey,
          subTypeName: grpName,
          items: [],
          groupTotal: 0,
        };
      }
      equityGroups[grpKey].items.push({
        id: acc.id,
        name: acc.name,
        balance,
        controlAccountId: acc.controlAccountId,
      });
      equityGroups[grpKey].groupTotal += balance;
    }
  });

  const totalAssets = Object.values(assetGroups).reduce((sum, g) => sum + g.groupTotal, 0);
  const totalLiabilities = Object.values(liabilityGroups).reduce((sum, g) => sum + g.groupTotal, 0);
  const capitalAndReserves = Object.values(equityGroups).reduce((sum, g) => sum + g.groupTotal, 0);

  // Dynamic Retained Earnings & Current Period Profit calculation from historical P&L activity
  let priorIncome = 0;
  let priorExpense = 0;
  let currentIncome = 0;
  let currentExpense = 0;

  ledgerEntries.forEach((entry) => {
    const accId = entry.accountId || '';
    const accType = accId ? accId.charAt(0) : '';
    const entryDate = entry.date || '';
    const d = Number(entry.debit) || 0;
    const c = Number(entry.credit) || 0;

    if (!asAtDate || entryDate <= asAtDate) {
      const isPrior = entryDate < periodStartDate;
      if (accType === '4') {
        // Income (Credit increases income, Debit decreases)
        const netInc = c - d;
        if (isPrior) priorIncome += netInc;
        else currentIncome += netInc;
      } else if (accType === '5') {
        // Expense (Debit increases expense, Credit decreases)
        const netExp = d - c;
        if (isPrior) priorExpense += netExp;
        else currentExpense += netExp;
      }
    }
  });

  const retainedEarnings = priorIncome - priorExpense;
  const currentPeriodProfitOrLoss = currentIncome - currentExpense;

  const totalEquity = capitalAndReserves + retainedEarnings + currentPeriodProfitOrLoss;
  const totalLiabilitiesAndEquity = totalLiabilities + totalEquity;
  const difference = totalAssets - totalLiabilitiesAndEquity;
  const isBalanced = Math.abs(difference) < 0.005;

  return {
    asAtDate,
    periodStartDate,
    assets: {
      groups: Object.values(assetGroups).sort((a, b) => a.subTypeId.localeCompare(b.subTypeId)),
      totalAssets,
    },
    liabilities: {
      groups: Object.values(liabilityGroups).sort((a, b) => a.subTypeId.localeCompare(b.subTypeId)),
      totalLiabilities,
    },
    equity: {
      groups: Object.values(equityGroups).sort((a, b) => a.subTypeId.localeCompare(b.subTypeId)),
      capitalAndReserves,
      retainedEarnings,
      currentPeriodProfitOrLoss,
      totalEquity,
    },
    totalLiabilitiesAndEquity,
    difference,
    isBalanced,
  };
}
