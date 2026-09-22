import { prisma } from '../db/prismaClient.js';
import { PostingEngine } from './PostingEngine.js';
import { InventoryService } from './InventoryService.js';

export class ReturnService {
  /**
   * Post Purchase Return (PRT) inside a single transaction:
   * 1. Validates original invoice & party matching (supplierAccountId must match original invoice).
   * 2. Validates accounts (existence, active state, TRANSACTIONAL level, role/type).
   * 3. Calculates cumulative return quantities inside tx to prevent over-returns.
   * 4. Inherits rate, itemCodeSnapshot, itemNameSnapshot, and unitSnapshot from PurchaseInvoiceLine.
   * 5. Performs server-side current physical stock check inside tx before recording Stock OUT.
   * 6. Posts double-entry Voucher (PRT: Supplier DR, Purchase Return CR) via PostingEngine(tx).
   * 7. Creates PurchaseReturn & PurchaseReturnLines.
   * 8. Records StockMovements (quantityOut > 0) via InventoryService(tx).
   */
  static async postPurchaseReturn(input, outerTx = null) {
    const execute = async (tx) => {
      const {
        returnDate,
        originalInvoiceId,
        purchaseReturnAccountId,
        supplierAccountId,
        description,
        lines,
      } = input;

      if (!returnDate) throw new Error('returnDate is required.');
      if (!originalInvoiceId) throw new Error('originalInvoiceId is required.');
      if (!purchaseReturnAccountId) throw new Error('purchaseReturnAccountId is required.');
      if (!lines || !Array.isArray(lines) || lines.length === 0) {
        throw new Error('At least one return item line is required.');
      }

      // 1. Resolve Original Invoice by ID or voucher number
      const origInvoice = await tx.purchaseInvoice.findFirst({
        where: {
          OR: [{ id: originalInvoiceId }, { voucherUid: originalInvoiceId }],
        },
        include: {
          lines: true,
          returns: { include: { lines: true } },
        },
      });

      if (!origInvoice) {
        throw new Error(`Original Purchase Invoice "${originalInvoiceId}" not found.`);
      }

      // Party validation: supplierAccountId must match original invoice supplier
      const targetSupplierId = supplierAccountId || origInvoice.supplierAccountId;
      if (targetSupplierId !== origInvoice.supplierAccountId) {
        throw new Error(`Supplier Account ID "${targetSupplierId}" does not match original invoice supplier "${origInvoice.supplierAccountId}".`);
      }

      const supplierAcc = await tx.account.findFirst({
        where: { OR: [{ id: targetSupplierId }, { code: targetSupplierId }] },
      });
      if (!supplierAcc) {
        throw new Error(`Supplier Account ID "${targetSupplierId}" not found.`);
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

      // Validate Purchase Returns Account
      const returnAcc = await tx.account.findFirst({
        where: { OR: [{ id: purchaseReturnAccountId }, { code: purchaseReturnAccountId }] },
      });
      if (!returnAcc) {
        throw new Error(`Purchase Return Account ID "${purchaseReturnAccountId}" not found.`);
      }
      if (!returnAcc.isActive) {
        throw new Error(`Purchase Return Account "${returnAcc.name}" is inactive.`);
      }
      if (returnAcc.level !== 'TRANSACTIONAL') {
        throw new Error(`Purchase Return Account "${returnAcc.name}" is not a TRANSACTIONAL account.`);
      }
      if (returnAcc.accountType !== 'EXPENSE' && returnAcc.reportRole !== 'CONTRA_PURCHASE' && returnAcc.reportRole !== 'PURCHASE') {
        throw new Error(`Account "${returnAcc.name}" is not a valid Purchase Return / Expense account.`);
      }

      // Compute existing returned quantities per original line within transaction
      const returnedQtyMap = {};
      origInvoice.returns.forEach((ret) => {
        ret.lines.forEach((rl) => {
          returnedQtyMap[rl.originalInvoiceLineId] =
            (returnedQtyMap[rl.originalInvoiceLineId] || 0) + parseFloat(rl.quantity);
        });
      });

      // Track duplicate line references in the same return submission
      const submittedLineSet = new Set();

      let totalQty = 0;
      let totalAmt = 0;
      const validLines = [];
      const itemReturnQtyMap = {};

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.originalInvoiceLineId) {
          throw new Error(`Line ${i + 1}: originalInvoiceLineId is required.`);
        }

        if (submittedLineSet.has(line.originalInvoiceLineId)) {
          throw new Error(`Line ${i + 1}: Duplicate return line for original invoice line "${line.originalInvoiceLineId}".`);
        }
        submittedLineSet.add(line.originalInvoiceLineId);

        const origLine = origInvoice.lines.find(
          (l) => l.id === line.originalInvoiceLineId || l.itemId === line.originalInvoiceLineId
        );
        if (!origLine) {
          throw new Error(`Line ${i + 1}: Invoice line "${line.originalInvoiceLineId}" does not belong to original invoice.`);
        }

        const qty = parseFloat(line.quantity) || 0;
        if (qty <= 0) throw new Error(`Line ${i + 1}: Return quantity must be greater than 0.`);

        const alreadyReturned = returnedQtyMap[origLine.id] || 0;
        const origQty = parseFloat(origLine.quantity);

        if (alreadyReturned + qty > origQty + 0.0001) {
          throw new Error(
            `Line ${i + 1}: Cannot return ${qty} units of "${origLine.itemNameSnapshot}". Maximum available to return is ${(origQty - alreadyReturned).toFixed(4)}.`
          );
        }

        // Server-derived rate from original invoice line
        const lockedRate = parseFloat(origLine.rate);
        const lineAmount = qty * lockedRate;

        validLines.push({
          originalInvoiceLineId: origLine.id,
          itemId: origLine.itemId,
          itemCodeSnapshot: origLine.itemCodeSnapshot,
          itemNameSnapshot: origLine.itemNameSnapshot,
          unitSnapshot: origLine.unitSnapshot,
          quantity: qty,
          rate: lockedRate,
          amount: lineAmount,
          lineOrder: i + 1,
        });

        totalQty += qty;
        totalAmt += lineAmount;

        itemReturnQtyMap[origLine.itemId] = (itemReturnQtyMap[origLine.itemId] || 0) + qty;
      }

      // Server-side Physical Stock Availability Check for Purchase Return (Stock OUT)
      for (const itemId of Object.keys(itemReturnQtyMap)) {
        const requestedReturnQty = itemReturnQtyMap[itemId];
        const stockInfo = await InventoryService.getCurrentStock(itemId, tx);
        if (requestedReturnQty > stockInfo.currentQuantity) {
          throw new Error(
            `Insufficient Physical Stock: Cannot return ${requestedReturnQty} units of "${stockInfo.itemName}". Only ${stockInfo.currentQuantity} units currently available in stock.`
          );
        }
      }

      // 1. Post Accounting Voucher (DR Supplier, CR Purchase Return Account)
      const voucherResult = await PostingEngine.postVoucher(
        {
          voucherType: 'PRT',
          voucherDate: returnDate,
          description: description || `Purchase Return against ${origInvoice.voucherUid}`,
          lines: [
            { accountId: supplierAcc.id, debit: totalAmt, credit: 0 },
            { accountId: returnAcc.id, debit: 0, credit: totalAmt },
          ],
        },
        tx
      );

      // 2. Create Purchase Return Header & Lines
      const purchaseReturn = await tx.purchaseReturn.create({
        data: {
          voucherId: voucherResult.voucher.id,
          voucherUid: voucherResult.voucher.voucherNumber,
          returnDate: new Date(returnDate),
          originalInvoiceId: origInvoice.id,
          purchaseReturnAccountId: returnAcc.id,
          supplierAccountId: supplierAcc.id,
          description: description ? description.trim() : null,
          totalQuantity: totalQty,
          totalAmount: totalAmt,
          lines: {
            create: validLines,
          },
        },
        include: { lines: true },
      });

      // 3. Record Stock Movements (quantityOut > 0 for Purchase Return)
      for (const line of validLines) {
        await InventoryService.recordMovement(
          {
            itemId: line.itemId,
            movementDate: returnDate,
            voucherType: 'PRT',
            voucherId: voucherResult.voucher.id,
            quantityIn: 0,
            quantityOut: line.quantity,
            rate: line.rate,
            description: description || `Returned via ${voucherResult.voucher.voucherNumber}`,
          },
          tx
        );
      }

      return {
        purchaseReturn,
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
   * Post Sales Return (SRT) inside a single transaction:
   * 1. Validates original invoice & party matching (customerAccountId must match original invoice).
   * 2. Validates accounts (existence, active state, TRANSACTIONAL level, role/type).
   * 3. Calculates cumulative return quantities inside tx to prevent over-returns.
   * 4. Inherits rate, itemCodeSnapshot, itemNameSnapshot, and unitSnapshot from SalesInvoiceLine.
   * 5. Posts double-entry Voucher (SRT: Sales Return DR, Customer CR) via PostingEngine(tx).
   * 6. Creates SalesReturn & SalesReturnLines.
   * 7. Records StockMovements (quantityIn > 0) via InventoryService(tx).
   */
  static async postSalesReturn(input, outerTx = null) {
    const execute = async (tx) => {
      const {
        returnDate,
        originalInvoiceId,
        salesReturnAccountId,
        customerAccountId,
        description,
        lines,
      } = input;

      if (!returnDate) throw new Error('returnDate is required.');
      if (!originalInvoiceId) throw new Error('originalInvoiceId is required.');
      if (!salesReturnAccountId) throw new Error('salesReturnAccountId is required.');
      if (!lines || !Array.isArray(lines) || lines.length === 0) {
        throw new Error('At least one return item line is required.');
      }

      // 1. Resolve Original Invoice by ID or voucher number
      const origInvoice = await tx.salesInvoice.findFirst({
        where: {
          OR: [{ id: originalInvoiceId }, { voucherUid: originalInvoiceId }],
        },
        include: {
          lines: true,
          returns: { include: { lines: true } },
        },
      });

      if (!origInvoice) {
        throw new Error(`Original Sales Invoice "${originalInvoiceId}" not found.`);
      }

      // Party validation: customerAccountId must match original invoice customer
      const targetCustomerId = customerAccountId || origInvoice.customerAccountId;
      if (targetCustomerId !== origInvoice.customerAccountId) {
        throw new Error(`Customer Account ID "${targetCustomerId}" does not match original invoice customer "${origInvoice.customerAccountId}".`);
      }

      const customerAcc = await tx.account.findFirst({
        where: { OR: [{ id: targetCustomerId }, { code: targetCustomerId }] },
      });
      if (!customerAcc) {
        throw new Error(`Customer Account ID "${targetCustomerId}" not found.`);
      }
      if (!customerAcc.isActive) {
        throw new Error(`Customer Account "${customerAcc.name}" is inactive.`);
      }
      if (customerAcc.level !== 'TRANSACTIONAL') {
        throw new Error(`Customer Account "${customerAcc.name}" is not a TRANSACTIONAL account.`);
      }
      if (customerAcc.accountType !== 'ASSET') {
        throw new Error(`Account "${customerAcc.name}" is not a valid Customer / Asset account.`);
      }

      // Validate Sales Returns Account
      const returnAcc = await tx.account.findFirst({
        where: { OR: [{ id: salesReturnAccountId }, { code: salesReturnAccountId }] },
      });
      if (!returnAcc) {
        throw new Error(`Sales Return Account ID "${salesReturnAccountId}" not found.`);
      }
      if (!returnAcc.isActive) {
        throw new Error(`Sales Return Account "${returnAcc.name}" is inactive.`);
      }
      if (returnAcc.level !== 'TRANSACTIONAL') {
        throw new Error(`Sales Return Account "${returnAcc.name}" is not a TRANSACTIONAL account.`);
      }
      if (returnAcc.accountType !== 'INCOME' && returnAcc.reportRole !== 'CONTRA_REVENUE' && returnAcc.reportRole !== 'REVENUE') {
        throw new Error(`Account "${returnAcc.name}" is not a valid Sales Return / Income account.`);
      }

      // Compute existing returned quantities per original line within transaction
      const returnedQtyMap = {};
      origInvoice.returns.forEach((ret) => {
        ret.lines.forEach((rl) => {
          returnedQtyMap[rl.originalInvoiceLineId] =
            (returnedQtyMap[rl.originalInvoiceLineId] || 0) + parseFloat(rl.quantity);
        });
      });

      // Track duplicate line references in the same return submission
      const submittedLineSet = new Set();

      let totalQty = 0;
      let totalAmt = 0;
      const validLines = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.originalInvoiceLineId) {
          throw new Error(`Line ${i + 1}: originalInvoiceLineId is required.`);
        }

        if (submittedLineSet.has(line.originalInvoiceLineId)) {
          throw new Error(`Line ${i + 1}: Duplicate return line for original invoice line "${line.originalInvoiceLineId}".`);
        }
        submittedLineSet.add(line.originalInvoiceLineId);

        const origLine = origInvoice.lines.find(
          (l) => l.id === line.originalInvoiceLineId || l.itemId === line.originalInvoiceLineId
        );
        if (!origLine) {
          throw new Error(`Line ${i + 1}: Invoice line "${line.originalInvoiceLineId}" does not belong to original invoice.`);
        }

        const qty = parseFloat(line.quantity) || 0;
        if (qty <= 0) throw new Error(`Line ${i + 1}: Return quantity must be greater than 0.`);

        const alreadyReturned = returnedQtyMap[origLine.id] || 0;
        const origQty = parseFloat(origLine.quantity);

        if (alreadyReturned + qty > origQty + 0.0001) {
          throw new Error(
            `Line ${i + 1}: Cannot return ${qty} units of "${origLine.itemNameSnapshot}". Maximum available to return is ${(origQty - alreadyReturned).toFixed(4)}.`
          );
        }

        // Server-derived rate from original invoice line
        const lockedRate = parseFloat(origLine.rate);
        const lineAmount = qty * lockedRate;

        validLines.push({
          originalInvoiceLineId: origLine.id,
          itemId: origLine.itemId,
          itemCodeSnapshot: origLine.itemCodeSnapshot,
          itemNameSnapshot: origLine.itemNameSnapshot,
          unitSnapshot: origLine.unitSnapshot,
          quantity: qty,
          rate: lockedRate,
          amount: lineAmount,
          lineOrder: i + 1,
        });

        totalQty += qty;
        totalAmt += lineAmount;
      }

      // 1. Post Accounting Voucher (DR Sales Return Account, CR Customer)
      const voucherResult = await PostingEngine.postVoucher(
        {
          voucherType: 'SRT',
          voucherDate: returnDate,
          description: description || `Sales Return against ${origInvoice.voucherUid}`,
          lines: [
            { accountId: returnAcc.id, debit: totalAmt, credit: 0 },
            { accountId: customerAcc.id, debit: 0, credit: totalAmt },
          ],
        },
        tx
      );

      // 2. Create Sales Return Header & Lines
      const salesReturn = await tx.salesReturn.create({
        data: {
          voucherId: voucherResult.voucher.id,
          voucherUid: voucherResult.voucher.voucherNumber,
          returnDate: new Date(returnDate),
          originalInvoiceId: origInvoice.id,
          salesReturnAccountId: returnAcc.id,
          customerAccountId: customerAcc.id,
          description: description ? description.trim() : null,
          totalQuantity: totalQty,
          totalAmount: totalAmt,
          lines: {
            create: validLines,
          },
        },
        include: { lines: true },
      });

      // 3. Record Stock Movements (quantityIn > 0 for Sales Return)
      for (const line of validLines) {
        await InventoryService.recordMovement(
          {
            itemId: line.itemId,
            movementDate: returnDate,
            voucherType: 'SRT',
            voucherId: voucherResult.voucher.id,
            quantityIn: line.quantity,
            quantityOut: 0,
            rate: line.rate,
            description: description || `Returned via ${voucherResult.voucher.voucherNumber}`,
          },
          tx
        );
      }

      return {
        salesReturn,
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
