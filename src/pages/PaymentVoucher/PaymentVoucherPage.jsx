import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import Button from '../../components/ui/Button';
import { getCashBankAccounts, getAllTransactionalAccounts } from '../../storage/coaStorage';
import { loadVouchers, getNextVoucherNumber, postPaymentVoucher } from '../../storage/voucherStorage';

export default function PaymentVoucherPage({ targetVoucherNo }) {
  const [cashBankAccounts, setCashBankAccounts] = useState([]);
  const [allAccounts, setAllAccounts] = useState([]);
  const [isViewingSaved, setIsViewingSaved] = useState(false);

  const todayIso = new Date().toISOString().split('T')[0];

  const [date, setDate] = useState(todayIso);
  const [voucherNoPreview, setVoucherNoPreview] = useState('PV-000001');
  const [cashBankAccountId, setCashBankAccountId] = useState('');
  const [headerDescription, setHeaderDescription] = useState('');

  const [lines, setLines] = useState([
    { id: 1, accountId: '', accountName: '', description: '', amount: '' },
  ]);

  useEffect(() => {
    const cashBankList = getCashBankAccounts();
    const allAccountsList = getAllTransactionalAccounts();
    setCashBankAccounts(cashBankList);
    setAllAccounts(allAccountsList);

    if (targetVoucherNo) {
      const allSaved = loadVouchers();
      const found = allSaved.find(
        (v) => v.voucherNo === targetVoucherNo && v.voucherType === 'Payment Voucher'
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
    setVoucherNoPreview(getNextVoucherNumber('PV'));
    setIsViewingSaved(false);
  }, [targetVoucherNo]);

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
        const found = allAccounts.find((a) => a.id === value);
        target.accountName = found ? found.name : '';
      }
      updated[index] = target;
      return updated;
    });
  };

  const handleSave = () => {
    try {
      const selectedCashBankAccount = cashBankAccounts.find(
        (c) => c.id === cashBankAccountId
      );

      const payload = {
        date,
        cashBankAccountId,
        cashBankAccountName: selectedCashBankAccount
          ? selectedCashBankAccount.name
          : cashBankAccountId,
        description: headerDescription,
        lines: lines.map((l) => ({
          accountId: l.accountId,
          accountName: l.accountName,
          description: l.description,
          amount: l.amount,
        })),
        totalAmount,
      };

      const result = postPaymentVoucher(payload);

      alert(
        `Payment Voucher ${result.voucher.voucherNo} saved successfully!\n` +
          `Total Amount: Rs. ${result.voucher.totalAmount.toLocaleString()}\n` +
          `${result.ledgerPostings.length} Ledger Postings created.`
      );

      // Reset form and update preview number
      setHeaderDescription('');
      setLines([
        { id: 1, accountId: '', accountName: '', description: '', amount: '' },
      ]);
      setVoucherNoPreview(getNextVoucherNumber('PV'));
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
    if (cashBankAccounts.length > 0) {
      setCashBankAccountId(cashBankAccounts[0].id);
    }
  };

  const selectedCashBank = cashBankAccounts.find((c) => c.id === cashBankAccountId);

  return (
    <section className="page active">
      <Panel title="Payment Voucher (PV)">
        {isViewingSaved && (
          <div className="erp-tip-banner" style={{ background: '#FAF2EC', borderColor: '#E7D5C7', color: '#A96841', marginBottom: '14px' }}>
            <div>📖 Loaded Saved Payment Voucher: <strong>{voucherNoPreview}</strong></div>
            <button
              className="erp-btn-secondary"
              onClick={handleClear}
              style={{ fontSize: '11px', padding: '4px 10px' }}
            >
              ➕ Create New Payment Voucher
            </button>
          </div>
        )}

        {/* Header fields */}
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
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Cash / Bank Account (Payment Source)</span>
              <select
                className="erp-filter-select"
                style={{ width: '100%' }}
                value={cashBankAccountId}
                onChange={(e) => setCashBankAccountId(e.target.value)}
              >
                {cashBankAccounts.length === 0 && (
                  <option value="">No Cash/Bank Accounts Found</option>
                )}
                {cashBankAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.id} — {acc.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 2' }}>
              <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Header Description / Reference</span>
              <input
                type="text"
                className="erp-filter-input"
                style={{ width: '100%' }}
                placeholder="e.g. Office monthly expense payment"
                value={headerDescription}
                onChange={(e) => setHeaderDescription(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Compound Detail Lines Table */}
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
            Payment Detail Lines (Debit Accounts)
          </div>
          <div className="tablewrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th style={{ width: '35%' }}>Account (Debit)</th>
                  <th style={{ width: '35%' }}>Line Description</th>
                  <th style={{ width: '20%', textAlign: 'right' }}>Amount (Rs.)</th>
                  <th style={{ width: '10%', textAlign: 'center' }}>Action</th>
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
                        placeholder="Line narration"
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

        {/* Total & Summary Box */}
        <div className="erp-summary-footer" style={{ marginTop: '0', marginBottom: '16px' }}>
          <div>
            <div style={{ fontSize: '11px', color: '#88807B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Payment Source
            </div>
            <div style={{ fontSize: '13px', fontWeight: '600', color: '#1A1716', marginTop: '3px' }}>
              Credit to {selectedCashBank?.name || 'Cash/Bank'}
            </div>
          </div>
          <div>
            <div className="erp-summary-pill">
              <span className="label">Total Amount:</span>
              <span className="value" style={{ color: '#C27A4E' }}>
                Rs. {totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="erp-btn-primary" onClick={handleSave}>
            💾 Save Payment Voucher
          </button>
          <button className="erp-btn-secondary" onClick={handleClear}>
            Clear Form
          </button>
          <button
            className="erp-btn-secondary"
            onClick={() => alert(`Print payment voucher ${voucherNoPreview}...`)}
          >
            🖨️ Print
          </button>
        </div>
      </Panel>
    </section>
  );
}
