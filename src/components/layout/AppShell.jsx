import { useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import Header from './Header';
import { getSidebarCollapsed, setSidebarCollapsed } from '../../storage/uiStorage.js';
import { purgeLegacyBusinessKeys } from '../../storage/storagePolicy.js';

export const pageTitles = {
  main: 'Dashboard',
  dashboard: 'Dashboard',
  coa: 'Chart of Accounts',
  stockids: 'Chart of Stocks',
  payment: 'Payment Voucher',
  receipt: 'Receipt Voucher',
  journal: 'Journal Voucher',
  purchase: 'Purchase Invoice',
  sales: 'Sales Invoice',
  returns: 'Sales / Purchase Return',
  inventory: 'Stock Quantity Report',
  stock_quantity_report: 'Stock Quantity Report',
  ledger: 'General Ledger',
  trial: 'Trial Balance',
  pl: 'Profit & Loss',
  profit_loss: 'Profit & Loss',
  balance: 'Balance Sheet',
  balance_sheet: 'Balance Sheet',
  reports: 'Sales Report - Itemwise',
  sales_report: 'Sales Report - Itemwise',
  purchase_report: 'Purchase Report - Itemwise',
  users: 'User Rights',
};

export default function AppShell({
  activeScreen,
  onNavigate,
  onBackup,
  isMenuOpen,
  setIsMenuOpen,
  children,
}) {
  useEffect(() => {
    purgeLegacyBusinessKeys();
  }, []);

  const [isCollapsed, setIsCollapsed] = useState(() => getSidebarCollapsed());

  useEffect(() => {
    setSidebarCollapsed(isCollapsed);
  }, [isCollapsed]);

  const currentTitle = pageTitles[activeScreen] || 'Dashboard';

  return (
    <div className="app-shell">
      <Sidebar
        activeScreen={activeScreen}
        onNavigate={onNavigate}
        onBackup={onBackup}
        isMenuOpen={isMenuOpen}
        isCollapsed={isCollapsed}
        onToggleCollapse={() => setIsCollapsed((prev) => !prev)}
      />
      <div
        className={`shade ${isMenuOpen ? 'show' : ''}`}
        id="shade"
        onClick={() => setIsMenuOpen(false)}
      ></div>
      <main className={`main ${isCollapsed ? 'collapsed' : ''}`}>
        <Header
          title={currentTitle}
          onOpenMenu={() => setIsMenuOpen(true)}
          isCollapsed={isCollapsed}
          onToggleCollapse={() => setIsCollapsed((prev) => !prev)}
          onNavigate={onNavigate}
        />
        <div className="app-content-container">{children}</div>
      </main>
    </div>
  );
}
