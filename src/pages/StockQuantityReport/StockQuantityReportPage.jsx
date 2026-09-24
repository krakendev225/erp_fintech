import { useState, useEffect } from 'react';
import { BarChart2, RotateCcw, Printer, LogOut } from 'lucide-react';
import Panel from '../../components/ui/Panel';
import { reportsApi } from '../../api/reports.js';
import { calculateStockQuantityReport } from '../../utils/stockQuantityReportHelper.js';

export default function StockQuantityReportPage({ onNavigate }) {
  const todayIso = new Date().toISOString().split('T')[0];
  const yearStartIso = `${new Date().getFullYear()}-01-01`;

  // UI Filter State
  const [fromDate, setFromDate] = useState(yearStartIso);
  const [toDate, setToDate] = useState(todayIso);
  const [selectedGroup, setSelectedGroup] = useState('ALL');
  const [selectedType, setSelectedType] = useState('ALL');

  // Applied Filters State (Updated on Display / Refresh)
  const [appliedFilters, setAppliedFilters] = useState({
    fromDate: yearStartIso,
    toDate: todayIso,
  });

  // Data Stores
  const [stockItems, setStockItems] = useState([]);
  const [stockMovements, setStockMovements] = useState([]);
  const [selectedRowId, setSelectedRowId] = useState(null);

  const loadData = async () => {
    try {
      const [items, movs] = await Promise.all([
        reportsApi.getStockItems(),
        reportsApi.getStockMovements(),
      ]);
      setStockItems(items || []);
      setStockMovements(movs || []);
    } catch (err) {
      console.error('Error loading Stock Quantity Report from PostgreSQL:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Display handler: applies current UI filters
  const handleDisplay = () => {
    if (fromDate > toDate) {
      alert('Validation Error: From Date cannot be after To Date.');
      return;
    }
    setAppliedFilters({
      fromDate,
      toDate,
    });
    loadData();
  };

  // Refresh handler: reloads persistent data and re-applies current filters
  const handleRefresh = () => {
    loadData();
    setAppliedFilters({
      fromDate,
      toDate,
    });
  };

  // Print handlers
  const handlePrintRep = () => {
    window.print();
  };

  const handlePrintList = () => {
    window.print();
  };

  // Exit handler
  const handleExit = () => {
    if (onNavigate) {
      onNavigate('main');
    }
  };

  // Compute stock quantity report
  const { rows, noOfItems, totalInQty, totalOutQty, totalBalQty } =
    calculateStockQuantityReport(
      stockItems,
      stockMovements,
      appliedFilters.fromDate,
      appliedFilters.toDate
    );

  const formatQuantity = (qty) => {
    if (qty === undefined || qty === null || isNaN(qty)) return '0.00';
    return Number(qty).toFixed(2);
  };

  return (
    <section className="page active">
      <Panel title="STOCK QUANTITY REPORT">
        {/* Header Filter Bar */}
        <div className="erp-filter-bar">
          <div className="erp-filter-field">
            <span className="erp-filter-label">From Date:</span>
            <input
              type="date"
              className="erp-filter-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>

          <div className="erp-filter-field">
            <span className="erp-filter-label">To Date:</span>
            <input
              type="date"
              className="erp-filter-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          <div className="erp-filter-field">
            <span className="erp-filter-label">Group:</span>
            <select
              className="erp-filter-select"
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
            >
              <option value="ALL">(All Groups)</option>
            </select>
          </div>

          <div className="erp-filter-field">
            <span className="erp-filter-label">Type:</span>
            <select
              className="erp-filter-select"
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
            >
              <option value="ALL">(All Types)</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginLeft: 'auto', flexWrap: 'wrap' }}>
            <button
              className="erp-btn-primary"
              onClick={handleDisplay}
              title="Apply filters and display"
            >
              <BarChart2 size={14} /> Display
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handleRefresh}
              title="Refresh report data"
            >
              <RotateCcw size={14} /> Refresh
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handlePrintRep}
              title="Print Stock Quantity Report"
            >
              <Printer size={14} /> Print Rep
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handlePrintList}
              title="Print Stock List"
            >
              <Printer size={14} /> Print List
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handleExit}
              title="Exit to Dashboard"
            >
              <LogOut size={14} /> Exit
            </button>
          </div>
        </div>

        {/* Filter Status Tip Banner */}
        <div className="erp-tip-banner">
          <div>
            Monitoring stock position and movements from <strong>{appliedFilters.fromDate}</strong> to <strong>{appliedFilters.toDate}</strong>
          </div>
          <div>
            <strong>{rows.length}</strong> stock item(s) reportable
          </div>
        </div>

        {/* Stock Quantity Main Table */}
        <div className="tablewrap" style={{ background: '#fff' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '12%' }}>LOCATION</th>
                <th style={{ width: '12%' }}>SUB GROUP</th>
                <th style={{ width: '10%', textAlign: 'center' }}>ID</th>
                <th style={{ width: '30%' }}>ITEM NAME</th>
                <th style={{ width: '8%', textAlign: 'center' }}>UNIT</th>
                <th style={{ width: '9%', textAlign: 'right' }}>IN.QTY</th>
                <th style={{ width: '9%', textAlign: 'right' }}>OUT.QTY</th>
                <th style={{ width: '10%', textAlign: 'right' }}>BAL.QTY</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '32px', color: '#88807B' }}>
                    No stock master items found.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const isSelected = selectedRowId === row.id;

                  return (
                    <tr
                      key={row.id || idx}
                      onClick={() => setSelectedRowId(row.id)}
                      style={{
                        cursor: 'pointer',
                        background: isSelected ? '#FAF2EC' : undefined,
                      }}
                    >
                      <td style={{ color: '#88807B', fontSize: '11px' }}>{row.location}</td>
                      <td style={{ color: '#88807B', fontSize: '11px' }}>{row.subGroup}</td>
                      <td style={{ textAlign: 'center', fontWeight: '600' }}>
                        <span className="erp-type-badge">{row.id}</span>
                      </td>
                      <td style={{ fontWeight: '500' }}>
                        {row.itemName} {row.isActive === false ? <span style={{ color: '#88807B', fontSize: '10px' }}>(Inactive)</span> : ''}
                      </td>
                      <td style={{ textAlign: 'center' }}>{row.unit}</td>
                      <td style={{ textAlign: 'right', fontWeight: row.inQty > 0 ? '600' : 'normal', fontVariantNumeric: 'tabular-nums', color: row.inQty > 0 ? '#10B981' : '#88807B' }}>
                        {formatQuantity(row.inQty)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: row.outQty > 0 ? '600' : 'normal', fontVariantNumeric: 'tabular-nums', color: row.outQty > 0 ? '#EF4444' : '#88807B' }}>
                        {formatQuantity(row.outQty)}
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: '700',
                          fontVariantNumeric: 'tabular-nums',
                          color: row.balQty < 0 ? '#EF4444' : row.balQty > 0 ? '#1A1716' : '#88807B',
                        }}
                      >
                        {formatQuantity(row.balQty)}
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
            <span className="label">No Of Items:</span>
            <span className="value" style={{ color: '#1A1716' }}>
              {formatQuantity(noOfItems)}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <div className="erp-summary-pill">
              <span className="label">Total IN:</span>
              <span className="value" style={{ color: '#10B981' }}>
                {formatQuantity(totalInQty)}
              </span>
            </div>

            <div className="erp-summary-pill">
              <span className="label">Total OUT:</span>
              <span className="value" style={{ color: '#EF4444' }}>
                {formatQuantity(totalOutQty)}
              </span>
            </div>

            <div className="erp-summary-pill">
              <span className="label">Total BAL:</span>
              <span className="value" style={{ color: totalBalQty < 0 ? '#EF4444' : '#C27A4E' }}>
                {formatQuantity(totalBalQty)}
              </span>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
