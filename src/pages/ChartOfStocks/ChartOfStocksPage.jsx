import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  RotateCcw,
} from 'lucide-react';
import {
  loadStockCategories,
  loadStockSubCategories,
  getAllStockItems,
  getNextItemCode,
  getCurrentStockQuantity,
  loadStockMovements,
  syncStockFromPostgres,
  syncStockMovementsFromPostgres,
  setItemCategoryAssignment,
} from '../../storage/stockStorage';
import { stockApi } from '../../api/stock';
import { reportsApi } from '../../api/reports.js';

export default function ChartOfStocksPage({ onNavigate }) {
  const [categories, setCategories] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');

  // Cascading Selection State
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [selectedSubCategoryId, setSelectedSubCategoryId] = useState(null);
  const [selectedItemId, setSelectedItemId] = useState(null);

  // Form Mode: 'VIEW' | 'ADD' | 'EDIT'
  const [formMode, setFormMode] = useState('VIEW');

  // Form Fields for Stock Item
  const [formData, setFormData] = useState({
    itemCode: '',
    barcode: '',
    itemName: '',
    categoryId: '',
    subCategoryId: '',
    unit: 'Pcs',
    purchaseRate: 0,
    saleRate: 0,
    openingQuantity: 0,
    openingRate: 0,
    reorderLevel: 5,
    isActive: true,
  });

  // Reload all data from PostgreSQL API
  const reloadData = useCallback(async () => {
    try {
      setLoading(true);
      setApiError(null);
      const [cats, subs, pgItems, pgMovementsResponse] = await Promise.all([
        stockApi.getStockCategories(),
        stockApi.getStockSubCategories(),
        stockApi.getStockItems(),
        reportsApi.getStockMovements(),
      ]);
      const movementsData = Array.isArray(pgMovementsResponse) ? pgMovementsResponse : (pgMovementsResponse?.data || []);
      const fetchedCats = cats || [];
      const fetchedSubs = subs || [];
      setCategories(fetchedCats);
      setSubCategories(fetchedSubs);

      const defaultCatId = selectedCategoryId || (fetchedCats[0]?.id || '');
      const defaultSubCatId = selectedSubCategoryId || (fetchedSubs[0]?.id || '');

      const synced = syncStockFromPostgres(pgItems, defaultCatId, defaultSubCatId);
      syncStockMovementsFromPostgres(movementsData);
      setStockItems(synced);
    } catch (err) {
      console.error('Error loading stock items from API:', err);
      setApiError(err.message || 'Unable to load stock data. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [selectedCategoryId, selectedSubCategoryId]);

  useEffect(() => {
    reloadData();
  }, [reloadData]);

  // Keep selectedCategoryId valid
  useEffect(() => {
    if (categories.length > 0) {
      if (!selectedCategoryId || !categories.some((c) => c.id === selectedCategoryId)) {
        setSelectedCategoryId(categories[0].id);
      }
    } else {
      setSelectedCategoryId(null);
    }
  }, [categories, selectedCategoryId]);

  // Keep selectedSubCategoryId valid
  useEffect(() => {
    if (selectedCategoryId) {
      const validSubs = subCategories.filter((s) => s.categoryId === selectedCategoryId);
      if (validSubs.length > 0) {
        if (!selectedSubCategoryId || !validSubs.some((s) => s.id === selectedSubCategoryId)) {
          setSelectedSubCategoryId(validSubs[0].id);
        }
      } else {
        setSelectedSubCategoryId(null);
      }
    } else {
      setSelectedSubCategoryId(null);
    }
  }, [subCategories, selectedCategoryId, selectedSubCategoryId]);

  // Filter SubCategories based on selected Category
  const filteredSubCategories = useMemo(() => {
    return subCategories.filter((sub) => sub.categoryId === selectedCategoryId);
  }, [subCategories, selectedCategoryId]);

  // Filter Items based on Cascading Selection or Search Query
  const filteredItems = useMemo(() => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return stockItems.filter(
        (it) =>
          (it.itemName && it.itemName.toLowerCase().includes(q)) ||
          (it.itemCode && String(it.itemCode).toLowerCase().includes(q))
      );
    }
    return stockItems.filter(
      (it) =>
        it.categoryId === selectedCategoryId &&
        it.subCategoryId === selectedSubCategoryId
    );
  }, [stockItems, selectedCategoryId, selectedSubCategoryId, searchQuery]);

  // Find currently selected item object
  const selectedItem = useMemo(() => {
    if (!selectedItemId) {
      return filteredItems.length > 0 ? filteredItems[0] : null;
    }
    return stockItems.find((it) => it.id === selectedItemId || it.pgId === selectedItemId) || null;
  }, [stockItems, selectedItemId, filteredItems]);

  // Keep selectedItemId in sync
  useEffect(() => {
    if (formMode === 'VIEW') {
      if (filteredItems.length > 0) {
        if (!selectedItemId || !filteredItems.some((it) => it.id === selectedItemId || it.pgId === selectedItemId)) {
          setSelectedItemId(filteredItems[0].id);
        }
      } else {
        setSelectedItemId(null);
      }
    }
  }, [filteredItems, selectedCategoryId, selectedSubCategoryId, formMode, selectedItemId]);

  // Update Form Data when selected item changes in VIEW mode
  useEffect(() => {
    if (formMode === 'VIEW' && selectedItem) {
      setFormData({
        itemCode: selectedItem.itemCode || '',
        barcode: selectedItem.barcode || selectedItem.itemCode || '',
        itemName: selectedItem.itemName || '',
        categoryId: selectedItem.categoryId || selectedCategoryId || '',
        subCategoryId: selectedItem.subCategoryId || selectedSubCategoryId || '',
        unit: selectedItem.unit || 'Pcs',
        purchaseRate: selectedItem.purchaseRate || 0,
        saleRate: selectedItem.saleRate || 0,
        openingQuantity: selectedItem.openingQuantity || 0,
        openingRate: selectedItem.openingRate || 0,
        reorderLevel: selectedItem.reorderLevel !== undefined ? selectedItem.reorderLevel : 5,
        isActive: selectedItem.isActive !== false,
      });
    }
  }, [selectedItem, formMode, selectedCategoryId, selectedSubCategoryId]);

  // Current physical stock computed dynamically
  const currentPhysicalStock = useMemo(() => {
    if (!selectedItem) return 0;
    return getCurrentStockQuantity(selectedItem.id);
  }, [selectedItem, stockItems]);

  // Table Select Handlers
  const handleSelectCategory = (catId) => {
    setSelectedCategoryId(catId);
    const firstSub = subCategories.find((s) => s.categoryId === catId);
    if (firstSub) {
      setSelectedSubCategoryId(firstSub.id);
    } else {
      setSelectedSubCategoryId(null);
    }
    setFormMode('VIEW');
  };

  const handleSelectSubCategory = (subId) => {
    setSelectedSubCategoryId(subId);
    setFormMode('VIEW');
  };

  const handleSelectItem = (item) => {
    setSelectedItemId(item.id);
    if (item.categoryId) setSelectedCategoryId(item.categoryId);
    if (item.subCategoryId) setSelectedSubCategoryId(item.subCategoryId);
    setFormMode('VIEW');
  };

  // Form Actions
  const handleStartAdd = () => {
    const nextCode = getNextItemCode();
    setFormData({
      itemCode: nextCode,
      barcode: nextCode,
      itemName: '',
      categoryId: selectedCategoryId || categories[0]?.id || '',
      subCategoryId: selectedSubCategoryId || filteredSubCategories[0]?.id || '',
      unit: 'Pcs',
      purchaseRate: '',
      saleRate: '',
      openingQuantity: '0',
      openingRate: '0',
      reorderLevel: '5',
      isActive: true,
    });
    setFormMode('ADD');
  };

  const handleStartEdit = () => {
    if (!selectedItem) return;
    setFormData({
      itemCode: selectedItem.itemCode || '',
      barcode: selectedItem.barcode || selectedItem.itemCode || '',
      itemName: selectedItem.itemName || '',
      categoryId: selectedItem.categoryId || selectedCategoryId || '',
      subCategoryId: selectedItem.subCategoryId || selectedSubCategoryId || '',
      unit: selectedItem.unit || 'Pcs',
      purchaseRate: selectedItem.purchaseRate || '',
      saleRate: selectedItem.saleRate || '',
      openingQuantity: selectedItem.openingQuantity || '0',
      openingRate: selectedItem.openingRate || '0',
      reorderLevel: selectedItem.reorderLevel !== undefined ? selectedItem.reorderLevel : '5',
      isActive: selectedItem.isActive !== false,
    });
    setFormMode('EDIT');
  };

  const handleCancel = () => {
    setFormMode('VIEW');
    if (selectedItem) {
      setFormData({
        itemCode: selectedItem.itemCode || '',
        barcode: selectedItem.barcode || selectedItem.itemCode || '',
        itemName: selectedItem.itemName || '',
        categoryId: selectedItem.categoryId || selectedCategoryId || '',
        subCategoryId: selectedItem.subCategoryId || selectedSubCategoryId || '',
        unit: selectedItem.unit || 'Pcs',
        purchaseRate: selectedItem.purchaseRate || 0,
        saleRate: selectedItem.saleRate || 0,
        openingQuantity: selectedItem.openingQuantity || 0,
        openingRate: selectedItem.openingRate || 0,
        reorderLevel: selectedItem.reorderLevel !== undefined ? selectedItem.reorderLevel : 5,
        isActive: selectedItem.isActive !== false,
      });
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    try {
      if (!formData.itemName || !formData.itemName.trim()) {
        alert('Item Name is required.');
        return;
      }

      if (formMode === 'ADD') {
        const newItem = await stockApi.createStockItem(formData);
        const itemCode = newItem.itemCode || newItem.id;
        const targetCatId = formData.categoryId || selectedCategoryId;
        const targetSubCatId = formData.subCategoryId || selectedSubCategoryId;

        if (itemCode) {
          setItemCategoryAssignment(itemCode, targetCatId, targetSubCatId);
        }
        await reloadData();
        setSelectedItemId(itemCode);
        setFormMode('VIEW');
        alert(`Stock Item "${newItem.itemName}" (${itemCode}) created successfully!`);
      } else if (formMode === 'EDIT') {
        const targetPgId = selectedItem.pgId || selectedItem.id;
        const updated = await stockApi.updateStockItem(targetPgId, formData);
        const itemCode = updated.itemCode || updated.id;
        const targetCatId = formData.categoryId || selectedCategoryId;
        const targetSubCatId = formData.subCategoryId || selectedSubCategoryId;

        if (itemCode) {
          setItemCategoryAssignment(itemCode, targetCatId, targetSubCatId);
        }
        await reloadData();
        setSelectedItemId(itemCode);
        setFormMode('VIEW');
        alert(`Stock Item "${updated.itemName}" updated successfully!`);
      }
    } catch (err) {
      alert(`Operation Failed: ${err.message}`);
    }
  };

  const handleDelete = async () => {
    if (!selectedItem) return;
    const targetPgId = selectedItem.pgId || selectedItem.id;
    if (
      window.confirm(
        `Are you sure you want to delete stock item "${selectedItem.itemName}" (${selectedItem.itemCode})?`
      )
    ) {
      try {
        const result = await stockApi.deleteStockItem(targetPgId);
        await reloadData();
        setSelectedItemId(null);
        setFormMode('VIEW');
        if (result && result.softDeactivated) {
          alert(`Stock item "${selectedItem.itemName}" (${selectedItem.itemCode}) has historical stock movements and was soft-deactivated.`);
        } else {
          alert('Stock item deleted successfully.');
        }
      } catch (err) {
        alert(`Delete Failed: ${err.message}`);
      }
    }
  };

  const handleClose = () => {
    if (onNavigate) {
      onNavigate('main');
    }
  };

  return (
    <section className="page active" style={{ padding: '16px' }}>
      {/* Header Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', background: '#FFFFFF', padding: '12px 16px', borderRadius: '8px', border: '1px solid #E7E3DC' }}>
        <div>
          <h2 style={{ fontSize: '18px', fontWeight: '700', color: '#1C1614', margin: 0, textTransform: 'uppercase' }}>CHART OF STOCK</h2>
          <div style={{ fontSize: '12px', color: '#88807B', marginTop: '2px' }}>INVENTORY MASTER</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="coa-search-wrap">
            <Search size={14} className="coa-search-icon" />
            <input
              type="text"
              className="coa-search-input"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* TOP SECTION: 3 TABLES SIDE-BY-SIDE */}
      <div className="stock-grid-top">
        {/* Column 1: 1. CATEGORY */}
        <div className="stock-table-card">
          <div className="stock-table-title">
            <span>1. CATEGORY</span>
          </div>
          <div className="stock-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Code</th>
                  <th style={{ width: '70%' }}>Category Name</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr
                    key={cat.id}
                    className={selectedCategoryId === cat.id ? 'active-row' : ''}
                    onClick={() => handleSelectCategory(cat.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ fontWeight: '600' }}>{cat.code || cat.id}</td>
                    <td>{cat.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column 2: 2. SUB CATEGORY */}
        <div className="stock-table-card">
          <div className="stock-table-title">
            <span>2. SUB CATEGORY</span>
          </div>
          <div className="stock-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Code</th>
                  <th style={{ width: '70%' }}>Sub Category Name</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubCategories.map((sub) => (
                  <tr
                    key={sub.id}
                    className={selectedSubCategoryId === sub.id ? 'active-row' : ''}
                    onClick={() => handleSelectSubCategory(sub.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ fontWeight: '600' }}>{sub.code || sub.id}</td>
                    <td>{sub.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column 3: 3. ITEM LIST */}
        <div className="stock-table-card">
          <div className="stock-table-title">
            <span>3. ITEM LIST</span>
          </div>
          <div className="stock-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '35%' }}>Code</th>
                  <th style={{ width: '65%' }}>Item Name</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((it) => (
                  <tr
                    key={it.id}
                    className={selectedItemId === it.id || selectedItemId === it.pgId ? 'active-row' : ''}
                    onClick={() => handleSelectItem(it)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ fontWeight: '600' }}>{it.itemCode || it.id}</td>
                    <td>{it.itemName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* MIDDLE SECTION: 2 PANELS SIDE-BY-SIDE */}
      <div className="stock-grid-middle" style={{ marginTop: '16px' }}>
        {/* Panel 1: ITEM DETAILS (VIEW / EDIT) */}
        <div className="stock-panel-card">
          <div className="stock-panel-header">ITEM DETAILS (VIEW / EDIT)</div>
          <div className="stock-form-grid-2x2">
            <div className="stock-field-group">
              <label>Item Code *</label>
              <input
                type="text"
                className="erp-filter-readonly"
                readOnly
                value={formMode === 'ADD' ? formData.itemCode : (formData.itemCode || selectedItem?.itemCode || '')}
              />
            </div>

            <div className="stock-field-group">
              <label>Item Name *</label>
              <input
                type="text"
                className="erp-filter-input"
                placeholder="Item Name"
                value={formData.itemName}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
              />
            </div>

            <div className="stock-field-group">
              <label>Category</label>
              <select
                className="erp-filter-select"
                value={formData.categoryId || selectedCategoryId || ''}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="stock-field-group">
              <label>Sub Category</label>
              <select
                className="erp-filter-select"
                value={formData.subCategoryId || selectedSubCategoryId || ''}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, subCategoryId: e.target.value })}
              >
                {filteredSubCategories.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Panel 2: STOCK DETAILS */}
        <div className="stock-panel-card">
          <div className="stock-panel-header">STOCK DETAILS</div>
          <div className="stock-form-grid-3x2">
            <div className="stock-field-group">
              <label>Unit</label>
              <select
                className="erp-filter-select"
                value={formData.unit}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
              >
                <option value="Pcs">Pcs</option>
                <option value="Kg">Kg</option>
                <option value="Mtr">Mtr</option>
                <option value="Box">Box</option>
                <option value="Pair">Pair</option>
                <option value="Set">Set</option>
              </select>
            </div>

            <div className="stock-field-group">
              <label>Opening Qty</label>
              <input
                type="number"
                className="erp-filter-input"
                value={formData.openingQuantity}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, openingQuantity: e.target.value })}
              />
            </div>

            <div className="stock-field-group">
              <label>Purchase Rate (Rs.)</label>
              <input
                type="number"
                className="erp-filter-input"
                value={formData.purchaseRate}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, purchaseRate: e.target.value })}
              />
            </div>

            <div className="stock-field-group">
              <label>Current Stock</label>
              <input
                type="text"
                className="erp-filter-readonly"
                readOnly
                value={currentPhysicalStock}
              />
            </div>

            <div className="stock-field-group">
              <label>Sale Rate (Rs.)</label>
              <input
                type="number"
                className="erp-filter-input"
                value={formData.saleRate}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, saleRate: e.target.value })}
              />
            </div>

            <div className="stock-field-group">
              <label>Reorder Level</label>
              <input
                type="number"
                className="erp-filter-input"
                value={formData.reorderLevel}
                disabled={formMode === 'VIEW'}
                onChange={(e) => setFormData({ ...formData, reorderLevel: e.target.value })}
              />
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM SECTION: ACTION BAR (BUTTONS ROW) */}
      <div className="stock-action-bar" style={{ marginTop: '16px' }}>
        <div className="stock-action-group">
          {formMode === 'VIEW' ? (
            <button className="erp-btn-primary" onClick={handleStartAdd}>
              ➕ New
            </button>
          ) : (
            <button className="erp-btn-primary" onClick={handleSave}>
              💾 Save
            </button>
          )}

          <button
            className="erp-btn-secondary"
            onClick={handleStartEdit}
            disabled={!selectedItem || formMode !== 'VIEW'}
          >
            ✏️ Edit
          </button>

          <button
            className="erp-btn-secondary danger"
            onClick={handleDelete}
            disabled={!selectedItem || formMode !== 'VIEW'}
          >
            🗑️ Delete
          </button>

          <button
            className="erp-btn-secondary"
            onClick={handleCancel}
          >
            🔄 Clear
          </button>
        </div>

        <div className="stock-action-group">
          <button
            className="erp-btn-secondary"
            onClick={() => window.print()}
          >
            🖨️ Print
          </button>

          <button
            className="erp-btn-secondary"
            onClick={() => alert('Exporting Chart of Stock data...')}
          >
            📥 Export
          </button>

          <button
            className="erp-btn-secondary"
            onClick={handleClose}
          >
            ✕ Close
          </button>
        </div>
      </div>
    </section>
  );
}
