import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import { reportsApi } from '../../api/reports.js';
import {
  getVoucherTypeCode,
  getDrilldownDestination,
  verifySourceVoucherExists,
} from '../../utils/drilldownHelper.js';

export default function GeneralLedgerPage({
  onNavigate,
  targetAccountId,
  targetFromDate,
  targetToDate,
}) {
  const [allAccounts, setAllAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  
  // Date Filters
  const todayIso = new Date().toISOString().split('T')[0];
  const yearStartIso = `${new Date().getFullYear()}-01-01`;
  const [fromDate, setFromDate] = useState(targetFromDate || yearStartIso);
  const [toDate, setToDate] = useState(targetToDate || todayIso);

  // Filter criteria currently applied
  const [appliedFilters, setAppliedFilters] = useState({
    accountId: targetAccountId || '',
    fromDate: targetFromDate || yearStartIso,
    toDate: targetToDate || todayIso,
  });

  const [ledgerData, setLedgerData] = useState([]);
  const [selectedRowId, setSelectedRowId] = useState(null);

  const loadData = async () => {
    try {
      const [accs, entries] = await Promise.all([
        reportsApi.getAccounts(),
        reportsApi.getAllLedgerEntries(),
      ]);
      const txAccounts = (accs || []).filter((a) => a.level === 'TRANSACTIONAL');
      setAllAccounts(txAccounts);
      setLedgerData(entries || []);
      const initialAccId = targetAccountId || (txAccounts.length > 0 ? txAccounts[0].id : '');
      if (!selectedAccountId) {
        setSelectedAccountId(initialAccId);
      }
    } catch (err) {
      console.error('Error loading General Ledger from PostgreSQL:', err);
    }
  };

  useEffect(() => {
    const initialFromDate = targetFromDate || yearStartIso;
    const initialToDate = targetToDate || todayIso;
    const initialAccId = targetAccountId || '';

    setFromDate(initialFromDate);
    setToDate(initialToDate);
    if (initialAccId) setSelectedAccountId(initialAccId);

    setAppliedFilters({
      accountId: initialAccId,
      fromDate: initialFromDate,
      toDate: initialToDate,
    });
    loadData();
  }, [targetAccountId, targetFromDate, targetToDate]);

  const handleDisplay = () => {
    if (fromDate > toDate) {
      alert('Validation Error: From Date cannot be after To Date.');
      return;
    }
    setAppliedFilters({
      accountId: selectedAccountId,
      fromDate,
      toDate,
    });
    loadData();
  };

  const handleAccountChange = (accId) => {
    setSelectedAccountId(accId);
  };

  const selectedAccountObj = allAccounts.find((a) => a.id === selectedAccountId);
  const appliedAccountObj = allAccounts.find((a) => a.id === appliedFilters.accountId);

  const isSpecificAccount = appliedFilters.accountId && appliedFilters.accountId !== 'ALL';

  // 1. Calculate Opening Balance for the applied account prior to fromDate
  let openingBalance = 0;
  if (isSpecificAccount) {
    const priorEntries = ledgerData.filter(
      (entry) =>
        entry.accountId === appliedFilters.accountId &&
        entry.date < appliedFilters.fromDate
    );
    priorEntries.forEach((entry) => {
      const d = Number(entry.debit) || 0;
      const c = Number(entry.credit) || 0;
      openingBalance += d - c;
    });
  }

  // 2. Filter Period Transactions (inclusive fromDate to toDate)
  const periodEntries = ledgerData
    .filter((entry) => {
      const matchAccount = isSpecificAccount
        ? entry.accountId === appliedFilters.accountId
        : true;
      const matchDate =
        entry.date >= appliedFilters.fromDate && entry.date <= appliedFilters.toDate;
      return matchAccount && matchDate;
    })
    .sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.id || '').localeCompare(b.id || '');
    });

  // 3. Compute Running Balances for period transactions
  let currentRunning = openingBalance;
  const processedRows = periodEntries.map((entry) => {
    const debit = Number(entry.debit) || 0;
    const credit = Number(entry.credit) || 0;
    currentRunning += debit - credit;

    return {
      ...entry,
      runningBalance: isSpecificAccount ? currentRunning : null,
      typeCode: getVoucherTypeCode(entry.voucherType, entry.voucherNo),
    };
  });

  // 4. Totals calculations
  const totalPeriodDebit = periodEntries.reduce(
    (acc, e) => acc + (Number(e.debit) || 0),
    0
  );
  const totalPeriodCredit = periodEntries.reduce(
    (acc, e) => acc + (Number(e.credit) || 0),
    0
  );
  const closingBalance = openingBalance + totalPeriodDebit - totalPeriodCredit;
  const noOfTransactions = periodEntries.length;

  // 5. Double-Click Drilldown Handler
  const handleRowDoubleClick = (entry) => {
    if (!onNavigate) {
      alert(`Drilldown to ${entry.voucherNo} (navigation handler not available).`);
      return;
    }

    const destination = getDrilldownDestination(entry);
    if (!destination) {
      alert(`Unable to determine drilldown destination for voucher type "${entry.voucherType}".`);
      return;
    }

    const verification = verifySourceVoucherExists(destination);
    if (!verification.exists) {
      alert(verification.message);
      return;
    }

    // Execute drilldown navigation with target voucher loaded
    onNavigate(destination.screenId, {
      targetVoucherNo: destination.voucherNo,
      returnTab: destination.returnTab,
    });
  };

  const formatCurrency = (amount) => {
    if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
    return Number(amount).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const formatBalanceDisplay = (balance) => {
    if (balance === 0) return '0.00';
    const formatted = Math.abs(balance).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return balance > 0 ? `${formatted} Dr` : `${formatted} Cr`;
  };

  return (
    <section className="page active">
      <Panel title="Accounts Ledger">
        {/* Header Filters - Structured as Reference Desktop ERP */}
        <div
          className="erp-filter-bar form"
          style={{
            gridTemplateColumns: 'repeat(4, 1fr) auto',
            alignItems: 'end',
            gap: '14px',
          }}
        >
          <div className="field">
            <label className="erp-filter-label">From Date</label>
            <input
              type="date"
              className="erp-filter-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="erp-filter-label">To Date</label>
            <input
              type="date"
              className="erp-filter-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="erp-filter-label">Reference / NIC / NTN</label>
            <input
              type="text"
              readOnly
              className="erp-filter-input erp-filter-readonly"
              value={selectedAccountObj?.nicNtn || selectedAccountObj?.contactPerson || '—'}
              placeholder="Auto-populated"
            />
          </div>

          <div className="field">
            <label className="erp-filter-label">Phone / Mobile</label>
            <input
              type="text"
              readOnly
              className="erp-filter-input erp-filter-readonly"
              value={selectedAccountObj?.mobile || '—'}
              placeholder="Auto-populated"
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
              title="Print Accounts Ledger"
            >
              Print
            </button>
            <button
              className="erp-btn-secondary"
              onClick={() => onNavigate && onNavigate('main')}
              title="Exit Ledger"
            >
              Exit
            </button>
          </div>

          {/* Account Title Dropdown Full Span */}
          <div className="field" style={{ gridColumn: 'span 4' }}>
            <label className="erp-filter-label">Account Title</label>
            <select
              className="erp-filter-select"
              value={selectedAccountId}
              onChange={(e) => handleAccountChange(e.target.value)}
              style={{ fontWeight: '600' }}
            >
              {allAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.code || acc.id} — {acc.name}
                </option>
              ))}
              <option value="ALL">ALL ACCOUNTS (All Postings Overview)</option>
            </select>
          </div>
        </div>

        {/* Drilldown Hint Banner */}
        <div className="erp-tip-banner">
          <div>
            💡 <b>Drilldown Tip:</b> Double-click any transaction row below to open the original voucher directly.
          </div>
          {isSpecificAccount && appliedAccountObj && (
            <div style={{ fontWeight: '600', color: 'var(--text-heading)' }}>
              Displaying Ledger for: <b>{appliedAccountObj.code || appliedAccountObj.id} — {appliedAccountObj.name}</b>
            </div>
          )}
        </div>

        {/* Ledger Table */}
        <div className="tablewrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '11%' }}>Date</th>
                <th style={{ width: '12%' }}>Voucher No</th>
                <th style={{ width: '8%', textAlign: 'center' }}>Type</th>
                <th style={{ width: '22%' }}>Account Title</th>
                <th style={{ width: '23%' }}>Description</th>
                <th style={{ width: '12%', textAlign: 'right' }}>Debit</th>
                <th style={{ width: '12%', textAlign: 'right' }}>Credit</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Balance</th>
              </tr>
            </thead>
            <tbody>
              {/* 1. Opening Balance Row (Informational only, not double-clickable) */}
              {isSpecificAccount && (
                <tr
                  style={{
                    background: '#FAF8F5',
                    fontWeight: '600',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <td style={{ color: 'var(--text-heading)' }}>
                    {appliedFilters.fromDate ? `Before ${appliedFilters.fromDate}` : 'Opening'}
                  </td>
                  <td style={{ color: 'var(--text-muted)' }}>—</td>
                  <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>—</td>
                  <td style={{ color: 'var(--text-heading)' }}>Opening Balance</td>
                  <td style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    Initial balance brought forward
                  </td>
                  <td className="num-cell" style={{ color: 'var(--text-muted)' }}>0.00</td>
                  <td className="num-cell" style={{ color: 'var(--text-muted)' }}>0.00</td>
                  <td
                    className="num-cell"
                    style={{
                      fontWeight: '700',
                      color: openingBalance >= 0 ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {formatBalanceDisplay(openingBalance)}
                  </td>
                </tr>
              )}

              {/* 2. Period Transactions Rows */}
              {processedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan="8"
                    style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}
                  >
                    No transactions found for the selected period ({appliedFilters.fromDate} to {appliedFilters.toDate}).
                  </td>
                </tr>
              ) : (
                processedRows.map((entry) => {
                  const isSelected = selectedRowId === entry.id;

                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedRowId(entry.id)}
                      onDoubleClick={() => handleRowDoubleClick(entry)}
                      title={`Double-click to open voucher ${entry.voucherNo}`}
                      style={{
                        cursor: 'pointer',
                        background: isSelected ? 'var(--primary-light)' : undefined,
                        transition: 'background-color 0.15s ease',
                      }}
                      className="ledger-row"
                    >
                      <td>{entry.date}</td>
                      <td>
                        <span className="erp-voucher-link">
                          {entry.voucherNo}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="erp-type-badge">
                          {entry.typeCode}
                        </span>
                      </td>
                      <td style={{ fontWeight: '500', color: 'var(--text-heading)' }}>
                        {entry.accountName || entry.accountId}
                      </td>
                      <td>{entry.description || '—'}</td>
                      <td
                        className="num-cell"
                        style={{
                          color: entry.debit > 0 ? 'var(--text-heading)' : 'var(--text-muted)',
                        }}
                      >
                        {formatCurrency(entry.debit)}
                      </td>
                      <td
                        className="num-cell"
                        style={{
                          color: entry.credit > 0 ? 'var(--text-heading)' : 'var(--text-muted)',
                        }}
                      >
                        {formatCurrency(entry.credit)}
                      </td>
                      <td
                        className="num-cell"
                        style={{
                          fontWeight: '700',
                          color:
                            entry.runningBalance !== null
                              ? entry.runningBalance >= 0
                                ? 'var(--success)'
                                : 'var(--danger)'
                              : 'var(--text-heading)',
                        }}
                      >
                        {entry.runningBalance !== null
                          ? formatBalanceDisplay(entry.runningBalance)
                          : '—'}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="erp-filter-label" style={{ color: 'var(--text-muted)' }}>
              No Of Transactions:
            </span>
            <span className="erp-summary-pill">
              {noOfTransactions}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <div style={{ textAlign: 'right' }}>
              <span className="erp-filter-label" style={{ color: 'var(--text-muted)', display: 'block', fontSize: '10px' }}>
                Debit Total
              </span>
              <span className="erp-summary-pill" style={{ color: 'var(--success)' }}>
                Rs. {formatCurrency(totalPeriodDebit)}
              </span>
            </div>

            <div style={{ textAlign: 'right' }}>
              <span className="erp-filter-label" style={{ color: 'var(--text-muted)', display: 'block', fontSize: '10px' }}>
                Credit Total
              </span>
              <span className="erp-summary-pill" style={{ color: 'var(--danger)' }}>
                Rs. {formatCurrency(totalPeriodCredit)}
              </span>
            </div>

            <div style={{ textAlign: 'right' }}>
              <span className="erp-filter-label" style={{ color: 'var(--text-muted)', display: 'block', fontSize: '10px' }}>
                Closing Balance
              </span>
              <span
                className="erp-summary-pill"
                style={{
                  color: isSpecificAccount
                    ? closingBalance >= 0
                      ? 'var(--success)'
                      : 'var(--danger)'
                    : 'var(--text-heading)',
                  border: '1px solid var(--border-focus)',
                  background: 'var(--primary-light)',
                }}
              >
                Rs. {isSpecificAccount ? formatBalanceDisplay(closingBalance) : formatCurrency(totalPeriodDebit - totalPeriodCredit)}
              </span>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
