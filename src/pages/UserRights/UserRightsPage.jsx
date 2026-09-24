import { useState } from 'react';
import { UserPlus, LogOut } from 'lucide-react';
import Panel from '../../components/ui/Panel';

export default function UserRightsPage({ onNavigate }) {
  const [users, setUsers] = useState([
    { id: 1, user: 'Admin', role: 'Executive Administrator', sales: true, purchase: true, accounts: true, reports: true },
    { id: 2, user: 'Cashier', role: 'Front-desk Cashier', sales: true, purchase: false, accounts: false, reports: true },
    { id: 3, user: 'InventoryMgr', role: 'Store & Inventory Supervisor', sales: false, purchase: true, accounts: false, reports: true },
  ]);

  return (
    <section className="page active">
      <Panel title="User Rights & Role Management">
        {/* Top bar */}
        <div className="erp-filter-bar">
          <div style={{ fontWeight: '600', fontSize: '13px', color: '#1A1716' }}>
            System Access Control List
          </div>
          <div style={{ display: 'flex', gap: '8px', marginLeft: 'auto' }}>
            <button className="erp-btn-primary" onClick={() => alert('New User feature')}>
              <UserPlus size={14} /> Add User
            </button>
            {onNavigate && (
              <button className="erp-btn-secondary" onClick={() => onNavigate('main')}>
                <LogOut size={14} /> Exit
              </button>
            )}
          </div>
        </div>

        {/* Tip banner */}
        <div className="erp-tip-banner">
          <div>Role-based access permissions across financial, sales, procurement, and report modules.</div>
          <div><strong>{users.length}</strong> active user profile(s)</div>
        </div>

        {/* Table */}
        <div className="tablewrap" style={{ background: '#fff' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '18%' }}>User</th>
                <th style={{ width: '30%' }}>Role</th>
                <th style={{ width: '13%', textAlign: 'center' }}>Sales</th>
                <th style={{ width: '13%', textAlign: 'center' }}>Purchase</th>
                <th style={{ width: '13%', textAlign: 'center' }}>Accounts</th>
                <th style={{ width: '13%', textAlign: 'center' }}>Reports</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: '600' }}>
                    <span className="erp-type-badge">{u.user}</span>
                  </td>
                  <td style={{ fontWeight: '500', color: '#4A4441' }}>{u.role}</td>
                  <td style={{ textAlign: 'center' }}>
                    {u.sales ? <span style={{ color: '#10B981', fontWeight: 'bold' }}>✓</span> : <span style={{ color: '#88807B' }}>—</span>}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {u.purchase ? <span style={{ color: '#10B981', fontWeight: 'bold' }}>✓</span> : <span style={{ color: '#88807B' }}>—</span>}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {u.accounts ? <span style={{ color: '#10B981', fontWeight: 'bold' }}>✓</span> : <span style={{ color: '#88807B' }}>—</span>}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {u.reports ? <span style={{ color: '#10B981', fontWeight: 'bold' }}>✓</span> : <span style={{ color: '#88807B' }}>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </section>
  );
}
