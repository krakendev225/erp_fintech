import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import { transformPostgresAccountsToCOATree } from '../../storage/coaStorage.js';
import { reportsApi } from '../../api/reports.js';
import {
  calculateBalanceSheet,
  formatCurrency,
} from '../../utils/financialReportHelper.js';

export default function BalanceSheetPage({ onNavigate }) {
  const todayIso = new Date().toISOString().split('T')[0];

  // Filter State
  const [asAtDate, setAsAtDate] = useState(todayIso);
  const [appliedFilters, setAppliedFilters] = useState({
    asAtDate: todayIso,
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
      console.error('Error loading Balance Sheet data from PostgreSQL:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleDisplay = () => {
    setAppliedFilters({
      asAtDate,
    });
    loadData();
  };

  const handleRefresh = () => {
    loadData();
    setAppliedFilters({
      asAtDate,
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
      const year = appliedFilters.asAtDate
        ? appliedFilters.asAtDate.substring(0, 4)
        : String(new Date().getFullYear());
      const fromDate = `${year}-01-01`;

      onNavigate('ledger', {
        targetAccountId: accountId,
        targetFromDate: fromDate,
        targetToDate: appliedFilters.asAtDate,
      });
    }
  };

  // Compute Balance Sheet data
  const bsData = calculateBalanceSheet(coaData, ledgerEntries, appliedFilters.asAtDate);

  const {
    assets,
    liabilities,
    equity,
    totalLiabilitiesAndEquity,
    difference,
    isBalanced,
    periodStartDate,
  } = bsData;

  return (
    <section className="page active">
      <Panel title="Balance Sheet">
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
          {/* Left Column: As At Date */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label className="erp-filter-label" style={{ width: '90px' }}>
              As At Date:
            </label>
            <input
              type="date"
              className="erp-filter-input"
              value={asAtDate}
              onChange={(e) => setAsAtDate(e.target.value)}
              style={{ flex: 1 }}
            />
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
              Statement of Financial Position
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Position as of <b>{appliedFilters.asAtDate}</b>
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
              title="Print Balance Sheet"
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

        {/* Balance Status Banner */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px 16px',
            background: isBalanced ? 'var(--success-bg)' : 'var(--danger-bg)',
            border: `1px solid ${isBalanced ? 'var(--success-border)' : 'var(--danger-border)'}`,
            borderRadius: 'var(--radius-md)',
            marginBottom: '14px',
            fontSize: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <b style={{ color: isBalanced ? 'var(--success)' : 'var(--danger)' }}>
              {isBalanced
                ? '✓ STATUS: BALANCED (Assets = Liabilities + Equity)'
                : `⚠️ STATUS: OUT OF BALANCE (Difference: Rs. ${formatCurrency(difference, true)})`}
            </b>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Reporting Period Baseline: <b>{periodStartDate}</b>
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
              {/* 1. ASSETS SECTION */}
              {/* ======================================================== */}
              <tr style={{ background: '#FAF8F5', fontWeight: '700', color: 'var(--text-heading)' }}>
                <td colSpan="4" style={{ padding: '10px 12px', letterSpacing: '0.04em' }}>
                  1. ASSETS
                </td>
              </tr>

              {assets.groups.map((grp) => (
                <div key={grp.subTypeId} style={{ display: 'contents' }}>
                  <tr style={{ background: '#FCFBF9', fontWeight: '600', color: 'var(--text-muted)' }}>
                    <td colSpan="4" style={{ padding: '6px 12px 6px 24px', fontSize: '11.5px' }}>
                      {grp.subTypeName} ({grp.subTypeId})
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
                        <td style={{ padding: '6px 12px 6px 36px', color: 'var(--text-heading)' }}>
                          {item.name}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="erp-voucher-link">{item.id}</span>
                        </td>
                        <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                          {formatCurrency(item.balance, true)}
                        </td>
                        <td></td>
                      </tr>
                    );
                  })}
                  <tr style={{ fontWeight: '600', background: 'var(--bg-surface)', borderTop: '1px dotted var(--border-subtle)' }}>
                    <td style={{ padding: '5px 12px 5px 28px', color: 'var(--text-muted)', fontSize: '11px' }}>
                      Subtotal: {grp.subTypeName}
                    </td>
                    <td></td>
                    <td></td>
                    <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                      {formatCurrency(grp.groupTotal, true)}
                    </td>
                  </tr>
                </div>
              ))}

              {/* Total Assets Row */}
              <tr
                style={{
                  background: 'var(--primary-light)',
                  fontWeight: '700',
                  borderTop: '2px solid var(--border-focus)',
                  borderBottom: '2px solid var(--border-focus)',
                }}
              >
                <td colSpan="3" style={{ padding: '10px 12px', color: 'var(--primary)', fontSize: '13px' }}>
                  TOTAL ASSETS
                </td>
                <td className="num-cell" style={{ color: 'var(--primary)', fontSize: '14px', fontWeight: '700' }}>
                  Rs. {formatCurrency(assets.totalAssets, true)}
                </td>
              </tr>

              {/* ======================================================== */}
              {/* 2. LIABILITIES SECTION */}
              {/* ======================================================== */}
              <tr style={{ background: '#FAF8F5', fontWeight: '700', color: 'var(--text-heading)' }}>
                <td colSpan="4" style={{ padding: '10px 12px', letterSpacing: '0.04em' }}>
                  2. LIABILITIES
                </td>
              </tr>

              {liabilities.groups.map((grp) => (
                <div key={grp.subTypeId} style={{ display: 'contents' }}>
                  <tr style={{ background: '#FCFBF9', fontWeight: '600', color: 'var(--text-muted)' }}>
                    <td colSpan="4" style={{ padding: '6px 12px 6px 24px', fontSize: '11.5px' }}>
                      {grp.subTypeName} ({grp.subTypeId})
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
                        <td style={{ padding: '6px 12px 6px 36px', color: 'var(--text-heading)' }}>
                          {item.name}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="erp-voucher-link">{item.id}</span>
                        </td>
                        <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                          {formatCurrency(item.balance, true)}
                        </td>
                        <td></td>
                      </tr>
                    );
                  })}
                  <tr style={{ fontWeight: '600', background: 'var(--bg-surface)', borderTop: '1px dotted var(--border-subtle)' }}>
                    <td style={{ padding: '5px 12px 5px 28px', color: 'var(--text-muted)', fontSize: '11px' }}>
                      Subtotal: {grp.subTypeName}
                    </td>
                    <td></td>
                    <td></td>
                    <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                      {formatCurrency(grp.groupTotal, true)}
                    </td>
                  </tr>
                </div>
              ))}

              {/* Total Liabilities Row */}
              <tr
                style={{
                  background: '#FFFBEB',
                  fontWeight: '700',
                  borderTop: '1px solid #FDE68A',
                  borderBottom: '2px solid #D97706',
                }}
              >
                <td colSpan="3" style={{ padding: '8px 12px', color: '#92400E' }}>
                  TOTAL LIABILITIES
                </td>
                <td className="num-cell" style={{ color: '#92400E', fontSize: '13px', fontWeight: '700' }}>
                  Rs. {formatCurrency(liabilities.totalLiabilities, true)}
                </td>
              </tr>

              {/* ======================================================== */}
              {/* 3. EQUITY SECTION */}
              {/* ======================================================== */}
              <tr style={{ background: '#FAF8F5', fontWeight: '700', color: 'var(--text-heading)' }}>
                <td colSpan="4" style={{ padding: '10px 12px', letterSpacing: '0.04em' }}>
                  3. EQUITY & RESERVES
                </td>
              </tr>

              {equity.groups.map((grp) => (
                <div key={grp.subTypeId} style={{ display: 'contents' }}>
                  <tr style={{ background: '#FCFBF9', fontWeight: '600', color: 'var(--text-muted)' }}>
                    <td colSpan="4" style={{ padding: '6px 12px 6px 24px', fontSize: '11.5px' }}>
                      {grp.subTypeName} ({grp.subTypeId})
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
                        <td style={{ padding: '6px 12px 6px 36px', color: 'var(--text-heading)' }}>
                          {item.name}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="erp-voucher-link">{item.id}</span>
                        </td>
                        <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                          {formatCurrency(item.balance, true)}
                        </td>
                        <td></td>
                      </tr>
                    );
                  })}
                </div>
              ))}

              {/* Dynamic Retained Earnings */}
              <tr>
                <td style={{ padding: '6px 12px 6px 36px', color: 'var(--text-body)' }}>
                  Retained Earnings (Prior Periods)
                </td>
                <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>—</td>
                <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                  {formatCurrency(equity.retainedEarnings, true)}
                </td>
                <td></td>
              </tr>

              {/* Dynamic Current Period Profit / (Loss) */}
              <tr>
                <td style={{ padding: '6px 12px 6px 36px', color: 'var(--text-body)' }}>
                  Current Period Profit / (Loss)
                </td>
                <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>—</td>
                <td className="num-cell" style={{ color: 'var(--text-heading)' }}>
                  {formatCurrency(equity.currentPeriodProfitOrLoss, true)}
                </td>
                <td></td>
              </tr>

              {/* Total Equity Row */}
              <tr
                style={{
                  background: 'var(--bg-subtle)',
                  fontWeight: '700',
                  borderTop: '1px solid var(--border-subtle)',
                  borderBottom: '2px solid var(--border-subtle)',
                }}
              >
                <td colSpan="3" style={{ padding: '8px 12px', color: 'var(--text-heading)' }}>
                  TOTAL EQUITY
                </td>
                <td className="num-cell" style={{ color: 'var(--text-heading)', fontSize: '13px', fontWeight: '700' }}>
                  Rs. {formatCurrency(equity.totalEquity, true)}
                </td>
              </tr>

              {/* ======================================================== */}
              {/* 4. TOTAL LIABILITIES & EQUITY */}
              {/* ======================================================== */}
              <tr
                style={{
                  background: '#1C1614',
                  fontWeight: '700',
                  fontSize: '13px',
                }}
              >
                <td colSpan="3" style={{ padding: '12px 14px', color: '#FFFFFF' }}>
                  TOTAL LIABILITIES & EQUITY
                </td>
                <td className="num-cell" style={{ color: '#FFFFFF', fontSize: '14px', paddingRight: '14px', fontWeight: '700' }}>
                  Rs. {formatCurrency(totalLiabilitiesAndEquity, true)}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Statement Notice */}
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
            <b>Accounting Note:</b> Inventory quantities are tracked separately in the Stock Quantity Report. Monetary inventory valuation / COGS is not calculated in this phase. Retained earnings and current period profit/(loss) are calculated dynamically from historical general ledger postings.
          </div>
        </div>
      </Panel>
    </section>
  );
}
