const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// --- Helper Functions ---
export function isUUID(str) {
  return typeof str === 'string' && UUID_REGEX.test(str);
}

export function isIDOrCode(str) {
  return typeof str === 'string' && str.trim().length > 0;
}

export function isISODate(str) {
  if (typeof str !== 'string' || !DATE_REGEX.test(str)) return false;
  const timestamp = Date.parse(str);
  if (isNaN(timestamp)) return false;
  const d = new Date(str);
  return d.toISOString().slice(0, 10) === str;
}

export function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

export function isPositiveNumber(val) {
  const num = Number(val);
  return typeof val !== 'boolean' && val !== null && !isNaN(num) && num > 0;
}

export function isNonNegativeNumber(val) {
  const num = Number(val);
  return typeof val !== 'boolean' && val !== null && !isNaN(num) && num >= 0;
}

// --- Auth Schemas ---
export const authSchemas = {
  login: {
    body: (body) => {
      const errors = [];
      if (!isNonEmptyString(body.username)) {
        errors.push({ field: 'username', message: 'Username is required and cannot be empty.' });
      }
      if (!isNonEmptyString(body.password)) {
        errors.push({ field: 'password', message: 'Password is required and cannot be empty.' });
      }
      return errors;
    },
  },
  changePassword: {
    body: (body) => {
      const errors = [];
      if (!isNonEmptyString(body.currentPassword)) {
        errors.push({ field: 'currentPassword', message: 'Current password is required.' });
      }
      if (typeof body.newPassword !== 'string' || body.newPassword.length < 8) {
        errors.push({ field: 'newPassword', message: 'New password must be at least 8 characters long.' });
      }
      return errors;
    },
  },
};

// --- User Management Schemas ---
export const userSchemas = {
  createUser: {
    body: (body) => {
      const errors = [];
      if (!isNonEmptyString(body.username) || body.username.trim().length < 3) {
        errors.push({ field: 'username', message: 'Username is required and must be at least 3 characters long.' });
      } else if (!/^[a-zA-Z0-9_]+$/.test(body.username.trim())) {
        errors.push({ field: 'username', message: 'Username can only contain alphanumeric characters and underscores.' });
      }
      if (!isNonEmptyString(body.fullName)) {
        errors.push({ field: 'fullName', message: 'Full name is required and cannot be empty.' });
      }
      if (typeof body.password !== 'string' || body.password.length < 8) {
        errors.push({ field: 'password', message: 'Password must be at least 8 characters long.' });
      }
      if (body.role && !['ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'].includes(body.role)) {
        errors.push({ field: 'role', message: "Invalid role. Must be one of: ADMIN, ACCOUNTANT, INVENTORY_MANAGER, VIEWER." });
      }
      return errors;
    },
  },
  updateRole: {
    params: (params) => {
      const errors = [];
      if (!isUUID(params.id)) {
        errors.push({ field: 'id', message: 'User ID must be a valid UUID v4.' });
      }
      return errors;
    },
    body: (body) => {
      const errors = [];
      if (!['ADMIN', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'VIEWER'].includes(body.role)) {
        errors.push({ field: 'role', message: "Invalid role. Must be one of: ADMIN, ACCOUNTANT, INVENTORY_MANAGER, VIEWER." });
      }
      return errors;
    },
  },
  deactivateUser: {
    params: (params) => {
      const errors = [];
      if (!isUUID(params.id)) {
        errors.push({ field: 'id', message: 'User ID must be a valid UUID v4.' });
      }
      return errors;
    },
  },
  resetPassword: {
    params: (params) => {
      const errors = [];
      if (!isUUID(params.id)) {
        errors.push({ field: 'id', message: 'User ID must be a valid UUID v4.' });
      }
      return errors;
    },
    body: (body) => {
      const errors = [];
      if (typeof body.newPassword !== 'string' || body.newPassword.length < 8) {
        errors.push({ field: 'newPassword', message: 'New password must be at least 8 characters long.' });
      }
      return errors;
    },
  },
};

