import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import { reportsApi } from '../../api/reports.js';
import { filterAndSortSalesReport } from '../../utils/salesReportHelper.js';

export default function SalesReportPage({ onNavigate }) {
  const todayIso = new Date().toISOString().split('T')[0];
  const yearStartIso = `${new Date().getFullYear()}-01-01`;

  // UI Filter State
  const [fromDate, setFromDate] = useState(yearStartIso);
  const [toDate, setToDate] = useState(todayIso);
  const [dateMode, setDateMode] = useState('Date'); // 'Date' | 'DueDate'
  const [selectedCustomerId, setSelectedCustomerId] = useState('ALL');
  const [selectedItemId, setSelectedItemId] = useState('ALL');

  // Applied Filters State (Updated on Display/Refresh)
  const [appliedFilters, setAppliedFilters] = useState({
    fromDate: yearStartIso,
    toDate: todayIso,
    dateMode: 'Date',
    customerAccountId: 'ALL',
    itemId: 'ALL',
  });

  // Data Stores
  const [salesInvoices, setSalesInvoices] = useState([]);
  const [customerAccounts, setCustomerAccounts] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [selectedRowId, setSelectedRowId] = useState(null);

  const loadData = async () => {
    try {
      const [invs, accs, items] = await Promise.all([
        reportsApi.getSalesInvoices(),
        reportsApi.getAccounts(),
        reportsApi.getStockItems(),
      ]);
      setSalesInvoices(invs || []);

      const allCOA = (accs || []).filter((a) => a.level === 'TRANSACTIONAL');
      const custs = allCOA.filter(
        (a) => a.accountType === 'ASSET' || (a.code && a.code.startsWith('113'))
      );
      setCustomerAccounts(custs.length > 0 ? custs : allCOA);
      setStockItems(items || []);
    } catch (err) {
      console.error('Error loading Sales Report data from PostgreSQL:', err);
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
      dateMode,
      customerAccountId: selectedCustomerId,
      itemId: selectedItemId,
    });
    loadData();
  };

  // Refresh handler: reloads persistent data and re-applies current filters
  const handleRefresh = () => {
    loadData();
    setAppliedFilters({
      fromDate,
      toDate,
      dateMode,
      customerAccountId: selectedCustomerId,
      itemId: selectedItemId,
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
  const { rows, totalQuantity, totalAmount } = filterAndSortSalesReport(
    salesInvoices,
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
      <Panel title="Sales Report - Itemwise">
        {/* Header Filter Panel */}
        <div
          className="erp-filter-bar form"
          style={{
            display: 'grid',
            gridTemplateColumns: '260px 1fr auto',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          {/* Left Column: Date Range & Mode */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label className="erp-filter-label" style={{ width: '80px' }}>
                From Date:
              </label>
              <input
                type="date"
                className="erp-filter-input"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                style={{ flex: 1 }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label className="erp-filter-label" style={{ width: '80px' }}>
                To Date:
              </label>
              <input
                type="date"
                className="erp-filter-input"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                style={{ flex: 1 }}
              />
            </div>

            <div style={{ display: 'flex', gap: '16px', paddingLeft: '88px', marginTop: '2px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', cursor: 'pointer', fontWeight: dateMode === 'Date' ? '600' : 'normal', color: 'var(--text-heading)' }}>
                <input
                  type="radio"
                  name="salesDateMode"
                  value="Date"
                  checked={dateMode === 'Date'}
                  onChange={() => setDateMode('Date')}
                  style={{ accentColor: 'var(--primary)' }}
                />
                Date
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', cursor: 'pointer', fontWeight: dateMode === 'DueDate' ? '600' : 'normal', color: 'var(--text-heading)' }}>
                <input
                  type="radio"
                  name="salesDateMode"
                  value="DueDate"
                  checked={dateMode === 'DueDate'}
                  onChange={() => setDateMode('DueDate')}
                  style={{ accentColor: 'var(--primary)' }}
                />
                Due Date
              </label>
            </div>
          </div>

          {/* Center Column: Report Title & Customer / Item Dropdowns */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label className="erp-filter-label" style={{ width: '85px' }}>
                Customer:
              </label>
              <select
                className="erp-filter-select"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                style={{ flex: 1 }}
              >
                <option value="ALL">(All Customers)</option>
                {customerAccounts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.id})
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label className="erp-filter-label" style={{ width: '85px' }}>
                Item:
              </label>
              <select
                className="erp-filter-select"
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                style={{ flex: 1 }}
              >
                <option value="ALL">(All Items)</option>
                {stockItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.itemCode} — {it.itemName} {it.isActive === false ? '(Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right Column: Action Buttons */}
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <button
              className="erp-btn-primary"
              onClick={handleDisplay}
              title="Apply filters and display"
            >
              Display
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handleRefresh}
              title="Refresh report data"
            >
              Refresh
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handlePrint}
              title="Print Sales Report"
            >
              Print
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handleExit}
              title="Exit to Dashboard"
            >
              Exit
            </button>
          </div>
        </div>

        {/* Filter Status Subheader */}
        <div className="erp-tip-banner">
          <div>
            Showing sales from <b>{appliedFilters.fromDate}</b> to <b>{appliedFilters.toDate}</b> (Filtered by {appliedFilters.dateMode})
          </div>
          <div>
            <b>{rows.length}</b> line item(s) found
          </div>
        </div>

        {/* Sales Report Itemwise Table */}
        <div className="tablewrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '9%' }}>Date</th>
                <th style={{ width: '9%' }}>Due Date</th>
                <th style={{ width: '8%', textAlign: 'center' }}>V.No</th>
                <th style={{ width: '8%', textAlign: 'center' }}>V.Type</th>
                <th style={{ width: '18%' }}>Customer A/C</th>
                <th style={{ width: '8%' }}>ID</th>
                <th style={{ width: '18%' }}>Item Name</th>
                <th style={{ width: '6%', textAlign: 'center' }}>Unit</th>
                <th style={{ width: '6%', textAlign: 'right' }}>Qty</th>
                <th style={{ width: '10%', textAlign: 'right' }}>Rate</th>
                <th style={{ width: '12%', textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan="11" style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}>
                    No sales invoice lines found for the selected period and filter criteria.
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
                        background: isSelected ? 'var(--primary-light)' : undefined,
                        transition: 'background-color 0.15s ease',
                      }}
                      className="sales-report-row"
                    >
                      <td>{formatDateDisplay(row.date)}</td>
                      <td>{formatDateDisplay(row.dueDate)}</td>
                      <td style={{ textAlign: 'center', fontWeight: '600' }}>
                        <span className="erp-voucher-link">
                          {row.voucherUid || row.voucherNo.replace('SI-', '')}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="erp-type-badge">
                          {row.voucherType}
                        </span>
                      </td>
                      <td style={{ fontWeight: '500', color: 'var(--text-heading)' }}>{row.customerAccountName}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{row.itemCode}</td>
                      <td style={{ color: 'var(--text-heading)' }}>{row.itemName}</td>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{row.unit}</td>
                      <td className="num-cell" style={{ fontWeight: '700', color: 'var(--text-heading)' }}>
                        {formatQuantity(row.quantity)}
                      </td>
                      <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                        {formatCurrency(row.rate)}
                      </td>
                      <td className="num-cell" style={{ fontWeight: '700', color: 'var(--success)' }}>
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Summary */}
        <div className="erp-summary-footer" style={{ justifyContent: 'flex-end', gap: '20px' }}>
          {/* Total Quantity */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="erp-filter-label" style={{ color: 'var(--text-muted)' }}>Total Qty:</span>
            <span className="erp-summary-pill" style={{ minWidth: '70px', textAlign: 'right' }}>
              {formatQuantity(totalQuantity)}
            </span>
          </div>

          {/* Total Amount */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="erp-filter-label" style={{ color: 'var(--text-muted)' }}>Total Amount:</span>
            <span className="erp-summary-pill" style={{ color: 'var(--success)', minWidth: '110px', textAlign: 'right' }}>
              Rs. {formatCurrency(totalAmount)}
            </span>
          </div>
        </div>
      </Panel>
    </section>
  );
}
