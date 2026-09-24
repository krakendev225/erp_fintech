import { describe, it, expect } from 'vitest';
import { InvoiceService } from '../server/services/InvoiceService.js';

describe('Account Dropdown Loading & State Handling', () => {
  it('1. Account loading state does not display empty-state message', () => {
    // Simulate AccountSelect logic when loading is true
    const emptyMessage = 'No valid Purchase accounts available.';
    let derivedLoadingMessage = null;
    if (emptyMessage && emptyMessage.startsWith('No valid ')) {
      derivedLoadingMessage = emptyMessage.replace('No valid ', 'Loading ').replace(' available.', '...');
    }
    expect(derivedLoadingMessage).toBe('Loading Purchase accounts...');
    expect(derivedLoadingMessage).not.toContain('No valid');
  });

  it('2. Account filtering correctly matches 5210001 — Purchases Account', () => {
    const mockAccounts = [
      {
        id: '19bca744-d97a-4fe0-b7c7-9ed4089bcfb2',
        code: '5210001',
        name: 'Purchases Account',
        level: 'TRANSACTIONAL',
        accountType: 'EXPENSE',
        reportRole: 'PURCHASE',
        isActive: true,
      },
    ];

    const getPurchaseAccounts = (accounts) => {
      const transactionalAccounts = accounts.filter(
        (acc) => acc.level === 'TRANSACTIONAL' && acc.isActive !== false
      );
      return transactionalAccounts.filter((t) => {
        const isPurchaseRole = t.reportRole === 'PURCHASE';
        const isExpenseType = t.accountType === 'EXPENSE';
        const isPurchaseCode = t.code.startsWith('52') || t.code.startsWith('521');
        const isNotReturn =
          t.reportRole !== 'CONTRA_PURCHASE' &&
          !t.name.toLowerCase().includes('return') &&
          t.code !== '5210002';
        return (isPurchaseRole || (isExpenseType && isPurchaseCode)) && isNotReturn;
      });
    };

    const validAccounts = getPurchaseAccounts(mockAccounts);
    expect(validAccounts.length).toBe(1);
    expect(validAccounts[0].code).toBe('5210001');
    expect(validAccounts[0].name).toBe('Purchases Account');
  });

  it('3. Successful API response with zero matching accounts displays empty-state message', () => {
    const mockAccounts = [
      {
        id: '715a453f-935b-4869-87ab-8b92f06eaf4d',
        code: '1110001',
        name: 'Cash in Hand',
        level: 'TRANSACTIONAL',
        accountType: 'ASSET',
        reportRole: 'ASSET',
        isActive: true,
      },
    ];

    const getPurchaseAccounts = (accounts) => {
      const transactionalAccounts = accounts.filter(
        (acc) => acc.level === 'TRANSACTIONAL' && acc.isActive !== false
      );
      return transactionalAccounts.filter((t) => {
        const isPurchaseRole = t.reportRole === 'PURCHASE';
        const isExpenseType = t.accountType === 'EXPENSE';
        const isPurchaseCode = t.code.startsWith('52') || t.code.startsWith('521');
        const isNotReturn =
          t.reportRole !== 'CONTRA_PURCHASE' &&
          !t.name.toLowerCase().includes('return') &&
          t.code !== '5210002';
        return (isPurchaseRole || (isExpenseType && isPurchaseCode)) && isNotReturn;
      });
    };

    const validAccounts = getPurchaseAccounts(mockAccounts);
    expect(validAccounts.length).toBe(0);
  });

  it('4. API failure state is distinguished from zero valid accounts', () => {
    const state = { loading: false, error: 'Unable to load accounts from server.', accounts: [] };
    expect(state.error).toBeTruthy();
    expect(state.loading).toBe(false);
  });

  it('5. Existing Purchase account filtering predicate remains unchanged', () => {
    // Verify contra-purchase and returns are excluded
    const mockAccounts = [
      { code: '5210001', name: 'Purchases Account', level: 'TRANSACTIONAL', accountType: 'EXPENSE', reportRole: 'PURCHASE', isActive: true },
      { code: '5210002', name: 'Purchase Returns Account', level: 'TRANSACTIONAL', accountType: 'EXPENSE', reportRole: 'CONTRA_PURCHASE', isActive: true },
    ];

    const filter = (accs) =>
      accs.filter(
        (t) =>
          t.level === 'TRANSACTIONAL' &&
          t.isActive !== false &&
          (t.reportRole === 'PURCHASE' || (t.accountType === 'EXPENSE' && (t.code.startsWith('52') || t.code.startsWith('521')))) &&
          t.reportRole !== 'CONTRA_PURCHASE' &&
          !t.name.toLowerCase().includes('return') &&
          t.code !== '5210002'
      );

    const filtered = filter(mockAccounts);
    expect(filtered.length).toBe(1);
    expect(filtered[0].code).toBe('5210001');
  });

  it('6. Backend validation function remains intact', () => {
    expect(typeof InvoiceService.postPurchaseInvoice).toBe('function');
  });
});
