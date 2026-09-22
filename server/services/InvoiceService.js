import { prisma } from '../db/prismaClient.js';
import { PostingEngine } from './PostingEngine.js';
import { InventoryService } from './InventoryService.js';

export class InvoiceService {
  /**
   * Post Purchase Invoice:
   * 1. Validates Purchase & Supplier accounts (existence, active state, TRANSACTIONAL level, account role/type).
   * 2. Creates accounting Voucher (PST) via PostingEngine(tx).
   * 3. Creates PurchaseInvoice & PurchaseInvoiceLines (with historical item snapshots).
   * 4. Records StockMovements (quantityIn > 0) via InventoryService(tx).
   * All inside single atomic transaction.
   */
  static async postPurchaseInvoice(input, outerTx = null) {
    const execute = async (tx) => {
      const {
        voucherDate,
        dueDate,
        billNo,
        purchaseAccountId,
        supplierAccountId,
        description,
        lines,
      } = input;

      if (!voucherDate) throw new Error('voucherDate is required.');
      if (!dueDate) throw new Error('dueDate is required.');
      if (!purchaseAccountId) throw new Error('purchaseAccountId is required.');
      if (!supplierAccountId) throw new Error('supplierAccountId is required.');
      if (!lines || !Array.isArray(lines) || lines.length === 0) {
        throw new Error('At least one item line is required.');
      }

      // Validate Purchase Account
      const purchaseAcc = await tx.account.findUnique({ where: { id: purchaseAccountId } });
      if (!purchaseAcc) {
        throw new Error(`Purchase Account ID "${purchaseAccountId}" not found.`);
      }
      if (!purchaseAcc.isActive) {
        throw new Error(`Purchase Account "${purchaseAcc.name}" is inactive.`);
      }
      if (purchaseAcc.level !== 'TRANSACTIONAL') {
        throw new Error(`Purchase Account "${purchaseAcc.name}" is not a TRANSACTIONAL account.`);
      }
      if (purchaseAcc.accountType !== 'EXPENSE' && purchaseAcc.reportRole !== 'PURCHASE') {
        throw new Error(`Account "${purchaseAcc.name}" is not a valid Purchase / Expense account.`);
      }

      // Validate Supplier Account
      const supplierAcc = await tx.account.findUnique({ where: { id: supplierAccountId } });
      if (!supplierAcc) {
        throw new Error(`Supplier Account ID "${supplierAccountId}" not found.`);
      }
      if (!supplierAcc.isActive) {
        throw new Error(`Supplier Account "${supplierAcc.name}" is inactive.`);
      }
      if (supplierAcc.level !== 'TRANSACTIONAL') {
        throw new Error(`Supplier Account "${supplierAcc.name}" is not a TRANSACTIONAL account.`);
      }
      if (supplierAcc.accountType !== 'LIABILITY') {
        throw new Error(`Account "${supplierAcc.name}" is not a valid Supplier / Liability account.`);
      }

      let totalQty = 0;
      let totalAmt = 0;
      const validLines = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.itemId) throw new Error(`Line ${i + 1}: itemId is required.`);

        const item = await tx.stockItem.findUnique({ where: { id: line.itemId } });
        if (!item) throw new Error(`Line ${i + 1}: Stock item "${line.itemId}" not found.`);
        if (item.isActive === false) {
          throw new Error(`Line ${i + 1}: Item "${item.itemName}" is inactive and cannot be selected.`);
        }

        const qty = parseFloat(line.quantity) || 0;
        const rate = parseFloat(line.rate) || 0;

        if (qty <= 0) throw new Error(`Line ${i + 1}: Quantity must be greater than 0.`);
        if (rate <= 0) throw new Error(`Line ${i + 1}: Rate must be greater than 0.`);

        // Server-calculated line amount
        const lineAmount = qty * rate;

        validLines.push({
          itemId: item.id,
          itemCodeSnapshot: item.itemCode,
          itemNameSnapshot: item.itemName,
          unitSnapshot: item.unit,
          quantity: qty,
          rate,
          amount: lineAmount,
          lineOrder: i + 1,
        });

        totalQty += qty;
        totalAmt += lineAmount;
      }

