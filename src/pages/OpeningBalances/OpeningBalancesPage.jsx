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
  SlidersHorizontal,
} from 'lucide-react';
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
    // Sanitize input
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
      setError(`Cannot save opening balances: Total Debits (${formatCurrency(totals.totalDebit)}) must equal Total Credits (${formatCurrency(totals.totalCredit)}). Imbalance: ${formatCurrency(totals.difference)}`);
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
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-700 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Scale className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
            Opening Balances
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            Manage initial ledger opening balance snapshots for transactional accounts.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 shadow-sm">
            <label htmlFor="effective-date-input" className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Effective Date:
            </label>
            <input
              id="effective-date-input"
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="bg-transparent text-sm font-medium text-gray-900 dark:text-white focus:outline-none"
            />
          </div>

          <button
            onClick={fetchBalances}
            disabled={loading}
            className="p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg border border-gray-300 dark:border-gray-600 transition"
            title="Refresh Balances"
          >
            <RotateCcw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {isWritable && (
            <button
              onClick={handleSave}
              disabled={saving || loading || !totals.isBalanced}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-white shadow transition ${
                totals.isBalanced && !saving && !loading
                  ? 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800'
                  : 'bg-gray-400 cursor-not-allowed'
              }`}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Balances
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
            Total Debit Opening
          </span>
          <div className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
            {formatCurrency(totals.totalDebit)}
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
            Total Credit Opening
          </span>
          <div className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
            {formatCurrency(totals.totalCredit)}
          </div>
        </div>

        <div className={`p-5 rounded-xl border shadow-sm flex flex-col justify-between ${
          totals.isBalanced
            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
            : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
        }`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">
              Imbalance Status
            </span>
            {totals.isBalanced ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/50 px-2.5 py-0.5 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Balanced
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/50 px-2.5 py-0.5 rounded-full">
                <AlertTriangle className="w-3.5 h-3.5" /> Imbalanced
              </span>
            )}
          </div>
          <div className={`text-xl font-bold mt-2 ${
            totals.isBalanced
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-amber-700 dark:text-amber-400'
          }`}>
            {totals.isBalanced ? 'Debit === Credit' : `Difference: ${formatCurrency(totals.difference)}`}
          </div>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-start gap-3 text-red-800 dark:text-red-300">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="text-sm font-medium flex-1">{error}</div>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 font-bold">×</button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 rounded-lg flex items-start gap-3 text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="text-sm font-medium flex-1">{successMsg}</div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-700 font-bold">×</button>
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-2 md:pb-0">
          <SlidersHorizontal className="w-4 h-4 text-gray-500 shrink-0 mr-1" />
          {ACCOUNT_TYPES.map((type) => (
            <button
              key={type}
              onClick={() => setSelectedType(type)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                selectedType === type
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search account by code or name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Accounts Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center p-12 text-gray-500 dark:text-gray-400 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            Loading accounts and opening balances...
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-12 text-center text-gray-500 dark:text-gray-400">
            No transactional accounts match the selected criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  <th className="py-3 px-4">Account Code</th>
                  <th className="py-3 px-4">Account Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Normal Balance</th>
                  <th className="py-3 px-4 w-44 text-right">Debit Opening</th>
                  <th className="py-3 px-4 w-44 text-right">Credit Opening</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                {filteredAccounts.map((acc) => {
                  const entry = editingEntries[acc.accountId] || { debit: '0', credit: '0' };
                  return (
                    <tr key={acc.accountId} className="hover:bg-gray-50/50 dark:hover:bg-gray-700/30 transition">
                      <td className="py-3 px-4 font-mono font-medium text-indigo-600 dark:text-indigo-400">
                        {acc.accountCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-gray-900 dark:text-white">
                        {acc.accountName}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex px-2 py-0.5 text-xs font-semibold rounded-md bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300">
                          {acc.accountType}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-gray-500 dark:text-gray-400">
                        {acc.normalBalance}
                      </td>
                      <td className="py-2 px-4 text-right">
                        {isWritable ? (
                          <input
                            type="text"
                            value={entry.debit}
                            onChange={(e) => handleAmountChange(acc.accountId, 'debit', e.target.value)}
                            placeholder="0.00"
                            className="w-full text-right px-3 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md text-gray-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        ) : (
                          <span className="font-mono text-gray-900 dark:text-white">
                            {formatCurrency(parseFloat(entry.debit) || 0)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-4 text-right">
                        {isWritable ? (
                          <input
                            type="text"
                            value={entry.credit}
                            onChange={(e) => handleAmountChange(acc.accountId, 'credit', e.target.value)}
                            placeholder="0.00"
                            className="w-full text-right px-3 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md text-gray-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        ) : (
                          <span className="font-mono text-gray-900 dark:text-white">
                            {formatCurrency(parseFloat(entry.credit) || 0)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