// --- Account Schemas ---
export const accountSchemas = {
  createAccount: {
    body: (body) => {
      const errors = [];
      if (!isNonEmptyString(body.code) || !/^\d+$/.test(body.code.trim())) {
        errors.push({ field: 'code', message: 'Account code is required and must contain numeric digits.' });
      }
      if (!isNonEmptyString(body.name)) {
        errors.push({ field: 'name', message: 'Account name is required and cannot be empty.' });
      }
      if (!['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'].includes(body.accountType)) {
        errors.push({ field: 'accountType', message: 'Invalid account type. Allowed: ASSET, LIABILITY, EQUITY, INCOME, EXPENSE.' });
      }
      if (!['CONTROL', 'TRANSACTIONAL'].includes(body.level)) {
        errors.push({ field: 'level', message: 'Invalid account level. Database accounts must be CONTROL or TRANSACTIONAL.' });
      }
      if (body.level === 'TRANSACTIONAL') {
        if (!['DEBIT', 'CREDIT'].includes(body.normalBalance)) {
          errors.push({ field: 'normalBalance', message: 'Invalid normal balance. Must be DEBIT or CREDIT.' });
        }
      }
      const validReportRoles = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'CONTRA_REVENUE', 'PURCHASE', 'CONTRA_PURCHASE', 'EXPENSE', 'CAPITAL'];
      if (body.reportRole && !validReportRoles.includes(body.reportRole)) {
        errors.push({ field: 'reportRole', message: `Invalid reportRole. Allowed: ${validReportRoles.join(', ')}.` });
      }
      return errors;
    },
  },
  updateAccount: {
    params: (params) => {
      const errors = [];
      if (!isIDOrCode(params.id)) {
        errors.push({ field: 'id', message: 'Account ID parameter is required.' });
      }
      return errors;
    },
    body: (body) => {
      const errors = [];
      const keys = Object.keys(body || {});
      const prohibitedKeys = keys.filter((k) => k !== 'name');
      if (prohibitedKeys.length > 0) {
        errors.push({
          field: prohibitedKeys[0],
          message: 'Only updating the account name is permitted.',
        });
      }
      if (!isNonEmptyString(body.name)) {
        errors.push({ field: 'name', message: 'Account name is required and cannot be empty.' });
      }
      return errors;
    },
  },
  deactivateAccount: {
    params: (params) => {
      const errors = [];
      if (!isIDOrCode(params.id)) {
        errors.push({ field: 'id', message: 'Account ID parameter is required.' });
      }
      return errors;
    },
  },
};

// --- Voucher Schemas ---
export const voucherSchemas = {
  getVouchers: {
    query: (query) => {
      const errors = [];
      if (query.startDate && !isISODate(query.startDate)) {
        errors.push({ field: 'startDate', message: 'Invalid startDate format. Expected YYYY-MM-DD.' });
      }
      if (query.endDate && !isISODate(query.endDate)) {
        errors.push({ field: 'endDate', message: 'Invalid endDate format. Expected YYYY-MM-DD.' });
      }
      if (query.voucherType && !['PV', 'RV', 'JV'].includes(query.voucherType)) {
        errors.push({ field: 'voucherType', message: 'Invalid voucherType. Allowed: PV, RV, JV.' });
      }
      return errors;
    },
  },
  postVoucher: {
    body: (body) => {
      const errors = [];
      if (!['PV', 'RV', 'JV'].includes(body.voucherType)) {
        errors.push({ field: 'voucherType', message: 'Invalid voucherType. Allowed: PV, RV, JV.' });
      }
      const vDate = body.voucherDate || body.date;
      if (!isISODate(vDate)) {
        errors.push({ field: 'voucherDate', message: 'Voucher date is required and must be formatted as YYYY-MM-DD.' });
      } else if (!body.voucherDate) {
        body.voucherDate = vDate;
      }
      const linesArray = body.lines || body.entries;
      if (!Array.isArray(linesArray) || linesArray.length === 0) {
        errors.push({ field: 'lines', message: 'Voucher must contain at least one line entry.' });
      } else {
        let totalDebit = 0;
        let totalCredit = 0;
        linesArray.forEach((line, idx) => {
          const accId = line.accountId || line.accountCode;
          if (!isIDOrCode(accId)) {
            errors.push({ field: `lines[${idx}].accountId`, message: 'Account ID or code is required.' });
          }
          const debit = Number(line.debit || 0);
          const credit = Number(line.credit || 0);
          if (isNaN(debit) || debit < 0) {
            errors.push({ field: `lines[${idx}].debit`, message: 'Debit amount must be a non-negative number.' });
          }
          if (isNaN(credit) || credit < 0) {
            errors.push({ field: `lines[${idx}].credit`, message: 'Credit amount must be a non-negative number.' });
          }
          if (debit === 0 && credit === 0) {
            errors.push({ field: `lines[${idx}]`, message: 'Line entry must have a debit or credit amount greater than 0.' });
          }
          totalDebit += debit;
          totalCredit += credit;
        });

        if (Math.abs(totalDebit - totalCredit) > 0.001) {
          errors.push({
            field: 'lines',
            message: `Unbalanced voucher posting. Total debits (${totalDebit.toFixed(2)}) must equal total credits (${totalCredit.toFixed(2)}).`,
          });
        }
      }
      return errors;
    },
  },
};