      // 1. Post Accounting Voucher (DR Purchases, CR Supplier)
      const voucherResult = await PostingEngine.postVoucher(
        {
          voucherType: 'PST',
          voucherDate,
          description: description || `Purchase Invoice ${billNo || ''}`.trim(),
          lines: [
            { accountId: purchaseAccountId, debit: totalAmt, credit: 0 },
            { accountId: supplierAccountId, debit: 0, credit: totalAmt },
          ],
        },
        tx
      );

      // 2. Create Purchase Invoice Header & Lines
      const invoice = await tx.purchaseInvoice.create({
        data: {
          voucherId: voucherResult.voucher.id,
          voucherUid: voucherResult.voucher.voucherNumber,
          dueDate: new Date(dueDate),
          billNo: billNo ? billNo.trim() : null,
          purchaseAccountId,
          supplierAccountId,
          description: description ? description.trim() : null,
          totalQuantity: totalQty,
          totalAmount: totalAmt,
          lines: {
            create: validLines,
          },
        },
        include: {
          lines: true,
        },
      });

      // 3. Record Stock Movements
      for (const line of validLines) {
        await InventoryService.recordMovement(
          {
            itemId: line.itemId,
            movementDate: voucherDate,
            voucherType: 'PST',
            voucherId: voucherResult.voucher.id,
            quantityIn: line.quantity,
            quantityOut: 0,
            rate: line.rate,
            description: description || `Purchased via ${voucherResult.voucher.voucherNumber}`,
          },
          tx
        );
      }

