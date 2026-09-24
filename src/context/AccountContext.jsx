import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { accountsApi } from '../api/accounts';
import { transformPostgresAccountsToCOATree, saveCOAData } from '../storage/coaStorage';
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
    if (accounts.length > 0) {
      return accounts.filter((acc) => acc.level === 'TRANSACTIONAL' && acc.isActive !== false);
    }
    const coa = loadCOAData();
    return (coa.transactionalAccounts || []).filter((acc) => acc.isActive !== false);
  }, [accounts]);

  // Contextual Selectors based on authoritative backend rules
  const getPurchaseAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const isPurchaseRole = t.reportRole === 'PURCHASE';
      const isExpenseType = t.accountType === 'EXPENSE';
      const isPurchaseCode = t.code.startsWith('52') || t.code.startsWith('521');
      const isNotReturn = t.reportRole !== 'CONTRA_PURCHASE' && !t.name.toLowerCase().includes('return') && t.code !== '5210002';
      return (isPurchaseRole || (isExpenseType && isPurchaseCode)) && isNotReturn;
    });
  }, [transactionalAccounts]);

  const getSupplierAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const isLiabilityType = t.accountType === 'LIABILITY' || t.reportRole === 'LIABILITY';
      const isPayableCode = t.code.startsWith('21') || t.code.startsWith('211');
      return isLiabilityType || isPayableCode;
    });
  }, [transactionalAccounts]);

  const getSalesAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const isRevenueRole = t.reportRole === 'REVENUE';
      const isIncomeType = t.accountType === 'INCOME';
      const isSalesCode = t.code.startsWith('41') || t.code.startsWith('411');
      const isNotReturn = t.reportRole !== 'CONTRA_REVENUE' && !t.name.toLowerCase().includes('return') && t.code !== '4110002';
      return (isRevenueRole || (isIncomeType && isSalesCode)) && isNotReturn;
    });
  }, [transactionalAccounts]);

  const getCustomerAccounts = useCallback(() => {
    return transactionalAccounts.filter((t) => {
      const isReceivablesCode = t.code.startsWith('113');
      const isAssetType = t.accountType === 'ASSET' || t.reportRole === 'ASSET';
      const isCustomerName = t.name.toLowerCase().includes('customer') ||
        t.name.toLowerCase().includes('receivable') ||
        t.name.toLowerCase().includes('debtor');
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
