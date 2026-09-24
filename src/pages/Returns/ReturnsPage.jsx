import { useState } from 'react';
import { ShoppingCart, ShoppingBag } from 'lucide-react';
import PurchaseReturnView from './PurchaseReturnView';
import SalesReturnView from './SalesReturnView';

export default function ReturnsPage({ defaultTab = 'purchase', targetVoucherNo }) {
  const [activeTab, setActiveTab] = useState(defaultTab || 'purchase'); // 'purchase' | 'sales'

  return (
    <section className="page active">
      {/* Return Subsystem Tab Bar */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          marginBottom: '16px',
          background: '#FFFFFF',
          padding: '6px',
          borderRadius: '8px',
          border: '1px solid #E7E3DC',
          width: 'fit-content',
        }}
      >
        <button
          className={activeTab === 'purchase' ? 'erp-btn-primary' : 'erp-btn-secondary'}
          onClick={() => setActiveTab('purchase')}
          style={{ padding: '8px 18px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <ShoppingCart size={14} /> Purchase Return (PRT)
        </button>
        <button
          className={activeTab === 'sales' ? 'erp-btn-primary' : 'erp-btn-secondary'}
          onClick={() => setActiveTab('sales')}
          style={{ padding: '8px 18px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <ShoppingBag size={14} /> Sales Return (SRT)
        </button>
      </div>

      {/* Active Return Screen */}
      {activeTab === 'purchase' ? (
        <PurchaseReturnView targetVoucherNo={targetVoucherNo} />
      ) : (
        <SalesReturnView targetVoucherNo={targetVoucherNo} />
      )}
    </section>
  );
}
