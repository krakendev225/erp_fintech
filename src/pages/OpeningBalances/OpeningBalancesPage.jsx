import { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  Scale,
  Search,
  Save,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  TrendingUp,
} from 'lucide-react';
import Panel from '../../components/ui/Panel';
import { openingBalancesApi } from '../../api/openingBalances';
import { formatCurrency } from '../../utils/financialReportHelper';

const ACCOUNT_TYPES = ['ALL', 'ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];

export default function OpeningBalancesPage() {
  const { user } = useAuth();
  const isWritable = ['ADMIN', 'ACCOUNTANT'].includes(user?.role);

  const [effectiveDate, setEffectiveDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-01-01`;
  });

  const [accountsList, setAccountsList] = useState([]);
  const [editingEntries, setEditingEntries] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('ALL');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Fetch opening balances for effectiveDate
  const fetchBalances = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await openingBalancesApi.getOpeningBalances({ effectiveDate });
      const data = Array.isArray(res) ? res : (res && res.data ? res.data : []);
      setAccountsList(data);

      // Populate local editing map
      const initialMap = {};
      data.forEach((acc) => {
        initialMap[acc.accountId] = {
          debit: acc.debit ? String(acc.debit) : '0',
          credit: acc.credit ? String(acc.credit) : '0',
        };
      });
      setEditingEntries(initialMap);
    } catch (err) {
      setError(err.message || 'Failed to load opening balances.');
    } finally {
      setLoading(false);
    }
  }, [effectiveDate]);

  useEffect(() => {
    fetchBalances();
  }, [fetchBalances]);

  // Handle local amount change
  const handleAmountChange = (accountId, field, value) => {
    // Sanitize input to allow numbers and optional decimal point
    const cleanValue = value.replace(/[^0-9.]/g, '');
    setEditingEntries((prev) => ({
      ...prev,
      [accountId]: {
        ...prev[accountId],
        [field]: cleanValue,
      },
    }));
    setSuccessMsg(null);
  };

  // Filter accounts by search query & type filter
  const filteredAccounts = useMemo(() => {
    return accountsList.filter((acc) => {
      const matchesSearch =
        acc.accountCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        acc.accountName.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesType = selectedType === 'ALL' || acc.accountType === selectedType;
      return matchesSearch && matchesType;
    });
  }, [accountsList, searchQuery, selectedType]);

  // Calculate live totals
  const totals = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;

    accountsList.forEach((acc) => {
      const entry = editingEntries[acc.accountId] || { debit: '0', credit: '0' };
      totalDebit += parseFloat(entry.debit) || 0;
      totalCredit += parseFloat(entry.credit) || 0;
    });

    const difference = Math.abs(totalDebit - totalCredit);
    const isBalanced = difference < 0.001;

    return { totalDebit, totalCredit, difference, isBalanced };
  }, [accountsList, editingEntries]);

  // Bulk save opening balances
  const handleSave = async () => {
    if (!isWritable) return;
    setError(null);
    setSuccessMsg(null);

    if (!totals.isBalanced) {
      setError(`Cannot save opening balances: Total Debits (Rs. ${formatCurrency(totals.totalDebit)}) must equal Total Credits (Rs. ${formatCurrency(totals.totalCredit)}). Imbalance difference: Rs. ${formatCurrency(totals.difference)}`);
      return;
    }

    setSaving(true);
    try {
      const entries = accountsList.map((acc) => {
        const entry = editingEntries[acc.accountId] || { debit: 0, credit: 0 };
        return {
          accountId: acc.accountId,
          debit: parseFloat(entry.debit) || 0,
          credit: parseFloat(entry.credit) || 0,
        };
      });

      await openingBalancesApi.bulkSetOpeningBalances({
        effectiveDate,
        entries,
      });

      setSuccessMsg(`Opening balances for ${effectiveDate} saved successfully.`);
      await fetchBalances();
    } catch (err) {
      setError(err.message || 'Failed to save opening balances.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="page active">
      <Panel>
        {/* Page Header & Controls Toolbar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '20px',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2
              style={{
                fontSize: '20px',
                fontWeight: '700',
                color: 'var(--text-heading)',
                margin: 0,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <Scale size={22} style={{ color: 'var(--primary)' }} />
              Opening Balances
            </h2>
            <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
              Manage initial ledger opening balance snapshots for transactional accounts.
            </p>
          </div>

          {/* Top Horizontal Toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '4px 10px',
                boxShadow: 'var(--shadow-subtle)',
              }}
            >
              <label
                htmlFor="effective-date-input"
                style={{
                  fontSize: '11px',
                  fontWeight: '600',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Effective Date:
              </label>
              <input
                id="effective-date-input"
                type="date"
                className="erp-filter-input"
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: '4px 0',
                  fontSize: '12.5px',
                  fontWeight: '600',
                  color: 'var(--text-heading)',
                  outline: 'none',
                }}
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="erp-btn-secondary"
              onClick={fetchBalances}
              disabled={loading}
              title="Refresh Balances"
              style={{ height: '36px', padding: '0 12px' }}
            >
              <RotateCcw size={15} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>

            {isWritable && (
              <button
                type="button"
                className="erp-btn-primary"
                onClick={handleSave}
                disabled={saving || loading || !totals.isBalanced}
                style={{
                  height: '36px',
                  padding: '0 18px',
                  opacity: totals.isBalanced && !saving && !loading ? 1 : 0.55,
                  cursor: totals.isBalanced && !saving && !loading ? 'pointer' : 'not-allowed',
                }}
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                <span>Save Balances</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Cards Row */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '16px',
            marginBottom: '20px',
          }}
        >
          {/* Total Debit Opening */}
          <div className="card kpi-card" style={{ minHeight: 'auto', padding: '16px 20px' }}>
            <div className="kpi-card-header">
              <span className="kpi-micro-label">Total Debit Opening</span>
              <span className="kpi-icon-wrapper" style={{ color: '#2563EB' }}>
                <TrendingUp size={18} />
              </span>
            </div>
            <div className="kpi-value-row" style={{ marginBottom: '4px' }}>
              <span className="kpi-prefix">Rs.</span>
              <span className="kpi-value">{formatCurrency(totals.totalDebit)}</span>
            </div>
            <div className="kpi-footer">
              <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                Sum of all debit opening balances
              </span>
            </div>
          </div>

          {/* Total Credit Opening */}
          <div className="card kpi-card" style={{ minHeight: 'auto', padding: '16px 20px' }}>
            <div className="kpi-card-header">
              <span className="kpi-micro-label">Total Credit Opening</span>
              <span className="kpi-icon-wrapper" style={{ color: '#15803D' }}>
                <TrendingUp size={18} />
              </span>
            </div>
            <div className="kpi-value-row" style={{ marginBottom: '4px' }}>
              <span className="kpi-prefix">Rs.</span>
              <span className="kpi-value">{formatCurrency(totals.totalCredit)}</span>
            </div>
            <div className="kpi-footer">
              <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                Sum of all credit opening balances
              </span>
            </div>
          </div>

          {/* Imbalance Status Card */}
          <div
            className="card kpi-card"
            style={{
              minHeight: 'auto',
              padding: '16px 20px',
              background: totals.isBalanced ? '#ECFDF5' : '#FEF2F2',
              borderColor: totals.isBalanced ? '#A7F3D0' : '#FECACA',
            }}
          >
            <div className="kpi-card-header">
              <span
                className="kpi-micro-label"
                style={{ color: totals.isBalanced ? '#166534' : '#991B1B' }}
              >
                Imbalance Status
              </span>
              {totals.isBalanced ? (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11.5px',
                    fontWeight: '700',
                    color: '#15803D',
                    background: '#FFFFFF',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    border: '1px solid #A7F3D0',
                  }}
                >
                  <CheckCircle2 size={13} /> ✓ Balanced
                </span>
              ) : (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11.5px',
                    fontWeight: '700',
                    color: '#DC2626',
                    background: '#FFFFFF',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    border: '1px solid #FECACA',
                  }}
                >
                  <AlertTriangle size={13} /> ! Unbalanced
                </span>
              )}
            </div>
            <div className="kpi-value-row" style={{ marginBottom: '4px' }}>
              {totals.isBalanced ? (
                <span className="kpi-value" style={{ fontSize: '18px', color: '#15803D' }}>
                  ✓ Balanced
                </span>
              ) : (
                <>
                  <span className="kpi-prefix" style={{ color: '#DC2626' }}>Diff: Rs.</span>
                  <span className="kpi-value" style={{ fontSize: '18px', color: '#DC2626' }}>
                    {formatCurrency(totals.difference)}
                  </span>
                </>
              )}
            </div>
            <div className="kpi-footer">
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: '500',
                  color: totals.isBalanced ? '#166534' : '#991B1B',
                }}
              >
                {totals.isBalanced
                  ? 'Debit and credit totals are balanced.'
                  : `Difference: Rs. ${formatCurrency(totals.difference)}`}
              </span>
            </div>
          </div>
        </div>

        {/* Notifications & Error Alerts */}
        {error && (
          <div
            className="erp-tip-banner"
            style={{
              background: 'var(--danger-bg)',
              borderColor: 'var(--danger-border)',
              color: 'var(--danger)',
              marginBottom: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', fontWeight: '700' }}
            >
              ×
            </button>
          </div>
        )}

        {successMsg && (
          <div
            className="erp-tip-banner"
            style={{
              background: 'var(--success-bg)',
              borderColor: 'var(--success-border)',
              color: 'var(--success)',
              marginBottom: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={16} />
              <span>{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              style={{ background: 'none', border: 'none', color: 'var(--success)', cursor: 'pointer', fontWeight: '700' }}
            >
              ×
            </button>
          </div>
        )}

        {/* Filter Bar: Segmented Account Type Buttons & Search */}
        <div
          className="erp-filter-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
            padding: '12px 16px',
            marginBottom: '20px',
          }}
        >
          {/* Account Type Filters */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: '600',
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginRight: '6px',
              }}
            >
              Account Type:
            </span>
            {ACCOUNT_TYPES.map((type) => {
              const isActive = selectedType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setSelectedType(type)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '12px',
                    fontWeight: isActive ? '700' : '500',
                    background: isActive ? 'var(--primary)' : 'var(--bg-subtle)',
                    color: isActive ? '#FFFFFF' : 'var(--text-body)',
                    border: isActive ? '1px solid var(--primary)' : '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {type}
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div className="coa-search-wrap" style={{ minWidth: '240px', maxWidth: '340px' }}>
            <Search size={15} className="coa-search-icon" />
            <input
              type="text"
              className="coa-search-input"
              placeholder="Search accounts by code or name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Transactional Accounts Grid Table */}
        <div className="tablewrap">
          {loading ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '48px',
                color: 'var(--text-muted)',
                gap: '10px',
              }}
            >
              <Loader2 size={20} className="animate-spin" style={{ color: 'var(--primary)' }} />
              <span>Loading accounts and opening balances...</span>
            </div>
          ) : (
            <table className="erp-table">
              <thead>
                <tr>
                  <th style={{ width: '15%' }}>Account Code</th>
                  <th style={{ width: '33%' }}>Account Name</th>
                  <th style={{ width: '12%' }}>Type</th>
                  <th style={{ width: '12%' }}>Normal Balance</th>
                  <th style={{ width: '14%', textAlign: 'right' }}>Debit Opening</th>
                  <th style={{ width: '14%', textAlign: 'right' }}>Credit Opening</th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td
                      colSpan="6"
                      style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}
                    >
                      No transactional accounts match the selected criteria.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((acc) => {
                    const entry = editingEntries[acc.accountId] || { debit: '0', credit: '0' };

                    return (
                      <tr key={acc.accountId}>
                        <td style={{ fontFamily: 'monospace', fontWeight: '600', color: 'var(--primary)' }}>
                          {acc.accountCode}
                        </td>
                        <td style={{ fontWeight: '500', color: 'var(--text-heading)' }}>
                          {acc.accountName}
                        </td>
                        <td>
                          <span className="erp-type-badge">{acc.accountType}</span>
                        </td>
                        <td style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--text-muted)' }}>
                          {acc.normalBalance}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {isWritable ? (
                            <input
                              type="text"
                              className="erp-filter-input num-cell"
                              style={{
                                textAlign: 'right',
                                width: '120px',
                                padding: '4px 8px',
                                fontSize: '12.5px',
                                fontFamily: 'monospace',
                                marginLeft: 'auto',
                              }}
                              value={entry.debit}
                              onChange={(e) => handleAmountChange(acc.accountId, 'debit', e.target.value)}
                              placeholder="0.00"
                            />
                          ) : (
                            <span style={{ fontFamily: 'monospace', fontWeight: '600', color: 'var(--text-heading)' }}>
                              {formatCurrency(parseFloat(entry.debit) || 0)}
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {isWritable ? (
                            <input
                              type="text"
                              className="erp-filter-input num-cell"
                              style={{
                                textAlign: 'right',
                                width: '120px',
                                padding: '4px 8px',
                                fontSize: '12.5px',
                                fontFamily: 'monospace',
                                marginLeft: 'auto',
                              }}
                              value={entry.credit}
                              onChange={(e) => handleAmountChange(acc.accountId, 'credit', e.target.value)}
                              placeholder="0.00"
                            />
                          ) : (
                            <span style={{ fontFamily: 'monospace', fontWeight: '600', color: 'var(--text-heading)' }}>
                              {formatCurrency(parseFloat(entry.credit) || 0)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    </section>
  );
}
