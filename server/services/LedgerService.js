import { prisma } from '../db/prismaClient.js';

export class LedgerService {
  /**
   * Derive General Ledger for a given account within an optional date range [startDate, endDate].
   * Enforces exact opening balance semantics and deterministic line ordering.
   * Includes historical postings regardless of whether account is currently active.
   */
  static async getGeneralLedger(accountId, startDate = null, endDate = null, client = prisma) {
    const account = await client.account.findFirst({
      where: {
        OR: [{ id: accountId }, { code: accountId }],
      },
    });

    if (!account) {
      throw new Error(`Account with ID or Code "${accountId}" not found.`);
    }

    const start = startDate ? new Date(startDate) : null;
    const end = endDate ? new Date(endDate) : null;

    // 1. Fetch latest single OpeningBalance snapshot on or before startDate (never sum multiple snapshots)
    let openingSnapshot = { debit: 0, credit: 0 };
    let snapshotDate = null;

    if (start) {
      const ob = await client.openingBalance.findFirst({
        where: {
          accountId: account.id,
          effectiveDate: { lte: start },
        },
        orderBy: { effectiveDate: 'desc' },
      });
      if (ob) {
        openingSnapshot = {
          debit: parseFloat(ob.debit),
          credit: parseFloat(ob.credit),
        };
        snapshotDate = ob.effectiveDate;
      }
    } else {
      const ob = await client.openingBalance.findFirst({
        where: { accountId: account.id },
        orderBy: { effectiveDate: 'asc' },
      });
      if (ob) {
        openingSnapshot = {
          debit: parseFloat(ob.debit),
          credit: parseFloat(ob.credit),
        };
        snapshotDate = ob.effectiveDate;
      }
    }

    // 2. Add postings occurring after snapshotDate and before start
    if (start) {
      const priorWhere = {
        accountId: account.id,
        voucher: {
          voucherDate: snapshotDate
            ? { gt: snapshotDate, lt: start }
            : { lt: start },
        },
      };

      const priorLines = await client.voucherLine.findMany({
        where: priorWhere,
        select: { debit: true, credit: true },
      });

      priorLines.forEach((l) => {
        openingSnapshot.debit += parseFloat(l.debit) || 0;
        openingSnapshot.credit += parseFloat(l.credit) || 0;
      });
    }

    // 3. Fetch all VoucherLine entries for this account in [start, end] period
    const lineWhere = { accountId: account.id };
    if (start || end) {
      lineWhere.voucher = {};
      if (start) lineWhere.voucher.voucherDate = { gte: start };
      if (end) lineWhere.voucher.voucherDate = { ...lineWhere.voucher.voucherDate, lte: end };
    }

    const lines = await client.voucherLine.findMany({
      where: lineWhere,
      include: {
        voucher: true,
      },
      orderBy: [
        { voucher: { voucherDate: 'asc' } },
        { voucher: { voucherNumber: 'asc' } },
        { lineOrder: 'asc' },
        { id: 'asc' },
      ],
    });

    // 4. Compute derived running balance
    const isCreditNormal = account.normalBalance === 'CREDIT';
    let runningBalance = isCreditNormal
      ? openingSnapshot.credit - openingSnapshot.debit
      : openingSnapshot.debit - openingSnapshot.credit;

    let totalDebits = 0;
    let totalCredits = 0;

    const ledgerRows = lines.map((l) => {
      const dr = parseFloat(l.debit) || 0;
      const cr = parseFloat(l.credit) || 0;

      totalDebits += dr;
      totalCredits += cr;

      if (isCreditNormal) {
        runningBalance += cr - dr;
      } else {
        runningBalance += dr - cr;
      }

      return {
        id: l.id,
        date: l.voucher.voucherDate.toISOString().split('T')[0],
        voucherNo: l.voucher.voucherNumber,
        voucherType: l.voucher.voucherType,
        description: l.description || l.voucher.description || '',
        billReference: l.billReference || '',
        debit: dr,
        credit: cr,
        runningBalance,
      };
    });

    return {
      account: {
        id: account.id,
        code: account.code,
        name: account.name,
        normalBalance: account.normalBalance,
        reportRole: account.reportRole,
        isActive: account.isActive,
      },
      openingBalance: openingSnapshot,
      rows: ledgerRows,
      totalDebits,
      totalCredits,
      closingBalance: runningBalance,
    };
  }

  /**
   * Derive formatted General Ledger entries across all accounts for [startDate, endDate].
   * Includes historical postings for inactive accounts.
   */
  static async getAllGeneralLedger(startDate = null, endDate = null, client = prisma) {
    const start = startDate ? new Date(startDate) : null;
    const end = endDate ? new Date(endDate) : null;

    const lineWhere = {};
    if (start || end) {
      lineWhere.voucher = {};
      if (start) lineWhere.voucher.voucherDate = { gte: start };
      if (end) lineWhere.voucher.voucherDate = { ...lineWhere.voucher.voucherDate, lte: end };
    }

    const lines = await client.voucherLine.findMany({
      where: lineWhere,
      include: {
        voucher: true,
        account: true,
      },
      orderBy: [
        { voucher: { voucherDate: 'asc' } },
        { voucher: { voucherNumber: 'asc' } },
        { lineOrder: 'asc' },
        { id: 'asc' },
      ],
    });

    return lines.map((l) => ({
      id: l.id,
      date: l.voucher.voucherDate.toISOString().split('T')[0],
      voucherNo: l.voucher.voucherNumber,
      voucherType: l.voucher.voucherType,
      voucherUid: l.voucher.voucherNumber,
      accountId: l.accountId,
      accountCode: l.account ? l.account.code : l.accountId,
      accountName: l.account ? l.account.name : l.accountId,
      description: l.description || l.voucher.description || '',
      billReference: l.billReference || '',
      debit: parseFloat(l.debit) || 0,
      credit: parseFloat(l.credit) || 0,
    }));
  }
}
