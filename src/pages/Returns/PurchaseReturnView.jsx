import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import { getSupplierBalance, loadPurchaseInvoices } from '../../storage/purchaseInvoiceStorage.js';
import { useAccounts } from '../../context/AccountContext';
import { Plus, Save, RotateCcw, Search, Printer, SkipBack, ChevronLeft, ChevronRight, SkipForward, X } from 'lucide-react';
import {
  loadPurchaseReturns,
  syncPurchaseReturnsFromPostgres,
  getNextPurchaseReturnNumber,
  getNextPurchaseReturnVoucherUid,
  getReturnablePurchaseInvoices,
  getReturnablePurchaseItems,
} from '../../storage/purchaseReturnStorage.js';
import { returnsApi } from '../../api/returns.js';

export default function PurchaseReturnView({ targetVoucherNo }) {
  const { getPurchaseReturnAccounts, getSupplierAccounts, accounts } = useAccounts();
  const [returns, setReturns] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [formMode, setFormMode] = useState('ADD'); // 'VIEW', 'ADD'

  // Lookups
  const [returnableInvoices, setReturnableInvoices] = useState([]);

  // Form Fields
  const todayIso = new Date().toISOString().split('T')[0];
  const [voucherUid, setVoucherUid] = useState('1001');
  const [voucherNo, setVoucherNo] = useState('PRT-000001');
  const [voucherDate, setVoucherDate] = useState(todayIso);
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState('');
  const [billNo, setBillNo] = useState('');
  const [supplierAccountId, setSupplierAccountId] = useState('');
  const [supplierAccountName, setSupplierAccountName] = useState('');
  const [purchaseAccountId, setPurchaseAccountId] = useState('');
  const [purchaseAccountName, setPurchaseAccountName] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState([]);

  // Supplier current balance
  const [supplierBalDisplay, setSupplierBalDisplay] = useState('0.00');

  const reloadLookups = () => {
    const invs = getReturnablePurchaseInvoices();
    setReturnableInvoices(invs);
    return invs;
  };

  const fetchAndSyncReturns = async () => {
    const invs = reloadLookups();
    try {
      const data = await returnsApi.getPurchaseReturns();
      if (Array.isArray(data)) {
        syncPurchaseReturnsFromPostgres(data);
      }
    } catch (err) {
      console.error('Failed to fetch purchase returns from API:', err);
    }
    const loaded = loadPurchaseReturns();
    setReturns(loaded);

    if (targetVoucherNo) {
      const match = loaded.find(
        (ret) =>
          ret.voucherNo === targetVoucherNo ||
          String(ret.voucherUid) === String(targetVoucherNo)
      );
      if (match) {
        const idx = loaded.indexOf(match);
        setCurrentIndex(idx);
        displayReturn(match);
        return;
      }
    }

    if (loaded.length > 0) {
      setCurrentIndex(loaded.length - 1);
      displayReturn(loaded[loaded.length - 1]);
    } else {
      initNewReturn(invs);
    }
  };

  useEffect(() => {
    fetchAndSyncReturns();
  }, [targetVoucherNo]);

  // Update supplier balance whenever supplierAccountId changes
  useEffect(() => {
    if (supplierAccountId) {
      const balObj = getSupplierBalance(supplierAccountId);
      setSupplierBalDisplay(balObj.display);
    } else {
      setSupplierBalDisplay('0.00');
    }
  }, [supplierAccountId, returns]);

  const initNewReturn = (availableInvs = returnableInvoices) => {
    setFormMode('ADD');
    setVoucherUid(getNextPurchaseReturnVoucherUid());
    setVoucherNo(getNextPurchaseReturnNumber());
    setVoucherDate(todayIso);
    setDescription('');
    
    if (availableInvs && availableInvs.length > 0) {
      const firstInv = availableInvs[0];
      handleInvoiceSelect(firstInv.voucherNo);
    } else {
      setSelectedInvoiceNo('');
      setBillNo('');
      setSupplierAccountId('');
      setSupplierAccountName('');
      setPurchaseAccountId('');
      setPurchaseAccountName('');
      setLines([]);
    }
  };

  const handleInvoiceSelect = (invNo) => {
    setSelectedInvoiceNo(invNo);
    const invs = getReturnablePurchaseInvoices();
    const invoice = invs.find((i) => i.voucherNo === invNo || i.id === invNo);

    if (invoice) {
      setBillNo(invoice.billNo || '');
      setSupplierAccountId(invoice.supplierAccountId || '');
      setSupplierAccountName(invoice.supplierAccountName || '');
      setPurchaseAccountId(invoice.purchaseAccountId || '');
      setPurchaseAccountName(invoice.purchaseAccountName || '');

      const returnableItems = getReturnablePurchaseItems(invoice.id || invNo);
      setLines(
        returnableItems
          .filter((it) => it.remainingQuantity > 0)
          .map((it, idx) => ({
            id: `line-${Date.now()}-${idx}`,
            originalInvoiceLineId: it.originalInvoiceLineId,
            itemId: it.itemId,
            itemCode: it.itemCode,
            itemName: it.itemName,
            unit: it.unit,
            originalQuantity: it.originalQuantity,
            previousReturnedQuantity: it.previousReturnedQuantity,
            remainingQuantity: it.remainingQuantity,
            quantity: '1',
            rate: String(it.rate),
            amount: 1 * it.rate,
          }))
      );
    }
  };

  const displayReturn = (ret) => {
    setFormMode('VIEW');
    setVoucherUid(ret.voucherUid || '1001');
    setVoucherNo(ret.voucherNo);
    setVoucherDate(ret.voucherDate);
    setSelectedInvoiceNo(ret.originalPurchaseInvoiceNo || '');
    setBillNo(ret.billNo || '');
    setSupplierAccountId(ret.supplierAccountId);
    setSupplierAccountName(ret.supplierAccountName || '');
    setPurchaseAccountId(ret.purchaseAccountId);
    setPurchaseAccountName(ret.purchaseAccountName || '');
    setDescription(ret.description || '');

    const returnableItems = getReturnablePurchaseItems(ret.originalPurchaseInvoiceId || ret.originalPurchaseInvoiceNo, ret.voucherNo);
    const returnableMap = {};
    returnableItems.forEach((it) => {
      returnableMap[it.originalInvoiceLineId || it.itemId] = it;
    });

    setLines(
      (ret.lines || []).map((l) => {
        const itemInfo = returnableMap[l.originalInvoiceLineId || l.itemId];
        return {
          ...l,
          originalQuantity: itemInfo ? itemInfo.originalQuantity : l.quantity,
          previousReturnedQuantity: itemInfo ? itemInfo.previousReturnedQuantity : 0,
          remainingQuantity: itemInfo ? itemInfo.remainingQuantity : l.quantity,
          quantity: String(l.quantity),
          rate: String(l.rate),
        };
      })
    );
  };

  // Line computations
  const totalQuantity = lines.reduce((acc, l) => {
    const q = parseFloat(l.quantity);
    return acc + (isNaN(q) ? 0 : q);
  }, 0);

  const totalAmount = lines.reduce((acc, l) => {
    const q = parseFloat(l.quantity);
    const r = parseFloat(l.rate);
    const amt = isNaN(q) || isNaN(r) ? 0 : q * r;
    return acc + amt;
  }, 0);

  const handleLineFieldChange = (index, value) => {
    setLines((prev) => {
      const updated = [...prev];
      const target = { ...updated[index], quantity: value };
      const q = parseFloat(value) || 0;
      const r = parseFloat(target.rate) || 0;
      target.amount = q * r;
      updated[index] = target;
      return updated;
    });
  };

  const handleRemoveLine = (idx) => {
    if (lines.length <= 1) {
      alert('Purchase Return must have at least one return item line.');
      return;
    }
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  // Action Handlers
  const handleSave = async () => {
    try {
      if (!selectedInvoiceNo) {
        throw new Error('Please select an original Purchase Invoice to return against.');
      }

      const activeLines = lines.filter((l) => parseFloat(l.quantity) > 0);
      if (activeLines.length === 0) {
        throw new Error('At least one item with a return quantity greater than 0 is required.');
      }

      const allInvs = loadPurchaseInvoices();
      const origInvoice = allInvs.find((i) => i.voucherNo === selectedInvoiceNo || i.id === selectedInvoiceNo);
      if (!origInvoice) {
        throw new Error(`Original Purchase Invoice "${selectedInvoiceNo}" not found.`);
      }

      const prAccs = getPurchaseReturnAccounts();
      const targetPrAcc = prAccs[0] || accounts.find((a) => a.code === '5210002') || accounts[0];
      const prAccPgId = targetPrAcc?.id;

      if (!prAccPgId) {
        throw new Error('Purchase Return Account PostgreSQL reference not found. Please create a Purchase Return account in Chart of Accounts.');
      }

      const suppAccs = getSupplierAccounts();
      const targetSuppAcc = suppAccs.find((a) => a.id === origInvoice.supplierAccountId || a.code === origInvoice.supplierAccountId) || accounts.find((a) => a.id === origInvoice.supplierAccountId);
      const suppAccPgId = targetSuppAcc?.id || (origInvoice.supplierAccountId && origInvoice.supplierAccountId.length > 20 ? origInvoice.supplierAccountId : null);

      if (!suppAccPgId) {
        throw new Error('Supplier Account PostgreSQL reference not found. Please select a valid supplier in Chart of Accounts.');
      }

      const payload = {
        returnDate: voucherDate,
        originalInvoiceId: origInvoice.id,
        supplierAccountId: suppAccPgId,
        purchaseReturnAccountId: prAccPgId,
        description,
        lines: activeLines.map((l) => ({
          originalInvoiceLineId: l.originalInvoiceLineId || l.id,
          quantity: parseFloat(l.quantity) || 0,
        })),
      };

      if (formMode === 'ADD') {
        const result = await returnsApi.createPurchaseReturn(payload);
        const createdVoucher = result.voucher;
        alert(
          `Purchase Return ${createdVoucher.voucherNumber} posted successfully!\n` +
            `Ledger & Stock Movements updated.`
        );
        await fetchAndSyncReturns();
      }
    } catch (err) {
      alert(`Validation / Server Error: ${err.message}`);
    }
  };

  const handleCancel = () => {
    if (returns.length > 0 && currentIndex >= 0 && currentIndex < returns.length) {
      displayReturn(returns[currentIndex]);
    } else {
      initNewReturn();
    }
  };

  // Navigation Handlers
  const handleFirst = () => {
    if (returns.length > 0) {
      setCurrentIndex(0);
      displayReturn(returns[0]);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      const prevIdx = currentIndex - 1;
      setCurrentIndex(prevIdx);
      displayReturn(returns[prevIdx]);
    }
  };

  const handleNext = () => {
    if (currentIndex < returns.length - 1) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      displayReturn(returns[nextIdx]);
    }
  };

  const handleLast = () => {
    if (returns.length > 0) {
      const lastIdx = returns.length - 1;
      setCurrentIndex(lastIdx);
      displayReturn(returns[lastIdx]);
    }
  };

  const handleFind = () => {
    const searchNo = prompt('Enter Purchase Return No to find (e.g. PRT-000001):');
    if (!searchNo) return;
    const foundIdx = returns.findIndex(
      (ret) =>
        ret.voucherNo.toLowerCase() === searchNo.trim().toLowerCase() ||
        (ret.billNo && ret.billNo.toLowerCase() === searchNo.trim().toLowerCase())
    );
    if (foundIdx !== -1) {
      setCurrentIndex(foundIdx);
      displayReturn(returns[foundIdx]);
    } else {
      alert(`Purchase Return "${searchNo}" not found.`);
    }
  };

  const isReadOnly = formMode === 'VIEW';

  return (
    <section className="page active">
      <Panel title="PURCHASE RETURN">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: '16px' }}>
          {/* Main Form Area */}
          <div>
            {/* Header Form Fields */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '12px',
                background: '#FFFFFF',
                padding: '16px',
                borderRadius: '8px',
                border: '1px solid #E7E3DC',
                marginBottom: '14px',
              }}
            >
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Voucher UID</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={voucherUid} />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Voucher Type</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value="PRT (Purchase Return)" />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Return Voucher No.</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%', fontWeight: '600' }} readOnly value={voucherNo} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Return Date *</span>
                <input
                  type="date"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  value={voucherDate}
                  disabled={isReadOnly}
                  onChange={(e) => setVoucherDate(e.target.value)}
                />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Original Purchase Inv. *</span>
                {isReadOnly ? (
                  <input type="text" className="erp-filter-readonly" style={{ width: '100%', fontWeight: '600' }} readOnly value={selectedInvoiceNo} />
                ) : (
                  <select
                    className="erp-filter-select"
                    style={{ width: '100%' }}
                    value={selectedInvoiceNo}
                    onChange={(e) => handleInvoiceSelect(e.target.value)}
                  >
                    <option value="">-- Select Returnable Invoice --</option>
                    {returnableInvoices.map((inv) => (
                      <option key={inv.id} value={inv.voucherNo}>
                        {inv.voucherNo} — Bill #{inv.billNo || 'N/A'} ({inv.supplierAccountName})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Bill / Delivery No.</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={billNo} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Supplier A/c</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={supplierAccountName} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Supplier Current Bal.</span>
                <input
                  type="text"
                  className="erp-filter-readonly"
                  style={{
                    width: '100%',
                    fontWeight: '600',
                    color: supplierBalDisplay.includes('Cr') ? '#EF4444' : '#10B981',
                  }}
                  readOnly
                  value={`Rs. ${supplierBalDisplay}`}
                />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Purchase A/c</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={purchaseAccountName} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 3' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Returning damaged stock to supplier"
                  value={description}
                  disabled={isReadOnly}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            {/* Item Grid Table */}
            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid #E7E3DC',
                borderRadius: '8px',
                padding: '16px',
                marginBottom: '14px',
              }}
            >
              <div style={{ fontWeight: '600', fontSize: '13px', color: '#1A1716', marginBottom: '10px' }}>
                Return Item Quantities
              </div>
              <div className="tablewrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th style={{ width: '12%' }}>Item Code</th>
                      <th style={{ width: '28%' }}>Item Name</th>
                      <th style={{ width: '8%', textAlign: 'right' }}>Orig Qty</th>
                      <th style={{ width: '8%', textAlign: 'right' }}>Prev Ret</th>
                      <th style={{ width: '8%', textAlign: 'right' }}>Max Ret</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Return Qty *</th>
                      <th style={{ width: '6%', textAlign: 'center' }}>Unit</th>
                      <th style={{ width: '10%', textAlign: 'right' }}>Rate (Rs.)</th>
                      <th style={{ width: '14%', textAlign: 'right' }}>Amount (Rs.)</th>
                      {!isReadOnly && <th style={{ width: '4%', textAlign: 'center' }}>✕</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line, idx) => (
                      <tr key={line.id || idx}>
                        <td>
                          <span className="erp-type-badge">{line.itemCode || '—'}</span>
                        </td>
                        <td>
                          <span style={{ fontWeight: '500' }}>{line.itemName || line.itemCode}</span>
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#6B7280' }}>
                          {Number(line.originalQuantity || 0).toFixed(2)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#6B7280' }}>
                          {Number(line.previousReturnedQuantity || 0).toFixed(2)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: '600', color: '#10B981' }}>
                          {Number(line.remainingQuantity || 0).toFixed(2)}
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0.01"
                            max={line.remainingQuantity}
                            step="any"
                            className="erp-filter-input"
                            style={{ width: '100%', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: '700', color: '#C27A4E' }}
                            value={line.quantity}
                            disabled={isReadOnly}
                            onChange={(e) => handleLineFieldChange(idx, e.target.value)}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>{line.unit || 'Pcs'}</td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {Number(line.rate || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', fontVariantNumeric: 'tabular-nums', color: '#1A1716' }}>
                          Rs. {Number(line.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        {!isReadOnly && (
                          <td style={{ textAlign: 'center' }}>
                            <button
                              className="erp-btn-secondary danger"
                              onClick={() => handleRemoveLine(idx)}
                              disabled={lines.length <= 1}
                              title="Remove line"
                              style={{ padding: '4px 8px' }}
                            >
                              <X size={13} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Totals Bar */}
            <div className="erp-summary-footer" style={{ marginTop: '0' }}>
              <div className="erp-summary-pill">
                <span className="label">Total Quantity:</span>
                <span className="value" style={{ color: '#1A1716' }}>
                  {totalQuantity.toFixed(2)}
                </span>
              </div>
              <div className="erp-summary-pill">
                <span className="label">Total Amount:</span>
                <span className="value" style={{ color: '#A9653F' }}>
                  Rs. {totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* Right-Side Action & Navigation Toolbar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <button
              className="erp-btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => initNewReturn()}
              disabled={formMode === 'ADD'}
            >
              <Plus size={14} /> Add
            </button>
            <button
              className="erp-btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleSave}
              disabled={isReadOnly}
            >
              <Save size={14} /> Save
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleCancel}
              disabled={isReadOnly && formMode !== 'ADD'}
            >
              <RotateCcw size={14} /> Cancel
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleFind}
            >
              <Search size={14} /> Find
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => window.print()}
            >
              <Printer size={14} /> Print
            </button>

            <div style={{ margin: '8px 0', borderTop: '1px solid #E7E3DC' }}></div>

            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleFirst}
              disabled={returns.length === 0 || currentIndex === 0}
            >
              <SkipBack size={14} /> First
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handlePrevious}
              disabled={returns.length === 0 || currentIndex <= 0}
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleNext}
              disabled={returns.length === 0 || currentIndex >= returns.length - 1}
            >
              Next <ChevronRight size={14} />
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleLast}
              disabled={returns.length === 0 || currentIndex === returns.length - 1}
            >
              Last <SkipForward size={14} />
            </button>
          </div>
        </div>
      </Panel>
    </section>
  );
}
