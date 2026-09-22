import { prisma } from '../db/prismaClient.js';

export class PostingEngine {
  /**
   * Concurrency-safe sequence generator for voucher types.
   * Gaps resulting from transaction rollbacks are permitted.
   */
  static async getNextVoucherNumber(voucherType, tx) {
    const db = tx || prisma;
    
    // Increment sequence atomically
    const seq = await db.voucherSequence.upsert({
      where: { voucherType },
      update: { currentSequence: { increment: 1 } },
      create: { voucherType, currentSequence: 1 },
    });

    const numStr = String(seq.currentSequence).padStart(6, '0');
    return `${voucherType}-${numStr}`;
  }

  /**
   * Centralized Voucher Posting Engine
   */
  static async postVoucher(voucherInput, outerTx = null) {
    const execute = async (tx) => {
      const { voucherType, voucherDate, description, reference, lines } = voucherInput;

      if (!voucherType) {
        throw new Error('voucherType is required.');
      }
      if (!voucherDate) {
        throw new Error('voucherDate is required.');
      }
      if (!lines || !Array.isArray(lines) || lines.length === 0) {
        throw new Error('At least one voucher line is required.');
      }

      let totalDebit = 0;
      let totalCredit = 0;
      const formattedLines = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.accountId) {
          throw new Error(`Line ${i + 1}: accountId is required.`);
        }

        const account = await tx.account.findUnique({ where: { id: line.accountId } });
        if (!account) {
          throw new Error(`Line ${i + 1}: Account with ID "${line.accountId}" does not exist.`);
        }
        if (account.level !== 'TRANSACTIONAL') {
          throw new Error(`Line ${i + 1}: Account "${account.name}" (${account.code}) is not a TRANSACTIONAL account.`);
        }
        if (account.isActive === false) {
          throw new Error(`Line ${i + 1}: Account "${account.name}" (${account.code}) is inactive and cannot accept new postings.`);
        }

        const dr = parseFloat(line.debit) || 0;
        const cr = parseFloat(line.credit) || 0;

        if (dr < 0 || cr < 0) {
          throw new Error(`Line ${i + 1}: Debit and Credit amounts cannot be negative.`);
        }

        if ((dr > 0 && cr > 0) || (dr === 0 && cr === 0)) {
          throw new Error(`Line ${i + 1}: Each line must contain exactly one side (either Debit > 0 OR Credit > 0).`);
        }

        totalDebit += dr;
        totalCredit += cr;

        formattedLines.push({
          accountId: account.id,
          description: line.description ? line.description.trim() : null,
          billReference: line.billReference ? line.billReference.trim() : null,
          debit: dr,
          credit: cr,
          lineOrder: i + 1,
        });
      }

      // Check double-entry balance invariant
      if (Math.abs(totalDebit - totalCredit) > 0.0001) {
        throw new Error(
          `Voucher is unbalanced! Total Debit (${totalDebit.toFixed(2)}) does not equal Total Credit (${totalCredit.toFixed(2)}).`
        );
      }

      // Allocate concurrency-safe voucher number
      const voucherNumber = voucherInput.voucherNumber || (await this.getNextVoucherNumber(voucherType, tx));
      const parsedDate = new Date(voucherDate);

      // Create Voucher Header
      const voucher = await tx.voucher.create({
        data: {
          voucherType,
          voucherNumber,
          voucherDate: parsedDate,
          description: description ? description.trim() : null,
          reference: reference ? reference.trim() : null,
        },
      });

      // Create Voucher Lines
      await tx.voucherLine.createMany({
        data: formattedLines.map((l) => ({
          voucherId: voucher.id,
          ...l,
        })),
      });

      const createdLines = await tx.voucherLine.findMany({
        where: { voucherId: voucher.id },
        orderBy: { lineOrder: 'asc' },
      });

      return {
        voucher,
        lines: createdLines,
        totalAmount: totalDebit,
      };
    };

    if (outerTx) {
      return execute(outerTx);
    } else {
      return prisma.$transaction(async (tx) => execute(tx));
    }
  }
}
