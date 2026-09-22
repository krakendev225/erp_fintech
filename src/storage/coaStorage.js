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
  accountsArray.forEach((acc) => accountByPgId.set(acc.id, acc));

  const accountTypes = [];
  const subTypes = [];
  const controlAccounts = [];
  const transactionalAccounts = [];

  accountsArray.forEach((acc) => {
    if (acc.level === 'TYPE') {
      accountTypes.push({
        id: acc.code,
        name: acc.name,
        pgId: acc.id,
        code: acc.code,
        accountType: acc.accountType,
      });
    } else if (acc.level === 'SUB_TYPE') {
      const parent = accountByPgId.get(acc.parentId);
      subTypes.push({
        id: acc.code,
        name: acc.name,
        accountTypeId: parent ? parent.code : '',
        pgId: acc.id,
        code: acc.code,
        parentId: acc.parentId,
      });
    } else if (acc.level === 'CONTROL') {
      const parentSub = accountByPgId.get(acc.parentId);
      const parentType = parentSub ? accountByPgId.get(parentSub.parentId) : null;
      controlAccounts.push({
        id: acc.code,
        name: acc.name,
        subTypeId: parentSub ? parentSub.code : '',
        accountTypeId: parentType ? parentType.code : '',
        pgId: acc.id,
        code: acc.code,
        parentId: acc.parentId,
      });
    } else if (acc.level === 'TRANSACTIONAL') {
      const parentCtrl = accountByPgId.get(acc.parentId);
      const parentSub = parentCtrl ? accountByPgId.get(parentCtrl.parentId) : null;
      const parentType = parentSub ? accountByPgId.get(parentSub.parentId) : null;
      transactionalAccounts.push({
        id: acc.code,
        name: acc.name,
        controlAccountId: parentCtrl ? parentCtrl.code : '',
        subTypeId: parentSub ? parentSub.code : '',
        accountTypeId: parentType ? parentType.code : '',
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
    accountTypes,
    subTypes,
    controlAccounts,
    transactionalAccounts,
    rawPgAccounts: pgAccounts,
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
