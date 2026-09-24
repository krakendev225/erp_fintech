import { useState, useRef } from 'react';
import { Save, X, Trash2, Download, Upload } from 'lucide-react';
import {
  clearAllOrganizationData,
  exportAllData,
  importAllData,
} from '../../utils/organizationSetupHelper.js';

export default function BackupModal({ isOpen, onClose, onDataReset }) {
  const [statusMessage, setStatusMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  const handleExport = () => {
    try {
      const dataStr = exportAllData();
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `pehnawa_erp_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setStatusMessage('Backup exported successfully.');
      setIsError(false);
    } catch (err) {
      setStatusMessage('Export failed: ' + err.message);
      setIsError(true);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result;
        importAllData(content);
        setStatusMessage('Backup restored successfully! Refreshing...');
        setIsError(false);
        if (onDataReset) onDataReset();
        setTimeout(() => {
          window.location.reload();
        }, 800);
      } catch (err) {
        setStatusMessage('Restore failed: Invalid JSON backup file.');
        setIsError(true);
      }
    };
    reader.readAsText(file);
  };

  const handleResetToClean = () => {
    const confirmed = window.confirm(
      '⚠️ Notice: This will clear local browser cache, unsaved form drafts, and legacy client-side storage keys. PostgreSQL database records are preserved.\n\nProceed with resetting client storage?'
    );
    if (!confirmed) return;

    clearAllOrganizationData();
    setStatusMessage('Local client storage cleared successfully.');
    setIsError(false);
    if (onDataReset) onDataReset();
    setTimeout(() => {
      window.location.reload();
    }, 800);
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(28, 22, 20, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '10px',
          width: '520px',
          maxWidth: '92%',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
          border: '1px solid var(--border-subtle)',
          overflow: 'hidden',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            background: 'var(--bg-sidebar)',
            color: '#FFFFFF',
            padding: '14px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid var(--border-sidebar)',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', letterSpacing: '0.01em', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Save size={16} /> Backup, Restore & Organization Setup
          </h3>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'rgba(255, 255, 255, 0.7)',
              fontSize: '18px',
              cursor: 'pointer',
              fontWeight: 'bold',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {statusMessage && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '6px',
                fontSize: '12px',
                background: isError ? 'var(--danger-bg)' : 'var(--success-bg)',
                color: isError ? 'var(--danger)' : 'var(--success)',
                border: `1px solid ${isError ? 'var(--danger-border)' : 'var(--success-border)'}`,
              }}
            >
              {statusMessage}
            </div>
          )}

          {/* Section 1: Fresh Organization Setup */}
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '8px',
              padding: '14px',
            }}
          >
            <div style={{ fontWeight: '700', fontSize: '13px', color: 'var(--text-heading)', marginBottom: '4px' }}>
              Clear All Seeded Data (New Organization Setup)
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '0 0 10px 0', lineHeight: '1.4' }}>
              Deletes all sample vouchers, sales/purchase invoices, inventory items, and mock accounts, leaving standard COA heads ready for your business.
            </p>
            <button
              className="btn btn-sm"
              onClick={handleResetToClean}
              style={{
                background: 'var(--danger)',
                color: '#fff',
                fontWeight: '600',
                padding: '6px 12px',
                fontSize: '11.5px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Trash2 size={13} /> Delete All Seed Data & Reset Clean
            </button>
          </div>

          {/* Section 2: Backup & Restore */}
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '8px',
              padding: '14px',
            }}
          >
            <div style={{ fontWeight: '700', fontSize: '13px', color: 'var(--text-heading)', marginBottom: '4px' }}>
              Export & Restore Backups
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '0 0 10px 0', lineHeight: '1.4' }}>
              Save a local snapshot of all accounting, stock, and voucher data, or restore from a previous JSON backup file.
            </p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                className="btn btn-sm"
                onClick={handleExport}
                style={{
                  background: 'var(--primary)',
                  color: '#fff',
                  fontWeight: '600',
                  padding: '6px 12px',
                  fontSize: '11.5px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Download size={13} /> Download Backup (.json)
              </button>
              <button
                className="btn btn-sm light"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  fontWeight: '600',
                  padding: '6px 12px',
                  fontSize: '11.5px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Upload size={13} /> Restore from Backup
              </button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".json,application/json"
                style={{ display: 'none' }}
              />
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            background: 'var(--bg-subtle)',
            borderTop: '1px solid var(--border-subtle)',
            padding: '10px 18px',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <button className="btn btn-sm light" onClick={onClose} style={{ padding: '6px 16px' }}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
