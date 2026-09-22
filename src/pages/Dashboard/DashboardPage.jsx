import { useState, useEffect } from 'react';
import {
  TrendingUp,
  Wallet,
  Package,
  ShoppingBag,
  FileText,
  Landmark,
  FileSpreadsheet,
  Receipt,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import { reportsApi } from '../../api/reports.js';
import { transformPostgresAccountsToCOATree } from '../../storage/coaStorage.js';
import { calculateProfitAndLoss, formatCurrency } from '../../utils/financialReportHelper.js';

export default function DashboardPage({ onNavigate }) {
  const [salesInvoices, setSalesInvoices] = useState([]);
  const [cashBalance, setCashBalance] = useState(0);
  const [stockItemCount, setStockItemCount] = useState(0);
  const [netProfit, setNetProfit] = useState(0);
  const [todaySales, setTodaySales] = useState(0);
  const [todayInvoiceCount, setTodayInvoiceCount] = useState(0);
  const [profitMargin, setProfitMargin] = useState('0.0');
  const [lowStockItems, setLowStockItems] = useState([]);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        const todayIso = new Date().toISOString().split('T')[0];
        const yearStartIso = `${new Date().getFullYear()}-01-01`;

        const [invoices, ledger, items, movements, pgAccounts] = await Promise.all([
          reportsApi.getSalesInvoices(),
          reportsApi.getAllLedgerEntries(),
          reportsApi.getStockItems(),
          reportsApi.getStockMovements(),
          reportsApi.getAccounts(),
        ]);

        const invs = invoices || [];
        const entries = ledger || [];
        const masterItems = items || [];
        const movs = movements || [];
        const accounts = pgAccounts || [];

        setSalesInvoices(invs);

        // Today's sales (Application ISO date YYYY-MM-DD rule)
        const todayInvoices = invs.filter((inv) => inv.voucherDate && inv.voucherDate.startsWith(todayIso));
        const todaySum = todayInvoices.reduce(
          (sum, inv) => sum + (Number(inv.totalAmount) || 0),
          0
        );
        setTodaySales(todaySum);
        setTodayInvoiceCount(todayInvoices.length);

        // Cash in Hand balance from PostgreSQL ledger
        const cashAcc = accounts.find((a) => a.code === '1110001');
        const cashAccId = cashAcc ? cashAcc.id : '1110001';
        let cashSum = 0;
        entries.forEach((entry) => {
          if (entry.accountId === cashAccId || entry.accountCode === '1110001') {
            cashSum += (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
          }
        });
        setCashBalance(cashSum);

        // Active stock items count
        setStockItemCount(masterItems.length);

        // Stock quantity lookup map from StockMovement
        const stockQtyMap = {};
        masterItems.forEach((item) => {
          stockQtyMap[item.id] = Number(item.openingQuantity) || 0;
          if (item.itemCode) stockQtyMap[item.itemCode] = Number(item.openingQuantity) || 0;
        });

        movs.forEach((m) => {
          const key = m.itemId || m.itemCode;
          if (key && stockQtyMap[key] !== undefined) {
            stockQtyMap[key] += (Number(m.quantityIn) || 0) - (Number(m.quantityOut) || 0);
          }
        });

        const computedLowStock = masterItems
          .filter((item) => item.isActive !== false)
          .map((item) => {
            const qty = stockQtyMap[item.id] !== undefined ? stockQtyMap[item.id] : (stockQtyMap[item.itemCode] || 0);
            const threshold = Number(item.minQty || item.minQuantity || item.reorderLevel || 5);
            return {
              ...item,
              currentQty: qty,
              threshold,
            };
          })
          .filter((item) => item.currentQty <= item.threshold);

        setLowStockItems(computedLowStock);

        // P&L and profit margin calculation
        const coaTree = transformPostgresAccountsToCOATree(accounts);
        const pl = calculateProfitAndLoss(coaTree, entries, yearStartIso, todayIso);
        setNetProfit(pl.netProfitOrLoss);

        const grossSalesRevenue = Number(pl.income?.grossSales || pl.totalRevenue || 0);
        if (grossSalesRevenue > 0) {
          const margin = ((pl.netProfitOrLoss / grossSalesRevenue) * 100).toFixed(1);
          setProfitMargin(margin);
        } else {
          setProfitMargin('0.0');
        }
      } catch (err) {
        console.error('Error loading Dashboard metrics from PostgreSQL:', err);
      }
    };

    loadDashboardData();
  }, []);

  const recentSales = salesInvoices.slice(-6).reverse();

  return (
    <section className="page active">
      {/* 1. KPI Metric Cards (Top 4-Grid) */}
      <div className="cards">
        {/* Today's Sales */}
        <Card
          title="Today's Sales"
          prefix="Rs."
          value={formatCurrency(todaySales)}
          icon={<ShoppingBag size={18} strokeWidth={2} />}
          footer={
            <span style={{ fontSize: '11.5px', color: '#88807B' }}>
              {todayInvoiceCount} {todayInvoiceCount === 1 ? 'invoice' : 'invoices'} today
            </span>
          }
        />

        {/* Cash in Hand */}
        <Card
          title="Cash in Hand"
          prefix="Rs."
          value={formatCurrency(cashBalance)}
          icon={<Wallet size={18} strokeWidth={2} />}
          footer={
            <span
              style={{
                fontSize: '11px',
                color: '#15803D',
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                padding: '2px 7px',
                borderRadius: '4px',
                fontWeight: '600',
              }}
            >
              Reconciled
            </span>
          }
        />

        {/* Stock Items */}
        <Card
          title="Stock Items"
          value={`${stockItemCount} Products`}
          icon={<Package size={18} strokeWidth={2} />}
          footer={
            lowStockItems.length > 0 ? (
              <span
                style={{
                  fontSize: '11px',
                  color: '#B45309',
                  background: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  padding: '2px 7px',
                  borderRadius: '4px',
                  fontWeight: '600',
                }}
              >
                {lowStockItems.length} Low Stock {lowStockItems.length === 1 ? 'Alert' : 'Alerts'}
              </span>
            ) : (
              <span
                style={{
                  fontSize: '11px',
                  color: '#15803D',
                  background: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  padding: '2px 7px',
                  borderRadius: '4px',
                  fontWeight: '600',
                }}
              >
                0 Low Stock Alerts
              </span>
            )
          }
        />

        {/* Net Profit (YTD) */}
        <Card
          title="Net Profit (YTD)"
          prefix="Rs."
          value={formatCurrency(netProfit)}
          icon={<TrendingUp size={18} strokeWidth={2} />}
          footer={
            <span style={{ fontSize: '11.5px', color: '#88807B' }}>
              Margin: {profitMargin}%
            </span>
          }
        />
      </div>

      {/* 2. Rebalanced 12-Column Main Content Layout (8-col / 4-col) */}
      <div className="dashboard-grid">
        {/* Left Section (8 Columns): Recent Sales Invoices */}
        <div className="recent-sales-panel">
          <div className="recent-sales-header">
            <div>
              <h3>Recent Sales Invoices</h3>
              <p>Showing today's real-time counter sales</p>
            </div>
            <span className="live-badge">
              <span className="live-dot"></span>
              Live Counter
            </span>
          </div>

          <div className="sales-table-wrap">
            <table className="sales-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Time</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th style={{ textAlign: 'right' }}>Amount (Rs.)</th>
                  <th>Payment</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentSales.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ padding: 0 }}>
                      <div className="sales-empty-state">
                        <div className="empty-icon-circle">
                          <Receipt size={18} strokeWidth={1.8} />
                        </div>
                        <h4 className="empty-heading">No sales invoices recorded today</h4>
                        <p className="empty-subtext">
                          Counter sales and draft bills created today will appear here.
                        </p>
                        <button
                          className="empty-cta-btn"
                          type="button"
                          onClick={() => onNavigate('sales')}
                        >
                          + New Sales Invoice
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  recentSales.map((inv) => (
                    <tr
                      key={inv.voucherNo || inv.id}
                      onClick={() =>
                        onNavigate('sales', { targetVoucherNo: inv.voucherNo })
                      }
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ fontWeight: '700', color: 'var(--primary)' }}>
                        {inv.voucherNo}
                      </td>
                      <td style={{ fontSize: '12px', color: '#88807B' }}>
                        {inv.voucherDate}
                      </td>
                      <td style={{ fontWeight: '500' }}>
                        {inv.customerAccountName || inv.customerName || 'Walk-in Customer'}
                      </td>
                      <td style={{ fontSize: '12px', color: '#4A4441' }}>
                        {(inv.lines && inv.lines.length) || inv.totalQuantity || 1} pcs
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: '700',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatCurrency(inv.totalAmount)}
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: '600',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            background: '#F4F2EE',
                            color: '#4A4441',
                            border: '1px solid #E7E3DC',
                          }}
                        >
                          Cash / Counter
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: '600',
                            color: 'var(--success)',
                            background: 'var(--success-bg)',
                            border: '1px solid var(--success-border)',
                          }}
                        >
                          Posted
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Section (4 Columns): Quick Access & Low Stock Watchlist */}
        <div className="right-dashboard-stack">
          {/* Card 1: Quick Access Actions */}
          <div className="quick-access-panel">
            <div className="quick-access-header">
              <h3>Quick Access</h3>
              <span>Frequent Operations</span>
            </div>

            <div className="quick-grid">
              <button
                className="quick-tile"
                type="button"
                onClick={() => onNavigate('sales')}
              >
                <div className="quick-tile-top">
                  <FileText size={17} color="var(--primary)" strokeWidth={2} />
                  <ArrowRight size={13} color="#A09893" />
                </div>
                <div>
                  <div className="quick-tile-title">Sales Invoice</div>
                  <div className="quick-tile-sub">POS / counter billing</div>
                </div>
              </button>

              <button
                className="quick-tile"
                type="button"
                onClick={() => onNavigate('purchase')}
              >
                <div className="quick-tile-top">
                  <ShoppingBag size={17} color="var(--primary)" strokeWidth={2} />
                  <ArrowRight size={13} color="#A09893" />
                </div>
                <div>
                  <div className="quick-tile-title">Purchase Invoice</div>
                  <div className="quick-tile-sub">Stock purchase entry</div>
                </div>
              </button>

              <button
                className="quick-tile"
                type="button"
                onClick={() => onNavigate('coa')}
              >
                <div className="quick-tile-top">
                  <Landmark size={17} color="var(--primary)" strokeWidth={2} />
                  <ArrowRight size={13} color="#A09893" />
                </div>
                <div>
                  <div className="quick-tile-title">Chart of Accounts</div>
                  <div className="quick-tile-sub">4-level GL ledger</div>
                </div>
              </button>

              <button
                className="quick-tile"
                type="button"
                onClick={() => onNavigate('ledger')}
              >
                <div className="quick-tile-top">
                  <FileSpreadsheet size={17} color="var(--primary)" strokeWidth={2} />
                  <ArrowRight size={13} color="#A09893" />
                </div>
                <div>
                  <div className="quick-tile-title">General Ledger</div>
                  <div className="quick-tile-sub">Account audit entries</div>
                </div>
              </button>
            </div>
          </div>

          {/* Card 2: Low Stock Watchlist (Strictly Real State) */}
          <div className="watchlist-panel">
            <div className="watchlist-header">
              <h3>Low Stock Alerts</h3>
              {lowStockItems.length > 0 ? (
                <span className="watchlist-alert-pill critical">
                  {lowStockItems.length} {lowStockItems.length === 1 ? 'item' : 'items'} critical
                </span>
              ) : (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: '600',
                    color: '#15803D',
                    background: '#ECFDF5',
                    border: '1px solid #A7F3D0',
                    padding: '2.5px 8px',
                    borderRadius: '9999px',
                  }}
                >
                  Healthy
                </span>
              )}
            </div>

            {lowStockItems.length > 0 ? (
              <div className="watchlist-list">
                {lowStockItems.slice(0, 4).map((item) => (
                  <div className="watchlist-item" key={item.id || item.itemCode}>
                    <div>
                      <div className="watchlist-item-name">{item.itemName}</div>
                      <div className="watchlist-item-sku">
                        {item.itemCode}
                      </div>
                    </div>
                    <span
                      style={{
                        padding: '2.5px 8px',
                        fontSize: '11px',
                        fontWeight: '600',
                        borderRadius: '6px',
                        color: '#92400E',
                        background: '#FEF3C7',
                        border: '1px solid #FDE68A',
                        flexShrink: 0,
                      }}
                    >
                      {item.currentQty} {item.unit || 'Left'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: '22px 14px',
                  background: '#FAF8F5',
                  borderRadius: '8px',
                  border: '1px solid #EAE6E1',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CheckCircle2 size={20} color="#15803D" style={{ marginBottom: '6px' }} />
                <div style={{ fontSize: '12px', fontWeight: '600', color: '#4A4441' }}>
                  All stock levels normal
                </div>
                <div style={{ fontSize: '11px', color: '#88807B', marginTop: '2px' }}>
                  No products have reached their reorder threshold.
                </div>
              </div>
            )}

            <div className="watchlist-footer">
              <button
                className="watchlist-link"
                type="button"
                onClick={() => onNavigate('inventory')}
              >
                <span>View full inventory report</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
