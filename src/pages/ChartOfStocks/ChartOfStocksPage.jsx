import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Search,
  Printer,
  Trash2,
  Edit3,
  Check,
  X,
  ChevronRight,
  Package,
  Layers,
  Tag,
  AlertTriangle,
  TrendingUp,
  RotateCcw,
  Barcode as BarcodeIcon,
  MoreVertical,
  Power,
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
import { formatCurrency } from '../../utils/financialReportHelper';
import { stockApi } from '../../api/stock';
import { reportsApi } from '../../api/reports.js';

export default function ChartOfStocksPage() {
  const [categories, setCategories] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterActiveOnly, setFilterActiveOnly] = useState(false);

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

  // Print Label Modal State
  const [showPrintModal, setShowPrintModal] = useState(false);

  // Category / Subcategory Modal States
  const [showAddCatModal, setShowAddCatModal] = useState(false);
  const [catNameInput, setCatNameInput] = useState('');
  const [catModalError, setCatModalError] = useState('');

  const [editingCat, setEditingCat] = useState(null);
  const [editCatNameInput, setEditCatNameInput] = useState('');

  const [showAddSubCatModal, setShowAddSubCatModal] = useState(false);
  const [subCatNameInput, setSubCatNameInput] = useState('');
  const [subCatModalError, setSubCatModalError] = useState('');

  const [editingSubCat, setEditingSubCat] = useState(null);
  const [editSubCatNameInput, setEditSubCatNameInput] = useState('');

  // Context Menu Dropdown Active IDs
  const [activeCatMenuId, setActiveCatMenuId] = useState(null);
  const [activeSubCatMenuId, setActiveSubCatMenuId] = useState(null);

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
      setApiError(err.message || 'Unable to load stock categories. Please try again.');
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

  // Keep selectedSubCategoryId valid for the selected category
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

  // Filter Categories based on Active Only
  const filteredCategories = useMemo(() => {
    if (filterActiveOnly) {
      return categories.filter((c) => c.isActive !== false);
    }
    return categories;
  }, [categories, filterActiveOnly]);

  // Filter SubCategories based on selected Category and Active Only
  const filteredSubCategories = useMemo(() => {
    let result = subCategories.filter((sub) => sub.categoryId === selectedCategoryId);
    if (filterActiveOnly) {
      result = result.filter((sub) => sub.isActive !== false);
    }
    return result;
  }, [subCategories, selectedCategoryId, filterActiveOnly]);

  // Filter Items based on Cascading Selection or Search Query
  const filteredItems = useMemo(() => {
    let result = stockItems;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (it) =>
          (it.itemName && it.itemName.toLowerCase().includes(q)) ||
          (it.itemCode && String(it.itemCode).toLowerCase().includes(q)) ||
          (it.barcode && String(it.barcode).toLowerCase().includes(q))
      );
    } else {
      result = result.filter(
        (it) =>
          it.categoryId === selectedCategoryId &&
          it.subCategoryId === selectedSubCategoryId
      );
    }

    if (filterActiveOnly) {
      result = result.filter((it) => it.isActive !== false);
    }

    return result;
  }, [stockItems, selectedCategoryId, selectedSubCategoryId, searchQuery, filterActiveOnly]);

  // Find currently selected item object
  const selectedItem = useMemo(() => {
    if (!selectedItemId) {
      return filteredItems.length > 0 ? filteredItems[0] : null;
    }
    return stockItems.find((it) => it.id === selectedItemId || it.pgId === selectedItemId) || null;
  }, [stockItems, selectedItemId, filteredItems]);

  // Keep selectedItemId in sync when cascading changes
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

  // Check if item has movement history
  const hasMovements = useMemo(() => {
    if (!selectedItem) return false;
    const movements = loadStockMovements();
    return movements.some(
      (m) => m.itemId === selectedItem.id || m.itemCode === selectedItem.itemCode || m.itemId === selectedItem.pgId
    );
  }, [selectedItem]);

  // Current physical stock computed dynamically from movements
  const currentPhysicalStock = useMemo(() => {
    if (!selectedItem) return 0;
    return getCurrentStockQuantity(selectedItem.id);
  }, [selectedItem, stockItems]);

  // Profit Margin Calculation
  const profitMarginInfo = useMemo(() => {
    const pRate = Number(formData.purchaseRate) || 0;
    const sRate = Number(formData.saleRate) || 0;
    const margin = sRate - pRate;
    const percentage = sRate > 0 ? ((margin / sRate) * 100).toFixed(1) : '0.0';
    return { margin, percentage };
  }, [formData.purchaseRate, formData.saleRate]);

  // Category and SubCategory details for breadcrumb
  const currentCategory = useMemo(() => {
    return categories.find((c) => c.id === (formMode === 'VIEW' ? selectedItem?.categoryId || selectedCategoryId : formData.categoryId));
  }, [categories, selectedItem, selectedCategoryId, formData.categoryId, formMode]);

  const currentSubCategory = useMemo(() => {
    return subCategories.find((s) => s.id === (formMode === 'VIEW' ? selectedItem?.subCategoryId || selectedSubCategoryId : formData.subCategoryId));
  }, [subCategories, selectedItem, selectedSubCategoryId, formData.subCategoryId, formMode]);

  // Action Handlers for Cascading Navigation
  const handleSelectCategory = (catId) => {
    setSelectedCategoryId(catId);
    const firstSub = subCategories.find((s) => s.categoryId === catId);
    if (firstSub) {
      setSelectedSubCategoryId(firstSub.id);
    } else {
      setSelectedSubCategoryId(null);
    }
    setSearchQuery('');
  };

  const handleSelectSubCategory = (subId) => {
    setSelectedSubCategoryId(subId);
    setSearchQuery('');
  };

  const handleSelectItem = (itemId) => {
    setSelectedItemId(itemId);
    const item = stockItems.find((it) => it.id === itemId || it.pgId === itemId);
    if (item) {
      if (item.categoryId) setSelectedCategoryId(item.categoryId);
      if (item.subCategoryId) setSelectedSubCategoryId(item.subCategoryId);
    }
    setFormMode('VIEW');
  };

  // --- Category Actions ---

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

  const handleUpdateCategory = async (e) => {
    e?.preventDefault();
    if (!editingCat) return;
    if (!editCatNameInput || !editCatNameInput.trim()) {
      alert('Category name is required.');
      return;
    }
    try {
      await stockApi.updateStockCategory(editingCat.id, { name: editCatNameInput.trim() });
      setEditingCat(null);
      setEditCatNameInput('');
      await reloadData();
    } catch (err) {
      alert(`Update Failed: ${err.message}`);
    }
  };

  const handleToggleCategoryActive = async (cat, e) => {
    e?.stopPropagation();
    setActiveCatMenuId(null);
    try {
      await stockApi.updateStockCategory(cat.id, { isActive: !cat.isActive });
      await reloadData();
    } catch (err) {
      alert(`Operation Failed: ${err.message}`);
    }
  };

  const handleDeleteCategory = async (cat, e) => {
    e?.stopPropagation();
    setActiveCatMenuId(null);
    if (window.confirm(`Are you sure you want to delete category "${cat.name}" (${cat.code})?`)) {
      try {
        await stockApi.deleteStockCategory(cat.id);
        await reloadData();
      } catch (err) {
        alert(`Deletion Rejected: ${err.message}`);
      }
    }
  };

  // --- SubCategory Actions ---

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

  const handleUpdateSubCategory = async (e) => {
    e?.preventDefault();
    if (!editingSubCat) return;
    if (!editSubCatNameInput || !editSubCatNameInput.trim()) {
      alert('Subcategory name is required.');
      return;
    }
    try {
      await stockApi.updateStockSubCategory(editingSubCat.id, { name: editSubCatNameInput.trim() });
      setEditingSubCat(null);
      setEditSubCatNameInput('');
      await reloadData();
    } catch (err) {
      alert(`Update Failed: ${err.message}`);
    }
  };

  const handleToggleSubCategoryActive = async (sub, e) => {
    e?.stopPropagation();
    setActiveSubCatMenuId(null);
    try {
      await stockApi.updateStockSubCategory(sub.id, { isActive: !sub.isActive });
      await reloadData();
    } catch (err) {
      alert(`Operation Failed: ${err.message}`);
    }
  };

  const handleDeleteSubCategory = async (sub, e) => {
    e?.stopPropagation();
    setActiveSubCatMenuId(null);
    if (window.confirm(`Are you sure you want to delete subcategory "${sub.name}" (${sub.code})?`)) {
      try {
        await stockApi.deleteStockSubCategory(sub.id);
        await reloadData();
      } catch (err) {
        alert(`Deletion Rejected: ${err.message}`);
      }
    }
  };

  // Item Action Handlers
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
        `Are you sure you want to delete or deactivate stock item "${selectedItem.itemName}" (${selectedItem.itemCode})?`
      )
    ) {
      try {
        const result = await stockApi.deleteStockItem(targetPgId);
        await reloadData();
        setSelectedItemId(null);
        setFormMode('VIEW');
        if (result && result.softDeactivated) {
          alert(`Stock item "${selectedItem.itemName}" (${selectedItem.itemCode}) has historical stock movements and was soft-deactivated (set to Inactive).`);
        } else {
          alert('Stock item deleted successfully.');
        }
      } catch (err) {
        alert(`Deletion Rejected: ${err.message}`);
      }
    }
  };

  const availableSubCategoriesForForm = useMemo(() => {
    return subCategories.filter((s) => s.categoryId === formData.categoryId);
  }, [subCategories, formData.categoryId]);

  return (
    <section className="page active" style={{ padding: '0' }}>
      {apiError && (
        <div style={{ padding: '10px 16px', background: '#FEF2F2', borderBottom: '1px solid #FCA5A5', color: '#DC2626', fontSize: '12px', fontWeight: '600' }}>
          {apiError}
        </div>
      )}

      {/* 1. TOP TOOLBAR */}
      <div className="stock-toolbar">
        <div className="stock-toolbar-left">
          <div className="stock-search-wrap">
            <Search size={14} className="stock-search-icon" />
            <input
              type="text"
              className="stock-search-input"
              placeholder="Search by name, code or barcode..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#88807B',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                ✕
              </button>
            )}
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '12px',
              fontWeight: '500',
              color: '#4A4441',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={filterActiveOnly}
              onChange={(e) => setFilterActiveOnly(e.target.checked)}
              style={{ accentColor: '#C27A4E' }}
            />
            Active Only
          </label>

          <span style={{ fontSize: '11.5px', color: '#88807B' }}>
            {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'} in view
          </span>
        </div>

        <div className="stock-toolbar-right">
          <button
            className="coa-action-icon-btn"
            type="button"
            onClick={reloadData}
            title="Refresh stock items from database"
          >
            <RotateCcw size={14} />
            <span>Refresh</span>
          </button>

          <button
            className="btn"
            type="button"
            onClick={handleStartAdd}
            disabled={formMode !== 'VIEW'}
            style={{
              background: '#1C1614',
              borderColor: '#1C1614',
              color: '#FFFFFF',
              padding: '7px 14px',
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              opacity: formMode !== 'VIEW' ? 0.5 : 1,
              cursor: formMode !== 'VIEW' ? 'not-allowed' : 'pointer',
            }}
          >
            <Plus size={14} strokeWidth={2.5} />
            <span>+ New Item</span>
          </button>
        </div>
      </div>

      {/* 2. TWO-PANE SPLIT LAYOUT */}
      <div className="stock-split-container">
        {/* LEFT PANE: 3-Column Cascading Selector */}
        <div className="stock-explorer-pane">
          {/* Column 1: Category */}
          <div className="stock-tree-col-1">
            <div className="stock-column-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>1. Category</span>
                <span className="stock-column-count">{filteredCategories.length}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCatNameInput('');
                  setCatModalError('');
                  setShowAddCatModal(true);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#C27A4E',
                  fontWeight: '600',
                  fontSize: '11px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '2px',
                }}
                title="Add Stock Category"
              >
                <Plus size={13} />
                <span>Add</span>
              </button>
            </div>
            <div className="stock-column-body">
              {filteredCategories.length === 0 ? (
                <div style={{ padding: '30px 10px', textAlign: 'center', fontSize: '11px', color: '#A09893' }}>
                  No categories
                </div>
              ) : (
                filteredCategories.map((cat) => {
                  const isSelected = !searchQuery && selectedCategoryId === cat.id;
                  const isMenuActive = activeCatMenuId === cat.id;
                  return (
                    <div
                      key={cat.id}
                      onClick={() => handleSelectCategory(cat.id)}
                      className={`stock-row-item ${isSelected ? 'active' : ''}`}
                      title={`${cat.code} - ${cat.name}`}
                      style={{ position: 'relative' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className="stock-item-code">{cat.code}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCatMenuId(isMenuActive ? null : cat.id);
                            }}
                            style={{ background: 'none', border: 'none', color: '#88807B', cursor: 'pointer', padding: '2px' }}
                            title="Category Actions"
                          >
                            <MoreVertical size={12} />
                          </button>
                          <ChevronRight size={12} color={isSelected ? '#C27A4E' : '#D5D0C7'} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className="stock-item-title">{cat.name}</span>
                        {cat.isActive === false && (
                          <span style={{ fontSize: '9px', color: '#DC2626', fontWeight: '600' }}>Inactive</span>
                        )}
                      </div>

                      {/* Contextual Action Menu */}
                      {isMenuActive && (
                        <div
                          style={{
                            position: 'absolute',
                            right: '8px',
                            top: '24px',
                            background: '#FFFFFF',
                            border: '1px solid #E2DDD5',
                            borderRadius: '6px',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                            zIndex: 20,
                            minWidth: '120px',
                            padding: '4px 0',
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCatMenuId(null);
                              setEditingCat(cat);
                              setEditCatNameInput(cat.name);
                            }}
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', padding: '6px 10px', fontSize: '11px', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: '#1A1716' }}
                          >
                            <Edit3 size={11} color="#C27A4E" />
                            <span>Edit Name</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleToggleCategoryActive(cat, e)}
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', padding: '6px 10px', fontSize: '11px', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: cat.isActive !== false ? '#D97706' : '#15803D' }}
                          >
                            <Power size={11} />
                            <span>{cat.isActive !== false ? 'Deactivate' : 'Activate'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteCategory(cat, e)}
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', padding: '6px 10px', fontSize: '11px', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: '#DC2626' }}
                          >
                            <Trash2 size={11} />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Column 2: Sub Category */}
          <div className="stock-tree-col-2">
            <div className="stock-column-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>2. Sub Category</span>
                <span className="stock-column-count">{filteredSubCategories.length}</span>
              </div>
              <button
                type="button"
                disabled={!selectedCategoryId}
                onClick={() => {
                  if (!selectedCategoryId) {
                    alert('Select a category first.');
                    return;
                  }
                  setSubCatNameInput('');
                  setSubCatModalError('');
                  setShowAddSubCatModal(true);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: selectedCategoryId ? '#C27A4E' : '#A09893',
                  fontWeight: '600',
                  fontSize: '11px',
                  cursor: selectedCategoryId ? 'pointer' : 'not-allowed',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '2px',
                  opacity: selectedCategoryId ? 1 : 0.5,
                }}
                title={selectedCategoryId ? 'Add Stock Subcategory' : 'Select a category first'}
              >
                <Plus size={13} />
                <span>Add</span>
              </button>
            </div>
            <div className="stock-column-body">
              {filteredSubCategories.length === 0 ? (
                <div style={{ padding: '30px 10px', textAlign: 'center', fontSize: '11px', color: '#A09893' }}>
                  {selectedCategoryId ? 'No sub categories' : 'Select a category first'}
                </div>
              ) : (
                filteredSubCategories.map((sub) => {
                  const isSelected = !searchQuery && selectedSubCategoryId === sub.id;
                  const isMenuActive = activeSubCatMenuId === sub.id;
                  return (
                    <div
                      key={sub.id}
                      onClick={() => handleSelectSubCategory(sub.id)}
                      className={`stock-row-item ${isSelected ? 'active' : ''}`}
                      title={`${sub.code} - ${sub.name}`}
                      style={{ position: 'relative' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className="stock-item-code">{sub.code}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveSubCatMenuId(isMenuActive ? null : sub.id);
                            }}
                            style={{ background: 'none', border: 'none', color: '#88807B', cursor: 'pointer', padding: '2px' }}
                            title="Subcategory Actions"
                          >
                            <MoreVertical size={12} />
                          </button>
                          <ChevronRight size={12} color={isSelected ? '#C27A4E' : '#D5D0C7'} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className="stock-item-title">{sub.name}</span>
                        {sub.isActive === false && (
                          <span style={{ fontSize: '9px', color: '#DC2626', fontWeight: '600' }}>Inactive</span>
                        )}
                      </div>

                      {/* Contextual Action Menu */}
                      {isMenuActive && (
                        <div
                          style={{
                            position: 'absolute',
                            right: '8px',
                            top: '24px',
                            background: '#FFFFFF',
                            border: '1px solid #E2DDD5',
                            borderRadius: '6px',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                            zIndex: 20,
                            minWidth: '120px',
                            padding: '4px 0',
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveSubCatMenuId(null);
                              setEditingSubCat(sub);
                              setEditSubCatNameInput(sub.name);
                            }}
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', padding: '6px 10px', fontSize: '11px', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: '#1A1716' }}
                          >
                            <Edit3 size={11} color="#C27A4E" />
                            <span>Edit Name</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleToggleSubCategoryActive(sub, e)}
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', padding: '6px 10px', fontSize: '11px', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: sub.isActive !== false ? '#D97706' : '#15803D' }}
                          >
                            <Power size={11} />
                            <span>{sub.isActive !== false ? 'Deactivate' : 'Activate'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteSubCategory(sub, e)}
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', padding: '6px 10px', fontSize: '11px', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: '#DC2626' }}
                          >
                            <Trash2 size={11} />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Column 3: Item List */}
          <div className="stock-tree-col-3">
            <div className="stock-column-header">
              <span>3. Item List</span>
              <span className="stock-column-count">{filteredItems.length}</span>
            </div>
            <div className="stock-column-body">
              {filteredItems.length === 0 ? (
                <div style={{ padding: '30px 10px', textAlign: 'center', fontSize: '11px', color: '#A09893' }}>
                  <Package size={24} color="#D5D0C7" style={{ margin: '0 auto 8px', display: 'block' }} />
                  <div>No items in section</div>
                  {formMode === 'VIEW' && (
                    <button
                      onClick={handleStartAdd}
                      style={{
                        marginTop: '8px',
                        background: 'none',
                        border: 'none',
                        color: '#C27A4E',
                        fontWeight: '600',
                        fontSize: '11px',
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      + Create first item
                    </button>
                  )}
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isSelected = selectedItemId === item.id;
                  const qty = getCurrentStockQuantity(item.id);
                  const isLow = qty <= (item.reorderLevel !== undefined ? item.reorderLevel : 5);

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleSelectItem(item.id)}
                      className={`stock-row-item ${isSelected ? 'active' : ''}`}
                      title={`${item.itemCode} - ${item.itemName}`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className="stock-item-code">{item.itemCode}</span>
                        <span
                          style={{
                            fontSize: '9.5px',
                            fontWeight: '600',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            background:
                              qty === 0 ? '#F4F2EE' : isLow ? '#FEF3C7' : '#ECFDF5',
                            color: qty === 0 ? '#88807B' : isLow ? '#92400E' : '#15803D',
                          }}
                        >
                          {qty} {item.unit || 'Pcs'}
                        </span>
                      </div>
                      <span className="stock-item-title">{item.itemName}</span>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '10px',
                          color: '#88807B',
                          marginTop: '2px',
                        }}
                      >
                        <span>Rs. {Number(item.saleRate || 0).toLocaleString()}</span>
                        {item.isActive === false && (
                          <span style={{ color: '#DC2626', fontWeight: '600' }}>Inactive</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* RIGHT PANE: Item Details & Stock Profile */}
        <div className="stock-detail-pane">
          {/* Header Bar */}
          <div className="stock-detail-header">
            <div className="stock-detail-header-left">
              <span className={`stock-code-pill ${formMode === 'ADD' ? 'new' : ''}`}>
                {formMode === 'ADD' ? formData.itemCode || 'NEW-SKU' : selectedItem?.itemCode || '---'}
              </span>
              <div className="stock-breadcrumb-inline">
                <span>{currentCategory?.name || 'Category'}</span>
                <ChevronRight size={12} color="#88807B" />
                <span>{currentSubCategory?.name || 'Sub Category'}</span>
                {selectedItem && formMode === 'VIEW' && (
                  <>
                    <ChevronRight size={12} color="#88807B" />
                    <span className="current">{selectedItem.itemName}</span>
                  </>
                )}
              </div>
            </div>

            {/* Mode & Action Buttons */}
            <div className="stock-detail-actions">
              {formMode === 'VIEW' ? (
                <>
                  <button
                    type="button"
                    className="coa-action-icon-btn"
                    onClick={() => setShowPrintModal(true)}
                    disabled={!selectedItem}
                    title="Print SKU Barcode Label"
                  >
                    <Printer size={13} />
                    <span>Print Label</span>
                  </button>

                  <button
                    type="button"
                    className="coa-action-icon-btn"
                    onClick={handleStartEdit}
                    disabled={!selectedItem}
                    title="Edit item profile"
                  >
                    <Edit3 size={13} color="#C27A4E" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    className="coa-action-icon-btn danger"
                    onClick={handleDelete}
                    disabled={!selectedItem}
                    title="Delete item"
                  >
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>
                </>
              ) : (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '3px 8px',
                    borderRadius: '4px',
                    background: formMode === 'ADD' ? '#ECFDF5' : '#FFFBEB',
                    color: formMode === 'ADD' ? '#15803D' : '#D97706',
                    border: `1px solid ${formMode === 'ADD' ? '#A7F3D0' : '#FDE68A'}`,
                  }}
                >
                  {formMode === 'ADD' ? 'Creating New Item' : 'Editing Item Profile'}
                </span>
              )}
            </div>
          </div>

          {/* Form Content Area */}
          <div className="stock-detail-body">
            {!selectedItem && formMode === 'VIEW' ? (
              <div style={{ textAlign: 'center', padding: '60px 20px', color: '#88807B' }}>
                <Package size={44} color="#D5D0C7" style={{ margin: '0 auto 12px', display: 'block' }} />
                <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#1A1716', margin: '0 0 6px' }}>
                  No Item Selected
                </h3>
                <p style={{ fontSize: '12px', maxWidth: '340px', margin: '0 auto 16px' }}>
                  Select an item from the 3-column hierarchy on the left, or click "+ New Item" to register a new product SKU.
                </p>
                <button
                  onClick={handleStartAdd}
                  className="btn"
                  style={{
                    background: '#1C1614',
                    color: '#FFFFFF',
                    padding: '8px 16px',
                    fontSize: '12px',
                    margin: '0 auto',
                  }}
                >
                  <Plus size={14} />
                  <span>+ Create New Item</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleSave}>
                {/* SECTION 1: Item Identification */}
                <div className="stock-form-section">
                  <div className="stock-section-title">
                    <Tag size={14} color="#C27A4E" />
                    <span>Item Identification</span>
                  </div>

                  <div className="stock-form-grid">
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label className="coa-field-label">
                        Item Name <span style={{ color: '#DC2626' }}>*</span>
                      </label>
                      <input
                        type="text"
                        className="coa-input"
                        disabled={formMode === 'VIEW'}
                        placeholder="e.g. Pure Cotton Embroidered Kurti - Beige"
                        value={formData.itemName}
                        onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
                        required
                      />
                    </div>

                    <div>
                      <label className="coa-field-label">Item Code / SKU</label>
                      <input
                        type="text"
                        className="coa-input"
                        disabled
                        value={formData.itemCode}
                        style={{ fontFamily: 'monospace' }}
                      />
                    </div>

                    <div>
                      <label className="coa-field-label">Barcode / Serial Number</label>
                      <div style={{ position: 'relative' }}>
                        <BarcodeIcon
                          size={14}
                          color="#88807B"
                          style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}
                        />
                        <input
                          type="text"
                          className="coa-input"
                          disabled={formMode === 'VIEW'}
                          placeholder="Scan or enter barcode"
                          value={formData.barcode}
                          onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                          style={{ paddingLeft: '32px', fontFamily: 'monospace' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="coa-field-label">Category</label>
                      <select
                        className="coa-input"
                        disabled={formMode === 'VIEW'}
                        value={formData.categoryId}
                        onChange={(e) => {
                          const newCatId = e.target.value;
                          const available = subCategories.filter((s) => s.categoryId === newCatId);
                          setFormData({
                            ...formData,
                            categoryId: newCatId,
                            subCategoryId: available.length > 0 ? available[0].id : '',
                          });
                        }}
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code} - {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="coa-field-label">Sub Category</label>
                      <select
                        className="coa-input"
                        disabled={formMode === 'VIEW'}
                        value={formData.subCategoryId}
                        onChange={(e) => setFormData({ ...formData, subCategoryId: e.target.value })}
                      >
                        {availableSubCategoriesForForm.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} - {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="coa-field-label">Unit of Measurement</label>
                      <select
                        className="coa-input"
                        disabled={formMode === 'VIEW'}
                        value={formData.unit}
                        onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                      >
                        <option value="Pcs">Pcs (Pieces)</option>
                        <option value="Mtr">Mtr (Meters)</option>
                        <option value="Yds">Yds (Yards)</option>
                        <option value="Set">Set</option>
                        <option value="Dozen">Dozen</option>
                        <option value="Kg">Kg</option>
                      </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', paddingTop: '18px' }}>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '12px',
                          fontWeight: '600',
                          color: '#1A1716',
                          cursor: formMode === 'VIEW' ? 'default' : 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={formMode === 'VIEW'}
                          checked={formData.isActive}
                          onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                          style={{ accentColor: '#C27A4E', width: '15px', height: '15px' }}
                        />
                        <span>Active Item (Available in POS & Invoicing)</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* SECTION 2: Pricing & Valuation */}
                <div className="stock-form-section">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', borderBottom: '1px solid #F0ECE6', paddingBottom: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-heading)' }}>
                      <TrendingUp size={14} color="#C27A4E" />
                      <span>Pricing & Valuation</span>
                    </div>

                    {/* Profit Margin Indicator Badge */}
                    <div
                      className={`stock-margin-badge ${
                        profitMarginInfo.margin > 0
                          ? 'positive'
                          : profitMarginInfo.margin === 0
                          ? 'neutral'
                          : 'negative'
                      }`}
                    >
                      <span>Margin:</span>
                      <span>Rs. {profitMarginInfo.margin.toLocaleString()}</span>
                      <span style={{ opacity: 0.8, fontSize: '10px' }}>({profitMarginInfo.percentage}%)</span>
                    </div>
                  </div>

                  <div className="stock-form-grid">
                    <div>
                      <label className="coa-field-label">Purchase Rate (Rs.)</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="coa-input"
                        disabled={formMode === 'VIEW'}
                        placeholder="0.00"
                        value={formData.purchaseRate}
                        onChange={(e) => setFormData({ ...formData, purchaseRate: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="coa-field-label">Sale Rate / Retail Price (Rs.)</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="coa-input"
                        disabled={formMode === 'VIEW'}
                        placeholder="0.00"
                        value={formData.saleRate}
                        onChange={(e) => setFormData({ ...formData, saleRate: e.target.value })}
                        style={{ fontWeight: '700' }}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 3: Stock Balances & Safeguards */}
                <div className="stock-form-section" style={{ marginBottom: '0' }}>
                  <div className="stock-section-title">
                    <Package size={14} color="#C27A4E" />
                    <span>Stock Balances & Inventory Controls</span>
                  </div>

                  <div className="stock-form-grid-3">
                    <div>
                      <label className="coa-field-label">Opening Quantity</label>
                      <input
                        type="number"
                        step="any"
                        className="coa-input"
                        disabled={formMode === 'VIEW' || (formMode === 'EDIT' && hasMovements)}
                        value={formData.openingQuantity}
                        onChange={(e) => setFormData({ ...formData, openingQuantity: e.target.value })}
                      />
                      {formMode === 'EDIT' && hasMovements && (
                        <p style={{ fontSize: '10px', color: '#B45309', margin: '4px 0 0' }}>
                          Locked: Movements exist
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="coa-field-label">Current Physical Stock</label>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '7px 11px',
                          border: '1px solid #E2DDD5',
                          borderRadius: 'var(--radius-md)',
                          background: '#F8F7F5',
                          fontSize: '12px',
                          fontWeight: '700',
                          color: '#1A1716',
                        }}
                      >
                        <span>{formMode === 'ADD' ? 0 : currentPhysicalStock} {formData.unit}</span>
                        {formMode !== 'ADD' && (
                          <span
                            style={{
                              fontSize: '9.5px',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontWeight: '600',
                              background:
                                currentPhysicalStock === 0
                                  ? '#FEF2F2'
                                  : currentPhysicalStock <= (Number(formData.reorderLevel) || 5)
                                  ? '#FEF3C7'
                                  : '#ECFDF5',
                              color:
                                currentPhysicalStock === 0
                                  ? '#DC2626'
                                  : currentPhysicalStock <= (Number(formData.reorderLevel) || 5)
                                  ? '#92400E'
                                  : '#15803D',
                            }}
                          >
                            {currentPhysicalStock === 0
                              ? 'Out of Stock'
                              : currentPhysicalStock <= (Number(formData.reorderLevel) || 5)
                              ? 'Low Stock'
                              : 'Healthy Stock'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="coa-field-label">Reorder Level (Alert Threshold)</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="coa-input"
                        disabled={formMode === 'VIEW'}
                        placeholder="5"
                        value={formData.reorderLevel}
                        onChange={(e) => setFormData({ ...formData, reorderLevel: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Sticky Bottom Action Bar */}
          <div className="stock-detail-footer">
            {formMode === 'VIEW' ? (
              <div style={{ fontSize: '11.5px', color: '#88807B' }}>
                {selectedItem ? (
                  <span>
                    SKU Code: <strong style={{ color: '#1A1716' }}>{selectedItem.itemCode}</strong> &bull; Status:{' '}
                    <strong style={{ color: selectedItem.isActive !== false ? '#15803D' : '#DC2626' }}>
                      {selectedItem.isActive !== false ? 'Active' : 'Inactive'}
                    </strong>
                  </span>
                ) : (
                  <span>Ready for selection</span>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: '#88807B' }}>
                <AlertTriangle size={14} color="#D97706" />
                <span>Fill in all required fields and click Save.</span>
              </div>
            )}

            {formMode !== 'VIEW' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="coa-action-icon-btn"
                  onClick={handleCancel}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="btn"
                  onClick={handleSave}
                  style={{
                    background: '#1C1614',
                    borderColor: '#1C1614',
                    color: '#FFFFFF',
                    padding: '7px 16px',
                    fontSize: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Check size={14} color="#C27A4E" />
                  <span>Save Item</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ADD CATEGORY MODAL */}
      {showAddCatModal && (
        <div className="stock-modal-backdrop" onClick={() => setShowAddCatModal(false)}>
          <div className="stock-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <div style={{ padding: '12px 18px', borderBottom: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#1A1716' }}>Add Category</span>
              <button onClick={() => setShowAddCatModal(false)} style={{ background: 'none', border: 'none', color: '#88807B', cursor: 'pointer' }}>✕</button>
            </div>
            <form onSubmit={handleSaveCategory}>
              <div style={{ padding: '20px' }}>
                {catModalError && (
                  <div style={{ marginBottom: '12px', padding: '8px 12px', background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '4px', color: '#DC2626', fontSize: '11.5px' }}>
                    {catModalError}
                  </div>
                )}
                <label className="coa-field-label">Category Name <span style={{ color: '#DC2626' }}>*</span></label>
                <input
                  type="text"
                  className="coa-input"
                  placeholder="e.g. Ready-to-Wear (Stitched)"
                  value={catNameInput}
                  onChange={(e) => setCatNameInput(e.target.value)}
                  autoFocus
                  required
                />
                <p style={{ fontSize: '10.5px', color: '#88807B', marginTop: '6px' }}>
                  The category code will be automatically generated by the server.
                </p>
              </div>
              <div style={{ padding: '12px 18px', borderTop: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="coa-action-icon-btn" onClick={() => setShowAddCatModal(false)}>Cancel</button>
                <button type="submit" className="btn" style={{ background: '#1C1614', color: '#FFF', padding: '6px 14px', fontSize: '12px' }}>Save Category</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT CATEGORY MODAL */}
      {editingCat && (
        <div className="stock-modal-backdrop" onClick={() => setEditingCat(null)}>
          <div className="stock-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <div style={{ padding: '12px 18px', borderBottom: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#1A1716' }}>Edit Category — {editingCat.code}</span>
              <button onClick={() => setEditingCat(null)} style={{ background: 'none', border: 'none', color: '#88807B', cursor: 'pointer' }}>✕</button>
            </div>
            <form onSubmit={handleUpdateCategory}>
              <div style={{ padding: '20px' }}>
                <label className="coa-field-label">Category Name <span style={{ color: '#DC2626' }}>*</span></label>
                <input
                  type="text"
                  className="coa-input"
                  value={editCatNameInput}
                  onChange={(e) => setEditCatNameInput(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div style={{ padding: '12px 18px', borderTop: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="coa-action-icon-btn" onClick={() => setEditingCat(null)}>Cancel</button>
                <button type="submit" className="btn" style={{ background: '#1C1614', color: '#FFF', padding: '6px 14px', fontSize: '12px' }}>Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD SUBCATEGORY MODAL */}
      {showAddSubCatModal && (
        <div className="stock-modal-backdrop" onClick={() => setShowAddSubCatModal(false)}>
          <div className="stock-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <div style={{ padding: '12px 18px', borderBottom: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#1A1716' }}>Add Sub Category</span>
              <button onClick={() => setShowAddSubCatModal(false)} style={{ background: 'none', border: 'none', color: '#88807B', cursor: 'pointer' }}>✕</button>
            </div>
            <form onSubmit={handleSaveSubCategory}>
              <div style={{ padding: '20px' }}>
                {subCatModalError && (
                  <div style={{ marginBottom: '12px', padding: '8px 12px', background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '4px', color: '#DC2626', fontSize: '11.5px' }}>
                    {subCatModalError}
                  </div>
                )}
                <div style={{ marginBottom: '14px' }}>
                  <label className="coa-field-label">Parent Category</label>
                  <div style={{ padding: '8px 12px', background: '#F8F7F5', border: '1px solid #E2DDD5', borderRadius: '4px', fontSize: '12px', fontWeight: '600', color: '#1A1716' }}>
                    {currentCategory ? `${currentCategory.code} — ${currentCategory.name}` : 'No Category Selected'}
                  </div>
                </div>
                <div>
                  <label className="coa-field-label">Sub Category Name <span style={{ color: '#DC2626' }}>*</span></label>
                  <input
                    type="text"
                    className="coa-input"
                    placeholder="e.g. Kurtas & Shirts"
                    value={subCatNameInput}
                    onChange={(e) => setSubCatNameInput(e.target.value)}
                    autoFocus
                    required
                  />
                  <p style={{ fontSize: '10.5px', color: '#88807B', marginTop: '6px' }}>
                    The subcategory code will be automatically generated by the server.
                  </p>
                </div>
              </div>
              <div style={{ padding: '12px 18px', borderTop: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="coa-action-icon-btn" onClick={() => setShowAddSubCatModal(false)}>Cancel</button>
                <button type="submit" className="btn" style={{ background: '#1C1614', color: '#FFF', padding: '6px 14px', fontSize: '12px' }}>Save Sub Category</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT SUBCATEGORY MODAL */}
      {editingSubCat && (
        <div className="stock-modal-backdrop" onClick={() => setEditingSubCat(null)}>
          <div className="stock-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <div style={{ padding: '12px 18px', borderBottom: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#1A1716' }}>Edit Sub Category — {editingSubCat.code}</span>
              <button onClick={() => setEditingSubCat(null)} style={{ background: 'none', border: 'none', color: '#88807B', cursor: 'pointer' }}>✕</button>
            </div>
            <form onSubmit={handleUpdateSubCategory}>
              <div style={{ padding: '20px' }}>
                <label className="coa-field-label">Sub Category Name <span style={{ color: '#DC2626' }}>*</span></label>
                <input
                  type="text"
                  className="coa-input"
                  value={editSubCatNameInput}
                  onChange={(e) => setEditSubCatNameInput(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div style={{ padding: '12px 18px', borderTop: '1px solid #EAE6E1', background: '#FAF9F7', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="coa-action-icon-btn" onClick={() => setEditingSubCat(null)}>Cancel</button>
                <button type="submit" className="btn" style={{ background: '#1C1614', color: '#FFF', padding: '6px 14px', fontSize: '12px' }}>Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINT LABEL MODAL */}
      {showPrintModal && selectedItem && (
        <div className="stock-modal-backdrop" onClick={() => setShowPrintModal(false)}>
          <div className="stock-modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                padding: '12px 18px',
                borderBottom: '1px solid #EAE6E1',
                background: '#FAF9F7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Printer size={15} color="#C27A4E" />
                <span style={{ fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#1A1716' }}>
                  Print SKU Tag / Barcode
                </span>
              </div>
              <button
                onClick={() => setShowPrintModal(false)}
                style={{ background: 'none', border: 'none', color: '#88807B', cursor: 'pointer', fontSize: '14px' }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '24px 20px', textAlign: 'center' }}>
              {/* Tag Preview Box */}
              <div className="stock-tag-preview">
                <div style={{ fontSize: '9.5px', fontWeight: '700', letterSpacing: '0.15em', textTransform: 'uppercase', color: '#88807B', marginBottom: '4px' }}>
                  PEHNAWA CLOTHING
                </div>
                <div style={{ fontSize: '12px', fontWeight: '700', color: '#1A1716', marginBottom: '8px', lineHeight: '1.3' }}>
                  {selectedItem.itemName}
                </div>

                {/* Barcode visual representation */}
                <div style={{ margin: '10px 0' }}>
                  <div
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '18px',
                      letterSpacing: '0.22em',
                      fontWeight: '900',
                      color: '#1A1716',
                      borderTop: '2px solid #1A1716',
                      borderBottom: '2px solid #1A1716',
                      padding: '4px 0',
                      userSelect: 'none',
                    }}
                  >
                    ||| | |||| | ||| |
                  </div>
                  <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#4A4441', marginTop: '4px', fontWeight: '600' }}>
                    {selectedItem.barcode || selectedItem.itemCode}
                  </div>
                </div>

                <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #EAE6E1', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '10px', color: '#88807B', textTransform: 'uppercase', fontWeight: '600' }}>Retail Price</span>
                  <span style={{ fontSize: '13px', fontWeight: '700', color: '#1A1716' }}>
                    Rs. {Number(selectedItem.saleRate || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              <p style={{ fontSize: '11px', color: '#88807B', marginTop: '16px' }}>
                Standard thermal tag format (2" x 1" / 50mm x 25mm label).
              </p>
            </div>

            <div
              style={{
                padding: '12px 18px',
                borderTop: '1px solid #EAE6E1',
                background: '#FAF9F7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '8px',
              }}
            >
              <button
                type="button"
                className="coa-action-icon-btn"
                onClick={() => setShowPrintModal(false)}
              >
                Close
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => {
                  window.print();
                }}
                style={{
                  background: '#1C1614',
                  borderColor: '#1C1614',
                  color: '#FFFFFF',
                  padding: '7px 16px',
                  fontSize: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Printer size={14} color="#C27A4E" />
                <span>Print Now</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
