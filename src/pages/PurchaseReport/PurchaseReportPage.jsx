import { useState, useEffect } from 'react';
import { BarChart2, RotateCcw, Printer, LogOut } from 'lucide-react';
import Panel from '../../components/ui/Panel';
import { reportsApi } from '../../api/reports.js';
import { filterAndSortPurchaseReport } from '../../utils/purchaseReportHelper.js';

export default function PurchaseReportPage({ onNavigate }) {
  const todayIso = new Date().toISOString().split('T')[0];
  const yearStartIso = `${new Date().getFullYear()}-01-01`;

  // UI Filter State
  const [fromDate, setFromDate] = useState(yearStartIso);
  const [toDate, setToDate] = useState(todayIso);
  const [selectedSupplierId, setSelectedSupplierId] = useState('ALL');

  // Applied Filters State (Updated on Display / Refresh)
  const [appliedFilters, setAppliedFilters] = useState({
    fromDate: yearStartIso,
    toDate: todayIso,
    supplierAccountId: 'ALL',
  });

  // Data Stores
  const [purchaseInvoices, setPurchaseInvoices] = useState([]);
  const [supplierAccounts, setSupplierAccounts] = useState([]);
  const [selectedRowId, setSelectedRowId] = useState(null);

  const loadData = async () => {
    try {
      const [invs, accs] = await Promise.all([
        reportsApi.getPurchaseInvoices(),
        reportsApi.getAccounts(),
      ]);
      setPurchaseInvoices(invs || []);

      const allCOA = (accs || []).filter((a) => a.level === 'TRANSACTIONAL');
      const supps = allCOA.filter(
        (a) => a.accountType === 'LIABILITY' || (a.code && a.code.startsWith('211'))
      );
      setSupplierAccounts(supps.length > 0 ? supps : allCOA);
    } catch (err) {
      console.error('Error loading Purchase Report data from PostgreSQL:', err);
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
      supplierAccountId: selectedSupplierId,
    });
    loadData();
  };

  // Refresh handler: reloads persistent data and re-applies current filters
  const handleRefresh = () => {
    loadData();
    setAppliedFilters({
      fromDate,
      toDate,
      supplierAccountId: selectedSupplierId,
    });
  };

  // Print handler
  const handlePrint = () => {
    window.print();
  };

  // Exit handler
  const handleExit = () => {
    if (onNavigate) {
      onNavigate('main');
    }
  };

  // Compute filtered report rows
  const { rows, totalQuantity, totalAmount } = filterAndSortPurchaseReport(
    purchaseInvoices,
    appliedFilters
  );

  const formatCurrency = (amount) => {
    if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
    return Number(amount).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const formatQuantity = (qty) => {
    if (qty === undefined || qty === null || isNaN(qty)) return '0.00';
    return Number(qty).toFixed(2);
  };

  const formatDateDisplay = (dateStr) => {
    if (!dateStr) return '—';
    return dateStr;
  };

  return (
    <section className="page active">
      <Panel title="PURCHASE REPORT - ITEMWISE">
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

          <div className="erp-filter-field" style={{ flex: 1, minWidth: '220px' }}>
            <span className="erp-filter-label">Supplier Account:</span>
            <select
              className="erp-filter-select"
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
            >
              <option value="ALL">(All Suppliers)</option>
              {supplierAccounts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.id})
                </option>
              ))}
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
              onClick={handlePrint}
              title="Print Purchase Report"
            >
              <Printer size={14} /> Print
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

        {/* Status Tip Banner */}
        <div className="erp-tip-banner">
          <div>
            Showing purchases from <strong>{appliedFilters.fromDate}</strong> to <strong>{appliedFilters.toDate}</strong> (Filtered by V.Date)
          </div>
          <div>
            <strong>{rows.length}</strong> line item(s) found
          </div>
        </div>

        {/* Purchase Report Itemwise Table */}
        <div className="tablewrap" style={{ background: '#fff' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '9%' }}>V.Date</th>
                <th style={{ width: '9%' }}>DateDue</th>
                <th style={{ width: '8%', textAlign: 'center' }}>VNo</th>
                <th style={{ width: '8%', textAlign: 'center' }}>VType</th>
                <th style={{ width: '18%' }}>Account</th>
                <th style={{ width: '8%' }}>StID</th>
                <th style={{ width: '18%' }}>Item</th>
                <th style={{ width: '6%', textAlign: 'center' }}>Unit</th>
                <th style={{ width: '6%', textAlign: 'right' }}>Qty</th>
                <th style={{ width: '10%', textAlign: 'right' }}>Rate</th>
                <th style={{ width: '10%', textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan="11" style={{ textAlign: 'center', padding: '32px', color: '#88807B' }}>
                    No purchase invoice lines found for the selected period and supplier criteria.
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
                      <td>{formatDateDisplay(row.date)}</td>
                      <td>{formatDateDisplay(row.dueDate)}</td>
                      <td style={{ textAlign: 'center', fontWeight: '600' }}>
                        {row.voucherUid || row.voucherNo.replace('PI-', '')}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="erp-type-badge">
                          {row.voucherType}
                        </span>
                      </td>
                      <td style={{ fontWeight: '500' }}>{row.supplierAccountName}</td>
                      <td style={{ color: '#88807B', fontSize: '11px' }}>{row.itemCode}</td>
                      <td>{row.itemName}</td>
                      <td style={{ textAlign: 'center' }}>{row.unit}</td>
                      <td style={{ textAlign: 'right', fontWeight: '600', fontVariantNumeric: 'tabular-nums' }}>
                        {formatQuantity(row.quantity)}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {formatCurrency(row.rate)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: '700', fontVariantNumeric: 'tabular-nums', color: '#1A1716' }}>
                        Rs. {formatCurrency(row.amount)}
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
            <span className="label">Total Qty:</span>
            <span className="value" style={{ color: '#1A1716' }}>
              {formatQuantity(totalQuantity)}
            </span>
          </div>

          <div className="erp-summary-pill">
            <span className="label">Total Amount:</span>
            <span className="value" style={{ color: '#C27A4E' }}>
              Rs. {formatCurrency(totalAmount)}
            </span>
          </div>
        </div>
      </Panel>
    </section>
  );
}