// --- Stock Schemas ---
export const stockSchemas = {
  getStocks: {
    query: (query) => {
      const errors = [];
      if (query.startDate && !isISODate(query.startDate)) {
        errors.push({ field: 'startDate', message: 'Invalid startDate format. Expected YYYY-MM-DD.' });
      }
      if (query.endDate && !isISODate(query.endDate)) {
        errors.push({ field: 'endDate', message: 'Invalid endDate format. Expected YYYY-MM-DD.' });
      }
      return errors;
    },
  },
  getStockQuantity: {
    params: (params) => {
      const errors = [];
      if (!isIDOrCode(params.id)) {
        errors.push({ field: 'id', message: 'Stock Item ID or code parameter is required.' });
      }
      return errors;
    },
  },
  createStockItem: {
    body: (body) => {
      const errors = [];
      if (!isNonEmptyString(body.itemName)) {
        errors.push({ field: 'itemName', message: 'Stock item name is required.' });
      }
      if (body.openingQuantity !== undefined && !isNonNegativeNumber(body.openingQuantity)) {
        errors.push({ field: 'openingQuantity', message: 'Opening quantity must be a non-negative number.' });
      }
      if (body.openingValuation !== undefined && !isNonNegativeNumber(body.openingValuation)) {
        errors.push({ field: 'openingValuation', message: 'Opening valuation must be a non-negative number.' });
      }
      return errors;
    },
  },
  updateStockItem: {
    params: (params) => {
      const errors = [];
      if (!isIDOrCode(params.id)) {
        errors.push({ field: 'id', message: 'Stock Item ID parameter is required.' });
      }
      return errors;
    },
    body: (body) => {
      const errors = [];
      if (body.itemName !== undefined && !isNonEmptyString(body.itemName)) {
        errors.push({ field: 'itemName', message: 'Stock item name cannot be empty.' });
      }
      return errors;
    },
  },
  deleteStockItem: {
    params: (params) => {
      const errors = [];
      if (!isIDOrCode(params.id)) {
        errors.push({ field: 'id', message: 'Stock Item ID parameter is required.' });
      }
      return errors;
    },
  },
  createCategory: {
    body: (body) => {
      const errors = [];
      if (!isNonEmptyString(body.name)) {
        errors.push({ field: 'name', message: 'Category name is required and cannot be empty.' });
      }
      return errors;
    },
  },
  updateCategory: {
    params: (params) => {
      const errors = [];
      if (!isUUID(params.id)) {
        errors.push({ field: 'id', message: 'Category ID must be a valid UUID.' });
      }
      return errors;
    },
    body: (body) => {
      const errors = [];
      if (body.name !== undefined && !isNonEmptyString(body.name)) {
        errors.push({ field: 'name', message: 'Category name cannot be empty.' });
      }
      return errors;
    },
  },
  deleteCategory: {
    params: (params) => {
      const errors = [];
      if (!isUUID(params.id)) {
        errors.push({ field: 'id', message: 'Category ID must be a valid UUID.' });
      }
      return errors;
    },
  },
  createSubCategory: {
    body: (body) => {
      const errors = [];
      if (!isUUID(body.categoryId)) {
        errors.push({ field: 'categoryId', message: 'Category ID is required and must be a valid UUID.' });
      }
      if (!isNonEmptyString(body.name)) {
        errors.push({ field: 'name', message: 'Subcategory name is required and cannot be empty.' });
      }
      return errors;
    },
  },
  updateSubCategory: {
    params: (params) => {
      const errors = [];
      if (!isUUID(params.id)) {
        errors.push({ field: 'id', message: 'Subcategory ID must be a valid UUID.' });
      }
      return errors;
    },
    body: (body) => {
      const errors = [];
      if (body.name !== undefined && !isNonEmptyString(body.name)) {
        errors.push({ field: 'name', message: 'Subcategory name cannot be empty.' });
      }
      return errors;
    },
  },
  deleteSubCategory: {
    params: (params) => {
      const errors = [];
      if (!isUUID(params.id)) {
        errors.push({ field: 'id', message: 'Subcategory ID must be a valid UUID.' });
      }
      return errors;
    },
  },
};

