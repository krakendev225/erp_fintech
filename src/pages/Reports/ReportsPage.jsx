import Panel from '../../components/ui/Panel';
import {
  ShoppingBag,
  ShoppingCart,
  BarChart2,
  Package,
  BookOpen,
  Scale,
  TrendingUp,
  Building2,
} from 'lucide-react';

export default function ReportsPage({ onNavigate }) {
  const reports = [
    { id: 'sales_report', title: 'Sales Report', subtitle: 'Itemwise & customer sales analytics', icon: ShoppingBag },
    { id: 'purchase_report', title: 'Purchase Report', subtitle: 'Supplier procurement & itemwise purchases', icon: ShoppingCart },
    { id: 'stock_qty_report', title: 'Stock Quantity Report', subtitle: 'Detailed In/Out movement & stock balances', icon: BarChart2 },
    { id: 'inventory', title: 'Inventory Valuation', subtitle: 'Master SKU list & real-time valuation', icon: Package },
    { id: 'ledger', title: 'General Ledger', subtitle: 'Account transaction register & drilldowns', icon: BookOpen },
    { id: 'trial', title: 'Trial Balance', subtitle: 'Summary of all debit and credit balances', icon: Scale },
    { id: 'profit_loss', title: 'Profit & Loss', subtitle: 'Comprehensive financial performance statement', icon: TrendingUp },
    { id: 'balance_sheet', title: 'Balance Sheet', subtitle: 'Executive financial position statement', icon: Building2 },
  ];

  return (
    <section className="page active">
      <Panel title="Executive Financial & Operational Reports">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '16px',
            padding: '8px 0',
          }}
        >
          {reports.map((rep) => (
            <div
              key={rep.id}
              onClick={() => onNavigate && onNavigate(rep.id)}
              style={{
                background: '#FFFFFF',
                border: '1px solid #E7E3DC',
                borderRadius: '8px',
                padding: '18px 20px',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = '#C27A4E';
                e.currentTarget.style.transform = 'translateY(-1px)';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(28, 22, 20, 0.06)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = '#E7E3DC';
                e.currentTarget.style.transform = 'none';
                e.currentTarget.style.boxShadow = '0 1px 2px rgba(0,0,0,0.03)';
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '8px',
                  background: '#FAF2EC',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '22px',
                  flexShrink: 0,
                }}
              >
                <rep.icon size={22} color="#A96841" />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: '600', fontSize: '14px', color: '#1A1716', marginBottom: '3px' }}>
                  {rep.title}
                </div>
                <div style={{ fontSize: '12px', color: '#88807B', lineHeight: '1.3' }}>
                  {rep.subtitle}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </section>
  );
}
