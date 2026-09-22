import { prisma } from '../db/prismaClient.js';

export class AccountService {
  /**
   * Resolve or ensure parent account exists in PostgreSQL.
   * If parent is a canonical structural code (e.g. '111', '11', '1'), provisions missing ancestor nodes.
   */
  static async resolveOrEnsureParent(parentId, level, client = prisma) {
    if (!parentId) return null;
    let parent = await client.account.findFirst({
      where: { OR: [{ id: parentId }, { code: parentId }] },
    });
    if (parent) return parent;

    const canonicalMap = {
      '1': { code: '1', name: 'Asset', level: 'TYPE', accountType: 'ASSET', parentCode: null },
      '2': { code: '2', name: 'Liability', level: 'TYPE', accountType: 'LIABILITY', parentCode: null },
      '3': { code: '3', name: 'Equity', level: 'TYPE', accountType: 'EQUITY', parentCode: null },
      '4': { code: '4', name: 'Income', level: 'TYPE', accountType: 'INCOME', parentCode: null },
      '5': { code: '5', name: 'Expense', level: 'TYPE', accountType: 'EXPENSE', parentCode: null },

      '11': { code: '11', name: 'Current Assets', level: 'SUB_TYPE', accountType: 'ASSET', parentCode: '1' },
      '12': { code: '12', name: 'Fixed Assets', level: 'SUB_TYPE', accountType: 'ASSET', parentCode: '1' },
      '21': { code: '21', name: 'Current Liabilities', level: 'SUB_TYPE', accountType: 'LIABILITY', parentCode: '2' },
      '31': { code: '31', name: 'Capital & Reserves', level: 'SUB_TYPE', accountType: 'EQUITY', parentCode: '3' },
      '41': { code: '41', name: 'Sales & Revenue', level: 'SUB_TYPE', accountType: 'INCOME', parentCode: '4' },
      '51': { code: '51', name: 'Operating Expenses', level: 'SUB_TYPE', accountType: 'EXPENSE', parentCode: '5' },
      '52': { code: '52', name: 'Cost of Sales / Purchases', level: 'SUB_TYPE', accountType: 'EXPENSE', parentCode: '5' },

      '111': { code: '111', name: 'Cash & Bank Control', level: 'CONTROL', accountType: 'ASSET', parentCode: '11' },
      '112': { code: '112', name: 'Inventory Control', level: 'CONTROL', accountType: 'ASSET', parentCode: '11' },
      '113': { code: '113', name: 'Receivables Control', level: 'CONTROL', accountType: 'ASSET', parentCode: '11' },
      '211': { code: '211', name: 'Payables Control', level: 'CONTROL', accountType: 'LIABILITY', parentCode: '21' },
      '311': { code: '311', name: 'Equity Control', level: 'CONTROL', accountType: 'EQUITY', parentCode: '31' },
      '411': { code: '411', name: 'Sales Control', level: 'CONTROL', accountType: 'INCOME', parentCode: '41' },
      '511': { code: '511', name: 'General & Admin Expenses', level: 'CONTROL', accountType: 'EXPENSE', parentCode: '51' },
      '521': { code: '521', name: 'Purchases Control', level: 'CONTROL', accountType: 'EXPENSE', parentCode: '52' },
    };

    const def = canonicalMap[parentId];
    if (!def) {
      throw new Error(`Parent account with ID/Code "${parentId}" does not exist.`);
    }

    const parentOfDef = def.parentCode ? await this.resolveOrEnsureParent(def.parentCode, def.level, client) : null;
    parent = await client.account.create({
      data: {
        code: def.code,
        name: def.name,
        level: def.level,
        accountType: def.accountType,
        parentId: parentOfDef ? parentOfDef.id : null,
        isActive: true,
      },
    });
    return parent;
  }

