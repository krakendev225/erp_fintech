const STORAGE_KEY = 'pehnawa_coa_data';

export const INITIAL_COA_DATA = {
  accountTypes: [
    { id: '1', name: 'Asset' },
    { id: '2', name: 'Liability' },
    { id: '3', name: 'Equity' },
    { id: '4', name: 'Income' },
    { id: '5', name: 'Expense' },
  ],
  subTypes: [
    { id: '11', name: 'Current Assets', accountTypeId: '1' },
    { id: '12', name: 'Fixed Assets', accountTypeId: '1' },
    { id: '21', name: 'Current Liabilities', accountTypeId: '2' },
    { id: '31', name: 'Capital & Reserves', accountTypeId: '3' },
    { id: '41', name: 'Sales & Revenue', accountTypeId: '4' },
    { id: '51', name: 'Operating Expenses', accountTypeId: '5' },
    { id: '52', name: 'Cost of Sales / Purchases', accountTypeId: '5' },
  ],
  controlAccounts: [
    { id: '111', name: 'Cash & Bank Control', subTypeId: '11', accountTypeId: '1' },
    { id: '112', name: 'Inventory Control', subTypeId: '11', accountTypeId: '1' },
    { id: '113', name: 'Receivables Control', subTypeId: '11', accountTypeId: '1' },
    { id: '211', name: 'Payables Control', subTypeId: '21', accountTypeId: '2' },
    { id: '311', name: 'Equity Control', subTypeId: '31', accountTypeId: '3' },
    { id: '411', name: 'Sales Control', subTypeId: '41', accountTypeId: '4' },
    { id: '511', name: 'General & Admin Expenses', subTypeId: '51', accountTypeId: '5' },
    { id: '521', name: 'Purchases Control', subTypeId: '52', accountTypeId: '5' },
  ],
  transactionalAccounts: [
    { id: '1110001', name: 'Cash in Hand', controlAccountId: '111', subTypeId: '11', accountTypeId: '1', contactPerson: '', mobile: '', nicNtn: '' },
    { id: '1110002', name: 'Bank Account', controlAccountId: '111', subTypeId: '11', accountTypeId: '1', contactPerson: '', mobile: '', nicNtn: '' },
    { id: '3110001', name: 'Owner / Directors Account', controlAccountId: '311', subTypeId: '31', accountTypeId: '3', contactPerson: '', mobile: '', nicNtn: '' },
    { id: '4110001', name: 'Sales Account', controlAccountId: '411', subTypeId: '41', accountTypeId: '4', contactPerson: '', mobile: '', nicNtn: '' },
    { id: '4110002', name: 'Sales Returns Account', controlAccountId: '411', subTypeId: '41', accountTypeId: '4', contactPerson: '', mobile: '', nicNtn: '' },
    { id: '5210001', name: 'Purchases Account', controlAccountId: '521', subTypeId: '52', accountTypeId: '5', contactPerson: '', mobile: '', nicNtn: '' },
    { id: '5210002', name: 'Purchase Returns Account', controlAccountId: '521', subTypeId: '52', accountTypeId: '5', contactPerson: '', mobile: '', nicNtn: '' },
  ],
};

let memoryCoaCache = null;

export const CANONICAL_ACCOUNT_TYPES = [
  { id: '1', code: '1', name: 'Asset', accountType: 'ASSET' },
  { id: '2', code: '2', name: 'Liability', accountType: 'LIABILITY' },
  { id: '3', code: '3', name: 'Equity', accountType: 'EQUITY' },
  { id: '4', code: '4', name: 'Income', accountType: 'INCOME' },
  { id: '5', code: '5', name: 'Expense', accountType: 'EXPENSE' },
];

export const CANONICAL_SUB_TYPES = [
  { id: '11', code: '11', name: 'Current Assets', accountTypeId: '1', accountType: 'ASSET' },
  { id: '12', code: '12', name: 'Fixed Assets', accountTypeId: '1', accountType: 'ASSET' },
  { id: '21', code: '21', name: 'Current Liabilities', accountTypeId: '2', accountType: 'LIABILITY' },
  { id: '31', code: '31', name: 'Capital & Reserves', accountTypeId: '3', accountType: 'EQUITY' },
  { id: '41', code: '41', name: 'Sales & Revenue', accountTypeId: '4', accountType: 'INCOME' },
  { id: '51', code: '51', name: 'Operating Expenses', accountTypeId: '5', accountType: 'EXPENSE' },
  { id: '52', code: '52', name: 'Cost of Sales / Purchases', accountTypeId: '5', accountType: 'EXPENSE' },
];

