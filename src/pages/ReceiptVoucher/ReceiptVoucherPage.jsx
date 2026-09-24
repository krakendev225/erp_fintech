import React, { useState, useEffect } from 'react';
import { Plus, Save, Printer, X, BookOpen } from 'lucide-react';
import Panel from '../../components/ui/Panel';
import AccountSelect from '../../components/forms/AccountSelect';
import { useAccounts } from '../../context/AccountContext';
import { loadVouchers, getNextVoucherNumber, syncVouchersFromPostgres } from '../../storage/voucherStorage';
import { vouchersApi } from '../../api/vouchers';
import { loadDraft, saveDraft, clearDraft } from '../../storage/draftStorage.js';

export default function ReceiptVoucherPage({ targetVoucherNo }) {
  const { getCashBankAccounts, getReceiptDetailAccounts, accounts } = useAccounts();
  const [isViewingSaved, setIsViewingSaved] = useState(false);

  const todayIso = new Date().toISOString().split('T')[0];

  const [date, setDate] = useState(todayIso);
  const [voucherNoPreview, setVoucherNoPreview] = useState('RV-000001');
  const [cashBankAccountId, setCashBankAccountId] = useState('');
  const [headerDescription, setHeaderDescription] = useState('');

  const [lines, setLines] = useState([
    { id: 1, accountId: '', accountName: '', description: '', amount: '' },
  ]);

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      try {
        const pgVouchers = await vouchersApi.getVouchers();
        syncVouchersFromPostgres(pgVouchers);

        if (!isMounted) return;
        const cashBankList = getCashBankAccounts();

        if (targetVoucherNo) {
          const allSaved = loadVouchers();
          const found = allSaved.find(
            (v) => v.voucherNo === targetVoucherNo && v.voucherType === 'Receipt Voucher'
          );
          if (found) {
            setDate(found.date);
            setVoucherNoPreview(found.voucherNo);
            setCashBankAccountId(found.cashBankAccountId);
            setHeaderDescription(found.description || '');
            setLines(
              (found.lines || []).map((l, idx) => ({
                id: idx + 1,
                accountId: l.accountId,
                accountName: l.accountName,
                description: l.description || '',
                amount: String(l.amount),
              }))
            );
            setIsViewingSaved(true);
            return;
          }
        }

        if (cashBankList.length > 0 && !cashBankAccountId) {
          setCashBankAccountId(cashBankList[0].id);
        }
        setVoucherNoPreview(getNextVoucherNumber('RV'));
        setIsViewingSaved(false);
      } catch (err) {
        console.error('Error fetching vouchers:', err);
      }
    };

    loadData();
    return () => {
      isMounted = false;
    };
  }, [targetVoucherNo, getCashBankAccounts, cashBankAccountId]);

  const totalAmount = lines.reduce((acc, line) => {
    const val = parseFloat(line.amount);
    return acc + (isNaN(val) ? 0 : val);
  }, 0);

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        accountId: '',
        accountName: '',
        description: '',
        amount: '',
      },
    ]);
  };

  const handleRemoveLine = (index) => {
    if (lines.length <= 1) {
      alert('Voucher must have at least one detail line.');
      return;
    }
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleLineChange = (index, field, value) => {
    setLines((prev) => {
      const updated = [...prev];
      const target = { ...updated[index], [field]: value };
      if (field === 'accountId') {
        const detailAccs = getReceiptDetailAccounts();
        const found = detailAccs.find((a) => a.id === value || a.code === value);
        target.accountName = found ? found.name : '';
      }
      updated[index] = target;
      return updated;
    });
  };

  const handleSave = async () => {
    try {
      if (!date) {
        alert('Voucher Date is required.');
        return;
      }
      if (!cashBankAccountId) {
        alert('Cash / Bank Account is required.');
        return;
      }
      if (!lines || lines.length === 0) {
        alert('At least one detail line is required.');
        return;
      }

      const detailAccs = getReceiptDetailAccounts();
      const cashBankList = getCashBankAccounts();

      const cashBankObj = cashBankList.find(
        (c) => c.id === cashBankAccountId || c.code === cashBankAccountId
      );
      const targetCashBankId = cashBankObj?.id || (cashBankAccountId && cashBankAccountId.length > 20 ? cashBankAccountId : null);
      if (!targetCashBankId) {
        alert('Cash / Bank Account PostgreSQL reference missing.');
        return;
      }

      const creditDetailLines = [];
      let totalCreditAmt = 0;

      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (!l.accountId) {
          alert(`Line ${i + 1}: Received From Account is required.`);
          return;
        }
        const accObj = detailAccs.find((a) => a.id === l.accountId || a.code === l.accountId) || accounts.find((a) => a.id === l.accountId);
        const targetAccId = accObj?.id || (l.accountId && l.accountId.length > 20 ? l.accountId : null);
        if (!targetAccId) {
          alert(`Line ${i + 1}: Account PostgreSQL reference missing.`);
          return;
        }
        const amt = parseFloat(l.amount);
        if (isNaN(amt) || amt <= 0) {
          alert(`Line ${i + 1}: Amount must be greater than 0.`);
          return;
        }
        creditDetailLines.push({
          accountId: targetAccId,
          debit: 0,
          credit: amt,
          description: l.description ? l.description.trim() : (headerDescription.trim() || 'Receipt'),
        });
        totalCreditAmt += amt;
      }

      if (totalCreditAmt <= 0) {
        alert('Total voucher amount must be greater than 0.');
        return;
      }

      const payloadLines = [
        {
          accountId: targetCashBankId,
          debit: totalCreditAmt,
          credit: 0,
          description: headerDescription.trim() || 'Receipt Deposit',
        },
        ...creditDetailLines,
      ];

      const payload = {
        voucherType: 'RV',
        voucherDate: date,
        description: headerDescription.trim() || null,
        lines: payloadLines,
      };

      const result = await vouchersApi.createVoucher(payload);
      clearDraft('receipt_voucher_draft');
      const createdVoucher = result.voucher || result;
      const assignedNo = createdVoucher.voucherNumber || createdVoucher.voucherNo;

      const refreshedPg = await vouchersApi.getVouchers();
      syncVouchersFromPostgres(refreshedPg);

      alert(
        `Receipt Voucher ${assignedNo} saved successfully!\n` +
          `Total Receipt: Rs. ${Number(createdVoucher.totalAmount || totalCreditAmt).toLocaleString()}`
      );

      setHeaderDescription('');
      setLines([
        { id: 1, accountId: '', accountName: '', description: '', amount: '' },
      ]);
      setVoucherNoPreview(getNextVoucherNumber('RV'));
    } catch (err) {
      alert(`Validation Error: ${err.message}`);
    }
  };

  const handleClear = () => {
    setDate(todayIso);
    setHeaderDescription('');
    setLines([
      { id: 1, accountId: '', accountName: '', description: '', amount: '' },
    ]);
    const cashBankList = getCashBankAccounts();
    if (cashBankList.length > 0) {
      setCashBankAccountId(cashBankList[0].id);
    }
  };

  const cashBankList = getCashBankAccounts();
  const selectedCashBank = cashBankList.find((c) => c.id === cashBankAccountId);

  return (
    <section className="page active">
      <Panel title="Receipt Voucher (RV)">
        {isViewingSaved && (
          <div className="erp-tip-banner" style={{ background: '#FAF2EC', borderColor: '#E7D5C7', color: '#A96841', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <BookOpen size={14} /> Loaded Saved Receipt Voucher: <strong>{voucherNoPreview}</strong>
            </div>
            <button
              className="erp-btn-secondary"
              onClick={handleClear}
              style={{ fontSize: '11px', padding: '4px 10px' }}
            >
              <Plus size={13} /> Create New Receipt Voucher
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
                value="Receipt Voucher"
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
            <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Cash / Bank Account (Receipt Destination)</span>
              <AccountSelect
                style={{ width: '100%' }}
                value={cashBankAccountId}
                onChange={(e) => setCashBankAccountId(e.target.value)}
                getValidAccounts={getCashBankAccounts}
                placeholder="-- Select Cash/Bank Destination --"
                emptyMessage="No Cash/Bank Accounts Found"
              />
            </div>
            <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 2' }}>
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
              <input
                type="text"
                className="erp-filter-input"
                style={{ width: '100%' }}
                placeholder="e.g. Cash Deposited in Bank / Customer Receipt"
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
            Receipt Detail Lines (Received From / Credit Accounts)
          </div>
          <div className="tablewrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th style={{ width: '35%' }}>Received From (Credit)</th>
                  <th style={{ width: '35%' }}>Description</th>
                  <th style={{ width: '20%', textAlign: 'right' }}>Amount (Rs.)</th>
                  <th style={{ width: '10%', textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={line.id}>
                    <td>
                      <AccountSelect
                        style={{ width: '100%' }}
                        value={line.accountId}
                        onChange={(e) =>
                          handleLineChange(idx, 'accountId', e.target.value)
                        }
                        getValidAccounts={getReceiptDetailAccounts}
                        placeholder="-- Select Account --"
                        emptyMessage="No operational credit accounts available."
                      />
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
                        style={{ width: '100%', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: '600' }}
                        placeholder="0.00"
                        value={line.amount}
                        onChange={(e) =>
                          handleLineChange(idx, 'amount', e.target.value)
                        }
                      />
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        className="erp-btn-secondary"
                        onClick={() => handleRemoveLine(idx)}
                        disabled={lines.length <= 1}
                        title="Delete line"
                        style={{ padding: '4px 8px', color: '#EF4444' }}
                      >
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: '12px' }}>
            <button className="erp-btn-secondary" onClick={handleAddLine}>
              <Plus size={14} /> Add Row
            </button>
          </div>
        </div>

        {/* Totals Box */}
        <div className="erp-summary-footer" style={{ marginTop: '0', marginBottom: '16px' }}>
          <div>
            <div style={{ fontSize: '11px', color: '#88807B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Receipt Destination
            </div>
            <div style={{ fontSize: '13px', fontWeight: '600', color: '#1A1716', marginTop: '3px' }}>
              Debit to {selectedCashBank?.name || 'Cash/Bank'}
            </div>
          </div>
          <div>
            <div className="erp-summary-pill">
              <span className="label">Total Amount:</span>
              <span className="value" style={{ color: '#10B981' }}>
                Rs. {totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="erp-btn-primary" onClick={handleSave}>
            <Save size={14} /> Save Receipt Voucher
          </button>
          <button className="erp-btn-secondary" onClick={handleClear}>
            Clear Form
          </button>
          <button
            className="erp-btn-secondary"
            onClick={() => alert(`Print receipt ${voucherNoPreview}...`)}
          >
            <Printer size={14} /> Print
          </button>
        </div>
      </Panel>
    </section>
  );
}
