import { useState, useEffect } from 'react';
import {
  Plus,
  Save,
  RotateCcw,
  Search,
  Printer,
  SkipBack,
  ChevronLeft,
  ChevronRight,
  SkipForward,
  X,
} from 'lucide-react';
import Panel from '../../components/ui/Panel';
import { getCustomerBalance, loadSalesInvoices } from '../../storage/salesInvoiceStorage.js';
import { useAccounts } from '../../context/AccountContext';
import {
  loadSalesReturns,
  syncSalesReturnsFromPostgres,
  getNextSalesReturnNumber,
  getNextSalesReturnVoucherUid,
  getReturnableSalesInvoices,
  getReturnableSalesItems,
} from '../../storage/salesReturnStorage.js';
import { returnsApi } from '../../api/returns.js';

export default function SalesReturnView({ targetVoucherNo }) {
  const { getSalesReturnAccounts, getCustomerAccounts, accounts } = useAccounts();
  const [returns, setReturns] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [formMode, setFormMode] = useState('ADD'); // 'VIEW', 'ADD'

  // Lookups
  const [returnableInvoices, setReturnableInvoices] = useState([]);

  // Form Fields
  const todayIso = new Date().toISOString().split('T')[0];
  const [voucherUid, setVoucherUid] = useState('1001');
  const [voucherNo, setVoucherNo] = useState('SRT-000001');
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

  const fetchAndSyncReturns = async () => {
    const invs = reloadLookups();
    try {
      const data = await returnsApi.getSalesReturns();
      if (Array.isArray(data)) {
        syncSalesReturnsFromPostgres(data);
      }
    } catch (err) {
      console.error('Failed to fetch sales returns from API:', err);
    }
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
    fetchAndSyncReturns();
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
    const invoice = invs.find((i) => i.voucherNo === invNo || i.id === invNo);

    if (invoice) {
      setSalesPerson(invoice.salesPerson || '');
      setLocation(invoice.location || 'Main Store');
      setBillNo(invoice.billNo || '');
      setCustomerAccountId(invoice.customerAccountId || '');
      setCustomerAccountName(invoice.customerAccountName || '');
      setSalesAccountId(invoice.salesAccountId || '');
      setSalesAccountName(invoice.salesAccountName || '');

      const returnableItems = getReturnableSalesItems(invoice.id || invNo);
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
    setSelectedInvoiceNo(ret.originalSalesInvoiceNo || '');
    setSalesPerson(ret.salesPerson || '');
    setLocation(ret.location || 'Main Store');
    setBillNo(ret.billNo || '');
    setCustomerAccountId(ret.customerAccountId);
    setCustomerAccountName(ret.customerAccountName || '');
    setSalesAccountId(ret.salesAccountId);
    setSalesAccountName(ret.salesAccountName || '');
    setDescription(ret.description || '');

    const returnableItems = getReturnableSalesItems(ret.originalSalesInvoiceId || ret.originalSalesInvoiceNo, ret.voucherNo);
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
      alert('Sales Return must have at least one return item line.');
      return;
    }
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  // Action Handlers
  const handleSave = async () => {
    try {
      if (!selectedInvoiceNo) {
        throw new Error('Please select an original Sales Invoice to return against.');
      }

      const activeLines = lines.filter((l) => parseFloat(l.quantity) > 0);
      if (activeLines.length === 0) {
        throw new Error('At least one item with a return quantity greater than 0 is required.');
      }

      const allInvs = loadSalesInvoices();
      const origInvoice = allInvs.find((i) => i.voucherNo === selectedInvoiceNo || i.id === selectedInvoiceNo);
      if (!origInvoice) {
        throw new Error(`Original Sales Invoice "${selectedInvoiceNo}" not found.`);
      }

      const srAccs = getSalesReturnAccounts();
      const targetSrAcc = srAccs[0] || accounts.find((a) => a.code === '4110002') || accounts[0];
      const srAccPgId = targetSrAcc?.id;

      if (!srAccPgId) {
        throw new Error('Sales Return Account PostgreSQL reference not found. Please create a Sales Return account in Chart of Accounts.');
      }

      const custAccs = getCustomerAccounts();
      const targetCustAcc = custAccs.find((a) => a.id === origInvoice.customerAccountId || a.code === origInvoice.customerAccountId) || accounts.find((a) => a.id === origInvoice.customerAccountId);
      const custAccPgId = targetCustAcc?.id || (origInvoice.customerAccountId && origInvoice.customerAccountId.length > 20 ? origInvoice.customerAccountId : null);

      if (!custAccPgId) {
        throw new Error('Customer Account PostgreSQL reference not found. Please select a valid customer in Chart of Accounts.');
      }

      const payload = {
        returnDate: voucherDate,
        originalInvoiceId: origInvoice.id,
        customerAccountId: custAccPgId,
        salesReturnAccountId: srAccPgId,
        description,
        lines: activeLines.map((l) => ({
          originalInvoiceLineId: l.originalInvoiceLineId || l.id,
          quantity: parseFloat(l.quantity) || 0,
        })),
      };

      if (formMode === 'ADD') {
        const result = await returnsApi.createSalesReturn(payload);
        const createdVoucher = result.voucher;
        alert(
          `Sales Return ${createdVoucher.voucherNumber} posted successfully!\n` +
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
    const searchNo = prompt('Enter Sales Return No to find (e.g. SRT-000001):');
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
      alert(`Sales Return "${searchNo}" not found.`);
    }
  };

  const isReadOnly = formMode === 'VIEW';

  return (
    <section className="page active">
      <Panel title="SALES RETURN">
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
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Original Sales Inv. *</span>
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
                        {inv.voucherNo} — Bill #{inv.billNo || 'N/A'} ({inv.customerAccountName})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Sales Person</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={salesPerson} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Customer A/c</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={customerAccountName} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Customer Current Bal.</span>
                <input
                  type="text"
                  className="erp-filter-readonly"
                  style={{
                    width: '100%',
                    fontWeight: '600',
                    color: customerBalDisplay.includes('Dr') ? '#10B981' : '#EF4444',
                  }}
                  readOnly
                  value={`Rs. ${customerBalDisplay}`}
                />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Sales A/c</span>
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value={salesAccountName} />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 3' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Sales return from customer"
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
                              className="erp-btn-secondary"
                              onClick={() => handleRemoveLine(idx)}
                              disabled={lines.length <= 1}
                              title="Remove line"
                              style={{ padding: '4px 8px', color: '#EF4444' }}
                            >
                              <X size={14} />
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
              <Plus size={14} /> Add
            </button>
            <button
              className="erp-btn-primary"
              style={{ width: '100%', justifyContent: 'center', background: '#A96841' }}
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
    </section>
  );
}
