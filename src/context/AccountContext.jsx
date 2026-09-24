import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { accountsApi } from '../api/accounts';
import { transformPostgresAccountsToCOATree, saveCOAData, loadCOAData } from '../storage/coaStorage';
import { useAuth } from './AuthContext';

const AccountContext = createContext(null);

export function AccountProvider({ children }) {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await accountsApi.getAccounts();
      const accountsList = Array.isArray(data) ? data : (data?.data || []);
      setAccounts(accountsList);

      // Keep legacy coaStorage in-memory cache synchronized with PostgreSQL UUIDs preserved
      const tree = transformPostgresAccountsToCOATree(accountsList);
      saveCOAData(tree);
      setLoading(false);
    } catch (err) {
      console.error('[AccountContext] Failed to load accounts from API:', err);
      setError(err.message || 'Unable to load accounts from server.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) {
      setLoading(true);
      return;
    }
    if (!isAuthenticated) {
      setAccounts([]);
      setLoading(false);
      setError(null);
      return;
    }

    fetchAccounts();
  }, [authLoading, isAuthenticated, fetchAccounts]);

  // Filter only active transactional accounts (with fallback to COA storage if API accounts list is empty)
  const transactionalAccounts = useMemo(() => {
    const activeFromAccounts = accounts.filter((acc) => {
      const level = String(acc.level || '').toUpperCase();
      const active = acc.isActive !== false;
      return level === 'TRANSACTIONAL' && active;
    });
    if (activeFromAccounts.length > 0) {
      return activeFromAccounts;
    }
    const coa = loadCOAData();
    return (coa.transactionalAccounts || []).filter((acc) => acc.isActive !== false);
  }, [accounts]);

  // Contextual Selectors based on authoritative backend rules
  const getPurchaseAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const code = String(t.code || '');
      const name = String(t.name || '').toLowerCase();
      const role = String(t.reportRole || '').toUpperCase();
      const type = String(t.accountType || '').toUpperCase();

      const isPurchaseRole = role === 'PURCHASE';
      const isExpenseType = type === 'EXPENSE' || type === 'COST OF SALES' || type === '52';
      const isPurchaseCode = code.startsWith('52') || code.startsWith('521');
      const isNotReturn = role !== 'CONTRA_PURCHASE' && !name.includes('return') && code !== '5210002';
      return (isPurchaseRole || (isExpenseType && isPurchaseCode) || isPurchaseCode) && isNotReturn;
    });
  }, [transactionalAccounts]);

  const getSupplierAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const code = String(t.code || '');
      const role = String(t.reportRole || '').toUpperCase();
      const type = String(t.accountType || '').toUpperCase();

      const isLiabilityType = type === 'LIABILITY' || role === 'LIABILITY';
      const isPayableCode = code.startsWith('21') || code.startsWith('211');
      return isLiabilityType || isPayableCode;
    });
  }, [transactionalAccounts]);

  const getSalesAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const code = String(t.code || '');
      const name = String(t.name || '').toLowerCase();
      const role = String(t.reportRole || '').toUpperCase();
      const type = String(t.accountType || '').toUpperCase();

      const isRevenueRole = role === 'REVENUE';
      const isIncomeType = type === 'INCOME' || type === 'REVENUE' || type === '41';
      const isSalesCode = code.startsWith('41') || code.startsWith('411');
      const isNotReturn = role !== 'CONTRA_REVENUE' && !name.includes('return') && code !== '4110002';
      return (isRevenueRole || (isIncomeType && isSalesCode) || isSalesCode) && isNotReturn;
    });
  }, [transactionalAccounts]);

  const getCustomerAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const code = String(t.code || '');
      const name = String(t.name || '').toLowerCase();
      const role = String(t.reportRole || '').toUpperCase();
      const type = String(t.accountType || '').toUpperCase();

      const isReceivablesCode = code.startsWith('113');
      const isAssetType = type === 'ASSET' || role === 'ASSET';
      const isCustomerName = name.includes('customer') ||
        name.includes('receivable') ||
        name.includes('debtor');
      return isReceivablesCode || (isAssetType && isCustomerName);
    });
  }, [transactionalAccounts]);

  const getCashBankAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      return t.code.startsWith('111') ||
        t.name.toLowerCase().includes('cash') ||
        t.name.toLowerCase().includes('bank');
    });
  }, [transactionalAccounts]);

  const getPaymentDetailAccounts = useCallback(() => {
    // Payment detail lines are operational debit accounts (exclude cash/bank payment source itself)
    return transactionalAccounts.filter((t) => !t.code.startsWith('111'));
  }, [transactionalAccounts]);

  const getReceiptDetailAccounts = useCallback(() => {
    // Receipt detail lines are operational credit accounts (exclude cash/bank destination itself)
    return transactionalAccounts.filter((t) => !t.code.startsWith('111'));
  }, [transactionalAccounts]);

  const getPurchaseReturnAccounts = useCallback(() => {
    const matched = transactionalAccounts.filter(
      (t) => t.reportRole === 'CONTRA_PURCHASE' || t.code === '5210002' || t.name.toLowerCase().includes('purchase return')
    );
    if (matched.length > 0) return matched;
    return transactionalAccounts.filter((t) => t.code.startsWith('52'));
  }, [transactionalAccounts]);

  const getSalesReturnAccounts = useCallback(() => {
    const matched = transactionalAccounts.filter(
      (t) => t.reportRole === 'CONTRA_REVENUE' || t.code === '4110002' || t.name.toLowerCase().includes('sales return')
    );
    if (matched.length > 0) return matched;
    return transactionalAccounts.filter((t) => t.code.startsWith('41'));
  }, [transactionalAccounts]);

  const getJournalAccounts = useCallback(() => {
    return transactionalAccounts;
  }, [transactionalAccounts]);

  const value = useMemo(
    () => ({
      accounts,
      transactionalAccounts,
      loading,
      error,
      refetchAccounts: fetchAccounts,
      getPurchaseAccounts,
      getSupplierAccounts,
      getSalesAccounts,
      getCustomerAccounts,
      getCashBankAccounts,
      getPaymentDetailAccounts,
      getReceiptDetailAccounts,
      getPurchaseReturnAccounts,
      getSalesReturnAccounts,
      getJournalAccounts,
    }),
    [
      accounts,
      transactionalAccounts,
      loading,
      error,
      fetchAccounts,
      getPurchaseAccounts,
      getSupplierAccounts,
      getSalesAccounts,
      getCustomerAccounts,
      getCashBankAccounts,
      getPaymentDetailAccounts,
      getReceiptDetailAccounts,
      getPurchaseReturnAccounts,
      getSalesReturnAccounts,
      getJournalAccounts,
    ]
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccounts() {
  const context = useContext(AccountContext);
  if (!context) {
    throw new Error('useAccounts must be used within an AccountProvider');
  }
  return context;
}
