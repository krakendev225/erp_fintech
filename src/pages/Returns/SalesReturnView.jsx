import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import { getCustomerBalance } from '../../storage/salesInvoiceStorage.js';
import {
  loadSalesReturns,
  getNextSalesReturnNumber,
  getNextSalesReturnVoucherUid,
  getReturnableSalesInvoices,
  getReturnableSalesItems,
  postSalesReturn,
  updateSalesReturn,
  deleteSalesReturn,
} from '../../storage/salesReturnStorage.js';

export default function SalesReturnView({ targetVoucherNo }) {
  const [returns, setReturns] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [formMode, setFormMode] = useState('ADD'); // 'VIEW', 'ADD', 'EDIT'

  // Lookups
  const [returnableInvoices, setReturnableInvoices] = useState([]);

  // Form Fields
  const todayIso = new Date().toISOString().split('T')[0];
  const [voucherUid, setVoucherUid] = useState('1001');
  const [voucherNo, setVoucherNo] = useState('SR-000001');
  const [voucherDate, setVoucherDate] = useState(todayIso);
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState('');
  const [salesPerson, setSalesPerson] = useState('');
  const [location, setLocation] = useState('Main Store');
  const [billNo, setBillNo] = useState('');
  const [customerAccountId, setCustomerAccountId] = useState('');
  const [customerAccountName, setCustomerAccountName] = useState('');
  const [salesAccountId, setSalesAccountId] = useState('');
  const [salesAccountName, setSalesAccountName] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState([]);

  // Customer current balance
  const [customerBalDisplay, setCustomerBalDisplay] = useState('0.00');

  const reloadLookups = () => {
    const invs = getReturnableSalesInvoices();
    setReturnableInvoices(invs);
    return invs;
  };

  const loadReturnsAndInit = () => {
    const invs = reloadLookups();
    const loaded = loadSalesReturns();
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
    loadReturnsAndInit();
  }, [targetVoucherNo]);

  // Update customer balance whenever customerAccountId changes
  useEffect(() => {
    if (customerAccountId) {
      const balObj = getCustomerBalance(customerAccountId);
      setCustomerBalDisplay(balObj.display);
    } else {
      setCustomerBalDisplay('0.00');
    }
  }, [customerAccountId, returns]);

  const initNewReturn = (availableInvs = returnableInvoices) => {
    setFormMode('ADD');
    setVoucherUid(getNextSalesReturnVoucherUid());
    setVoucherNo(getNextSalesReturnNumber());
    setVoucherDate(todayIso);
    setSalesPerson('');
    setLocation('Main Store');
    setDescription('');
    
    if (availableInvs && availableInvs.length > 0) {
      const firstInv = availableInvs[0];
      handleInvoiceSelect(firstInv.voucherNo);
    } else {
      setSelectedInvoiceNo('');
      setBillNo('');
      setCustomerAccountId('');
      setCustomerAccountName('');
      setSalesAccountId('');
      setSalesAccountName('');
      setLines([]);
    }
  };

  const handleInvoiceSelect = (invNo) => {
    setSelectedInvoiceNo(invNo);
    const invs = getReturnableSalesInvoices();
    const invoice = invs.find((i) => i.voucherNo === invNo);

    if (invoice) {
      setSalesPerson(invoice.salesPerson || '');
      setLocation(invoice.location || 'Main Store');
      setBillNo(invoice.billNo || '');
      setCustomerAccountId(invoice.customerAccountId || '');
      setCustomerAccountName(invoice.customerAccountName || '');
      setSalesAccountId(invoice.salesAccountId || '');
      setSalesAccountName(invoice.salesAccountName || '');

      const returnableItems = getReturnableSalesItems(invNo);
      setLines(
        returnableItems
          .filter((it) => it.remainingQuantity > 0)
          .map((it, idx) => ({
            id: `line-${Date.now()}-${idx}`,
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
    setSelectedInvoiceNo(ret.originalSalesInvoiceNo || '');
    setSalesPerson(ret.salesPerson || '');
    setLocation(ret.location || 'Main Store');
    setBillNo(ret.billNo || '');
    setCustomerAccountId(ret.customerAccountId);
    setCustomerAccountName(ret.customerAccountName || '');
    setSalesAccountId(ret.salesAccountId);
    setSalesAccountName(ret.salesAccountName || '');
    setDescription(ret.description || '');

    // Get live returnable state for remaining quantities display
    const returnableItems = getReturnableSalesItems(ret.originalSalesInvoiceNo, ret.voucherNo);
    const returnableMap = {};
    returnableItems.forEach((it) => {
      returnableMap[it.itemId] = it;
    });

    setLines(
      (ret.lines || []).map((l) => {
        const itemInfo = returnableMap[l.itemId];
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
      alert('Sales Return must have at least one return item line.');
      return;
    }
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  // Action Handlers
  const handleSave = () => {
    try {
      if (!selectedInvoiceNo) {
        throw new Error('Please select an original Sales Invoice to return against.');
      }

      const activeLines = lines.filter((l) => parseFloat(l.quantity) > 0);
      if (activeLines.length === 0) {
        throw new Error('At least one item with a return quantity greater than 0 is required.');
      }

      const payload = {
        voucherUid,
        voucherDate,
        originalSalesInvoiceNo: selectedInvoiceNo,
        salesPerson,
        location,
        billNo,
        customerAccountId,
        salesAccountId,
        description,
        lines: activeLines.map((l) => ({
          id: l.id,
          itemId: l.itemId,
          itemCode: l.itemCode,
          itemName: l.itemName,
          unit: l.unit,
          quantity: l.quantity,
          rate: l.rate,
          amount: l.amount,
        })),
      };

      if (formMode === 'ADD') {
        const result = postSalesReturn(payload);
        alert(
          `Sales Return ${result.salesReturn.voucherNo} saved successfully!\n` +
            `Total Quantity: ${result.salesReturn.totalQuantity} | Total Amount: Rs. ${result.salesReturn.totalAmount.toLocaleString()}\n` +
            `Ledger & Stock Movements updated.`
        );
        const updatedList = loadSalesReturns();
        setReturns(updatedList);
        setCurrentIndex(updatedList.length - 1);
        displayReturn(result.salesReturn);
        reloadLookups();
      } else if (formMode === 'EDIT') {
        const result = updateSalesReturn(voucherNo, payload);
        alert(`Sales Return ${result.salesReturn.voucherNo} updated successfully!`);
        const updatedList = loadSalesReturns();
        setReturns(updatedList);
        displayReturn(result.salesReturn);
        reloadLookups();
      }
    } catch (err) {
      alert(`Validation Error: ${err.message}`);
    }
  };

  const handleEdit = () => {
    if (returns.length === 0 || currentIndex === -1) {
      alert('No return loaded to edit.');
      return;
    }
    setFormMode('EDIT');
  };

  const handleCancel = () => {
    if (returns.length > 0 && currentIndex >= 0 && currentIndex < returns.length) {
      displayReturn(returns[currentIndex]);
    } else {
      initNewReturn();
    }
  };

  const handleDelete = () => {
    if (returns.length === 0 || currentIndex === -1) {
      alert('No return selected to delete.');
      return;
    }

    const currentRet = returns[currentIndex];
    if (
      window.confirm(
        `Are you sure you want to delete Sales Return "${currentRet.voucherNo}"? This will reverse all ledger entries and stock movements.`
      )
    ) {
      try {
        deleteSalesReturn(currentRet.voucherNo);
        alert(`Sales Return ${currentRet.voucherNo} deleted successfully.`);
        const updated = loadSalesReturns();
        setReturns(updated);
        reloadLookups();
        if (updated.length > 0) {
          const nextIdx = Math.max(0, currentIndex - 1);
          setCurrentIndex(nextIdx);
          displayReturn(updated[nextIdx]);
        } else {
          setCurrentIndex(-1);
          initNewReturn();
        }
      } catch (err) {
        alert(`Delete Error: ${err.message}`);
      }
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
    const searchNo = prompt('Enter Sales Return No or Original SI No to find (e.g. SR-000001 or SI-000001):');
    if (!searchNo) return;
    const foundIdx = returns.findIndex(
      (r) =>
        r.voucherNo.toLowerCase() === searchNo.trim().toLowerCase() ||
        r.originalSalesInvoiceNo?.toLowerCase() === searchNo.trim().toLowerCase() ||
        (r.billNo && r.billNo.toLowerCase() === searchNo.trim().toLowerCase())
    );
    if (foundIdx !== -1) {
      setCurrentIndex(foundIdx);
      displayReturn(returns[foundIdx]);
    } else {
      alert(`Sales Return matching "${searchNo}" not found.`);
    }
  };

  const isReadOnly = formMode === 'VIEW';

  return (
    <div>
      <Panel title="SALES RETURN (SRT)">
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
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value="SRT (Sales Return)" />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Voucher ID / No.</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%', fontWeight: '600' }} readOnly value={voucherNo} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Voucher Date *</span>
                <input
                  type="date"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  value={voucherDate}
                  disabled={isReadOnly}
                  onChange={(e) => setVoucherDate(e.target.value)}
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 2' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Original Sales Invoice *</span>
                {formMode === 'ADD' ? (
                  <select
                    className="erp-filter-select"
                    style={{ width: '100%' }}
                    value={selectedInvoiceNo}
                    onChange={(e) => handleInvoiceSelect(e.target.value)}
                  >
                    {returnableInvoices.length === 0 ? (
                      <option value="">No returnable sales invoices found</option>
                    ) : (
                      returnableInvoices.map((inv) => (
                        <option key={inv.voucherNo} value={inv.voucherNo}>
                          {inv.voucherNo} — {inv.customerAccountName} (Date: {inv.voucherDate}, Total: Rs. {inv.totalAmount.toLocaleString()})
                        </option>
                      ))
                    )}
                  </select>
                ) : (
                  <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={selectedInvoiceNo} />
                )}
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Sales Person</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Counter 1"
                  value={salesPerson}
                  disabled={isReadOnly}
                  onChange={(e) => setSalesPerson(e.target.value)}
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Location / Store</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Main Store"
                  value={location}
                  disabled={isReadOnly}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Bill / Delivery No.</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. D-00192"
                  value={billNo}
                  disabled={isReadOnly}
                  onChange={(e) => setBillNo(e.target.value)}
                />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Customer A/c</span>
                <input
                  type="text"
                  className="erp-filter-readonly"
                  style={{ width: '100%' }}
                  readOnly
                  value={customerAccountId ? `${customerAccountId} — ${customerAccountName}` : '—'}
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Customer Current Bal.</span>
                <input
                  type="text"
                  className="erp-filter-readonly"
                  style={{
                    width: '100%',
                    fontWeight: '600',
                    color: customerBalDisplay.includes('Dr') ? '#10B981' : customerBalDisplay.includes('Cr') ? '#EF4444' : '#1A1716',
                  }}
                  readOnly
                  value={`Rs. ${customerBalDisplay}`}
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Customer returned item"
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
                Returned Stock Items
              </div>
              <div className="tablewrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th style={{ width: '10%' }}>Item Code</th>
                      <th style={{ width: '28%' }}>Item Name</th>
                      <th style={{ width: '8%', textAlign: 'center' }}>Orig Qty</th>
                      <th style={{ width: '8%', textAlign: 'center' }}>Prev Ret.</th>
                      <th style={{ width: '8%', textAlign: 'center' }}>Remaining</th>
                      <th style={{ width: '6%', textAlign: 'center' }}>Unit</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Rate (Rs.)</th>
                      <th style={{ width: '10%', textAlign: 'right' }}>Return Qty</th>
                      <th style={{ width: '14%', textAlign: 'right' }}>Amount (Rs.)</th>
                      {!isReadOnly && <th style={{ width: '4%', textAlign: 'center' }}>✕</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.length === 0 ? (
                      <tr>
                        <td colSpan="10" style={{ textAlign: 'center', padding: '24px', color: '#88807B' }}>
                          {selectedInvoiceNo
                            ? 'No returnable items available on this invoice.'
                            : 'Select an original sales invoice to load returnable items.'}
                        </td>
                      </tr>
                    ) : (
                      lines.map((line, idx) => (
                        <tr key={line.id || idx}>
                          <td>
                            <span className="erp-type-badge">{line.itemCode || '—'}</span>
                          </td>
                          <td>
                            <span style={{ fontWeight: '500' }}>{line.itemName}</span>
                          </td>
                          <td style={{ textAlign: 'center', color: '#88807B', fontVariantNumeric: 'tabular-nums' }}>
                            {line.originalQuantity}
                          </td>
                          <td style={{ textAlign: 'center', color: '#EF4444', fontVariantNumeric: 'tabular-nums' }}>
                            {line.previousReturnedQuantity || 0}
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: '600', color: '#10B981', fontVariantNumeric: 'tabular-nums' }}>
                            {line.remainingQuantity}
                          </td>
                          <td style={{ textAlign: 'center' }}>{line.unit || 'Pcs'}</td>
                          <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            Rs. {Number(line.rate || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max={line.remainingQuantity}
                              step="any"
                              className="erp-filter-input"
                              style={{
                                width: '100%',
                                textAlign: 'right',
                                fontVariantNumeric: 'tabular-nums',
                                fontWeight: '600',
                                borderColor: parseFloat(line.quantity) > line.remainingQuantity ? '#EF4444' : undefined,
                              }}
                              value={line.quantity}
                              disabled={isReadOnly}
                              onChange={(e) => handleLineFieldChange(idx, e.target.value)}
                            />
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: '700', fontVariantNumeric: 'tabular-nums', color: '#1A1716' }}>
                            Rs. {Number(line.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          {!isReadOnly && (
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
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Totals Bar */}
            <div className="erp-summary-footer" style={{ marginTop: '0' }}>
              <div className="erp-summary-pill">
                <span className="label">Total Return Quantity:</span>
                <span className="value" style={{ color: '#1A1716' }}>
                  {totalQuantity.toFixed(2)}
                </span>
              </div>
              <div className="erp-summary-pill">
                <span className="label">Total Return Amount:</span>
                <span className="value" style={{ color: '#C27A4E' }}>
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
              📄 Add
            </button>
            <button
              className="erp-btn-primary"
              style={{ width: '100%', justifyContent: 'center', background: '#A96841' }}
              onClick={handleSave}
              disabled={isReadOnly || lines.length === 0}
            >
              💾 Save
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleEdit}
              disabled={formMode === 'EDIT' || returns.length === 0}
            >
              ✏️ Edit
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleCancel}
              disabled={isReadOnly && formMode !== 'ADD'}
            >
              ↩ Cancel
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center', color: '#EF4444' }}
              onClick={handleDelete}
              disabled={returns.length === 0}
            >
              ❌ Delete
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleFind}
            >
              🔍 Find
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => window.print()}
            >
              🖨️ Print
            </button>

            <div style={{ margin: '8px 0', borderTop: '1px solid #E7E3DC' }}></div>

            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleFirst}
              disabled={returns.length === 0 || currentIndex === 0}
            >
              ⏮ First
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handlePrevious}
              disabled={returns.length === 0 || currentIndex <= 0}
            >
              ◀ Prev
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleNext}
              disabled={returns.length === 0 || currentIndex >= returns.length - 1}
            >
              Next ▶
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleLast}
              disabled={returns.length === 0 || currentIndex === returns.length - 1}
            >
              Last ⏭
            </button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
