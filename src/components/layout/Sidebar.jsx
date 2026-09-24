import {
  LayoutDashboard,
  Landmark,
  Layers,
  CreditCard,
  Receipt,
  BookOpen,
  ShoppingBag,
  FileText,
  Undo2,
  FileSpreadsheet,
  Scale,
  TrendingUp,
  Building2,
  FileBarChart,
  ClipboardList,
  PackageCheck,
  ShieldCheck,
  Database,
  Shirt,
  Pin,
  PinOff,
} from 'lucide-react';

export default function Sidebar({
  activeScreen,
  onNavigate,
  onBackup,
  isMenuOpen,
  isCollapsed,
  onToggleCollapse,
}) {
  return (
    <aside
      className={`side ${isCollapsed ? 'collapsed' : ''} ${isMenuOpen ? 'open' : ''}`}
      id="side"
    >
      {/* Brand Header */}
      <div className="brand">
        <div className="brand-icon-box" title="Pehnawa Luxury Apparel">
          <img
            src="/assets/logo-icon.png"
            alt="Pehnawa Logo"
            onError={(e) => {
              e.target.onerror = null;
              e.target.src = '/assets/logo-icon.png.png';
            }}
            style={{ width: '28px', height: '28px', objectFit: 'contain' }}
          />
        </div>
        <div className="brand-info">
          <b>PEHNAWA</b>
          <small>Luxury Apparel ERP</small>
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            className="brand-pin-btn"
            onClick={onToggleCollapse}
            title={isCollapsed ? 'Pin sidebar open' : 'Collapse to icon rail'}
            aria-label="Toggle sidebar collapse mode"
          >
            {isCollapsed ? <Pin size={13} strokeWidth={2} /> : <PinOff size={13} strokeWidth={2} />}
          </button>
        )}
      </div>

      {/* Navigation Scrollable Body */}
      <div className="side-scroll">
        <div className="nav">
          <div className="grp">Overview</div>
          <button
            type="button"
            className={activeScreen === 'main' || activeScreen === 'dashboard' ? 'active' : ''}
            onClick={() => onNavigate('main')}
            title="Dashboard"
          >
            <span className="nav-icon">
              <LayoutDashboard size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Dashboard</span>
          </button>

          <div className="grp">Master / Setup</div>
          <button
            type="button"
            className={activeScreen === 'coa' ? 'active' : ''}
            onClick={() => onNavigate('coa')}
            title="Chart of Accounts"
          >
            <span className="nav-icon">
              <Landmark size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Chart of Accounts</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'stockids' ? 'active' : ''}
            onClick={() => onNavigate('stockids')}
            title="Chart of Stocks"
          >
            <span className="nav-icon">
              <Layers size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Chart of Stocks</span>
          </button>

          <div className="grp">Transactions</div>
          <button
            type="button"
            className={activeScreen === 'payment' ? 'active' : ''}
            onClick={() => onNavigate('payment')}
            title="Payment Voucher"
          >
            <span className="nav-icon">
              <CreditCard size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Payment Voucher</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'receipt' ? 'active' : ''}
            onClick={() => onNavigate('receipt')}
            title="Receipt Voucher"
          >
            <span className="nav-icon">
              <Receipt size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Receipt Voucher</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'journal' ? 'active' : ''}
            onClick={() => onNavigate('journal')}
            title="Journal Voucher"
          >
            <span className="nav-icon">
              <BookOpen size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Journal Voucher</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'purchase' ? 'active' : ''}
            onClick={() => onNavigate('purchase')}
            title="Purchase Invoice"
          >
            <span className="nav-icon">
              <ShoppingBag size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Purchase Invoice</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'sales' ? 'active' : ''}
            onClick={() => onNavigate('sales')}
            title="Sales Invoice"
          >
            <span className="nav-icon">
              <FileText size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Sales Invoice</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'returns' ? 'active' : ''}
            onClick={() => onNavigate('returns')}
            title="Sales / Purchase Return"
          >
            <span className="nav-icon">
              <Undo2 size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Sales / Purchase Return</span>
          </button>

          <div className="grp">Financial Accounts</div>
          <button
            type="button"
            className={
              activeScreen === 'opening_balances' || activeScreen === 'opening_balance'
                ? 'active'
                : ''
            }
            onClick={() => onNavigate('opening_balances')}
            title="Opening Balances"
          >
            <span className="nav-icon">
              <Scale size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Opening Balances</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'ledger' ? 'active' : ''}
            onClick={() => onNavigate('ledger')}
            title="General Ledger"
          >
            <span className="nav-icon">
              <FileSpreadsheet size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">General Ledger</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'trial' ? 'active' : ''}
            onClick={() => onNavigate('trial')}
            title="Trial Balance"
          >
            <span className="nav-icon">
              <Scale size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Trial Balance</span>
          </button>
          <button
            type="button"
            className={
              activeScreen === 'pl' || activeScreen === 'profit_loss' ? 'active' : ''
            }
            onClick={() => onNavigate('profit_loss')}
            title="Profit & Loss"
          >
            <span className="nav-icon">
              <TrendingUp size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Profit & Loss</span>
          </button>
          <button
            type="button"
            className={
              activeScreen === 'balance' || activeScreen === 'balance_sheet' ? 'active' : ''
            }
            onClick={() => onNavigate('balance_sheet')}
            title="Balance Sheet"
          >
            <span className="nav-icon">
              <Building2 size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Balance Sheet</span>
          </button>

          <div className="grp">Reports & Analytics</div>
          <button
            type="button"
            className={
              activeScreen === 'reports' || activeScreen === 'sales_report' ? 'active' : ''
            }
            onClick={() => onNavigate('sales_report')}
            title="Sales Reports"
          >
            <span className="nav-icon">
              <FileBarChart size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Sales Reports</span>
          </button>
          <button
            type="button"
            className={activeScreen === 'purchase_report' ? 'active' : ''}
            onClick={() => onNavigate('purchase_report')}
            title="Purchase Reports"
          >
            <span className="nav-icon">
              <ClipboardList size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Purchase Reports</span>
          </button>
          <button
            type="button"
            className={
              activeScreen === 'inventory' || activeScreen === 'stock_quantity_report'
                ? 'active'
                : ''
            }
            onClick={() => onNavigate('inventory')}
            title="Inventory Reports"
          >
            <span className="nav-icon">
              <PackageCheck size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Inventory Reports</span>
          </button>

          <div className="grp">Administration</div>
          <button
            type="button"
            className={activeScreen === 'users' ? 'active' : ''}
            onClick={() => onNavigate('users')}
            title="User Rights"
          >
            <span className="nav-icon">
              <ShieldCheck size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">User Rights</span>
          </button>
          <button
            type="button"
            onClick={onBackup}
            title="Backup / Restore"
          >
            <span className="nav-icon">
              <Database size={18} strokeWidth={2} />
            </span>
            <span className="nav-label">Backup / Restore</span>
          </button>
        </div>
      </div>

      {/* Sidebar Footer */}
      <div className="side-footer">
        <div className="status-badge" title="System Online">
          <span className="status-dot"></span>
          <span className="status-text">Online</span>
        </div>
        <span className="side-footer-meta">Main Branch • v1.2</span>
      </div>
    </aside>
  );
}
