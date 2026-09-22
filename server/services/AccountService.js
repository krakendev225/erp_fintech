import { prisma } from '../db/prismaClient.js';

export class AccountService {
  /**
   * Canonical SubType Metadata Definitions for backend hierarchy validation
   */
  static CANONICAL_SUB_TYPES = {
    '11': { code: '11', name: 'Current Assets', accountType: 'ASSET', parentCode: '1' },
    '12': { code: '12', name: 'Fixed Assets', accountType: 'ASSET', parentCode: '1' },
    '21': { code: '21', name: 'Current Liabilities', accountType: 'LIABILITY', parentCode: '2' },
    '31': { code: '31', name: 'Capital & Reserves', accountType: 'EQUITY', parentCode: '3' },
    '41': { code: '41', name: 'Sales & Revenue', accountType: 'INCOME', parentCode: '4' },
    '51': { code: '51', name: 'Operating Expenses', accountType: 'EXPENSE', parentCode: '5' },
    '52': { code: '52', name: 'Cost of Sales / Purchases', accountType: 'EXPENSE', parentCode: '5' },
  };

  /**
   * Validate 4-level parent hierarchy:
   * TYPE -> parent must be null (metadata only, not stored as DB record)
   * SUB_TYPE -> parent must be TYPE (metadata only, not stored as DB record)
   * CONTROL -> parent is canonical SubType metadata code. In PostgreSQL, CONTROL.parentId = null.
   * TRANSACTIONAL -> parent must be an actual PostgreSQL CONTROL Account record UUID.
   */
  static async validateHierarchy(level, parentId, client = prisma) {
    if (level === 'TYPE') {
      if (parentId) {
        throw new Error('Account of level "TYPE" cannot have a parent account.');
      }
      return null;
    }

    if (level === 'SUB_TYPE') {
      if (!parentId) {
        throw new Error('Account of level "SUB_TYPE" requires a parent TYPE code.');
      }
      if (!['1', '2', '3', '4', '5'].includes(String(parentId))) {
        throw new Error(`Parent TYPE account with code "${parentId}" does not exist.`);
      }
      return null;
    }

    if (level === 'CONTROL') {
      if (!parentId) {
        throw new Error('Account of level "CONTROL" requires a parent SUB_TYPE code.');
      }
      const subType = AccountService.CANONICAL_SUB_TYPES[String(parentId)];
      if (!subType) {
        throw new Error(`Parent SUB_TYPE account with code "${parentId}" does not exist.`);
      }
      return null;
    }

    if (level === 'TRANSACTIONAL') {
      if (!parentId) {
        throw new Error('Account of level "TRANSACTIONAL" requires a parent CONTROL account.');
      }

      const parent = await client.account.findUnique({
        where: { id: String(parentId) },
      });

      if (!parent) {
        throw new Error('Parent control account PostgreSQL reference not found.');
      }

      if (parent.level !== 'CONTROL') {
        throw new Error(`Parent of TRANSACTIONAL account must be of level "CONTROL", but got "${parent.level}".`);
      }

      return parent;
    }

    throw new Error(`Invalid account level "${level}".`);
  }

  /**
   * Create a new Account (CONTROL or TRANSACTIONAL)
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

    if (level !== 'CONTROL' && level !== 'TRANSACTIONAL') {
      throw new Error(`Account level "${level}" is system-defined classification metadata and cannot be created as a database record.`);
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
      if (accountType !== parentAccount.accountType) {
        throw new Error(`Account type "${accountType}" does not match parent account type "${parentAccount.accountType}".`);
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
