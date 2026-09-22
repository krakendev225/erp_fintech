import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import Button from '../../components/ui/Button';
import { getAllTransactionalAccounts } from '../../storage/coaStorage';
import { loadVouchers, getNextVoucherNumber, syncVouchersFromPostgres } from '../../storage/voucherStorage';
import { vouchersApi } from '../../api/vouchers';
import { loadDraft, saveDraft, clearDraft } from '../../storage/draftStorage.js';

export default function JournalVoucherPage({ targetVoucherNo }) {
  const [allAccounts, setAllAccounts] = useState([]);
  const [isViewingSaved, setIsViewingSaved] = useState(false);

  const todayIso = new Date().toISOString().split('T')[0];

  const [date, setDate] = useState(todayIso);
  const [voucherNoPreview, setVoucherNoPreview] = useState('JV-000001');
  const [headerDescription, setHeaderDescription] = useState('');

  const [lines, setLines] = useState([
    { id: 1, accountId: '', description: '', debit: '', credit: '' },
    { id: 2, accountId: '', description: '', debit: '', credit: '' },
  ]);

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      try {
        const pgVouchers = await vouchersApi.getVouchers();
        syncVouchersFromPostgres(pgVouchers);

        if (!isMounted) return;
        const accountsList = getAllTransactionalAccounts();
        setAllAccounts(accountsList);

        if (targetVoucherNo) {
          const allSaved = loadVouchers();
          const found = allSaved.find(
            (v) => v.voucherNo === targetVoucherNo && v.voucherType === 'Journal Voucher'
          );
          if (found) {
            setDate(found.date);
            setVoucherNoPreview(found.voucherNo);
            setHeaderDescription(found.description || '');
            setLines(
              (found.lines || []).map((l, idx) => ({
                id: idx + 1,
                accountId: l.accountId,
                description: l.description || '',
                debit: l.debit ? String(l.debit) : '',
                credit: l.credit ? String(l.credit) : '',
              }))
            );
            setIsViewingSaved(true);
            return;
          }
        }

        setVoucherNoPreview(getNextVoucherNumber('JV'));
        setIsViewingSaved(false);
      } catch (err) {
        console.error('Error fetching vouchers:', err);
      }
    };

    loadData();
    return () => {
      isMounted = false;
    };
  }, [targetVoucherNo]);

  const totalDebit = lines.reduce((acc, line) => {
    const val = parseFloat(line.debit);
    return acc + (isNaN(val) ? 0 : val);
  }, 0);

  const totalCredit = lines.reduce((acc, line) => {
    const val = parseFloat(line.credit);
    return acc + (isNaN(val) ? 0 : val);
  }, 0);

  const difference = Math.abs(totalDebit - totalCredit);
  const isBalanced = totalDebit > 0 && totalCredit > 0 && difference < 0.0001;

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        accountId: '',
        description: '',
        debit: '',
        credit: '',
      },
    ]);
  };

  const handleRemoveLine = (index) => {
    if (lines.length <= 2) {
      alert('Journal Voucher must have at least two detail lines.');
      return;
    }
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleLineChange = (index, field, value) => {
    setLines((prev) => {
      const updated = [...prev];
      const current = { ...updated[index] };

      if (field === 'debit') {
        current.debit = value;
        if (parseFloat(value) > 0) {
          current.credit = ''; // Mutually exclusive
        }
      } else if (field === 'credit') {
        current.credit = value;
        if (parseFloat(value) > 0) {
          current.debit = ''; // Mutually exclusive
        }
      } else {
        current[field] = value;
      }

      updated[index] = current;
      return updated;
    });
  };

  const handleSave = async () => {
    try {
      if (!date) {
        alert('Voucher Date is required.');
        return;
      }
      if (!lines || lines.length < 2) {
        alert('Journal Voucher must have at least two detail lines.');
        return;
      }

      const validLines = [];
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (!l.accountId) {
          alert(`Line ${i + 1}: Account is required.`);
          return;
        }
        const accObj = allAccounts.find((a) => a.id === l.accountId || a.code === l.accountId);
        if (!accObj || !accObj.pgId) {
          alert(`Line ${i + 1}: Account PostgreSQL reference missing.`);
          return;
        }
        const dr = parseFloat(l.debit) || 0;
        const cr = parseFloat(l.credit) || 0;
        validLines.push({
          accountId: accObj.pgId,
          debit: dr,
          credit: cr,
          description: l.description ? l.description.trim() : (headerDescription.trim() || 'Journal Entry'),
        });
      }

      const payload = {
        voucherType: 'JV',
        voucherDate: date,
        description: headerDescription.trim() || null,
        lines: validLines,
      };

      const result = await vouchersApi.createVoucher(payload);
      clearDraft('journal_voucher_draft');
      const createdVoucher = result.voucher || result;
      const assignedNo = createdVoucher.voucherNumber || createdVoucher.voucherNo;

      const refreshedPg = await vouchersApi.getVouchers();
      syncVouchersFromPostgres(refreshedPg);

      alert(
        `Journal Voucher ${assignedNo} saved successfully!\n` +
          `Total Debit: Rs. ${Number(totalDebit).toLocaleString()} | Total Credit: Rs. ${Number(totalCredit).toLocaleString()}`
      );

      setHeaderDescription('');
      setLines([
        { id: 1, accountId: '', description: '', debit: '', credit: '' },
        { id: 2, accountId: '', description: '', debit: '', credit: '' },
      ]);
      setVoucherNoPreview(getNextVoucherNumber('JV'));
    } catch (err) {
      alert(`Validation Error: ${err.message}`);
    }
  };

  const handleClear = () => {
    setDate(todayIso);
    setHeaderDescription('');
    setLines([
      { id: 1, accountId: '', description: '', debit: '', credit: '' },
      { id: 2, accountId: '', description: '', debit: '', credit: '' },
    ]);
  };

  return (
    <section className="page active">
      <Panel title="Journal Voucher (JV)">
        {isViewingSaved && (
          <div className="erp-tip-banner" style={{ background: '#FAF2EC', borderColor: '#E7D5C7', color: '#A96841', marginBottom: '14px' }}>
            <div>📖 Loaded Saved Journal Voucher: <strong>{voucherNoPreview}</strong></div>
            <button
              className="erp-btn-secondary"
              onClick={handleClear}
              style={{ fontSize: '11px', padding: '4px 10px' }}
            >
              ➕ Create New Journal Voucher
            </button>
          </div>
        )}

        {/* Header Section */}
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #E7E3DC',
            borderRadius: '8px',
            padding: '16px',
            marginBottom: '16px',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '14px',
            }}
          >
            <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Voucher Date</span>
              <input
                type="date"
                className="erp-filter-input"
                style={{ width: '100%' }}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Voucher Type</span>
              <input
                type="text"
                className="erp-filter-readonly"
                style={{ width: '100%' }}
                readOnly
                value="Journal Voucher"
              />
            </div>
            <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Voucher No.</span>
              <input
                type="text"
                className="erp-filter-readonly"
                style={{ width: '100%', fontWeight: '600' }}
                readOnly
                value={voucherNoPreview}
              />
            </div>
            <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 2' }}>
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
              <input
                type="text"
                className="erp-filter-input"
                style={{ width: '100%' }}
                placeholder="e.g. Opening balances / Inter-account adjustment"
                value={headerDescription}
                onChange={(e) => setHeaderDescription(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Detail Lines Table */}
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #E7E3DC',
            borderRadius: '8px',
            padding: '16px',
            marginBottom: '16px',
          }}
        >
          <div style={{ fontWeight: '600', fontSize: '13px', color: '#1A1716', marginBottom: '12px' }}>
            Journal Detail Lines (Double-Entry Debit & Credit)
          </div>
          <div className="tablewrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th style={{ width: '32%' }}>Account Title</th>
                  <th style={{ width: '30%' }}>Description</th>
                  <th style={{ width: '16%', textAlign: 'right' }}>Debit (Rs.)</th>
                  <th style={{ width: '16%', textAlign: 'right' }}>Credit (Rs.)</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={line.id}>
                    <td>
                      <select
                        className="erp-filter-select"
                        style={{ width: '100%' }}
                        value={line.accountId}
                        onChange={(e) =>
                          handleLineChange(idx, 'accountId', e.target.value)
                        }
                      >
                        <option value="">-- Select Account --</option>
                        {allAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.id} — {acc.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        className="erp-filter-input"
                        style={{ width: '100%' }}
                        placeholder="Line description"
                        value={line.description}
                        onChange={(e) =>
                          handleLineChange(idx, 'description', e.target.value)
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="erp-filter-input"
                        style={{
                          width: '100%',
                          textAlign: 'right',
                          background: parseFloat(line.credit) > 0 ? '#F8F7F5' : '#FFFFFF',
                          fontVariantNumeric: 'tabular-nums',
                          fontWeight: parseFloat(line.debit) > 0 ? '600' : 'normal',
                        }}
                        placeholder="0.00"
                        value={line.debit}
                        disabled={parseFloat(line.credit) > 0}
                        onChange={(e) =>
                          handleLineChange(idx, 'debit', e.target.value)
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="erp-filter-input"
                        style={{
                          width: '100%',
                          textAlign: 'right',
                          background: parseFloat(line.debit) > 0 ? '#F8F7F5' : '#FFFFFF',
                          fontVariantNumeric: 'tabular-nums',
                          fontWeight: parseFloat(line.credit) > 0 ? '600' : 'normal',
                        }}
                        placeholder="0.00"
                        value={line.credit}
                        disabled={parseFloat(line.debit) > 0}
                        onChange={(e) =>
                          handleLineChange(idx, 'credit', e.target.value)
                        }
                      />
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        className="erp-btn-secondary"
                        onClick={() => handleRemoveLine(idx)}
                        disabled={lines.length <= 2}
                        title="Delete line"
                        style={{ padding: '4px 8px', color: '#EF4444' }}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: '12px' }}>
            <button className="erp-btn-secondary" onClick={handleAddLine}>
              ➕ Add Row
            </button>
          </div>
        </div>

        {/* Totals & Balancing Status Box */}
        <div className="erp-summary-footer" style={{ marginTop: '0', marginBottom: '16px' }}>
          <div>
            <div style={{ fontSize: '11px', color: '#88807B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Journal Balancing Status
            </div>
            <div
              style={{
                fontSize: '13px',
                fontWeight: '600',
                marginTop: '3px',
                color: isBalanced ? '#10B981' : '#EF4444',
              }}
            >
              {isBalanced
                ? '✓ Balanced Entry'
                : `⚠ Unbalanced (Difference: Rs. ${difference.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '16px' }}>
            <div className="erp-summary-pill">
              <span className="label">Total Debit:</span>
              <span className="value" style={{ color: '#10B981' }}>
                Rs. {totalDebit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="erp-summary-pill">
              <span className="label">Total Credit:</span>
              <span className="value" style={{ color: '#C27A4E' }}>
                Rs. {totalCredit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            className="erp-btn-primary"
            onClick={handleSave}
            disabled={!isBalanced}
            style={{ opacity: isBalanced ? 1 : 0.5, cursor: isBalanced ? 'pointer' : 'not-allowed' }}
          >
            💾 Save Journal Voucher
          </button>
          <button className="erp-btn-secondary" onClick={handleClear}>
            Clear Form
          </button>
          <button
            className="erp-btn-secondary"
            onClick={() => alert(`Print journal voucher ${voucherNoPreview}...`)}
          >
            🖨️ Print
          </button>
        </div>
      </Panel>
    </section>
  );
}
