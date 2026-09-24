import { useState, useEffect } from 'react';
import { RotateCcw, Printer, LogOut } from 'lucide-react';
import Panel from '../../components/ui/Panel';
import {
  syncStockFromPostgres,
  syncStockMovementsFromPostgres,
  getAllStockItems,
  getCurrentStockQuantity,
} from '../../storage/stockStorage.js';
import { reportsApi } from '../../api/reports.js';

export default function InventoryReportsPage({ onNavigate }) {
  const [stockItems, setStockItems] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pgItemsResponse, pgMovementsResponse] = await Promise.all([
        reportsApi.getStockItems(),
        reportsApi.getStockMovements(),
      ]);
      const itemsData = Array.isArray(pgItemsResponse) ? pgItemsResponse : (pgItemsResponse?.data || []);
      const movementsData = Array.isArray(pgMovementsResponse) ? pgMovementsResponse : (pgMovementsResponse?.data || []);

      syncStockFromPostgres(itemsData);
      syncStockMovementsFromPostgres(movementsData);

      const items = getAllStockItems();
      setStockItems(items);
    } catch (err) {
      console.error('Failed to load inventory data from PostgreSQL:', err);
      setError(err.message || 'Failed to connect to stock API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredItems = stockItems.filter((item) => {
    const q = searchQuery.toLowerCase();
    return (
      item.itemCode.toLowerCase().includes(q) ||
      item.itemName.toLowerCase().includes(q)
    );
  });

  const totalStockValue = filteredItems.reduce((acc, item) => {
    const qty = getCurrentStockQuantity(item.id);
    const rate = Number(item.purchaseRate) || Number(item.openingRate) || 0;
    return acc + (qty * rate);
  }, 0);

  const totalQuantity = filteredItems.reduce((acc, item) => {
    return acc + getCurrentStockQuantity(item.id);
  }, 0);

  return (
    <section className="page active">
      <Panel title="Inventory Reports / Stock Master">
        {/* Header Filter Bar */}
        <div className="erp-filter-bar">
          <div className="erp-filter-field" style={{ flex: 1, minWidth: '240px' }}>
            <span className="erp-filter-label">Search:</span>
            <input
              type="text"
              className="erp-filter-input"
              placeholder="Search by SKU / Item Code / Item Name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', marginLeft: 'auto' }}>
            <button
              className="erp-btn-secondary"
              onClick={loadData}
              title="Refresh inventory"
            >
              <RotateCcw size={14} /> Refresh
            </button>
            <button
              className="erp-btn-secondary"
              onClick={() => window.print()}
              title="Print Inventory"
            >
              <Printer size={14} /> Print
            </button>
            {onNavigate && (
              <button
                className="erp-btn-secondary"
                onClick={() => onNavigate('main')}
                title="Exit to Dashboard"
              >
                <LogOut size={14} /> Exit
              </button>
            )}
          </div>
        </div>

        {/* Tip banner */}
        <div className="erp-tip-banner">
          <div>
            Showing <strong>{filteredItems.length}</strong> active inventory SKU(s)
          </div>
          <div>
            Real-time stock ledger calculation
          </div>
        </div>

        {/* Inventory Table */}
        <div className="tablewrap" style={{ background: '#fff' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '12%' }}>Item Code</th>
                <th style={{ width: '38%' }}>Item Description</th>
                <th style={{ width: '10%', textAlign: 'center' }}>Unit</th>
                <th style={{ width: '12%', textAlign: 'right' }}>Current Stock</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Purchase Rate</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Stock Value</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: '#88807B' }}>
                    No inventory records found.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const qty = getCurrentStockQuantity(item.id);
                  const rate = Number(item.purchaseRate) || Number(item.openingRate) || 0;
                  const stockValue = qty * rate;

                  return (
                    <tr key={item.id}>
                      <td style={{ fontWeight: '600' }}>
                        <span className="erp-type-badge">{item.itemCode}</span>
                      </td>
                      <td style={{ fontWeight: '500' }}>
                        {item.itemName} {item.isActive === false && <span style={{ color: '#88807B', fontSize: '10px' }}>(Inactive)</span>}
                      </td>
                      <td style={{ textAlign: 'center' }}>{item.unit || 'Pcs'}</td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: '700',
                          fontVariantNumeric: 'tabular-nums',
                          color: qty <= 5 ? '#EF4444' : '#1A1716',
                        }}
                      >
                        {qty.toFixed(2)}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        Rs. {rate.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: '700', fontVariantNumeric: 'tabular-nums', color: '#C27A4E' }}>
                        Rs. {stockValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Summary */}
        <div className="erp-summary-footer">
          <div className="erp-summary-pill">
            <span className="label">Total SKUs:</span>
            <span className="value" style={{ color: '#1A1716' }}>
              {filteredItems.length}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            <div className="erp-summary-pill">
              <span className="label">Total Stock Qty:</span>
              <span className="value" style={{ color: '#1A1716' }}>
                {totalQuantity.toFixed(2)}
              </span>
            </div>

            <div className="erp-summary-pill">
              <span className="label">Total Inventory Valuation:</span>
              <span className="value" style={{ color: '#C27A4E' }}>
                Rs. {totalStockValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
