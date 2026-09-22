import { prisma } from '../db/prismaClient.js';

export class OpeningBalanceService {
  /**
   * Fetch all TRANSACTIONAL accounts with opening balances for a given effectiveDate.
   */
  static async getOpeningBalances(options = {}, client = prisma) {
    const { effectiveDate, accountId } = options;

    const whereAccount = {
      level: 'TRANSACTIONAL',
    };
    if (accountId) {
      whereAccount.id = accountId;
    }

    const effectiveDateObj = effectiveDate
      ? new Date(`${effectiveDate}T00:00:00.000Z`)
      : null;

    const accounts = await client.account.findMany({
      where: whereAccount,
      orderBy: { code: 'asc' },
      include: {
        openingBalances: effectiveDateObj
          ? {
              where: {
                effectiveDate: effectiveDateObj,
              },
            }
          : {
              orderBy: { effectiveDate: 'desc' },
              take: 1,
            },
      },
    });

    return accounts.map((acc) => {
      const ob = acc.openingBalances && acc.openingBalances.length > 0 ? acc.openingBalances[0] : null;
      const dateStr = effectiveDate || (ob ? ob.effectiveDate.toISOString().slice(0, 10) : null);

      return {
        id: ob ? ob.id : null,
        accountId: acc.id,
        accountCode: acc.code,
        accountName: acc.name,
        accountType: acc.accountType,
        level: acc.level,
        normalBalance: acc.normalBalance,
        isActive: acc.isActive,
        effectiveDate: dateStr,
        debit: ob ? Number(ob.debit) : 0,
        credit: ob ? Number(ob.credit) : 0,
        createdAt: ob ? ob.createdAt : null,
        updatedAt: ob ? ob.updatedAt : null,
      };
    });
  }

  /**
   * Set (upsert) a single opening balance entry.
   */
  static async setOpeningBalance(data, client = prisma) {
    const { accountId, effectiveDate, debit, credit } = data;

    if (!accountId) {
      throw new Error('accountId is required.');
    }
    if (!effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      throw new Error('effectiveDate is required in YYYY-MM-DD format.');
    }

    const account = await client.account.findUnique({
      where: { id: accountId },
    });

    if (!account) {
      throw new Error(`Account with ID "${accountId}" not found.`);
    }
    if (account.level !== 'TRANSACTIONAL') {
      throw new Error(`Opening balance can only be set for TRANSACTIONAL accounts. Account "${account.name}" is ${account.level}.`);
    }

    const dNum = parseFloat(debit) || 0;
    const cNum = parseFloat(credit) || 0;

    if (dNum < 0 || cNum < 0) {
      throw new Error('Debit and credit amounts must be non-negative.');
    }

    const effectiveDateObj = new Date(`${effectiveDate}T00:00:00.000Z`);

    const updated = await client.openingBalance.upsert({
      where: {
        accountId_effectiveDate: {
          accountId,
          effectiveDate: effectiveDateObj,
        },
      },
      update: {
        debit: dNum,
        credit: cNum,
      },
      create: {
        accountId,
        effectiveDate: effectiveDateObj,
        debit: dNum,
        credit: cNum,
      },
    });

    return {
      id: updated.id,
      accountId: account.id,
      accountCode: account.code,
      accountName: account.name,
      accountType: account.accountType,
      level: account.level,
      normalBalance: account.normalBalance,
      isActive: account.isActive,
      effectiveDate,
      debit: Number(updated.debit),
      credit: Number(updated.credit),
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  /**
   * Atomically save multiple opening balances for a specific effectiveDate.
   */
  static async bulkSetOpeningBalances(data, client = prisma) {
    const { effectiveDate, entries } = data;

    if (!effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      throw new Error('effectiveDate is required in YYYY-MM-DD format.');
    }
    if (!Array.isArray(entries)) {
      throw new Error('entries must be an array.');
    }

    // Validate debit === credit balance across provided entries
    let totalDebit = 0;
    let totalCredit = 0;
    entries.forEach((e) => {
      const d = parseFloat(e.debit) || 0;
      const c = parseFloat(e.credit) || 0;
      if (d < 0 || c < 0) {
        throw new Error(`Negative debit/credit amount in entry for accountId ${e.accountId}.`);
      }
      totalDebit += d;
      totalCredit += c;
    });

    if (Math.abs(totalDebit - totalCredit) > 0.001) {
      throw new Error(`Total debit (${totalDebit.toFixed(2)}) must equal total credit (${totalCredit.toFixed(2)}). Imbalance: ${Math.abs(totalDebit - totalCredit).toFixed(2)}`);
    }

    const effectiveDateObj = new Date(`${effectiveDate}T00:00:00.000Z`);

    // Run transaction
    const executeInTransaction = async (tx) => {
      // Fetch all accounts in entries to verify they exist and are TRANSACTIONAL
      const accountIds = Array.from(new Set(entries.map((e) => e.accountId)));
      const accounts = await tx.account.findMany({
        where: { id: { in: accountIds } },
      });
      const accountMap = new Map(accounts.map((a) => [a.id, a]));

      for (const entry of entries) {
        const acc = accountMap.get(entry.accountId);
        if (!acc) {
          throw new Error(`Account with ID "${entry.accountId}" not found.`);
        }
        if (acc.level !== 'TRANSACTIONAL') {
          throw new Error(`Opening balance can only be set for TRANSACTIONAL accounts. Account "${acc.name}" (${acc.code}) is ${acc.level}.`);
        }

        const dNum = parseFloat(entry.debit) || 0;
        const cNum = parseFloat(entry.credit) || 0;

        if (dNum === 0 && cNum === 0) {
          // Clean up zero entries
          await tx.openingBalance.deleteMany({
            where: {
              accountId: entry.accountId,
              effectiveDate: effectiveDateObj,
            },
          });
        } else {
          await tx.openingBalance.upsert({
            where: {
              accountId_effectiveDate: {
                accountId: entry.accountId,
                effectiveDate: effectiveDateObj,
              },
            },
            update: {
              debit: dNum,
              credit: cNum,
            },
            create: {
              accountId: entry.accountId,
              effectiveDate: effectiveDateObj,
              debit: dNum,
              credit: cNum,
            },
          });
        }
      }

      return OpeningBalanceService.getOpeningBalances({ effectiveDate }, tx);
    };

    if (typeof client.$transaction === 'function') {
      return client.$transaction(executeInTransaction);
    } else {
      return executeInTransaction(client);
    }
  }
}
