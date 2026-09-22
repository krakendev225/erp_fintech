import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import { transformPostgresAccountsToCOATree } from '../../storage/coaStorage.js';
import { reportsApi } from '../../api/reports.js';
import {
  getLevel3TrialBalance,
  getLevel4TrialBalance,
} from '../../utils/trialBalanceHelper.js';

export default function TrialBalancePage({ onNavigate }) {
  const todayIso = new Date().toISOString().split('T')[0];
  const yearStartIso = `${new Date().getFullYear()}-01-01`;

  // UI Filter State
  const [reportFormat, setReportFormat] = useState('L4'); // 'L3' | 'L4'
  const [fromDate, setFromDate] = useState(yearStartIso);
  const [toDate, setToDate] = useState(todayIso);

  // Applied Filters
  const [appliedFilters, setAppliedFilters] = useState({
    format: 'L4',
    fromDate: yearStartIso,
    toDate: todayIso,
  });

  const [coaData, setCoaData] = useState(null);
  const [ledgerData, setLedgerData] = useState([]);
  const [selectedRowId, setSelectedRowId] = useState(null);

  const loadData = async () => {
    try {
      const [pgAccounts, ledgerEntries] = await Promise.all([
        reportsApi.getAccounts(),
        reportsApi.getAllLedgerEntries(),
      ]);
      const coaTree = transformPostgresAccountsToCOATree(pgAccounts || []);
      setCoaData(coaTree);
      setLedgerData(ledgerEntries || []);
    } catch (err) {
      console.error('Error loading Trial Balance data from PostgreSQL:', err);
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
      format: reportFormat,
      fromDate,
      toDate,
    });
    loadData();
  };

  // Compute displayed rows based on applied filters
  const rows =
    appliedFilters.format === 'L3'
      ? getLevel3TrialBalance(coaData, ledgerData, appliedFilters.fromDate, appliedFilters.toDate)
      : getLevel4TrialBalance(coaData, ledgerData, appliedFilters.fromDate, appliedFilters.toDate);

  // Calculate Totals
  const totalDebit = rows.reduce((sum, r) => sum + (r.debit || 0), 0);
  const totalCredit = rows.reduce((sum, r) => sum + (r.credit || 0), 0);
  const difference = Math.abs(totalDebit - totalCredit);
  const isBalanced = difference < 0.0001;
  const noOfAccounts = rows.length;

  const handleRowDoubleClick = (row) => {
    if (row.isControl) {
      alert(
        `Control Account "${row.controlId} — ${row.controlName}" contains ${
          row.childCount || 0
        } transactional accounts.\n\nPlease select "Trial Balance - Level 4" format to drill down into specific account ledgers.`
      );
      return;
    }

    if (!onNavigate) {
      alert(`Drilldown to account ${row.accountId} (navigation handler not available).`);
      return;
    }

    onNavigate('ledger', {
      targetAccountId: row.accountId,
      targetFromDate: appliedFilters.fromDate,
      targetToDate: appliedFilters.toDate,
    });
  };

  const formatCurrency = (amount) => {
    if (amount === undefined || amount === null || isNaN(amount) || amount === 0) return '0.00';
    return Number(amount).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  return (
    <section className="page active">
      <Panel title="Trial Balance">
        {/* Header Controls */}
        <div
          className="erp-filter-bar form"
          style={{
            gridTemplateColumns: 'repeat(4, 1fr) auto',
            alignItems: 'end',
            gap: '14px',
          }}
        >
          {/* Format Radio Selection */}
          <div className="field" style={{ gridColumn: 'span 2' }}>
            <label className="erp-filter-label" style={{ marginBottom: '6px' }}>
              Report Format
            </label>
            <div style={{ display: 'flex', gap: '18px', background: 'var(--bg-input)', padding: '7px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: reportFormat === 'L3' ? '600' : 'normal', color: 'var(--text-heading)' }}>
                <input
                  type="radio"
                  name="tbFormat"
                  value="L3"
                  checked={reportFormat === 'L3'}
                  onChange={() => setReportFormat('L3')}
                  style={{ accentColor: 'var(--primary)' }}
                />
                Trial Balance - Level 3 (Control Accounts)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: reportFormat === 'L4' ? '600' : 'normal', color: 'var(--text-heading)' }}>
                <input
                  type="radio"
                  name="tbFormat"
                  value="L4"
                  checked={reportFormat === 'L4'}
                  onChange={() => setReportFormat('L4')}
                  style={{ accentColor: 'var(--primary)' }}
                />
                Trial Balance - Level 4 (Transactional Accounts)
              </label>
            </div>
          </div>

          {/* From Date */}
          <div className="field">
            <label className="erp-filter-label">From Date</label>
            <input
              type="date"
              className="erp-filter-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>

          {/* To Date */}
          <div className="field">
            <label className="erp-filter-label">To Date</label>
            <input
              type="date"
              className="erp-filter-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          {/* Action Buttons Column */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              className="erp-btn-primary"
              onClick={handleDisplay}
              style={{ minWidth: '90px' }}
            >
              Display
            </button>
            <button
              className="erp-btn-secondary"
              onClick={() => window.print()}
              title="Print Trial Balance"
            >
              Print
            </button>
            <button
              className="erp-btn-secondary"
              onClick={() => onNavigate && onNavigate('main')}
              title="Exit Trial Balance"
            >
              Exit
            </button>
          </div>
        </div>

        {/* Drilldown Hint & Active Report Header Banner */}
        <div className="erp-tip-banner">
          <div>
            💡 <b>Drilldown Tip:</b>{' '}
            {appliedFilters.format === 'L4'
              ? 'Double-click any transactional account row to open its General Ledger for the selected date range.'
              : 'Level 3 aggregates child accounts into Control Accounts. Switch to Level 4 format for General Ledger drilldown.'}
          </div>
          <div style={{ fontWeight: '600', color: 'var(--text-heading)' }}>
            Active Format: <b>Trial Balance — {appliedFilters.format === 'L3' ? 'Level 3' : 'Level 4'}</b> ({appliedFilters.fromDate} to {appliedFilters.toDate})
          </div>
        </div>

        {/* Trial Balance Main Table */}
        <div className="tablewrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '10%' }}>Control ID</th>
                <th style={{ width: '22%' }}>Control Account</th>
                <th style={{ width: '12%' }}>Acc ID</th>
                <th style={{ width: '28%' }}>Account Title</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Debit</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Credit</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}>
                    No accounts found for the specified criteria.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const isSelected = selectedRowId === `${row.controlId}-${row.accountId}-${idx}`;

                  return (
                    <tr
                      key={`${row.controlId}-${row.accountId}-${idx}`}
                      onClick={() => setSelectedRowId(`${row.controlId}-${row.accountId}-${idx}`)}
                      onDoubleClick={() => handleRowDoubleClick(row)}
                      title={
                        row.isControl
                          ? `Control Account: ${row.controlName}`
                          : `Double-click to open General Ledger for ${row.accountId} (${row.accountTitle})`
                      }
                      style={{
                        cursor: 'pointer',
                        background: isSelected ? 'var(--primary-light)' : undefined,
                        fontWeight: row.isControl ? '600' : 'normal',
                        transition: 'background-color 0.15s ease',
                      }}
                      className="tb-row"
                    >
                      <td>{row.controlId}</td>
                      <td>{row.controlName}</td>
                      <td>
                        {row.isControl ? (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        ) : (
                          <span className="erp-voucher-link">
                            {row.accountId}
                          </span>
                        )}
                      </td>
                      <td style={{ color: 'var(--text-heading)' }}>{row.accountTitle}</td>
                      <td
                        className="num-cell"
                        style={{
                          color: row.debit > 0 ? 'var(--text-heading)' : 'var(--text-muted)',
                        }}
                      >
                        {formatCurrency(row.debit)}
                      </td>
                      <td
                        className="num-cell"
                        style={{
                          color: row.credit > 0 ? 'var(--text-heading)' : 'var(--text-muted)',
                        }}
                      >
                        {formatCurrency(row.credit)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Summary Bar */}
        <div className="erp-summary-footer">
          {/* Account Count & Balanced Badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="erp-filter-label" style={{ color: 'var(--text-muted)' }}>
              No Of Accounts:
            </span>
            <span className="erp-summary-pill">
              {noOfAccounts}
            </span>
            <span
              style={{
                marginLeft: '8px',
                padding: '3px 10px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '11px',
                fontWeight: '600',
                background: isBalanced ? 'var(--success-bg)' : 'var(--danger-bg)',
                color: isBalanced ? 'var(--success)' : 'var(--danger)',
                border: `1px solid ${isBalanced ? 'var(--success-border)' : 'var(--danger-border)'}`,
              }}
            >
              {isBalanced ? '✓ Balanced' : `⚠️ Out of Balance (Diff: Rs. ${formatCurrency(difference)})`}
            </span>
          </div>

          {/* Debit / Credit Totals */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <div style={{ textAlign: 'right' }}>
              <span className="erp-filter-label" style={{ color: 'var(--text-muted)', display: 'block', fontSize: '10px' }}>
                Total Debit
              </span>
              <span className="erp-summary-pill" style={{ color: 'var(--success)' }}>
                Rs. {formatCurrency(totalDebit)}
              </span>
            </div>

            <div style={{ textAlign: 'right' }}>
              <span className="erp-filter-label" style={{ color: 'var(--text-muted)', display: 'block', fontSize: '10px' }}>
                Total Credit
              </span>
              <span className="erp-summary-pill" style={{ color: 'var(--danger)' }}>
                Rs. {formatCurrency(totalCredit)}
              </span>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
