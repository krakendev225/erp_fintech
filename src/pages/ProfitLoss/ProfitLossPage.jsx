import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import { transformPostgresAccountsToCOATree } from '../../storage/coaStorage.js';
import { reportsApi } from '../../api/reports.js';
import {
  calculateProfitAndLoss,
  formatCurrency,
} from '../../utils/financialReportHelper.js';

export default function ProfitLossPage({ onNavigate }) {
  const todayIso = new Date().toISOString().split('T')[0];
  const yearStartIso = `${new Date().getFullYear()}-01-01`;

  // Filter State
  const [fromDate, setFromDate] = useState(yearStartIso);
  const [toDate, setToDate] = useState(todayIso);

  const [appliedFilters, setAppliedFilters] = useState({
    fromDate: yearStartIso,
    toDate: todayIso,
  });

  // Data Stores
  const [coaData, setCoaData] = useState(null);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [selectedRowId, setSelectedRowId] = useState(null);

  const loadData = async () => {
    try {
      const [pgAccounts, ledger] = await Promise.all([
        reportsApi.getAccounts(),
        reportsApi.getAllLedgerEntries(),
      ]);
      const coaTree = transformPostgresAccountsToCOATree(pgAccounts || []);
      setCoaData(coaTree);
      setLedgerEntries(ledger || []);
    } catch (err) {
      console.error('Error loading Profit & Loss data from PostgreSQL:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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

  const handleRefresh = () => {
    loadData();
    setAppliedFilters({
      fromDate,
      toDate,
    });
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExit = () => {
    if (onNavigate) {
      onNavigate('main');
    }
  };

  const handleRowDoubleClick = (accountId) => {
    if (onNavigate && accountId) {
      onNavigate('ledger', {
        targetAccountId: accountId,
        targetFromDate: appliedFilters.fromDate,
        targetToDate: appliedFilters.toDate,
      });
    }
  };

  // Compute P&L data
  const plData = calculateProfitAndLoss(
    coaData,
    ledgerEntries,
    appliedFilters.fromDate,
    appliedFilters.toDate
  );

  const {
    income,
    purchases,
    operatingExpenses,
    totalExpenses,
    netProfitOrLoss,
    isNetProfit,
  } = plData;

  return (
    <section className="page active">
      <Panel title="Profit & Loss Account">
        {/* Header Filter Panel */}
        <div
          className="erp-filter-bar form no-print"
          style={{
            display: 'grid',
            gridTemplateColumns: '260px 1fr auto',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          {/* Left Column: Date Range */}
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
          </div>

          {/* Center Column: Heading & Info */}
          <div style={{ textAlign: 'center' }}>
            <div
              style={{
                fontWeight: '700',
                fontSize: '14px',
                color: 'var(--text-heading)',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              Profit & Loss Statement
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Period: <b>{appliedFilters.fromDate}</b> to <b>{appliedFilters.toDate}</b>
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
              onClick={handlePrint}
              title="Print Profit & Loss Statement"
            >
              Print
            </button>
            <button
              className="erp-btn-secondary"
              onClick={handleRefresh}
              title="Refresh ledger and COA data"
            >
              Refresh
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

        {/* Statement Container */}
        <div className="tablewrap print-container">
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '50%' }}>Particulars / Account Title</th>
                <th style={{ width: '15%', textAlign: 'center' }}>Account Code</th>
                <th style={{ width: '17%', textAlign: 'right' }}>Amount (Rs.)</th>
                <th style={{ width: '18%', textAlign: 'right' }}>Total (Rs.)</th>
              </tr>
            </thead>
            <tbody>
              {/* ======================================================== */}
              {/* 1. INCOME SECTION */}
              {/* ======================================================== */}
              <tr style={{ background: '#FAF8F5', fontWeight: '700', color: 'var(--text-heading)' }}>
                <td colSpan="4" style={{ padding: '10px 12px', letterSpacing: '0.04em' }}>
                  1. REVENUE / INCOME
                </td>
              </tr>

              {/* Sales Accounts */}
              {income.salesItems.map((item) => {
                const isSelected = selectedRowId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedRowId(item.id)}
                    onDoubleClick={() => handleRowDoubleClick(item.id)}
                    style={{
                      background: isSelected ? 'var(--primary-light)' : undefined,
                      cursor: 'pointer',
                    }}
                    title="Double-click to view General Ledger"
                  >
                    <td style={{ padding: '6px 12px 6px 28px', color: 'var(--text-heading)' }}>{item.name}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="erp-voucher-link">{item.id}</span>
                    </td>
                    <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                      {formatCurrency(item.amount)}
                    </td>
                    <td></td>
                  </tr>
                );
              })}

              {/* Sales Returns (Less) */}
              {income.salesReturnItems.map((item) => {
                const isSelected = selectedRowId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedRowId(item.id)}
                    onDoubleClick={() => handleRowDoubleClick(item.id)}
                    style={{
                      background: isSelected ? 'var(--primary-light)' : undefined,
                      cursor: 'pointer',
                      color: 'var(--danger)',
                    }}
                    title="Double-click to view General Ledger"
                  >
                    <td style={{ padding: '6px 12px 6px 28px' }}>Less: {item.name}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="erp-voucher-link">{item.id}</span>
                    </td>
                    <td className="num-cell" style={{ color: 'var(--danger)' }}>
                      ({formatCurrency(item.amount)})
                    </td>
                    <td></td>
                  </tr>
                );
              })}

              {/* Net Sales Subtotal */}
              <tr style={{ fontWeight: '600', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)' }}>
                <td style={{ padding: '6px 12px 6px 20px', color: 'var(--text-heading)' }}>Net Sales</td>
                <td></td>
                <td></td>
                <td className="num-cell" style={{ color: 'var(--text-heading)', fontWeight: '700' }}>
                  {formatCurrency(income.netSales)}
                </td>
              </tr>

              {/* Other Income (if any) */}
              {income.otherIncomeItems.map((item) => {
                const isSelected = selectedRowId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedRowId(item.id)}
                    onDoubleClick={() => handleRowDoubleClick(item.id)}
                    style={{
                      background: isSelected ? 'var(--primary-light)' : undefined,
                      cursor: 'pointer',
                    }}
                    title="Double-click to view General Ledger"
                  >
                    <td style={{ padding: '6px 12px 6px 28px', color: 'var(--text-heading)' }}>{item.name}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="erp-voucher-link">{item.id}</span>
                    </td>
                    <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                      {formatCurrency(item.amount)}
                    </td>
                    <td></td>
                  </tr>
                );
              })}

              {/* Total Income Row */}
              <tr
                style={{
                  background: 'var(--primary-light)',
                  fontWeight: '700',
                  borderTop: '1px solid var(--border-focus)',
                  borderBottom: '2px solid var(--border-focus)',
                }}
              >
                <td colSpan="3" style={{ padding: '8px 12px', color: 'var(--primary)' }}>
                  TOTAL INCOME
                </td>
                <td className="num-cell" style={{ color: 'var(--primary)', fontSize: '13px', fontWeight: '700' }}>
                  Rs. {formatCurrency(income.totalIncome)}
                </td>
              </tr>

              {/* ======================================================== */}
              {/* 2. PURCHASES / DIRECT EXPENSES SECTION */}
              {/* ======================================================== */}
              <tr style={{ background: '#FAF8F5', fontWeight: '700', color: 'var(--text-heading)' }}>
                <td colSpan="4" style={{ padding: '10px 12px', letterSpacing: '0.04em' }}>
                  2. PURCHASES / DIRECT COSTS
                </td>
              </tr>

              {/* Purchases Accounts */}
              {purchases.purchaseItems.map((item) => {
                const isSelected = selectedRowId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedRowId(item.id)}
                    onDoubleClick={() => handleRowDoubleClick(item.id)}
                    style={{
                      background: isSelected ? 'var(--primary-light)' : undefined,
                      cursor: 'pointer',
                    }}
                    title="Double-click to view General Ledger"
                  >
                    <td style={{ padding: '6px 12px 6px 28px', color: 'var(--text-heading)' }}>{item.name}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="erp-voucher-link">{item.id}</span>
                    </td>
                    <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                      {formatCurrency(item.amount)}
                    </td>
                    <td></td>
                  </tr>
                );
              })}

              {/* Purchase Returns (Less) */}
              {purchases.purchaseReturnItems.map((item) => {
                const isSelected = selectedRowId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedRowId(item.id)}
                    onDoubleClick={() => handleRowDoubleClick(item.id)}
                    style={{
                      background: isSelected ? 'var(--primary-light)' : undefined,
                      cursor: 'pointer',
                      color: 'var(--success)',
                    }}
                    title="Double-click to view General Ledger"
                  >
                    <td style={{ padding: '6px 12px 6px 28px' }}>Less: {item.name}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="erp-voucher-link">{item.id}</span>
                    </td>
                    <td className="num-cell" style={{ color: 'var(--success)' }}>
                      ({formatCurrency(item.amount)})
                    </td>
                    <td></td>
                  </tr>
                );
              })}

              {/* Net Purchases Subtotal */}
              <tr style={{ fontWeight: '600', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)' }}>
                <td style={{ padding: '6px 12px 6px 20px', color: 'var(--text-heading)' }}>Net Purchases</td>
                <td></td>
                <td></td>
                <td className="num-cell" style={{ color: 'var(--text-heading)', fontWeight: '700' }}>
                  {formatCurrency(purchases.netPurchases)}
                </td>
              </tr>

              {/* ======================================================== */}
              {/* 3. OPERATING EXPENSES SECTION */}
              {/* ======================================================== */}
              <tr style={{ background: '#FAF8F5', fontWeight: '700', color: 'var(--text-heading)' }}>
                <td colSpan="4" style={{ padding: '10px 12px', letterSpacing: '0.04em' }}>
                  3. OPERATING EXPENSES
                </td>
              </tr>

              {operatingExpenses.groups.length === 0 ? (
                <tr>
                  <td colSpan="4" style={{ padding: '12px 28px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    No operating expenses recorded for this period.
                  </td>
                </tr>
              ) : (
                operatingExpenses.groups.map((grp) => (
                  <div key={grp.controlAccountId} style={{ display: 'contents' }}>
                    <tr style={{ background: '#FCFBF9', fontWeight: '600', color: 'var(--text-muted)' }}>
                      <td colSpan="4" style={{ padding: '6px 12px 6px 20px', fontSize: '11.5px' }}>
                        {grp.controlAccountName} ({grp.controlAccountId})
                      </td>
                    </tr>
                    {grp.items.map((item) => {
                      const isSelected = selectedRowId === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedRowId(item.id)}
                          onDoubleClick={() => handleRowDoubleClick(item.id)}
                          style={{
                            background: isSelected ? 'var(--primary-light)' : undefined,
                            cursor: 'pointer',
                          }}
                          title="Double-click to view General Ledger"
                        >
                          <td style={{ padding: '6px 12px 6px 36px', color: 'var(--text-heading)' }}>{item.name}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span className="erp-voucher-link">{item.id}</span>
                          </td>
                          <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                            {formatCurrency(item.amount)}
                          </td>
                          <td></td>
                        </tr>
                      );
                    })}
                  </div>
                ))
              )}

              {/* Total Operating Expenses Row */}
              <tr style={{ fontWeight: '600', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)' }}>
                <td style={{ padding: '6px 12px 6px 20px', color: 'var(--text-heading)' }}>
                  Total Operating Expenses
                </td>
                <td></td>
                <td></td>
                <td className="num-cell" style={{ color: 'var(--text-heading)', fontWeight: '700' }}>
                  {formatCurrency(operatingExpenses.totalOperatingExpenses)}
                </td>
              </tr>

              {/* Total Expenses Row */}
              <tr
                style={{
                  background: '#FEF2F2',
                  fontWeight: '700',
                  borderTop: '1px solid #FECACA',
                  borderBottom: '2px solid #F87171',
                }}
              >
                <td colSpan="3" style={{ padding: '8px 12px', color: '#B91C1C' }}>
                  TOTAL EXPENSES (Net Purchases + Operating Expenses)
                </td>
                <td className="num-cell" style={{ color: '#B91C1C', fontSize: '13px', fontWeight: '700' }}>
                  Rs. {formatCurrency(totalExpenses)}
                </td>
              </tr>

              {/* ======================================================== */}
              {/* 4. NET PROFIT / (LOSS) SUMMARY ROW */}
              {/* ======================================================== */}
              <tr
                style={{
                  background: isNetProfit ? '#ECFDF5' : '#FEF2F2',
                  borderTop: '2px solid var(--border-subtle)',
                  borderBottom: '4px double var(--border-subtle)',
                  fontWeight: '700',
                  fontSize: '13.5px',
                }}
              >
                <td
                  colSpan="3"
                  style={{
                    padding: '12px 14px',
                    color: isNetProfit ? 'var(--success)' : 'var(--danger)',
                    letterSpacing: '0.04em',
                  }}
                >
                  {isNetProfit ? '✓ NET PROFIT FOR THE PERIOD' : '⚠️ NET LOSS FOR THE PERIOD'}
                </td>
                <td
                  className="num-cell"
                  style={{
                    padding: '12px 14px',
                    color: isNetProfit ? 'var(--success)' : 'var(--danger)',
                    fontSize: '15px',
                    fontWeight: '700',
                  }}
                >
                  Rs. {formatCurrency(netProfitOrLoss, true)}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Statement Accounting Notice */}
          <div
            style={{
              marginTop: '16px',
              padding: '10px 14px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              fontSize: '11px',
              color: 'var(--text-muted)',
              lineHeight: '1.5',
            }}
          >
            <b>Accounting Note:</b> This statement is derived dynamically from verified General Ledger postings. In accordance with the system configuration, inventory is tracked on a physical quantity basis and financial statements use the Purchases & Returns accounting model.
          </div>
        </div>
      </Panel>
    </section>
  );
}
