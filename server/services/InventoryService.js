import { prisma } from '../db/prismaClient.js';

export class InventoryService {
  /**
   * Get calculated stock quantity for an item
   */
  static async getCurrentStock(itemId, client = prisma) {
    const item = await client.stockItem.findFirst({
      where: {
        OR: [{ id: itemId }, { itemCode: itemId }],
      },
    });

    if (!item) {
      throw new Error(`Stock item with ID/Code "${itemId}" not found.`);
    }

    const movements = await client.stockMovement.findMany({
      where: { itemId: item.id },
    });

    let currentQty = parseFloat(item.openingQuantity) || 0;
    movements.forEach((m) => {
      const qIn = parseFloat(m.quantityIn) || 0;
      const qOut = parseFloat(m.quantityOut) || 0;
      currentQty += qIn - qOut;
    });

    return {
      itemId: item.id,
      itemCode: item.itemCode,
      itemName: item.itemName,
      openingQuantity: parseFloat(item.openingQuantity),
      currentQuantity: currentQty,
    };
  }

  /**
   * Record stock movement within transaction
   */
  static async recordMovement(movementInput, client = prisma) {
    const { itemId, movementDate, voucherType, voucherId, quantityIn, quantityOut, rate, description } = movementInput;

    const item = await client.stockItem.findUnique({ where: { id: itemId } });
    if (!item) {
      throw new Error(`Stock item with ID "${itemId}" not found.`);
    }

    const qIn = parseFloat(quantityIn) || 0;
    const qOut = parseFloat(quantityOut) || 0;
    const r = parseFloat(rate) || 0;

    if (qIn < 0 || qOut < 0) {
      throw new Error('quantityIn and quantityOut cannot be negative.');
    }

    if ((qIn > 0 && qOut > 0) || (qIn === 0 && qOut === 0)) {
      throw new Error('Stock movement must have either quantityIn > 0 OR quantityOut > 0.');
    }

    const amount = (qIn > 0 ? qIn : qOut) * r;

    return client.stockMovement.create({
      data: {
        itemId: item.id,
        movementDate: new Date(movementDate),
        voucherType,
        voucherId: voucherId || null,
        quantityIn: qIn,
        quantityOut: qOut,
        rate: r,
        amount,
        description: description ? description.trim() : null,
      },
    });
  }

  /**
   * Derive backend-authoritative next sequential item code from max integer in DB
   */
  static async getNextItemCode(client = prisma) {
    const items = await client.stockItem.findMany({ select: { itemCode: true } });
    let maxSeq = 101000;
    items.forEach((item) => {
      const num = parseInt(item.itemCode, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    });
    return String(maxSeq + 1);
  }

  /**
   * Create a new StockItem with explicit field validation
   */
  static async createStockItem(inputData, client = prisma) {
    const { itemName, unit, purchaseRate, saleRate, openingQuantity, openingRate, reorderLevel, barcode, isActive } = inputData;

    if (!itemName || !itemName.trim()) {
      throw new Error('Stock item name is required.');
    }

    const itemCode = inputData.itemCode || (await this.getNextItemCode(client));

    // Check itemCode uniqueness
    const existingCode = await client.stockItem.findUnique({ where: { itemCode: itemCode.trim() } });
    if (existingCode) {
      throw new Error(`Stock item code "${itemCode}" already exists.`);
    }

    return client.stockItem.create({
      data: {
        itemCode: itemCode.trim(),
        itemName: itemName.trim(),
        barcode: barcode ? barcode.trim() : itemCode.trim(),
        unit: unit ? unit.trim() : 'Pcs',
        purchaseRate: parseFloat(purchaseRate) || 0,
        saleRate: parseFloat(saleRate) || 0,
        openingQuantity: parseFloat(openingQuantity) || 0,
        openingRate: parseFloat(openingRate) || 0,
        reorderLevel: parseFloat(reorderLevel) || 5,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      },
    });
  }

  /**
   * Update existing StockItem using an explicit allowlist of mutable fields.
   * If stock movements exist, openingQuantity and openingRate cannot be altered.
   */
  static async updateStockItem(id, inputData, client = prisma) {
    const item = await client.stockItem.findFirst({
      where: {
        OR: [{ id }, { itemCode: id }],
      },
    });

    if (!item) {
      throw new Error(`Stock item with ID "${id}" not found.`);
    }

    if (!inputData.itemName || !inputData.itemName.trim()) {
      throw new Error('Stock item name is required.');
    }

    const movementCount = await client.stockMovement.count({
      where: { itemId: item.id },
    });

    const newOpeningQty = parseFloat(inputData.openingQuantity);
    const newOpeningRt = parseFloat(inputData.openingRate);
    const currentOpeningQty = parseFloat(item.openingQuantity);
    const currentOpeningRt = parseFloat(item.openingRate);

    // If stock movements exist, enforce opening stock immutability
    if (movementCount > 0) {
      if (!isNaN(newOpeningQty) && Math.abs(newOpeningQty - currentOpeningQty) > 0.0001) {
        throw new Error(`Cannot alter openingQuantity for item "${item.itemName}" because it has ${movementCount} historical stock movement(s).`);
      }
      if (!isNaN(newOpeningRt) && Math.abs(newOpeningRt - currentOpeningRt) > 0.0001) {
        throw new Error(`Cannot alter openingRate for item "${item.itemName}" because it has ${movementCount} historical stock movement(s).`);
      }
    }

    // Explicit allowlist of updated fields
    const updatePayload = {
      itemName: inputData.itemName.trim(),
      barcode: inputData.barcode !== undefined ? inputData.barcode.trim() : item.barcode,
      unit: inputData.unit ? inputData.unit.trim() : item.unit,
      purchaseRate: parseFloat(inputData.purchaseRate) || 0,
      saleRate: parseFloat(inputData.saleRate) || 0,
      reorderLevel: inputData.reorderLevel !== undefined ? (parseFloat(inputData.reorderLevel) || 0) : item.reorderLevel,
      isActive: inputData.isActive !== undefined ? Boolean(inputData.isActive) : item.isActive,
    };

    // Allow updating opening fields ONLY when movements == 0
    if (movementCount === 0) {
      if (!isNaN(newOpeningQty)) updatePayload.openingQuantity = newOpeningQty;
      if (!isNaN(newOpeningRt)) updatePayload.openingRate = newOpeningRt;
    }

    return client.stockItem.update({
      where: { id: item.id },
      data: updatePayload,
    });
  }

  /**
   * Delete or soft-deactivate StockItem
   */
  static async deleteStockItem(id, client = prisma) {
    const item = await client.stockItem.findFirst({
      where: {
        OR: [{ id }, { itemCode: id }],
      },
    });

    if (!item) {
      throw new Error(`Stock item with ID "${id}" not found.`);
    }

    const movementCount = await client.stockMovement.count({
      where: { itemId: item.id },
    });

    if (movementCount > 0) {
      // Soft deactivate
      const updated = await client.stockItem.update({
        where: { id: item.id },
        data: { isActive: false },
      });
      return { softDeactivated: true, item: updated };
    }

    // Physical deletion if 0 movements
    await client.stockItem.delete({
      where: { id: item.id },
    });
    return { deleted: true, item };
  }
}