export const CANONICAL_CONTROL_ACCOUNTS = [
  { id: '111', code: '111', name: 'Cash & Bank Control', subTypeId: '11', accountTypeId: '1', accountType: 'ASSET' },
  { id: '112', code: '112', name: 'Inventory Control', subTypeId: '11', accountTypeId: '1', accountType: 'ASSET' },
  { id: '113', code: '113', name: 'Receivables Control', subTypeId: '11', accountTypeId: '1', accountType: 'ASSET' },
  { id: '211', code: '211', name: 'Payables Control', subTypeId: '21', accountTypeId: '2', accountType: 'LIABILITY' },
  { id: '311', code: '311', name: 'Equity Control', subTypeId: '31', accountTypeId: '3', accountType: 'EQUITY' },
  { id: '411', code: '411', name: 'Sales Control', subTypeId: '41', accountTypeId: '4', accountType: 'INCOME' },
  { id: '511', code: '511', name: 'General & Admin Expenses', subTypeId: '51', accountTypeId: '5', accountType: 'EXPENSE' },
  { id: '521', code: '521', name: 'Purchases Control', subTypeId: '52', accountTypeId: '5', accountType: 'EXPENSE' },
];

export function transformPostgresAccountsToCOATree(pgAccounts = []) {
  let accountsArray = [];
  if (Array.isArray(pgAccounts)) {
    accountsArray = pgAccounts;
  } else if (pgAccounts && Array.isArray(pgAccounts.data)) {
    accountsArray = pgAccounts.data;
  } else if (pgAccounts && Array.isArray(pgAccounts.accounts)) {
    accountsArray = pgAccounts.accounts;
  }

  const accountByPgId = new Map();
  accountsArray.forEach((acc) => {
    accountByPgId.set(acc.id, acc);
  });

  // 1. Initialize with canonical structural definitions
  const typesMap = new Map(CANONICAL_ACCOUNT_TYPES.map((t) => [t.code, { ...t }]));
  const subTypesMap = new Map(CANONICAL_SUB_TYPES.map((st) => [st.code, { ...st }]));
  const controlMap = new Map(CANONICAL_CONTROL_ACCOUNTS.map((c) => [c.code, { ...c }]));
  const transactionalMap = new Map();

  // 2. Merge PostgreSQL accounts into tree structure
  accountsArray.forEach((acc) => {
    if (acc.level === 'TYPE') {
      const existing = typesMap.get(acc.code) || {};
      typesMap.set(acc.code, {
        ...existing,
        id: acc.code,
        name: acc.name,
        pgId: acc.id,
        code: acc.code,
        accountType: acc.accountType,
      });
    } else if (acc.level === 'SUB_TYPE') {
      const parent = accountByPgId.get(acc.parentId);
      const parentTypeCode = parent ? parent.code : acc.code.slice(0, 1);
      const existing = subTypesMap.get(acc.code) || {};
      subTypesMap.set(acc.code, {
        ...existing,
        id: acc.code,
        name: acc.name,
        accountTypeId: parentTypeCode,
        pgId: acc.id,
        code: acc.code,
        parentId: acc.parentId,
      });
    } else if (acc.level === 'CONTROL') {
      const parentSub = accountByPgId.get(acc.parentId);
      const parentSubCode = parentSub ? parentSub.code : acc.code.slice(0, 2);
      const parentType = parentSub ? accountByPgId.get(parentSub.parentId) : null;
      const parentTypeCode = parentType ? parentType.code : acc.code.slice(0, 1);
      const existing = controlMap.get(acc.code) || {};
      controlMap.set(acc.code, {
        ...existing,
        id: acc.code,
        name: acc.name,
        subTypeId: parentSubCode,
        accountTypeId: parentTypeCode,
        pgId: acc.id,
        code: acc.code,
        parentId: acc.parentId,
      });
    } else if (acc.level === 'TRANSACTIONAL') {
      const parentCtrl = accountByPgId.get(acc.parentId);
      const parentCtrlCode = parentCtrl ? parentCtrl.code : acc.code.slice(0, 3);
      const parentSub = parentCtrl ? accountByPgId.get(parentCtrl.parentId) : null;
      const parentSubCode = parentSub ? parentSub.code : acc.code.slice(0, 2);
      const parentType = parentSub ? accountByPgId.get(parentSub.parentId) : null;
      const parentTypeCode = parentType ? parentType.code : acc.code.slice(0, 1);

      transactionalMap.set(acc.code, {
        id: acc.code,
        name: acc.name,
        controlAccountId: parentCtrlCode,
        subTypeId: parentSubCode,
        accountTypeId: parentTypeCode,
        pgId: acc.id,
        code: acc.code,
        parentId: acc.parentId,
        contactPerson: '',
        mobile: '',
        nicNtn: '',
      });
    }
  });

  return {
    accountTypes: Array.from(typesMap.values()),
    subTypes: Array.from(subTypesMap.values()),
    controlAccounts: Array.from(controlMap.values()),
    transactionalAccounts: Array.from(transactionalMap.values()),
    rawPgAccounts: accountsArray,
  };
}

export function updateCOAMemoryCache(treeData) {
  if (treeData && treeData.transactionalAccounts) {
    memoryCoaCache = treeData;
  }
}