  /**
   * Validate 4-level parent hierarchy:
   * TYPE -> parent must be null
   * SUB_TYPE -> parent must be TYPE
   * CONTROL -> parent must be SUB_TYPE
   * TRANSACTIONAL -> parent must be CONTROL
   */
  static async validateHierarchy(level, parentId, client = prisma) {
    if (level === 'TYPE') {
      if (parentId) {
        throw new Error('Account of level "TYPE" cannot have a parent account.');
      }
      return null;
    }

    if (!parentId) {
      throw new Error(`Account of level "${level}" requires a parent account.`);
    }

    const parent = await this.resolveOrEnsureParent(parentId, level, client);

    if (level === 'SUB_TYPE' && parent.level !== 'TYPE') {
      throw new Error(`Parent of SUB_TYPE account must be of level "TYPE", but got "${parent.level}".`);
    }

    if (level === 'CONTROL' && parent.level !== 'SUB_TYPE') {
      throw new Error(`Parent of CONTROL account must be of level "SUB_TYPE", but got "${parent.level}".`);
    }

    if (level === 'TRANSACTIONAL' && parent.level !== 'CONTROL') {
      throw new Error(`Parent of TRANSACTIONAL account must be of level "CONTROL", but got "${parent.level}".`);
    }

    return parent;
  }

  /**
   * Create a new Account
   */
  static async createAccount(accountData, client = prisma) {
    const { code, name, level, accountType, parentId, normalBalance, reportRole } = accountData;

    if (!code || !code.trim()) {
      throw new Error('Account code is required.');
    }
    if (!name || !name.trim()) {
      throw new Error('Account name is required.');
    }
    if (!level) {
      throw new Error('Account level is required.');
    }
    if (!accountType) {
      throw new Error('Account type is required.');
    }

    // Check code uniqueness
    const existingCode = await client.account.findUnique({ where: { code: code.trim() } });
    if (existingCode) {
      throw new Error(`Account code "${code}" already exists.`);
    }

    // Hierarchy validation
    const parentAccount = await this.validateHierarchy(level, parentId, client);

    // Non-postable level field applicability validation
    let finalNormalBalance = normalBalance || null;
    let finalReportRole = reportRole || null;

    if (level === 'TRANSACTIONAL') {
      if (!finalNormalBalance) {
        throw new Error('normalBalance is required for TRANSACTIONAL accounts.');
      }
      if (!finalReportRole) {
        throw new Error('reportRole is required for TRANSACTIONAL accounts.');
      }
    } else {
      finalNormalBalance = null;
      finalReportRole = null;
    }

    return client.account.create({
      data: {
        code: code.trim(),
        name: name.trim(),
        level,
        accountType,
        parentId: parentAccount ? parentAccount.id : null,
        normalBalance: finalNormalBalance,
        reportRole: finalReportRole,
        isActive: true,
      },
    });
  }

  /**
   * Update ONLY the account name for an existing active account.
   * Prohibits changing code, level, accountType, parentId, normalBalance, reportRole, or isActive.
   */
  static async updateAccountName(id, name, client = prisma) {
    if (!name || typeof name !== 'string' || !name.trim()) {
      throw new Error('Account name must be non-empty.');
    }

    const account = await client.account.findFirst({
      where: {
        OR: [{ id }, { code: id }],
      },
    });

    if (!account) {
      const err = new Error(`Account with ID/Code "${id}" not found.`);
      err.notFound = true;
      throw err;
    }

    if (account.isActive === false) {
      throw new Error(`Cannot update inactive account "${account.name}" (${account.code}).`);
    }

    return client.account.update({
      where: { id: account.id },
      data: {
        name: name.trim(),
      },
    });
  }

  /**
   * Soft delete account (isActive = false). Physical delete rejected if historical entries exist.
   */
  static async deactivateAccount(id, client = prisma) {
    const account = await client.account.findFirst({
      where: {
        OR: [{ id }, { code: id }],
      },
      include: {
        voucherLines: { take: 1 },
        openingBalances: { take: 1 },
      },
    });

    if (!account) {
      const err = new Error(`Account with ID/Code "${id}" not found.`);
      err.notFound = true;
      throw err;
    }

    return client.account.update({
      where: { id: account.id },
      data: { isActive: false },
    });
  }

  /**
   * Get all transactional accounts
   */
  static async getTransactionalAccounts(onlyActive = true, client = prisma) {
    const where = { level: 'TRANSACTIONAL' };
    if (onlyActive) {
      where.isActive = true;
    }
    return client.account.findMany({
      where,
      orderBy: { code: 'asc' },
    });
  }
}