// --- Invoice Schemas ---
export const invoiceSchemas = {
  postPurchaseInvoice: {
    body: (body) => {
      const errors = [];
      const suppAcc = body.supplierAccountId || body.supplierId;
      if (!isIDOrCode(suppAcc)) {
        errors.push({ field: 'supplierAccountId', message: 'Supplier account ID is required.' });
      }
      const purchAcc = body.purchaseAccountId || body.purchaseAccount;
      if (!isIDOrCode(purchAcc)) {
        errors.push({ field: 'purchaseAccountId', message: 'Purchase account ID is required.' });
      }
      const invDate = body.voucherDate || body.invoiceDate;
      if (!isISODate(invDate)) {
        errors.push({ field: 'invoiceDate', message: 'Invoice date is required and must be formatted as YYYY-MM-DD.' });
      } else {
        body.voucherDate = body.voucherDate || invDate;
        body.dueDate = body.dueDate || invDate;
      }
      const linesArray = body.lines || body.items;
      if (!Array.isArray(linesArray) || linesArray.length === 0) {
        errors.push({ field: 'items', message: 'Purchase invoice must contain at least one line item.' });
      } else {
        linesArray.forEach((item, idx) => {
          const itemId = item.stockItemId || item.itemId;
          if (!isIDOrCode(itemId)) {
            errors.push({ field: `items[${idx}].stockItemId`, message: 'Stock item ID is required.' });
          }
          const qty = item.quantity || item.qty;
          if (!isPositiveNumber(qty)) {
            errors.push({ field: `items[${idx}].quantity`, message: 'Item quantity must be a positive number greater than 0.' });
          }
          const rt = item.rate || item.unitPrice;
          if (!isPositiveNumber(rt)) {
            errors.push({ field: `items[${idx}].rate`, message: 'Item rate must be a positive number greater than 0.' });
          }
        });
      }
      return errors;
    },
  },
  postSalesInvoice: {
    body: (body) => {
      const errors = [];
      const custAcc = body.customerAccountId || body.customerId;
      if (!isIDOrCode(custAcc)) {
        errors.push({ field: 'customerAccountId', message: 'Customer account ID is required.' });
      }
      const salesAcc = body.salesAccountId || body.salesAccount;
      if (!isIDOrCode(salesAcc)) {
        errors.push({ field: 'salesAccountId', message: 'Sales account ID is required.' });
      }
      const invDate = body.voucherDate || body.invoiceDate;
      if (!isISODate(invDate)) {
        errors.push({ field: 'invoiceDate', message: 'Invoice date is required and must be formatted as YYYY-MM-DD.' });
      } else {
        body.voucherDate = body.voucherDate || invDate;
        body.dueDate = body.dueDate || invDate;
      }
      const linesArray = body.lines || body.items;
      if (!Array.isArray(linesArray) || linesArray.length === 0) {
        errors.push({ field: 'items', message: 'Sales invoice must contain at least one line item.' });
      } else {
        linesArray.forEach((item, idx) => {
          const itemId = item.stockItemId || item.itemId;
          if (!isIDOrCode(itemId)) {
            errors.push({ field: `items[${idx}].stockItemId`, message: 'Stock item ID is required.' });
          }
          const qty = item.quantity || item.qty;
          if (!isPositiveNumber(qty)) {
            errors.push({ field: `items[${idx}].quantity`, message: 'Item quantity must be a positive number greater than 0.' });
          }
          const rt = item.rate || item.unitPrice;
          if (!isPositiveNumber(rt)) {
            errors.push({ field: `items[${idx}].rate`, message: 'Item rate must be a positive number greater than 0.' });
          }
        });
      }
      return errors;
    },
  },
};

