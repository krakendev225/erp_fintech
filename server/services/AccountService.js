import { prisma } from '../db/prismaClient.js';

export class AccountService {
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

    const parent = await client.account.findUnique({ where: { id: parentId } });
    if (!parent) {
      throw new Error(`Parent account with ID "${parentId}" does not exist.`);
    }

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
    await this.validateHierarchy(level, parentId, client);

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
        parentId: parentId || null,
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
