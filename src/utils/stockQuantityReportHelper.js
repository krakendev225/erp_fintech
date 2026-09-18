/**
 * Helper utilities for Stock Quantity Report.
 * Strictly derives inventory movement and position dynamically from:
 * - pehnawa_stock_data (Stock Master)
 * - pehnawa_stock_movements (Stock Movements)
 */

/**
 * Calculates stock quantity report rows.
 *
 * @param {Array} stockItems - Array of stock master items
 * @param {Array} stockMovements - Array of stock movement records
 * @param {string} fromDate - ISO date string YYYY-MM-DD
 * @param {string} toDate - ISO date string YYYY-MM-DD
 * @returns {Object} { rows, noOfItems, totalInQty, totalOutQty, totalBalQty }
 */
export function calculateStockQuantityReport(
  stockItems = [],
  stockMovements = [],
  fromDate = '',
  toDate = ''
) {
  const rows = [];

  // Sort items deterministically by itemCode ASC
  const sortedItems = stockItems.slice().sort((a, b) => (a.itemCode || '').localeCompare(b.itemCode || ''));

  sortedItems.forEach((item) => {
    const masterOpening = Number(item.openingQuantity) || 0;

    let priorIn = 0;
    let priorOut = 0;
    let periodIn = 0;
    let periodOut = 0;

    stockMovements.forEach((m) => {
      if (m.itemId === item.id || m.itemCode === item.itemCode) {
        const qtyIn = Number(m.quantityIn) || 0;
        const qtyOut = Number(m.quantityOut) || 0;
        const mDate = m.date || '';

        if (fromDate && mDate < fromDate) {
          priorIn += qtyIn;
          priorOut += qtyOut;
        } else if ((!fromDate || mDate >= fromDate) && (!toDate || mDate <= toDate)) {
          periodIn += qtyIn;
          periodOut += qtyOut;
        }
      }
    });

    const openingAtFromDate = masterOpening + priorIn - priorOut;
    const balQtyAtToDate = openingAtFromDate + periodIn - periodOut;

    rows.push({
      location: '—',
      subGroup: '—',
      id: item.itemCode,
      itemId: item.id,
      itemName: item.itemName,
      unit: item.unit || 'Pcs',
      inQty: periodIn,
      outQty: periodOut,
      balQty: balQtyAtToDate,
      openingAtFromDate,
      masterOpening,
      isActive: item.isActive !== false,
    });
  });

  const totalInQty = rows.reduce((sum, r) => sum + (r.inQty || 0), 0);
  const totalOutQty = rows.reduce((sum, r) => sum + (r.outQty || 0), 0);
  const totalBalQty = rows.reduce((sum, r) => sum + (r.balQty || 0), 0);
  const noOfItems = rows.length;

  return {
    rows,
    noOfItems,
    totalInQty,
    totalOutQty,
    totalBalQty,
  };
}