export function loadCOAData() {
  if (memoryCoaCache) {
    return memoryCoaCache;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return INITIAL_COA_DATA;
    }
    const data = JSON.parse(raw);
    let updated = false;
    INITIAL_COA_DATA.transactionalAccounts.forEach((seedTxn) => {
      if (!data.transactionalAccounts.some((t) => t.id === seedTxn.id)) {
        data.transactionalAccounts.push(seedTxn);
        updated = true;
      }
    });
    INITIAL_COA_DATA.controlAccounts.forEach((seedCtrl) => {
      if (!data.controlAccounts.some((c) => c.id === seedCtrl.id)) {
        data.controlAccounts.push(seedCtrl);
        updated = true;
      }
    });
    INITIAL_COA_DATA.subTypes.forEach((seedSub) => {
      if (!data.subTypes.some((s) => s.id === seedSub.id)) {
        data.subTypes.push(seedSub);
        updated = true;
      }
    });
    return data;
  } catch (err) {
    console.error('Error loading COA data from localStorage:', err);
    return INITIAL_COA_DATA;
  }
}

export function saveCOAData(data) {
  // COA writes are 100% PostgreSQL-backed.
  // Update in-memory cache for unmigrated UI read helpers without mutating localStorage key pehnawa_coa_data.
  if (data && data.transactionalAccounts) {
    memoryCoaCache = data;
  }
}

export function resetCOAData() {
  memoryCoaCache = INITIAL_COA_DATA;
  return INITIAL_COA_DATA;
}

export function getCashBankAccounts() {
  const coa = loadCOAData();
  return coa.transactionalAccounts.filter((t) => t.controlAccountId === '111');
}

export function getCustomerAccounts() {
  const coa = loadCOAData();
  // Find all control accounts that are under subType '11' (Current Assets) with accountTypeId '1' (Asset)
  // whose name suggests receivables — this covers the seeded '113' and any user-created receivable controls.
  const receivableControlIds = new Set(
    coa.controlAccounts
      .filter(
        (c) =>
          (c.subTypeId === '11' && c.accountTypeId === '1') &&
          (c.id === '113' || c.name.toLowerCase().includes('receivable') || c.name.toLowerCase().includes('debtor'))
      )
      .map((c) => c.id)
  );
  // Always include '113' (Receivables Control) as the canonical customer control
  receivableControlIds.add('113');
  return coa.transactionalAccounts.filter((t) => receivableControlIds.has(t.controlAccountId));
}

export function getSupplierAccounts() {
  const coa = loadCOAData();
  return coa.transactionalAccounts.filter((t) => t.controlAccountId === '211' || t.accountTypeId === '2');
}

export function getPurchaseAccounts() {
  const coa = loadCOAData();
  return coa.transactionalAccounts.filter(
    (t) =>
      (t.subTypeId === '52' || t.controlAccountId === '521') &&
      !t.name.toLowerCase().includes('return') &&
      t.id !== '5210002'
  );
}

export function getPurchaseReturnAccounts() {
  const coa = loadCOAData();
  const accs = coa.transactionalAccounts.filter((t) => t.id === '5210002' || t.name.toLowerCase().includes('purchase return'));
  if (accs.length > 0) return accs;
  return coa.transactionalAccounts.filter((t) => t.controlAccountId === '521' || t.subTypeId === '52');
}

export function getSalesAccounts() {
  const coa = loadCOAData();
  return coa.transactionalAccounts.filter(
    (t) =>
      (t.accountTypeId === '4' || t.subTypeId === '41' || t.controlAccountId === '411') &&
      !t.name.toLowerCase().includes('return') &&
      t.id !== '4110002'
  );
}

export function getSalesReturnAccounts() {
  const coa = loadCOAData();
  const accs = coa.transactionalAccounts.filter((t) => t.id === '4110002' || t.name.toLowerCase().includes('sales return'));
  if (accs.length > 0) return accs;
  return coa.transactionalAccounts.filter((t) => t.controlAccountId === '411' || t.subTypeId === '41');
}

export function getAllTransactionalAccounts() {
  const coa = loadCOAData();
  return coa.transactionalAccounts.slice().sort((a, b) => a.id.localeCompare(b.id));
}

export function generateNextControlCode(subTypeId, controlAccounts = []) {
  if (!subTypeId) return '';
  const matchingControls = controlAccounts.filter((c) => c.subTypeId === subTypeId);
  let maxSeq = 0;
  matchingControls.forEach((c) => {
    const suffix = c.id.substring(subTypeId.length);
    const num = parseInt(suffix, 10);
    if (!isNaN(num) && num > maxSeq) {
      maxSeq = num;
    }
  });
  const nextSeq = maxSeq + 1;
  return `${subTypeId}${nextSeq}`;
}

export function generateNextTransactionalCode(controlAccountId, transactionalAccounts = []) {
  if (!controlAccountId) return '';
  const matchingTxns = transactionalAccounts.filter((t) => t.controlAccountId === controlAccountId);
  let maxSeq = 0;
  matchingTxns.forEach((t) => {
    const suffix = t.id.substring(controlAccountId.length);
    const num = parseInt(suffix, 10);
    if (!isNaN(num) && num > maxSeq) {
      maxSeq = num;
    }
  });
  const nextSeq = maxSeq + 1;
  const seqStr = String(nextSeq).padStart(4, '0');
  return `${controlAccountId}${seqStr}`;
}
