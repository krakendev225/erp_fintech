import React, { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import AccountSelect from '../../components/forms/AccountSelect';
import { useAccounts } from '../../context/AccountContext';
import { getActiveStockItems, getAllStockItems } from '../../storage/stockStorage';
import { Plus, Save, RotateCcw, Search, Printer, SkipBack, ChevronLeft, ChevronRight, SkipForward, X } from 'lucide-react';
import {
  loadSalesInvoices,
  syncSalesInvoicesFromPostgres,
  getNextSalesInvoiceNumber,
  getNextSalesVoucherUid,
  getCustomerBalance,
} from '../../storage/salesInvoiceStorage';
import { invoicesApi } from '../../api/invoices';
import { loadDraft, saveDraft, clearDraft } from '../../storage/draftStorage.js';

export default function SalesInvoicePage({ targetVoucherNo }) {
  const { getSalesAccounts, getCustomerAccounts, accounts } = useAccounts();

  const [invoices, setInvoices] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [formMode, setFormMode] = useState('ADD'); // 'VIEW', 'ADD'

  // Lookups
  const [activeStockItems, setActiveStockItems] = useState([]);
  const [allStockMaster, setAllStockMaster] = useState([]);

  // Form Fields
  const todayIso = new Date().toISOString().split('T')[0];
  const [voucherUid, setVoucherUid] = useState('1001');
  const [voucherNo, setVoucherNo] = useState('SST-000001');
  const [voucherDate, setVoucherDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [salesPerson, setSalesPerson] = useState('');
  const [location, setLocation] = useState('');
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
    const activeItems = getActiveStockItems();
    const allItems = getAllStockItems();

    setActiveStockItems(activeItems);
    setAllStockMaster(allItems);

    return {
      defaultSalesAcc: sAccs.length > 0 ? sAccs[0].id : '',
      defaultCustomerAcc: cAccs.length > 0 ? cAccs[0].id : '',
    };
  };

  const fetchAndSyncInvoices = async () => {
    const defaults = reloadLookups();
    try {
      const data = await invoicesApi.getSalesInvoices();
      if (Array.isArray(data)) {
        syncSalesInvoicesFromPostgres(data);
      }
    } catch (err) {
      console.error('Failed to fetch sales invoices from API:', err);
    }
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
    fetchAndSyncInvoices();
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

  // Auto-select default accounts when accounts finish loading in ADD mode
  useEffect(() => {
    if (formMode === 'ADD') {
      if (!salesAccountId) {
        const sAccs = getSalesAccounts();
        if (sAccs.length > 0) {
          setSalesAccountId(sAccs[0].id);
        }
      }
      if (!customerAccountId) {
        const cAccs = getCustomerAccounts();
        if (cAccs.length > 0) {
          setCustomerAccountId(cAccs[0].id);
        }
      }
    }
  }, [formMode, salesAccountId, customerAccountId, accounts, getSalesAccounts, getCustomerAccounts]);

  const initNewInvoice = (defaultSalesAccId, defaultCustAccId) => {
    const sAccs = getSalesAccounts();
    const cAccs = getCustomerAccounts();
    setFormMode('ADD');
    setVoucherUid(getNextSalesVoucherUid());
    setVoucherNo(getNextSalesInvoiceNumber());
    setVoucherDate(todayIso);
    setDueDate(todayIso);
    setSalesPerson('');
    setLocation('');
    setBillNo('');
    setSalesAccountId(defaultSalesAccId || sAccs[0]?.id || '');
    setCustomerAccountId(defaultCustAccId || cAccs[0]?.id || '');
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
    setVoucherUid(inv.voucherUid || '1000');
    setVoucherNo(inv.voucherNo);
    setVoucherDate(inv.voucherDate);
    setDueDate(inv.dueDate || inv.voucherDate);
    setSalesPerson(inv.salesPerson || '');
    setLocation(inv.location || '');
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
      const stockItem = allStockMaster.find((it) => it.id === itemId || it.pgId === itemId || it.itemCode === itemId);
      if (stockItem) {
        const qty = parseFloat(updated[index].quantity) || 1;
        const rate = stockItem.saleRate || 0;
        updated[index] = {
          ...updated[index],
          itemId: stockItem.pgId || stockItem.id,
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
  const handleSave = async () => {
    try {
      const sAccs = getSalesAccounts();
      const cAccs = getCustomerAccounts();

      const salesAcc = sAccs.find(
        (a) => a.id === salesAccountId || a.code === salesAccountId
      );
      const customerAcc = cAccs.find(
        (a) => a.id === customerAccountId || a.code === customerAccountId
      );

      const salesAccPgId = salesAcc?.id || (salesAccountId && salesAccountId.length > 20 ? salesAccountId : null);
      const customerAccPgId = customerAcc?.id || (customerAccountId && customerAccountId.length > 20 ? customerAccountId : null);

      if (!salesAccPgId) {
        alert('Selected Sales Account does not have a valid PostgreSQL reference. Please select a valid account from Chart of Accounts.');
        return;
      }
      if (!customerAccPgId) {
        alert('Selected Customer Account does not have a valid PostgreSQL reference. Please select a valid account from Chart of Accounts.');
        return;
      }

      const payload = {
        voucherDate,
        dueDate,
        salesAccountId: salesAccPgId,
        customerAccountId: customerAccPgId,
        description,
        lines: lines.map((l) => ({
          itemId: l.itemId,
          quantity: parseFloat(l.quantity) || 0,
          rate: parseFloat(l.rate) || 0,
        })),
      };

      if (formMode === 'ADD') {
        const result = await invoicesApi.createSalesInvoice(payload);
        clearDraft('sales_invoice_draft');
        const createdVoucher = result.voucher;
        alert(
          `Sales Invoice ${createdVoucher.voucherNumber} posted successfully!\n` +
            `Ledger & Stock Movements updated.`
        );

        await fetchAndSyncInvoices();
      }
    } catch (err) {
      alert(`Validation / Server Error: ${err.message}`);
    }
  };

  const handleCancel = () => {
    if (invoices.length > 0 && currentIndex >= 0 && currentIndex < invoices.length) {
      displayInvoice(invoices[currentIndex]);
    } else {
      initNewInvoice();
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
    const searchNo = prompt('Enter Sales Invoice No to find (e.g. SST-000001):');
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
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Due Date *</span>
                <input
                  type="date"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  value={dueDate}
                  disabled={isReadOnly}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Sales Person</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. John Doe"
                  value={salesPerson}
                  disabled={isReadOnly}
                  onChange={(e) => setSalesPerson(e.target.value)}
                />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Sales A/c *</span>
                <AccountSelect
                  style={{ width: '100%' }}
                  value={salesAccountId}
                  disabled={isReadOnly}
                  onChange={(e) => setSalesAccountId(e.target.value)}
                  getValidAccounts={getSalesAccounts}
                  placeholder="-- Select Sales A/c --"
                  emptyMessage="No valid Sales accounts available."
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Customer A/c *</span>
                <AccountSelect
                  style={{ width: '100%' }}
                  value={customerAccountId}
                  disabled={isReadOnly}
                  onChange={(e) => setCustomerAccountId(e.target.value)}
                  getValidAccounts={getCustomerAccounts}
                  placeholder="-- Select Customer A/c --"
                  emptyMessage="No valid Customer accounts available."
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
                    color: customerBalDisplay.includes('Dr') ? '#10B981' : '#EF4444',
                  }}
                  readOnly
                  value={`Rs. ${customerBalDisplay}`}
                />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 3' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Sales invoice to customer"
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
                    {lines.map((line, idx) => (
                      <tr key={line.id || idx}>
                        <td>
                          <span className="erp-type-badge">{line.itemCode || '—'}</span>
                        </td>
                        <td>
                          {isReadOnly ? (
                            <span style={{ fontWeight: '500' }}>{line.itemName || line.itemCode}</span>
                          ) : (
                            <select
                              className="erp-filter-select"
                              style={{ width: '100%' }}
                              value={line.itemId}
                              onChange={(e) => handleItemSelect(idx, e.target.value)}
                            >
                              <option value="">-- Select Stock Item --</option>
                              {activeStockItems.map((item) => (
                                <option key={item.id} value={item.pgId || item.id}>
                                  {item.itemCode} — {item.itemName} ({item.unit})
                                </option>
                              ))}
                            </select>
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
                              className="erp-btn-secondary danger"
                              onClick={() => handleRemoveLine(idx)}
                              disabled={lines.length <= 1}
                              title="Delete line"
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

              {!isReadOnly && (
                <div style={{ marginTop: '12px' }}>
                  <button className="erp-btn-secondary" onClick={handleAddLine}>
                    <Plus size={14} /> Add Item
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
              onClick={() => initNewInvoice()}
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
              disabled={invoices.length === 0 || currentIndex === 0}
            >
              <SkipBack size={14} /> First
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handlePrevious}
              disabled={invoices.length === 0 || currentIndex <= 0}
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleNext}
              disabled={invoices.length === 0 || currentIndex >= invoices.length - 1}
            >
              Next <ChevronRight size={14} />
            </button>
            <button
              className="erp-btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleLast}
              disabled={invoices.length === 0 || currentIndex === invoices.length - 1}
            >
              Last <SkipForward size={14} />
            </button>
          </div>
        </div>
      </Panel>
    </section>
  );
}
