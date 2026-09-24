import React, { useState, useEffect } from 'react';
import Panel from '../../components/ui/Panel';
import AccountSelect from '../../components/forms/AccountSelect';
import { useAccounts } from '../../context/AccountContext';
import { getActiveStockItems, getAllStockItems } from '../../storage/stockStorage';
import { Plus, Save, RotateCcw, Search, Printer, SkipBack, ChevronLeft, ChevronRight, SkipForward, X } from 'lucide-react';
import {
  loadPurchaseInvoices,
  syncPurchaseInvoicesFromPostgres,
  getNextPurchaseInvoiceNumber,
  getNextVoucherUid,
  getSupplierBalance,
} from '../../storage/purchaseInvoiceStorage';
import { invoicesApi } from '../../api/invoices';
import { loadDraft, saveDraft, clearDraft } from '../../storage/draftStorage.js';

export default function PurchaseInvoicePage({ targetVoucherNo }) {
  const { getPurchaseAccounts, getSupplierAccounts, accounts } = useAccounts();

  const [invoices, setInvoices] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [formMode, setFormMode] = useState('ADD'); // 'VIEW', 'ADD'

  // Lookups
  const [activeStockItems, setActiveStockItems] = useState([]);
  const [allStockMaster, setAllStockMaster] = useState([]);

  // Form Fields
  const todayIso = new Date().toISOString().split('T')[0];
  const [voucherUid, setVoucherUid] = useState('1001');
  const [voucherNo, setVoucherNo] = useState('PST-000001');
  const [voucherDate, setVoucherDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [billNo, setBillNo] = useState('');
  const [purchaseAccountId, setPurchaseAccountId] = useState('');
  const [supplierAccountId, setSupplierAccountId] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState([]);

  // Supplier current balance
  const [supplierBalDisplay, setSupplierBalDisplay] = useState('0.00');

  const reloadLookups = () => {
    const pAccs = getPurchaseAccounts();
    const sAccs = getSupplierAccounts();
    const activeItems = getActiveStockItems();
    const allItems = getAllStockItems();

    setActiveStockItems(activeItems);
    setAllStockMaster(allItems);

    return {
      defaultPurchaseAcc: pAccs.length > 0 ? pAccs[0].id : '',
      defaultSupplierAcc: sAccs.length > 0 ? sAccs[0].id : '',
    };
  };

  const fetchAndSyncInvoices = async () => {
    const defaults = reloadLookups();
    try {
      const data = await invoicesApi.getPurchaseInvoices();
      if (Array.isArray(data)) {
        syncPurchaseInvoicesFromPostgres(data);
      }
    } catch (err) {
      console.error('Failed to fetch purchase invoices from API:', err);
    }
    const loaded = loadPurchaseInvoices();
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
      initNewInvoice(defaults.defaultPurchaseAcc, defaults.defaultSupplierAcc);
    }
  };

  useEffect(() => {
    fetchAndSyncInvoices();
  }, [targetVoucherNo]);

  // Update supplier balance whenever supplierAccountId changes
  useEffect(() => {
    if (supplierAccountId) {
      const balObj = getSupplierBalance(supplierAccountId);
      setSupplierBalDisplay(balObj.display);
    } else {
      setSupplierBalDisplay('0.00');
    }
  }, [supplierAccountId, invoices]);

  // Auto-select default accounts when accounts finish loading in ADD mode
  useEffect(() => {
    if (formMode === 'ADD') {
      if (!purchaseAccountId) {
        const pAccs = getPurchaseAccounts();
        if (pAccs.length > 0) {
          setPurchaseAccountId(pAccs[0].id);
        }
      }
      if (!supplierAccountId) {
        const sAccs = getSupplierAccounts();
        if (sAccs.length > 0) {
          setSupplierAccountId(sAccs[0].id);
        }
      }
    }
  }, [formMode, purchaseAccountId, supplierAccountId, accounts, getPurchaseAccounts, getSupplierAccounts]);

  const initNewInvoice = (defaultPurchAccId, defaultSuppAccId) => {
    const pAccs = getPurchaseAccounts();
    const sAccs = getSupplierAccounts();
    setFormMode('ADD');
    setVoucherUid(getNextVoucherUid());
    setVoucherNo(getNextPurchaseInvoiceNumber());
    setVoucherDate(todayIso);
    setDueDate(todayIso);
    setBillNo('');
    setPurchaseAccountId(defaultPurchAccId || pAccs[0]?.id || '');
    setSupplierAccountId(defaultSuppAccId || sAccs[0]?.id || '');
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
    setDueDate(inv.dueDate);
    setBillNo(inv.billNo || '');
    const pAccs = getPurchaseAccounts();
    const sAccs = getSupplierAccounts();
    setPurchaseAccountId(inv.purchaseAccountId || (pAccs.length > 0 ? pAccs[0].id : ''));
    setSupplierAccountId(inv.supplierAccountId || (sAccs.length > 0 ? sAccs[0].id : ''));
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
      alert('Purchase Invoice must have at least one item line.');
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
        const rate = stockItem.purchaseRate || 0;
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
      const pAccs = getPurchaseAccounts();
      const sAccs = getSupplierAccounts();

      const purchaseAcc = pAccs.find(
        (a) => a.id === purchaseAccountId || a.code === purchaseAccountId
      );
      const supplierAcc = sAccs.find(
        (a) => a.id === supplierAccountId || a.code === supplierAccountId
      );

      const purchaseAccPgId = purchaseAcc?.id || (purchaseAccountId && purchaseAccountId.length > 20 ? purchaseAccountId : null);
      const supplierAccPgId = supplierAcc?.id || (supplierAccountId && supplierAccountId.length > 20 ? supplierAccountId : null);

      if (!purchaseAccPgId) {
        alert('Selected Purchase Account does not have a valid PostgreSQL reference. Please select a valid account from Chart of Accounts.');
        return;
      }
      if (!supplierAccPgId) {
        alert('Selected Supplier Account does not have a valid PostgreSQL reference. Please select a valid account from Chart of Accounts.');
        return;
      }

      const payload = {
        voucherDate,
        dueDate,
        billNo,
        purchaseAccountId: purchaseAccPgId,
        supplierAccountId: supplierAccPgId,
        description,
        lines: lines.map((l) => ({
          itemId: l.itemId,
          quantity: parseFloat(l.quantity) || 0,
          rate: parseFloat(l.rate) || 0,
        })),
      };

      if (formMode === 'ADD') {
        const result = await invoicesApi.createPurchaseInvoice(payload);
        clearDraft('purchase_invoice_draft');
        const createdVoucher = result.voucher;
        alert(
          `Purchase Invoice ${createdVoucher.voucherNumber} posted successfully!\n` +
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
    const searchNo = prompt('Enter Purchase Invoice No to find (e.g. PST-000001):');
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
      alert(`Purchase Invoice "${searchNo}" not found.`);
    }
  };

  const isReadOnly = formMode === 'VIEW';

  return (
    <section className="page active">
      <Panel title="PURCHASE INVOICE">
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
                <input type="text" className="erp-filter-readonly" style={{ width: '100%' }} readOnly value="PST (Purchase Invoice)" />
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
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Bill / Delivery No.</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. BILL-9941"
                  value={billNo}
                  disabled={isReadOnly}
                  onChange={(e) => setBillNo(e.target.value)}
                />
              </div>

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Purchase A/c *</span>
                <AccountSelect
                  style={{ width: '100%' }}
                  value={purchaseAccountId}
                  disabled={isReadOnly}
                  onChange={(e) => setPurchaseAccountId(e.target.value)}
                  getValidAccounts={getPurchaseAccounts}
                  placeholder="-- Select Purchase A/c --"
                  emptyMessage="No valid Purchase accounts available."
                />
              </div>
              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Supplier A/c *</span>
                <AccountSelect
                  style={{ width: '100%' }}
                  value={supplierAccountId}
                  disabled={isReadOnly}
                  onChange={(e) => setSupplierAccountId(e.target.value)}
                  getValidAccounts={getSupplierAccounts}
                  placeholder="-- Select Supplier A/c --"
                  emptyMessage="No valid Supplier accounts available."
                />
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

              <div className="erp-filter-field" style={{ flexDirection: 'column', alignItems: 'flex-start', gridColumn: 'span 3' }}>
                <span className="erp-filter-label" style={{ marginBottom: '4px' }}>Description / Narration</span>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. Initial stock purchase from supplier"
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
                Purchased Stock Items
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