// --- Return Schemas ---
export const returnSchemas = {
  postPurchaseReturn: {
    body: (body) => {
      const errors = [];
      if (!isIDOrCode(body.originalInvoiceId)) {
        errors.push({ field: 'originalInvoiceId', message: 'Original purchase invoice ID is required.' });
      }
      const suppAcc = body.supplierAccountId || body.supplierId;
      if (!isIDOrCode(suppAcc)) {
        errors.push({ field: 'supplierAccountId', message: 'Supplier account ID is required.' });
      }
      const prtAcc = body.purchaseReturnAccountId || body.purchaseReturnAccount;
      if (!isIDOrCode(prtAcc)) {
        errors.push({ field: 'purchaseReturnAccountId', message: 'Purchase return account ID is required.' });
      }
      const retDate = body.voucherDate || body.returnDate;
      if (!isISODate(retDate)) {
        errors.push({ field: 'returnDate', message: 'Return date is required and must be formatted as YYYY-MM-DD.' });
      } else {
        body.voucherDate = body.voucherDate || retDate;
      }
      const linesArray = body.lines || body.items;
      if (!Array.isArray(linesArray) || linesArray.length === 0) {
        errors.push({ field: 'items', message: 'Purchase return must contain at least one return line item.' });
      } else {
        linesArray.forEach((item, idx) => {
          const lineId = item.originalInvoiceLineId || item.invoiceLineId || item.lineId;
          if (!isIDOrCode(lineId)) {
            errors.push({ field: `items[${idx}].originalInvoiceLineId`, message: 'Original invoice line ID is required.' });
          }
          const qty = item.returnQuantity || item.quantity || item.qty;
          if (!isPositiveNumber(qty)) {
            errors.push({ field: `items[${idx}].returnQuantity`, message: 'Return quantity must be a positive number greater than 0.' });
          }
        });
      }
      return errors;
    },
  },
  postSalesReturn: {
    body: (body) => {
      const errors = [];
      if (!isIDOrCode(body.originalInvoiceId)) {
        errors.push({ field: 'originalInvoiceId', message: 'Original sales invoice ID is required.' });
      }
      const custAcc = body.customerAccountId || body.customerId;
      if (!isIDOrCode(custAcc)) {
        errors.push({ field: 'customerAccountId', message: 'Customer account ID is required.' });
      }
      const srtAcc = body.salesReturnAccountId || body.salesReturnAccount;
      if (!isIDOrCode(srtAcc)) {
        errors.push({ field: 'salesReturnAccountId', message: 'Sales return account ID is required.' });
      }
      const retDate = body.voucherDate || body.returnDate;
      if (!isISODate(retDate)) {
        errors.push({ field: 'returnDate', message: 'Return date is required and must be formatted as YYYY-MM-DD.' });
      } else {
        body.voucherDate = body.voucherDate || retDate;
      }
      const linesArray = body.lines || body.items;
      if (!Array.isArray(linesArray) || linesArray.length === 0) {
        errors.push({ field: 'items', message: 'Sales return must contain at least one return line item.' });
      } else {
        linesArray.forEach((item, idx) => {
          const lineId = item.originalInvoiceLineId || item.invoiceLineId || item.lineId;
          if (!isIDOrCode(lineId)) {
            errors.push({ field: `items[${idx}].originalInvoiceLineId`, message: 'Original invoice line ID is required.' });
          }
          const qty = item.returnQuantity || item.quantity || item.qty;
          if (!isPositiveNumber(qty)) {
            errors.push({ field: `items[${idx}].returnQuantity`, message: 'Return quantity must be a positive number greater than 0.' });
          }
        });
      }
      return errors;
    },
  },
};

