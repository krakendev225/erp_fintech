import { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import {
  getSalesAccounts,
  getCustomerAccounts,
  getAllTransactionalAccounts,
} from '../../storage/coaStorage';
import {
  getActiveStockItems,
  getAllStockItems,
  getCurrentStockQuantity,
} from '../../storage/stockStorage';
import {
  loadSalesInvoices,
  getNextSalesInvoiceNumber,
  getNextSalesVoucherUid,
  getCustomerBalance,
  postSalesInvoice,
  updateSalesInvoice,
  deleteSalesInvoice,
} from '../../storage/salesInvoiceStorage';

export default function SalesInvoicePage({ targetVoucherNo }) {
  const [invoices, setInvoices] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [formMode, setFormMode] = useState('ADD'); // 'VIEW', 'ADD', 'EDIT'

  // Lookups
  const [salesAccounts, setSalesAccounts] = useState([]);
  const [customerAccounts, setCustomerAccounts] = useState([]);
  const [activeStockItems, setActiveStockItems] = useState([]);
  const [allStockMaster, setAllStockMaster] = useState([]);

  // Form Fields
  const todayIso = new Date().toISOString().split('T')[0];
  const [voucherUid, setVoucherUid] = useState('1001');
  const [voucherNo, setVoucherNo] = useState('SI-000001');
  const [voucherDate, setVoucherDate] = useState(todayIso);
  const [salesPerson, setSalesPerson] = useState('');
  const [location, setLocation] = useState('Main Store');
  const [billNo, setBillNo] = useState('');
  const [salesAccountId, setSalesAccountId] = useState('');
  const [customerAccountId, setCustomerAccountId] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState([]);

  // Customer current balance
  const [customerBalDisplay, setCustomerBalDisplay] = useState('0.00');

  const reloadLookups = () => {
    const sAccs = getSalesAccounts();
    const cAccs = getCustomerAccounts();
    const allCOA = getAllTransactionalAccounts();
    const activeItems = getActiveStockItems();
    const allItems = getAllStockItems();

    setSalesAccounts(sAccs.length > 0 ? sAccs : allCOA);
    setCustomerAccounts(cAccs.length > 0 ? cAccs : allCOA);
    setActiveStockItems(activeItems);
    setAllStockMaster(allItems);

    return {
      defaultSalesAcc: sAccs.length > 0 ? sAccs[0].id : (allCOA[0]?.id || ''),
      defaultCustomerAcc: cAccs.length > 0 ? cAccs[0].id : (allCOA[0]?.id || ''),
    };
  };

  const loadInvoicesAndInit = () => {
    const defaults = reloadLookups();
    const loaded = loadSalesInvoices();
    setInvoices(loaded);

    if (targetVoucherNo) {
      const match = loaded.find(
        (inv) =>
          inv.voucherNo === targetVoucherNo ||
          String(inv.voucherUid) === String(targetVoucherNo)
      );
      if (match) {
        const idx = loaded.indexOf(match);
        setCurrentIndex(idx);
        displayInvoice(match);
        return;
      }
    }

    if (loaded.length > 0) {
      setCurrentIndex(loaded.length - 1);
      displayInvoice(loaded[loaded.length - 1]);
    } else {
      initNewInvoice(defaults.defaultSalesAcc, defaults.defaultCustomerAcc);
    }
  };

  useEffect(() => {
    loadInvoicesAndInit();
  }, [targetVoucherNo]);

  // Update customer balance whenever customerAccountId changes
  useEffect(() => {
    if (customerAccountId) {
      const balObj = getCustomerBalance(customerAccountId);
      setCustomerBalDisplay(balObj.display);
    } else {
      setCustomerBalDisplay('0.00');
    }
  }, [customerAccountId, invoices]);

  const initNewInvoice = (defaultSalesAccId, defaultCustAccId) => {
    setFormMode('ADD');
    setVoucherUid(getNextSalesVoucherUid());
    setVoucherNo(getNextSalesInvoiceNumber());
    setVoucherDate(todayIso);
    setSalesPerson('');
    setLocation('Main Store');
    setBillNo('');
    setSalesAccountId(defaultSalesAccId || salesAccounts[0]?.id || '');
    setCustomerAccountId(defaultCustAccId || customerAccounts[0]?.id || '');
    setDescription('');
    setLines([
      {
        id: `line-${Date.now()}`,
        itemId: '',
        itemCode: '',
        itemName: '',
        unit: 'Pcs',
        quantity: '1',
        rate: '',
        amount: 0,
      },
    ]);
  };

  const displayInvoice = (inv) => {
    setFormMode('VIEW');
    setVoucherUid(inv.voucherUid || '1001');
    setVoucherNo(inv.voucherNo);
    setVoucherDate(inv.voucherDate);
    setSalesPerson(inv.salesPerson || '');
    setLocation(inv.location || 'Main Store');
    setBillNo(inv.billNo || '');
    setSalesAccountId(inv.salesAccountId);
    setCustomerAccountId(inv.customerAccountId);
    setDescription(inv.description || '');
    setLines(
      inv.lines.map((l) => ({
        ...l,
        quantity: String(l.quantity),
        rate: String(l.rate),
      }))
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

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}-${Math.random()}`,
        itemId: '',
        itemCode: '',
        itemName: '',
        unit: 'Pcs',
        quantity: '1',
        rate: '',
        amount: 0,
      },
    ]);
  };

  const handleRemoveLine = (idx) => {
    if (lines.length <= 1) {
      alert('Sales Invoice must have at least one item line.');
      return;
    }
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleItemSelect = (index, itemId) => {
    setLines((prev) => {
      const updated = [...prev];
      const stockItem = allStockMaster.find((it) => it.id === itemId || it.itemCode === itemId);
      if (stockItem) {
        const qty = parseFloat(updated[index].quantity) || 1;
        const rate = stockItem.saleRate || 0;
        updated[index] = {
          ...updated[index],
          itemId: stockItem.id,
          itemCode: stockItem.itemCode,
          itemName: stockItem.itemName,
          unit: stockItem.unit || 'Pcs',
          rate: String(rate),
          amount: qty * rate,
        };
      } else {
        updated[index] = {
          ...updated[index],
          itemId: '',
          itemCode: '',
          itemName: '',
          rate: '',
          amount: 0,
        };
      }
      return updated;
    });
  };

  const handleLineFieldChange = (index, field, value) => {
    setLines((prev) => {
      const updated = [...prev];
      const target = { ...updated[index], [field]: value };
      const q = parseFloat(field === 'quantity' ? value : target.quantity) || 0;
      const r = parseFloat(field === 'rate' ? value : target.rate) || 0;
      target.amount = q * r;
      updated[index] = target;
      return updated;
    });
  };

  // Action Handlers
  const handleSave = () => {
    try {
      const payload = {
        voucherUid,
        voucherDate,
        salesPerson,
        location,
        billNo,
        salesAccountId,
        customerAccountId,
        description,
        lines: lines.map((l) => ({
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
        const result = postSalesInvoice(payload);
        alert(
          `Sales Invoice ${result.invoice.voucherNo} saved successfully!\n` +
            `Total Quantity: ${result.invoice.totalQuantity} | Total Amount: Rs. ${result.invoice.totalAmount.toLocaleString()}\n` +
            `Ledger & Stock Movements updated.`
        );
        const updatedList = loadSalesInvoices();
        setInvoices(updatedList);
        setCurrentIndex(updatedList.length - 1);
        displayInvoice(result.invoice);
      } else if (formMode === 'EDIT') {
        const result = updateSalesInvoice(voucherNo, payload);
        alert(`Sales Invoice ${result.invoice.voucherNo} updated successfully!`);
        const updatedList = loadSalesInvoices();
        setInvoices(updatedList);
        displayInvoice(result.invoice);
      }
    } catch (err) {
      alert(`Validation Error: ${err.message}`);
    }
  };

  const handleEdit = () => {
    if (invoices.length === 0 || currentIndex === -1) {
      alert('No invoice loaded to edit.');
      return;
    }
    setFormMode('EDIT');
  };

  const handleCancel = () => {
    if (invoices.length > 0 && currentIndex >= 0 && currentIndex < invoices.length) {
      displayInvoice(invoices[currentIndex]);
    } else {
      initNewInvoice();
    }
  };

  const handleDelete = () => {
    if (invoices.length === 0 || currentIndex === -1) {
      alert('No invoice selected to delete.');
      return;
    }

    const currentInv = invoices[currentIndex];
    if (
      window.confirm(
        `Are you sure you want to delete Sales Invoice "${currentInv.voucherNo}"? This will reverse all ledger entries and stock movements.`
      )
    ) {
      try {
        deleteSalesInvoice(currentInv.voucherNo);
        alert(`Sales Invoice ${currentInv.voucherNo} deleted successfully.`);
        const updated = loadSalesInvoices();
        setInvoices(updated);
        if (updated.length > 0) {
          const nextIdx = Math.max(0, currentIndex - 1);
          setCurrentIndex(nextIdx);
          displayInvoice(updated[nextIdx]);
        } else {
          setCurrentIndex(-1);
          initNewInvoice();
        }
      } catch (err) {
        alert(`Delete Error: ${err.message}`);
      }
    }
  };

  // Navigation Handlers
  const handleFirst = () => {
    if (invoices.length > 0) {
      setCurrentIndex(0);
      displayInvoice(invoices[0]);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      const prevIdx = currentIndex - 1;
      setCurrentIndex(prevIdx);
      displayInvoice(invoices[prevIdx]);
    }
  };

  const handleNext = () => {
    if (currentIndex < invoices.length - 1) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      displayInvoice(invoices[nextIdx]);
    }
  };

  const handleLast = () => {
    if (invoices.length > 0) {
      const lastIdx = invoices.length - 1;
      setCurrentIndex(lastIdx);
      displayInvoice(invoices[lastIdx]);
    }
  };

  const handleFind = () => {
    const searchNo = prompt('Enter Sales Invoice No to find (e.g. SI-000001):');
    if (!searchNo) return;
    const foundIdx = invoices.findIndex(
      (inv) =>
        inv.voucherNo.toLowerCase() === searchNo.trim().toLowerCase() ||
        (inv.billNo && inv.billNo.toLowerCase() === searchNo.trim().toLowerCase())
    );
    if (foundIdx !== -1) {
      setCurrentIndex(foundIdx);
      displayInvoice(invoices[foundIdx]);
    } else {
      alert(`Sales Invoice "${searchNo}" not found.`);
    }
  };

  const isReadOnly = formMode === 'VIEW';

  return (
    <section className="page active">
      <Panel title="SALES INVOICE">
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
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value="SST (Sales Invoice)" />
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
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Sales A/c *</span>
                <select
                  className="erp-filter-select"
                  style={{ width: '100%' }}
                  value={salesAccountId}
                  disabled={isReadOnly}
                  onChange={(e) => setSalesAccountId(e.target.value)}
                >
                  {salesAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.id} — {acc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Customer A/c *</span>
                <select
                  className="erp-filter-select"
                  style={{ width: '100%' }}
                  value={customerAccountId}
                  disabled={isReadOnly}
                  onChange={(e) => setCustomerAccountId(e.target.value)}
                >
                  {customerAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.id} — {acc.name}
                    </option>
                  ))}
                </select>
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
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 2' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Counter sale of items"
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
                Sold Stock Items
              </div>
              <div className="tablewrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th style={{ width: '14%' }}>Item Code</th>
                      <th style={{ width: '34%' }}>Item Name</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Qty</th>
                      <th style={{ width: '10%', textAlign: 'center' }}>Unit</th>
                      <th style={{ width: '14%', textAlign: 'right' }}>Rate (Rs.)</th>
                      <th style={{ width: '16%', textAlign: 'right' }}>Amount (Rs.)</th>
                      {!isReadOnly && <th style={{ width: '5%', textAlign: 'center' }}>✕</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line, idx) => {
                      const currentAvail = line.itemId
                        ? getCurrentStockQuantity(line.itemId, {
                            excludeVoucherNo: formMode === 'EDIT' ? voucherNo : null,
                            excludeVoucherType: 'Sales Invoice',
                          })
                        : null;

                      return (
                        <tr key={line.id || idx}>
                          <td>
                            <span className="erp-type-badge">{line.itemCode || '—'}</span>
                          </td>
                          <td>
                            {isReadOnly ? (
                              <span style={{ fontWeight: '500' }}>{line.itemName || line.itemCode}</span>
                            ) : (
                              <div>
                                <select
                                  className="erp-filter-select"
                                  style={{ width: '100%' }}
                                  value={line.itemId}
                                  onChange={(e) => handleItemSelect(idx, e.target.value)}
                                >
                                  <option value="">-- Select Stock Item --</option>
                                  {activeStockItems.map((item) => {
                                    const avail = getCurrentStockQuantity(item.id, {
                                      excludeVoucherNo: formMode === 'EDIT' ? voucherNo : null,
                                      excludeVoucherType: 'Sales Invoice',
                                    });
                                    return (
                                      <option key={item.id} value={item.id}>
                                        {item.itemCode} — {item.itemName} (Avail: {avail} {item.unit})
                                      </option>
                                    );
                                  })}
                                </select>
                                {line.itemId && (
                                  <div
                                    style={{
                                      fontSize: '10px',
                                      marginTop: '2px',
                                      color: currentAvail > 0 ? '#10B981' : '#EF4444',
                                      fontWeight: '600',
                                    }}
                                  >
                                    Available Stock: {currentAvail} {line.unit || 'Pcs'}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              className="erp-filter-input"
                              style={{ width: '100%', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: '600' }}
                              value={line.quantity}
                              disabled={isReadOnly}
                              onChange={(e) => handleLineFieldChange(idx, 'quantity', e.target.value)}
                            />
                          </td>
                          <td style={{ textAlign: 'center' }}>{line.unit || 'Pcs'}</td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="erp-filter-input"
                              style={{ width: '100%', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                              value={line.rate}
                              disabled={isReadOnly}
                              onChange={(e) => handleLineFieldChange(idx, 'rate', e.target.value)}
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
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!isReadOnly && (
                <div style={{ marginTop: '12px' }}>
                  <button className="erp-btn-secondary" onClick={handleAddLine}>
                    ➕ Add Item
                  </button>
                </div>
              )}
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
              onClick={() => initNewInvoice()}
              disabled={formMode === 'ADD'}
            >
              📄 Add
            </button>
            <button
              className="erp-btn-primary"
              style={{ width: '100%', justifyContent: 'center', background: '#A96841' }}
              onClick={handleSave}
              disabled={isReadOnly}
            >
              💾 Save
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleEdit}
              disabled={formMode === 'EDIT' || invoices.length === 0}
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
              disabled={invoices.length === 0}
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
              🖨️ Print (S)
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => window.print()}
            >
              🖨️ Print (A/S)
            </button>

            <div style={{ margin: '8px 0', borderTop: '1px solid #E7E3DC' }}></div>

            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleFirst}
              disabled={invoices.length === 0 || currentIndex === 0}
            >
              ⏮ First
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handlePrevious}
              disabled={invoices.length === 0 || currentIndex <= 0}
            >
              ◀ Prev
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleNext}
              disabled={invoices.length === 0 || currentIndex >= invoices.length - 1}
            >
              Next ▶
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleLast}
              disabled={invoices.length === 0 || currentIndex === invoices.length - 1}
            >
              Last ⏭
            </button>
          </div>
        </div>
      </Panel>
    </section>
  );
}
