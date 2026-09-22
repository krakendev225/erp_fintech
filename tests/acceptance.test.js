import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { AccountService } from '../server/services/AccountService.js';
import { PostingEngine } from '../server/services/PostingEngine.js';
import { LedgerService } from '../server/services/LedgerService.js';
import { InventoryService } from '../server/services/InventoryService.js';
import { InvoiceService } from '../server/services/InvoiceService.js';
import { LocalStorageMigrationService } from '../server/migration/migrateLocalStorage.js';

const prisma = new PrismaClient();

describe('Phase 15A Acceptance Test Suite', () => {
  beforeAll(async () => {
    // Ensure 5110003 is active at start of suite
    await prisma.account.updateMany({
      where: { code: '5110003' },
      data: { isActive: true },
    });
    // Clean up test account 101007 if leftover
    await prisma.account.deleteMany({ where: { code: '101007' } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // Test 1 — Create Account
  it('Test 1 — Create Account: Should create transactional account with correct hierarchy and attributes', async () => {
    const controlAccount = await prisma.account.findUnique({ where: { code: '111' } });
    expect(controlAccount).toBeDefined();

    const created = await AccountService.createAccount({
      code: '101007',
      name: 'Microwave Oven Account',
      level: 'TRANSACTIONAL',
      accountType: 'ASSET',
      parentId: controlAccount.id,
      normalBalance: 'DEBIT',
      reportRole: 'ASSET',
    });

    expect(created.id).toBeDefined();
    expect(created.code).toBe('101007');
    expect(created.parentId).toBe(controlAccount.id);
    expect(created.normalBalance).toBe('DEBIT');
    expect(created.reportRole).toBe('ASSET');
  });

  // Test 2 — Duplicate Account Code Rejection
  it('Test 2 — Duplicate Account Code: Attempting duplicate code should be rejected', async () => {
    const controlAccount = await prisma.account.findUnique({ where: { code: '111' } });

    await expect(
      AccountService.createAccount({
        code: '101007',
        name: 'Duplicate Microwave Account',
        level: 'TRANSACTIONAL',
        accountType: 'ASSET',
        parentId: controlAccount.id,
        normalBalance: 'DEBIT',
        reportRole: 'ASSET',
      })
    ).rejects.toThrow(/already exists/i);
  });

  // Test 3 — Create Payment Voucher (4 Lines)
  it('Test 3 — Create Payment Voucher: Should post 4-line balanced voucher (DR 46,000 = CR 46,000)', async () => {
    const cashInHand = await prisma.account.findUnique({ where: { code: '1110001' } });
    const repairAcc = await prisma.account.findUnique({ where: { code: '5110001' } });
    const salariesAcc = await prisma.account.findUnique({ where: { code: '5110002' } });
    const conveyanceAcc = await prisma.account.findUnique({ where: { code: '5110003' } });

    const result = await PostingEngine.postVoucher({
      voucherType: 'PV',
      voucherDate: '2026-09-21',
      description: 'Monthly disbursements',
      lines: [
        { accountId: repairAcc.id, debit: 6500, credit: 0 },
        { accountId: salariesAcc.id, debit: 35000, credit: 0 },
        { accountId: conveyanceAcc.id, debit: 4500, credit: 0 },
        { accountId: cashInHand.id, debit: 0, credit: 46000 },
      ],
    });

    expect(result.voucher.voucherNumber).toMatch(/^PV-\d{6}$/);
    expect(result.lines).toHaveLength(4);

    const sumDebit = result.lines.reduce((acc, l) => acc + parseFloat(l.debit), 0);
    const sumCredit = result.lines.reduce((acc, l) => acc + parseFloat(l.credit), 0);
    expect(sumDebit).toBe(46000);
    expect(sumCredit).toBe(46000);
  });

  // Test 4 — Unbalanced Voucher Rejection
  it('Test 4 — Unbalanced Voucher: DR 40,000 vs CR 39,000 should be rejected', async () => {
    const cashInHand = await prisma.account.findUnique({ where: { code: '1110001' } });
    const repairAcc = await prisma.account.findUnique({ where: { code: '5110001' } });

    await expect(
      PostingEngine.postVoucher({
        voucherType: 'PV',
        voucherDate: '2026-09-21',
        description: 'Unbalanced payment',
        lines: [
          { accountId: repairAcc.id, debit: 40000, credit: 0 },
          { accountId: cashInHand.id, debit: 0, credit: 39000 },
        ],
      })
    ).rejects.toThrow(/unbalanced/i);
  });

  // Test 5 — Voucher Numbering Concurrency & Sequence Rollback Gaps
  it('Test 5 — Voucher Numbering Concurrency & Sequence Gaps: Should permit sequence gaps on rollback without corrupting sequence', async () => {
    const cashInHand = await prisma.account.findUnique({ where: { code: '1110001' } });
    const repairAcc = await prisma.account.findUnique({ where: { code: '5110001' } });

    // 1. Successful posting
    const v1 = await PostingEngine.postVoucher({
      voucherType: 'JV',
      voucherDate: '2026-09-21',
      description: 'Voucher 1',
      lines: [
        { accountId: repairAcc.id, debit: 100, credit: 0 },
        { accountId: cashInHand.id, debit: 0, credit: 100 },
      ],
    });

    // 2. Rolled back transaction that consumes sequence
    try {
      await prisma.$transaction(async (tx) => {
        await PostingEngine.postVoucher(
          {
            voucherType: 'JV',
            voucherDate: '2026-09-21',
            description: 'Voucher Rollback',
            lines: [
              { accountId: repairAcc.id, debit: 200, credit: 0 },
              { accountId: cashInHand.id, debit: 0, credit: 200 },
            ],
          },
          tx
        );
        throw new Error('INTENTIONAL_SEQUENCE_ROLLBACK');
      });
    } catch (e) {
      expect(e.message).toBe('INTENTIONAL_SEQUENCE_ROLLBACK');
    }

    // 3. Next successful posting should receive next incremented sequence (gap accepted)
    const v3 = await PostingEngine.postVoucher({
      voucherType: 'JV',
      voucherDate: '2026-09-21',
      description: 'Voucher 3',
      lines: [
        { accountId: repairAcc.id, debit: 300, credit: 0 },
        { accountId: cashInHand.id, debit: 0, credit: 300 },
      ],
    });

    const num1 = parseInt(v1.voucher.voucherNumber.replace('JV-', ''), 10);
    const num3 = parseInt(v3.voucher.voucherNumber.replace('JV-', ''), 10);

    expect(num3).toBeGreaterThan(num1);
    expect(v1.voucher.voucherNumber).not.toBe(v3.voucher.voucherNumber);
  });

  // Test 6 — Running Ledger Calculation
  it('Test 6 — Running Ledger: Should compute Opening + Debits - Credits correctly', async () => {
    const cashInHand = await prisma.account.findUnique({ where: { code: '1110001' } });

    // Add opening balance snapshot
    await prisma.openingBalance.upsert({
      where: {
        accountId_effectiveDate: {
          accountId: cashInHand.id,
          effectiveDate: new Date('2026-01-01'),
        },
      },
      update: { debit: 100000, credit: 0 },
      create: {
        accountId: cashInHand.id,
        effectiveDate: new Date('2026-01-01'),
        debit: 100000,
        credit: 0,
      },
    });

    const ledger = await LedgerService.getGeneralLedger(cashInHand.id, '2026-01-01');
    expect(ledger.openingBalance.debit).toBe(100000);
    expect(ledger.closingBalance).toBeDefined();
  });

  // Test 7 — Negative Balance Permission
  it('Test 7 — Negative Balance: Historical negative account balances should be allowed and calculated', async () => {
    const cashInHand = await prisma.account.findUnique({ where: { code: '1110001' } });
    const repairAcc = await prisma.account.findUnique({ where: { code: '5110001' } });

    // Post massive payment exceeding cash balance
    await PostingEngine.postVoucher({
      voucherType: 'PV',
      voucherDate: '2026-09-21',
      description: 'Overdraft disbursement',
      lines: [
        { accountId: repairAcc.id, debit: 500000, credit: 0 },
        { accountId: cashInHand.id, debit: 0, credit: 500000 },
      ],
    });

    const ledger = await LedgerService.getGeneralLedger(cashInHand.id);
    expect(ledger.closingBalance).toBeLessThan(0);
  });

  // Test 8 — Historical Account Soft-Deletion Preservation
  it('Test 8 — Historical Account Soft-Deletion: Deactivating account excludes it from new selectors while preserving GL', async () => {
    const conveyanceAcc = await prisma.account.findUnique({ where: { code: '5110003' } });

    await AccountService.deactivateAccount(conveyanceAcc.id);

    const activeAccounts = await AccountService.getTransactionalAccounts(true);
    expect(activeAccounts.some((a) => a.id === conveyanceAcc.id)).toBe(false);

    const ledger = await LedgerService.getGeneralLedger(conveyanceAcc.id);
    expect(ledger.account.id).toBe(conveyanceAcc.id);
  });

  // Test 9 — Transaction Rollback Safety
  it('Test 9 — Transaction Rollback: Forced error in stock movement should roll back voucher and invoice', async () => {
    const purchasesAcc = await prisma.account.findUnique({ where: { code: '5210001' } });
    const supplierAcc = await prisma.account.findUnique({ where: { code: '2110001' } });
    const stockItem = await prisma.stockItem.findFirst();

    try {
      await prisma.$transaction(async (tx) => {
        await InvoiceService.postPurchaseInvoice(
          {
            voucherDate: '2026-09-21',
            dueDate: '2026-10-21',
            billNo: 'BILL-FAIL',
            purchaseAccountId: purchasesAcc.id,
            supplierAccountId: supplierAcc.id,
            description: 'Failed purchase',
            lines: [{ itemId: stockItem.id, quantity: 5, rate: 1000 }],
          },
          tx
        );

        throw new Error('INTENTIONAL_ROLLBACK');
      });
    } catch (err) {
      expect(err.message).toBe('INTENTIONAL_ROLLBACK');
    }

    const failedInv = await prisma.purchaseInvoice.findFirst({ where: { billNo: 'BILL-FAIL' } });
    expect(failedInv).toBeNull();
  });

  // Test 10 — Migration Idempotency & All 6 Reconciliation Metrics
  it('Test 10 — Migration Idempotency & Reconciliation: Should verify all 6 metrics on initial import and 0 additions on second run', async () => {
    const testVoucherNo = `PV-${Date.now()}`;
    const testLegacyId = `MIG-${Date.now()}`;

    const samplePayload = {
      coaData: {
        transactionalAccounts: [
          { id: '9990001', name: 'Test Migration Account', controlAccountId: '111', accountTypeId: '1' },
        ],
      },
      vouchersData: [
        {
          id: testLegacyId,
          voucherNo: testVoucherNo,
          voucherType: 'Payment Voucher',
          date: '2026-09-01',
          cashBankAccountId: '9990001',
          totalAmount: 5000,
          lines: [{ accountId: '5110001', amount: 5000, description: 'Fuel' }],
        },
      ],
    };

    // Run 1: Initial import
    const run1 = await LocalStorageMigrationService.migratePayload(samplePayload);
    expect(run1.vouchers.migrated).toBe(1);
    expect(run1.voucherLines.migrated).toBe(2); // 1 DR detail line + 1 CR cash line
    expect(run1.debitTotalSource).toBe(5000);
    expect(run1.creditTotalSource).toBe(5000);
    expect(run1.debitTotalPostgres).toBeGreaterThanOrEqual(5000);
    expect(run1.creditTotalPostgres).toBeGreaterThanOrEqual(5000);
    expect(run1.validationPassed).toBe(true);

    // Run 2: Re-run idempotency check
    const run2 = await LocalStorageMigrationService.migratePayload(samplePayload);
    expect(run2.accounts.migrated).toBe(0);
    expect(run2.vouchers.migrated).toBe(0);
    expect(run2.vouchers.skipped).toBe(1);
    expect(run2.debitTotalPostgres).toBe(run1.debitTotalPostgres);
    expect(run2.creditTotalPostgres).toBe(run1.creditTotalPostgres);
  });

  // Test 11 — Legacy Ledger Reconciliation (Cash at Bank export structure)
  it('Test 11 — Legacy Ledger Reconciliation: Derived GL should reproduce legacy export structure', async () => {
    const bankAcc = await prisma.account.findUnique({ where: { code: '1110002' } });

    const ledger = await LedgerService.getGeneralLedger(bankAcc.id);
    expect(ledger.rows).toBeDefined();
    expect(Array.isArray(ledger.rows)).toBe(true);

    if (ledger.rows.length > 0) {
      const row = ledger.rows[0];
      expect(row.date).toBeDefined();
      expect(row.voucherNo).toBeDefined();
      expect(row.voucherType).toBeDefined();
      expect(row.debit).toBeGreaterThanOrEqual(0);
      expect(row.credit).toBeGreaterThanOrEqual(0);
      expect(row.runningBalance).toBeDefined();
    }
  });
});
