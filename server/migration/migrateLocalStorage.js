import { prisma } from '../db/prismaClient.js';
import { AccountService } from '../services/AccountService.js';
import { PostingEngine } from '../services/PostingEngine.js';

export class LocalStorageMigrationService {
  /**
   * Migrate exported localStorage JSON payload into PostgreSQL
   */
  static async migratePayload(payload, outerTx = null) {
    const execute = async (tx) => {
      const {
        coaData,
        vouchersData,
        ledgerData,
        stockData,
        stockMovements,
        purchaseInvoicesData,
        salesInvoicesData,
        purchaseReturnsData,
        salesReturnsData,
      } = payload;

      const report = {
        accounts: { discovered: 0, migrated: 0, skipped: 0 },
        vouchers: { discovered: 0, migrated: 0, skipped: 0 },
        voucherLines: { discovered: 0, migrated: 0, skipped: 0 },
        stockItems: { discovered: 0, migrated: 0, skipped: 0 },
        debitTotalSource: 0,
        debitTotalPostgres: 0,
        creditTotalSource: 0,
        creditTotalPostgres: 0,
        validationPassed: false,
        warnings: [],
        errors: [],
      };

      // ----------------------------------------------------
      // 1. Migrate COA Accounts
      // ----------------------------------------------------
      if (coaData && coaData.transactionalAccounts) {
        report.accounts.discovered = coaData.transactionalAccounts.length;

        for (const legacyAcc of coaData.transactionalAccounts) {
          // Check if already mapped
          const existingMapping = await tx.migrationMapping.findUnique({
            where: {
              entityType_legacyId: {
                entityType: 'ACCOUNT',
                legacyId: String(legacyAcc.id),
              },
            },
          });

          if (existingMapping) {
            report.accounts.skipped++;
            continue;
          }

          // Check if account code already exists in DB
          let pgAcc = await tx.account.findUnique({ where: { code: String(legacyAcc.id) } });

          if (!pgAcc) {
            // Find parent control account
            const parentControl = await tx.account.findUnique({ where: { code: String(legacyAcc.controlAccountId) } });
            if (!parentControl) {
              report.errors.push(`Account ${legacyAcc.name} (${legacyAcc.id}): Control account ${legacyAcc.controlAccountId} not found.`);
              continue;
            }

            // Derive normal balance and report role
            let normalBalance = 'DEBIT';
            let reportRole = 'ASSET';

            if (legacyAcc.accountTypeId === '2') {
              normalBalance = 'CREDIT';
              reportRole = 'LIABILITY';
            } else if (legacyAcc.accountTypeId === '3') {
              normalBalance = 'CREDIT';
              reportRole = 'CAPITAL';
            } else if (legacyAcc.accountTypeId === '4') {
              normalBalance = legacyAcc.name.toLowerCase().includes('return') ? 'DEBIT' : 'CREDIT';
              reportRole = legacyAcc.name.toLowerCase().includes('return') ? 'CONTRA_REVENUE' : 'REVENUE';
            } else if (legacyAcc.accountTypeId === '5') {
              normalBalance = legacyAcc.name.toLowerCase().includes('return') ? 'CREDIT' : 'DEBIT';
              reportRole = legacyAcc.name.toLowerCase().includes('return') ? 'CONTRA_PURCHASE' : (legacyAcc.subTypeId === '52' ? 'PURCHASE' : 'EXPENSE');
            }

            pgAcc = await tx.account.create({
              data: {
                code: String(legacyAcc.id),
                name: legacyAcc.name,
                level: 'TRANSACTIONAL',
                accountType: parentControl.accountType,
                parentId: parentControl.id,
                normalBalance,
                reportRole,
                isActive: legacyAcc.isActive !== false,
              },
            });
          }

          await tx.migrationMapping.create({
            data: {
              entityType: 'ACCOUNT',
              legacyId: String(legacyAcc.id),
              targetId: pgAcc.id,
            },
          });

          report.accounts.migrated++;
        }
      }

      // Build legacy-to-PostgreSQL Account ID Map
      const accountMappings = await tx.migrationMapping.findMany({
        where: { entityType: 'ACCOUNT' },
      });
      const accountIdMap = {};
      accountMappings.forEach((m) => {
        accountIdMap[m.legacyId] = m.targetId;
      });

      // Also map by code
      const dbAccounts = await tx.account.findMany({ where: { level: 'TRANSACTIONAL' } });
      dbAccounts.forEach((a) => {
        accountIdMap[a.code] = a.id;
      });

      // ----------------------------------------------------
      // 2. Migrate Stock Items
      // ----------------------------------------------------
      if (stockData && Array.isArray(stockData)) {
        report.stockItems.discovered = stockData.length;

        for (const legacyItem of stockData) {
          const existingMapping = await tx.migrationMapping.findUnique({
            where: {
              entityType_legacyId: {
                entityType: 'STOCK_ITEM',
                legacyId: String(legacyItem.id || legacyItem.itemCode),
              },
            },
          });

          if (existingMapping) {
            report.stockItems.skipped++;
            continue;
          }

          let pgItem = await tx.stockItem.findUnique({ where: { itemCode: String(legacyItem.itemCode || legacyItem.id) } });

          if (!pgItem) {
            pgItem = await tx.stockItem.create({
              data: {
                itemCode: String(legacyItem.itemCode || legacyItem.id),
                barcode: legacyItem.barcode || null,
                itemName: legacyItem.itemName,
                unit: legacyItem.unit || 'Pcs',
                purchaseRate: parseFloat(legacyItem.purchaseRate) || 0,
                saleRate: parseFloat(legacyItem.saleRate) || 0,
                openingQuantity: parseFloat(legacyItem.openingQuantity) || 0,
                openingRate: parseFloat(legacyItem.openingRate) || 0,
                reorderLevel: parseFloat(legacyItem.reorderLevel) || 5,
                isActive: legacyItem.isActive !== false,
              },
            });
          }

          await tx.migrationMapping.create({
            data: {
              entityType: 'STOCK_ITEM',
              legacyId: String(legacyItem.id || legacyItem.itemCode),
              targetId: pgItem.id,
            },
          });

          report.stockItems.migrated++;
        }
      }

      // ----------------------------------------------------
      // 3. Migrate Vouchers & Ledger Lines
      // ----------------------------------------------------
      if (vouchersData && Array.isArray(vouchersData)) {
        report.vouchers.discovered = vouchersData.length;

        for (const legacyVoucher of vouchersData) {
          report.voucherLines.discovered += (legacyVoucher.lines || []).length + 1; // detail lines + cash/bank credit line

          const existingMapping = await tx.migrationMapping.findUnique({
            where: {
              entityType_legacyId: {
                entityType: 'VOUCHER',
                legacyId: String(legacyVoucher.id || legacyVoucher.voucherNo),
              },
            },
          });

          if (existingMapping) {
            report.vouchers.skipped++;
            continue;
          }

          // Resolve accounts
          const cashBankPgId = accountIdMap[legacyVoucher.cashBankAccountId];
          if (!cashBankPgId) {
            report.errors.push(`Voucher ${legacyVoucher.voucherNo}: Cash/Bank account ${legacyVoucher.cashBankAccountId} not mapped.`);
            continue;
          }

          const voucherType = legacyVoucher.voucherType === 'Payment Voucher' ? 'PV' : (legacyVoucher.voucherType === 'Receipt Voucher' ? 'RV' : 'JV');

          const linePostings = [];
          if (voucherType === 'PV') {
            // Payment Voucher: DR detail lines, CR Cash/Bank
            for (const line of legacyVoucher.lines) {
              const targetAccId = accountIdMap[line.accountId];
              if (!targetAccId) {
                report.errors.push(`Voucher ${legacyVoucher.voucherNo}: Account ${line.accountId} not mapped.`);
                continue;
              }
              const amt = parseFloat(line.amount);
              linePostings.push({ accountId: targetAccId, debit: amt, credit: 0, description: line.description });
              report.debitTotalSource += amt;
            }
            linePostings.push({
              accountId: cashBankPgId,
              debit: 0,
              credit: parseFloat(legacyVoucher.totalAmount),
              description: legacyVoucher.description || 'Disbursement',
            });
            report.creditTotalSource += parseFloat(legacyVoucher.totalAmount);
          } else if (voucherType === 'RV') {
            // Receipt Voucher: DR Cash/Bank, CR detail lines
            linePostings.push({
              accountId: cashBankPgId,
              debit: parseFloat(legacyVoucher.totalAmount),
              credit: 0,
              description: legacyVoucher.description || 'Receipt Deposit',
            });
            report.debitTotalSource += parseFloat(legacyVoucher.totalAmount);

            for (const line of legacyVoucher.lines) {
              const targetAccId = accountIdMap[line.accountId];
              if (!targetAccId) {
                report.errors.push(`Voucher ${legacyVoucher.voucherNo}: Account ${line.accountId} not mapped.`);
                continue;
              }
              const amt = parseFloat(line.amount);
              linePostings.push({ accountId: targetAccId, debit: 0, credit: amt, description: line.description });
              report.creditTotalSource += amt;
            }
          } else if (voucherType === 'JV') {
            // Journal Voucher: explicit DR/CR
            for (const line of legacyVoucher.lines) {
              const targetAccId = accountIdMap[line.accountId];
              if (!targetAccId) {
                report.errors.push(`Voucher ${legacyVoucher.voucherNo}: Account ${line.accountId} not mapped.`);
                continue;
              }
              const dr = parseFloat(line.debit) || 0;
              const cr = parseFloat(line.credit) || 0;
              linePostings.push({ accountId: targetAccId, debit: dr, credit: cr, description: line.description });
              report.debitTotalSource += dr;
              report.creditTotalSource += cr;
            }
          }

          // Post via PostingEngine
          const createdVoucher = await PostingEngine.postVoucher(
            {
              voucherType,
              voucherNumber: legacyVoucher.voucherNo,
              voucherDate: legacyVoucher.date,
              description: legacyVoucher.description,
              lines: linePostings,
            },
            tx
          );

          await tx.migrationMapping.create({
            data: {
              entityType: 'VOUCHER',
              legacyId: String(legacyVoucher.id || legacyVoucher.voucherNo),
              targetId: createdVoucher.voucher.id,
            },
          });

          report.vouchers.migrated++;
          report.voucherLines.migrated += createdVoucher.lines.length;
        }
      }

      // Compute PostgreSQL totals for verification
      const aggregateResult = await tx.voucherLine.aggregate({
        _sum: { debit: true, credit: true },
      });

      report.debitTotalPostgres = parseFloat(aggregateResult._sum.debit || 0);
      report.creditTotalPostgres = parseFloat(aggregateResult._sum.credit || 0);

      if (report.errors.length === 0) {
        report.validationPassed = true;
      }

      return report;
    };

    if (outerTx) {
      return execute(outerTx);
    } else {
      return prisma.$transaction(async (tx) => execute(tx));
    }
  }
}
