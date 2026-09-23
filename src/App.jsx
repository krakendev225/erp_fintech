import { useState } from 'react';
import AppShell from './components/layout/AppShell';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { AccountProvider } from './context/AccountContext.jsx';
import LoginPage from './pages/Auth/LoginPage.jsx';

import DashboardPage from './pages/Dashboard/DashboardPage';
import ChartOfAccountsPage from './pages/ChartOfAccounts/ChartOfAccountsPage';
import ChartOfStocksPage from './pages/ChartOfStocks/ChartOfStocksPage';
import PaymentVoucherPage from './pages/PaymentVoucher/PaymentVoucherPage';
import ReceiptVoucherPage from './pages/ReceiptVoucher/ReceiptVoucherPage';
import JournalVoucherPage from './pages/JournalVoucher/JournalVoucherPage';
import PurchaseInvoicePage from './pages/PurchaseInvoice/PurchaseInvoicePage';
import SalesInvoicePage from './pages/SalesInvoice/SalesInvoicePage';
import ReturnsPage from './pages/Returns/ReturnsPage';
import StockQuantityReportPage from './pages/StockQuantityReport/StockQuantityReportPage';
import GeneralLedgerPage from './pages/GeneralLedger/GeneralLedgerPage';
import OpeningBalancesPage from './pages/OpeningBalances/OpeningBalancesPage';
import TrialBalancePage from './pages/TrialBalance/TrialBalancePage';
import ProfitLossPage from './pages/ProfitLoss/ProfitLossPage';
import BalanceSheetPage from './pages/BalanceSheet/BalanceSheetPage';
import SalesReportPage from './pages/SalesReport/SalesReportPage';
import PurchaseReportPage from './pages/PurchaseReport/PurchaseReportPage';
import UserManagementPage from './pages/UserManagement/UserManagementPage';
import BackupModal from './components/modals/BackupModal';

function MainContent() {
  const { isAuthenticated, loading } = useAuth();
  const [activeScreen, setActiveScreen] = useState('main');
  const [navigationParams, setNavigationParams] = useState({});
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'Inter, system-ui, sans-serif',
          color: '#665F5B',
          fontSize: '14px',
        }}
      >
        Initializing Pehnawa ERP Session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const handleNavigate = (screenId, params = {}) => {
    setActiveScreen(screenId);
    setNavigationParams(params || {});
    setIsMenuOpen(false);
    window.scrollTo(0, 0);
  };

  const handleSave = () => {
    setIsBackupOpen(true);
  };

  const renderScreen = () => {
    switch (activeScreen) {
      case 'main':
        return <DashboardPage onNavigate={handleNavigate} />;
      case 'coa':
        return <ChartOfAccountsPage onNavigate={handleNavigate} />;
      case 'stockids':
        return <ChartOfStocksPage />;
      case 'payment':
        return (
          <PaymentVoucherPage
            targetVoucherNo={navigationParams.targetVoucherNo}
            onSave={handleSave}
          />
        );
      case 'receipt':
        return (
          <ReceiptVoucherPage
            targetVoucherNo={navigationParams.targetVoucherNo}
            onSave={handleSave}
          />
        );
      case 'journal':
        return (
          <JournalVoucherPage
            targetVoucherNo={navigationParams.targetVoucherNo}
            onSave={handleSave}
          />
        );
      case 'purchase':
        return (
          <PurchaseInvoicePage
            targetVoucherNo={navigationParams.targetVoucherNo}
            onSave={handleSave}
          />
        );
      case 'sales':
        return (
          <SalesInvoicePage
            targetVoucherNo={navigationParams.targetVoucherNo}
            onSave={handleSave}
          />
        );
      case 'returns':
        return (
          <ReturnsPage
            targetVoucherNo={navigationParams.targetVoucherNo}
            defaultTab={navigationParams.returnTab}
            onSave={handleSave}
          />
        );
      case 'inventory':
      case 'stock_quantity_report':
        return <StockQuantityReportPage onNavigate={handleNavigate} />;
      case 'opening_balances':
      case 'opening_balance':
        return <OpeningBalancesPage />;
      case 'ledger':
        return (
          <GeneralLedgerPage
            onNavigate={handleNavigate}
            targetAccountId={navigationParams.targetAccountId}
            targetFromDate={navigationParams.targetFromDate}
            targetToDate={navigationParams.targetToDate}
          />
        );
      case 'trial':
        return <TrialBalancePage onNavigate={handleNavigate} />;
      case 'pl':
      case 'profit_loss':
        return <ProfitLossPage onNavigate={handleNavigate} />;
      case 'balance':
      case 'balance_sheet':
        return <BalanceSheetPage onNavigate={handleNavigate} />;
      case 'reports':
      case 'sales_report':
        return <SalesReportPage onNavigate={handleNavigate} />;
      case 'purchase_report':
        return <PurchaseReportPage onNavigate={handleNavigate} />;
      case 'users':
        return <UserManagementPage />;
      default:
        return <DashboardPage onNavigate={handleNavigate} />;
    }
  };

  return (
    <AppShell
      activeScreen={activeScreen}
      onNavigate={handleNavigate}
      onBackup={handleSave}
      isMenuOpen={isMenuOpen}
      setIsMenuOpen={setIsMenuOpen}
    >
      {renderScreen()}
      <BackupModal
        isOpen={isBackupOpen}
        onClose={() => setIsBackupOpen(false)}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AccountProvider>
        <MainContent />
      </AccountProvider>
    </AuthProvider>
  );
}