// --- Ledger Schemas ---
export const ledgerSchemas = {
  getLedger: {
    query: (query) => {
      const errors = [];
      if (query.startDate && !isISODate(query.startDate)) {
        errors.push({ field: 'startDate', message: 'Invalid startDate format. Expected YYYY-MM-DD.' });
      }
      if (query.endDate && !isISODate(query.endDate)) {
        errors.push({ field: 'endDate', message: 'Invalid endDate format. Expected YYYY-MM-DD.' });
      }
      return errors;
    },
  },
  getAccountLedger: {
    params: (params) => {
      const errors = [];
      if (!isIDOrCode(params.accountId)) {
        errors.push({ field: 'accountId', message: 'Account ID parameter is required.' });
      }
      return errors;
    },
    query: (query) => {
      const errors = [];
      if (query.startDate && !isISODate(query.startDate)) {
        errors.push({ field: 'startDate', message: 'Invalid startDate format. Expected YYYY-MM-DD.' });
      }
      if (query.endDate && !isISODate(query.endDate)) {
        errors.push({ field: 'endDate', message: 'Invalid endDate format. Expected YYYY-MM-DD.' });
      }
      return errors;
    },
  },
};

// --- Opening Balance Schemas ---
export const openingBalanceSchemas = {
  getOpeningBalances: {
    query: (query) => {
      const errors = [];
      if (query.effectiveDate && !isISODate(query.effectiveDate)) {
        errors.push({ field: 'effectiveDate', message: 'Invalid effectiveDate format. Expected YYYY-MM-DD.' });
      }
      if (query.accountId && !isIDOrCode(query.accountId)) {
        errors.push({ field: 'accountId', message: 'Invalid accountId.' });
      }
      return errors;
    },
  },
  setOpeningBalance: {
    body: (body) => {
      const errors = [];
      if (!isIDOrCode(body.accountId)) {
        errors.push({ field: 'accountId', message: 'accountId is required.' });
      }
      if (!isISODate(body.effectiveDate)) {
        errors.push({ field: 'effectiveDate', message: 'effectiveDate is required and must be formatted as YYYY-MM-DD.' });
      }
      if (!isNonNegativeNumber(body.debit)) {
        errors.push({ field: 'debit', message: 'debit must be a non-negative number.' });
      }
      if (!isNonNegativeNumber(body.credit)) {
        errors.push({ field: 'credit', message: 'credit must be a non-negative number.' });
      }
      return errors;
    },
  },
  bulkSetOpeningBalances: {
    body: (body) => {
      const errors = [];
      if (!isISODate(body.effectiveDate)) {
        errors.push({ field: 'effectiveDate', message: 'effectiveDate is required and must be formatted as YYYY-MM-DD.' });
      }
      if (!Array.isArray(body.entries)) {
        errors.push({ field: 'entries', message: 'entries must be an array.' });
      } else {
        body.entries.forEach((e, idx) => {
          if (!isIDOrCode(e.accountId)) {
            errors.push({ field: `entries[${idx}].accountId`, message: 'accountId is required.' });
          }
          if (!isNonNegativeNumber(e.debit)) {
            errors.push({ field: `entries[${idx}].debit`, message: 'debit must be a non-negative number.' });
          }
          if (!isNonNegativeNumber(e.credit)) {
            errors.push({ field: `entries[${idx}].credit`, message: 'credit must be a non-negative number.' });
          }
        });
      }
      return errors;
    },
  },
};

