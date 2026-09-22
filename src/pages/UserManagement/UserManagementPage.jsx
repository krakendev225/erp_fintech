import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { UserPlus, Shield, Key, UserX, AlertCircle, CheckCircle2 } from 'lucide-react';
import { apiClient } from '../../api/client';

export default function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // New user form state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUser, setNewUser] = useState({
    username: '',
    fullName: '',
    password: '',
    role: 'VIEWER',
  });

  // Password reset state
  const [resetModalUser, setResetModalUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get('/api/users');
      if (res && res.success) {
        setUsers(res.data);
      }
    } catch (err) {
      setError(err.message || 'Failed to load user accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await apiClient.post('/api/users', newUser);
      if (res && res.success) {
        setSuccess(`User account "${res.data.username}" created successfully.`);
        setShowCreateModal(false);
        setNewUser({ username: '', fullName: '', password: '', role: 'VIEWER' });
        fetchUsers();
      }
    } catch (err) {
      setError(err.message || 'Failed to create user account.');
    }
  };

  const handleRoleChange = async (userId, targetUsername, newRole) => {
    setError('');
    setSuccess('');
    try {
      const res = await apiClient.patch(`/api/users/${userId}/role`, { role: newRole });
      if (res && res.success) {
        setSuccess(`Role for "${targetUsername}" updated to ${newRole}.`);
        fetchUsers();
      }
    } catch (err) {
      setError(err.message || 'Failed to update user role.');
    }
  };

  const handleDeactivateUser = async (userId, targetUsername) => {
    if (!window.confirm(`Are you sure you want to deactivate user "${targetUsername}"? This will immediately revoke all their active sessions.`)) {
      return;
    }
    setError('');
    setSuccess('');
    try {
      const res = await apiClient.patch(`/api/users/${userId}/deactivate`);
      if (res && res.success) {
        setSuccess(`User account "${targetUsername}" deactivated.`);
        fetchUsers();
      }
    } catch (err) {
      setError(err.message || 'Failed to deactivate user.');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetModalUser) return;
    setError('');
    setSuccess('');
    try {
      const res = await apiClient.patch(`/api/users/${resetModalUser.id}/password`, { newPassword });
      if (res && res.success) {
        setSuccess(res.message || `Password reset for user "${resetModalUser.username}".`);
        setResetModalUser(null);
        setNewPassword('');
      }
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: 0 }}>User Rights & Account Management</h1>
          <p style={{ color: '#6b7280', margin: '4px 0 0 0' }}>Manage system accounts, assign RBAC roles, and enforce security policies.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#2563eb',
            color: '#fff',
            padding: '10px 16px',
            borderRadius: '6px',
            border: 'none',
            fontWeight: '600',
            cursor: 'pointer',
          }}
        >
          <UserPlus size={18} />
          Create New User
        </button>
      </div>

      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 16px', backgroundColor: '#fef2f2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 16px', backgroundColor: '#f0fdf4', color: '#166534', borderRadius: '6px', marginBottom: '16px' }}>
          <CheckCircle2 size={18} />
          <span>{success}</span>
        </div>
      )}

      {/* Users Table */}
      <div style={{ backgroundColor: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
              <th style={{ padding: '12px 16px', fontWeight: '600' }}>Username</th>
              <th style={{ padding: '12px 16px', fontWeight: '600' }}>Full Name</th>
              <th style={{ padding: '12px 16px', fontWeight: '600' }}>Role</th>
              <th style={{ padding: '12px 16px', fontWeight: '600' }}>Status</th>
              <th style={{ padding: '12px 16px', fontWeight: '600', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="5" style={{ padding: '24px', textAlign: 'center', color: '#6b7280' }}>Loading user accounts...</td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan="5" style={{ padding: '24px', textAlign: 'center', color: '#6b7280' }}>No user accounts found.</td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '12px 16px', fontWeight: '500' }}>
                    {u.username}
                    {u.id === currentUser?.id && <span style={{ marginLeft: '8px', fontSize: '12px', backgroundColor: '#dbeafe', color: '#1e40af', padding: '2px 6px', borderRadius: '4px' }}>You</span>}
                  </td>
                  <td style={{ padding: '12px 16px' }}>{u.fullName}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <select
                      value={u.role}
                      disabled={u.id === currentUser?.id || !u.isActive}
                      onChange={(e) => handleRoleChange(u.id, u.username, e.target.value)}
                      style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid #d1d5db', backgroundColor: u.id === currentUser?.id ? '#f3f4f6' : '#fff' }}
                    >
                      <option value="ADMIN">ADMIN</option>
                      <option value="ACCOUNTANT">ACCOUNTANT</option>
                      <option value="INVENTORY_MANAGER">INVENTORY_MANAGER</option>
                      <option value="VIEWER">VIEWER</option>
                    </select>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{
                      padding: '4px 8px',
                      borderRadius: '12px',
                      fontSize: '12px',
                      fontWeight: '600',
                      backgroundColor: u.isActive ? '#dcfce7' : '#fee2e2',
                      color: u.isActive ? '#15803d' : '#b91c1c'
                    }}>
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setResetModalUser(u)}
                        title="Reset Password"
                        style={{ padding: '6px', borderRadius: '4px', border: '1px solid #d1d5db', backgroundColor: '#fff', cursor: 'pointer' }}
                      >
                        <Key size={16} color="#4b5563" />
                      </button>
                      <button
                        type="button"
                        disabled={u.id === currentUser?.id || !u.isActive}
                        onClick={() => handleDeactivateUser(u.id, u.username)}
                        title="Deactivate Account"
                        style={{
                          padding: '6px',
                          borderRadius: '4px',
                          border: '1px solid #fee2e2',
                          backgroundColor: u.id === currentUser?.id || !u.isActive ? '#f9fafb' : '#fef2f2',
                          cursor: u.id === currentUser?.id || !u.isActive ? 'not-allowed' : 'pointer'
                        }}
                      >
                        <UserX size={16} color={u.id === currentUser?.id || !u.isActive ? '#9ca3af' : '#dc2626'} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create User Modal */}
      {showCreateModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: '#fff', borderRadius: '8px', padding: '24px', width: '400px', maxWidth: '90%' }}>
            <h2 style={{ margin: '0 0 16px 0', fontSize: '18px', fontWeight: 'bold' }}>Create New User Account</h2>
            <form onSubmit={handleCreateUser}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', marginBottom: '4px' }}>Username</label>
                <input
                  type="text"
                  required
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '4px', border: '1px solid #d1d5db', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', marginBottom: '4px' }}>Full Name</label>
                <input
                  type="text"
                  required
                  value={newUser.fullName}
                  onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '4px', border: '1px solid #d1d5db', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', marginBottom: '4px' }}>Initial Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '4px', border: '1px solid #d1d5db', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', marginBottom: '4px' }}>Role</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '4px', border: '1px solid #d1d5db', boxSizing: 'border-box' }}
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="ACCOUNTANT">ACCOUNTANT</option>
                  <option value="INVENTORY_MANAGER">INVENTORY_MANAGER</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={{ padding: '8px 16px', borderRadius: '4px', border: '1px solid #d1d5db', backgroundColor: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 16px', borderRadius: '4px', border: 'none', backgroundColor: '#2563eb', color: '#fff', fontWeight: '600', cursor: 'pointer' }}
                >
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetModalUser && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: '#fff', borderRadius: '8px', padding: '24px', width: '400px', maxWidth: '90%' }}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: 'bold' }}>Reset Password</h2>
            <p style={{ color: '#6b7280', fontSize: '14px', margin: '0 0 16px 0' }}>Setting new password for user <b>{resetModalUser.username}</b>.</p>
            <form onSubmit={handleResetPassword}>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', marginBottom: '4px' }}>New Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '4px', border: '1px solid #d1d5db', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setResetModalUser(null)}
                  style={{ padding: '8px 16px', borderRadius: '4px', border: '1px solid #d1d5db', backgroundColor: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 16px', borderRadius: '4px', border: 'none', backgroundColor: '#dc2626', color: '#fff', fontWeight: '600', cursor: 'pointer' }}
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
