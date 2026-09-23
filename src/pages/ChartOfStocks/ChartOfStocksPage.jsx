import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  RotateCcw,
  Plus,
  Trash2,
  X,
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

  // Modal States for Category & Subcategory Creation
  const [showAddCatModal, setShowAddCatModal] = useState(false);
  const [catNameInput, setCatNameInput] = useState('');
  const [catModalError, setCatModalError] = useState('');

  const [showAddSubCatModal, setShowAddSubCatModal] = useState(false);
  const [subCatNameInput, setSubCatNameInput] = useState('');
  const [subCatModalError, setSubCatModalError] = useState('');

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

  // Category & Subcategory Handlers
  const handleSaveCategory = async (e) => {
    e?.preventDefault();
    setCatModalError('');
    if (!catNameInput || !catNameInput.trim()) {
      setCatModalError('Category name is required.');
      return;
    }
    try {
      const newCat = await stockApi.createStockCategory({ name: catNameInput.trim() });
      setShowAddCatModal(false);
      setCatNameInput('');
      await reloadData();
      if (newCat && newCat.id) {
        setSelectedCategoryId(newCat.id);
      }
    } catch (err) {
      setCatModalError(err.message || 'Failed to create category');
    }
  };

  const handleDeleteCategory = async (cat, e) => {
    e?.stopPropagation();
    if (window.confirm(`Are you sure you want to delete category "${cat.name}"?`)) {
      try {
        await stockApi.deleteStockCategory(cat.id);
        await reloadData();
      } catch (err) {
        alert(`Deletion Failed: ${err.message}`);
      }
    }
  };

  const handleSaveSubCategory = async (e) => {
    e?.preventDefault();
    setSubCatModalError('');
    if (!selectedCategoryId) {
      setSubCatModalError('Select a category first.');
      return;
    }
    if (!subCatNameInput || !subCatNameInput.trim()) {
      setSubCatModalError('Subcategory name is required.');
      return;
    }
    try {
      const newSub = await stockApi.createStockSubCategory({
        categoryId: selectedCategoryId,
        name: subCatNameInput.trim(),
      });
      setShowAddSubCatModal(false);
      setSubCatNameInput('');
      await reloadData();
      if (newSub && newSub.id) {
        setSelectedSubCategoryId(newSub.id);
      }
    } catch (err) {
      setSubCatModalError(err.message || 'Failed to create subcategory');
    }
  };

  const handleDeleteSubCategory = async (sub, e) => {
    e?.stopPropagation();
    if (window.confirm(`Are you sure you want to delete subcategory "${sub.name}"?`)) {
      try {
        await stockApi.deleteStockSubCategory(sub.id);
        await reloadData();
      } catch (err) {
        alert(`Deletion Failed: ${err.message}`);
      }
    }
  };

  // Form Actions for Item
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

  const selectedCatObj = categories.find((c) => c.id === selectedCategoryId);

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
          <button className="erp-btn-secondary" onClick={reloadData} title="Refresh Stock Data">
            <RotateCcw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* TOP SECTION: 3 TABLES SIDE-BY-SIDE WITH CATEGORY/SUBCATEGORY ADD BUTTONS */}
      <div className="stock-grid-top">
        {/* Column 1: 1. CATEGORY */}
        <div className="stock-table-card">
          <div className="stock-table-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>1. CATEGORY</span>
            <button
              className="erp-btn-secondary"
              style={{ padding: '2px 8px', fontSize: '11px', height: '22px' }}
              onClick={() => { setCatNameInput(''); setCatModalError(''); setShowAddCatModal(true); }}
              title="Add New Category"
            >
              <Plus size={11} /> Add
            </button>
          </div>
          <div className="stock-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '25%' }}>Code</th>
                  <th style={{ width: '60%' }}>Category Name</th>
                  <th style={{ width: '15%', textAlign: 'center' }}>Action</th>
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
                    <td style={{ textAlign: 'center' }}>
                      <button
                        className="erp-btn-secondary"
                        onClick={(e) => handleDeleteCategory(cat, e)}
                        title="Delete Category"
                        style={{ padding: '1px 5px', fontSize: '10px', color: '#EF4444' }}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column 2: 2. SUB CATEGORY */}
        <div className="stock-table-card">
          <div className="stock-table-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>2. SUB CATEGORY</span>
            <button
              className="erp-btn-secondary"
              style={{ padding: '2px 8px', fontSize: '11px', height: '22px' }}
              onClick={() => { setSubCatNameInput(''); setSubCatModalError(''); setShowAddSubCatModal(true); }}
              disabled={!selectedCategoryId}
              title="Add New Sub Category"
            >
              <Plus size={11} /> Add
            </button>
          </div>
          <div className="stock-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '25%' }}>Code</th>
                  <th style={{ width: '60%' }}>Sub Category Name</th>
                  <th style={{ width: '15%', textAlign: 'center' }}>Action</th>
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
                    <td style={{ textAlign: 'center' }}>
                      <button
                        className="erp-btn-secondary"
                        onClick={(e) => handleDeleteSubCategory(sub, e)}
                        title="Delete Sub Category"
                        style={{ padding: '1px 5px', fontSize: '10px', color: '#EF4444' }}
                      >
                        ✕
                      </button>
                    </td>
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

      {/* MODAL: ADD CATEGORY */}
      {showAddCatModal && (
        <div className="stock-modal-backdrop">
          <div className="stock-modal-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700' }}>Add New Stock Category</h3>
              <button
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px' }}
                onClick={() => setShowAddCatModal(false)}
              >
                ✕
              </button>
            </div>
            {catModalError && (
              <div style={{ color: '#EF4444', fontSize: '12px', marginBottom: '10px' }}>{catModalError}</div>
            )}
            <form onSubmit={handleSaveCategory}>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', marginBottom: '4px' }}>Category Name *</label>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. ELECTRONICS, FURNITURE"
                  value={catNameInput}
                  onChange={(e) => setCatNameInput(e.target.value)}
                  autoFocus
                />
              </div>
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button type="button" className="erp-btn-secondary" onClick={() => setShowAddCatModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="erp-btn-primary">
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD SUB CATEGORY */}
      {showAddSubCatModal && (
        <div className="stock-modal-backdrop">
          <div className="stock-modal-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700' }}>Add New Sub Category</h3>
              <button
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px' }}
                onClick={() => setShowAddSubCatModal(false)}
              >
                ✕
              </button>
            </div>
            {subCatModalError && (
              <div style={{ color: '#EF4444', fontSize: '12px', marginBottom: '10px' }}>{subCatModalError}</div>
            )}
            <form onSubmit={handleSaveSubCategory}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', marginBottom: '4px' }}>Parent Category</label>
                <input
                  type="text"
                  className="erp-filter-readonly"
                  style={{ width: '100%' }}
                  readOnly
                  value={selectedCatObj?.name || 'No category selected'}
                />
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', marginBottom: '4px' }}>Sub Category Name *</label>
                <input
                  type="text"
                  className="erp-filter-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. LED TV, SMART TV"
                  value={subCatNameInput}
                  onChange={(e) => setSubCatNameInput(e.target.value)}
                  autoFocus
                />
              </div>
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button type="button" className="erp-btn-secondary" onClick={() => setShowAddSubCatModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="erp-btn-primary">
                  Save Sub Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
