import { useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import Header from './Header';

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
  const [isCollapsed, setIsCollapsed] = useState(() => {
    const saved = localStorage.getItem('pehnawa_sidebar_collapsed');
    return saved !== null ? saved === 'true' : true; // Default to collapsible icon rail
  });

  useEffect(() => {
    localStorage.setItem('pehnawa_sidebar_collapsed', isCollapsed ? 'true' : 'false');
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