      return {
        invoice,
        voucher: voucherResult.voucher,
      };
    };

    if (outerTx) {
      return execute(outerTx);
    } else {
      return prisma.$transaction(async (tx) => execute(tx));
    }
  }

  /**
   * Post Sales Invoice:
   * 1. Validates Sales & Customer accounts (existence, active state, TRANSACTIONAL level, account role/type).
   * 2. Server-side Stock Availability validation against PostgreSQL stock movements inside transaction.
   * 3. Creates accounting Voucher (SST) via PostingEngine(tx).
   * 4. Creates SalesInvoice & SalesInvoiceLines (with historical item snapshots).
   * 5. Records StockMovements (quantityOut > 0) via InventoryService(tx).
   * All inside single atomic transaction.
   */
  static async postSalesInvoice(input, outerTx = null) {
    const execute = async (tx) => {
      const {
        voucherDate,
        dueDate,
        salesAccountId,
        customerAccountId,
        description,
        lines,
      } = input;

      if (!voucherDate) throw new Error('voucherDate is required.');
      if (!dueDate) throw new Error('dueDate is required.');
      if (!salesAccountId) throw new Error('salesAccountId is required.');
      if (!customerAccountId) throw new Error('customerAccountId is required.');
      if (!lines || !Array.isArray(lines) || lines.length === 0) {
        throw new Error('At least one item line is required.');
      }

      // Validate Sales Account
      const salesAcc = await tx.account.findUnique({ where: { id: salesAccountId } });
      if (!salesAcc) {
        throw new Error(`Sales Account ID "${salesAccountId}" not found.`);
      }
      if (!salesAcc.isActive) {
        throw new Error(`Sales Account "${salesAcc.name}" is inactive.`);
      }
      if (salesAcc.level !== 'TRANSACTIONAL') {
        throw new Error(`Sales Account "${salesAcc.name}" is not a TRANSACTIONAL account.`);
      }
      if (salesAcc.accountType !== 'INCOME' && salesAcc.reportRole !== 'REVENUE') {
        throw new Error(`Account "${salesAcc.name}" is not a valid Sales / Revenue account.`);
      }

      // Validate Customer Account
      const customerAcc = await tx.account.findUnique({ where: { id: customerAccountId } });
      if (!customerAcc) {
        throw new Error(`Customer Account ID "${customerAccountId}" not found.`);
      }
      if (!customerAcc.isActive) {
        throw new Error(`Customer Account "${customerAcc.name}" is inactive.`);
      }
      if (customerAcc.level !== 'TRANSACTIONAL') {
        throw new Error(`Customer Account "${customerAcc.name}" is not a TRANSACTIONAL account.`);
      }
      if (customerAcc.accountType !== 'ASSET') {
        throw new Error(`Account "${customerAcc.name}" is not a valid Customer / Receivable account.`);
      }

      let totalQty = 0;
      let totalAmt = 0;
      const validLines = [];
      const itemQtyMap = {};

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.itemId) throw new Error(`Line ${i + 1}: itemId is required.`);

        const item = await tx.stockItem.findUnique({ where: { id: line.itemId } });
        if (!item) throw new Error(`Line ${i + 1}: Stock item "${line.itemId}" not found.`);
        if (item.isActive === false) {
          throw new Error(`Line ${i + 1}: Item "${item.itemName}" is inactive and cannot be selected.`);
        }

        const qty = parseFloat(line.quantity) || 0;
        const rate = parseFloat(line.rate) || 0;

        if (qty <= 0) throw new Error(`Line ${i + 1}: Quantity must be greater than 0.`);
        if (rate <= 0) throw new Error(`Line ${i + 1}: Rate must be greater than 0.`);

        // Server-calculated line amount
        const lineAmount = qty * rate;

        validLines.push({
          itemId: item.id,
          itemCodeSnapshot: item.itemCode,
          itemNameSnapshot: item.itemName,
          unitSnapshot: item.unit,
          quantity: qty,
          rate,
          amount: lineAmount,
          lineOrder: i + 1,
        });

        totalQty += qty;
        totalAmt += lineAmount;

        // Aggregate per item for stock availability check
        itemQtyMap[item.id] = (itemQtyMap[item.id] || 0) + qty;
      }

      // Server-side Stock Availability Check inside transaction
      for (const itemId of Object.keys(itemQtyMap)) {
        const requestedQty = itemQtyMap[itemId];
        const stockInfo = await InventoryService.getCurrentStock(itemId, tx);
        if (requestedQty > stockInfo.currentQuantity) {
          throw new Error(
            `Insufficient Stock: Cannot sell ${requestedQty} units of "${stockInfo.itemName}". Only ${stockInfo.currentQuantity} units available in stock.`
          );
        }
      }

      // 1. Post Accounting Voucher (DR Customer, CR Sales)
      const voucherResult = await PostingEngine.postVoucher(
        {
          voucherType: 'SST',
          voucherDate,
          description: description || `Sales Invoice`.trim(),
          lines: [
            { accountId: customerAccountId, debit: totalAmt, credit: 0 },
            { accountId: salesAccountId, debit: 0, credit: totalAmt },
          ],
        },
        tx
      );

      // 2. Create Sales Invoice Header & Lines
      const invoice = await tx.salesInvoice.create({
        data: {
          voucherId: voucherResult.voucher.id,
          voucherUid: voucherResult.voucher.voucherNumber,
          dueDate: new Date(dueDate),
          salesAccountId,
          customerAccountId,
          description: description ? description.trim() : null,
          totalQuantity: totalQty,
          totalAmount: totalAmt,
          lines: {
            create: validLines,
          },
        },
        include: {
          lines: true,
        },
      });

      // 3. Record Stock Movements (quantityOut > 0)
      for (const line of validLines) {
        await InventoryService.recordMovement(
          {
            itemId: line.itemId,
            movementDate: voucherDate,
            voucherType: 'SST',
            voucherId: voucherResult.voucher.id,
            quantityIn: 0,
            quantityOut: line.quantity,
            rate: line.rate,
            description: description || `Sold via ${voucherResult.voucher.voucherNumber}`,
          },
          tx
        );
      }

      return {
        invoice,
        voucher: voucherResult.voucher,
      };
    };

    if (outerTx) {
      return execute(outerTx);
    } else {
      return prisma.$transaction(async (tx) => execute(tx));
    }
  }
}
