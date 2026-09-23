import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Search,
  Printer,
  FileSpreadsheet,
  Trash2,
  RotateCcw,
  Edit3,
  Check,
  X,
  ChevronRight,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  loadCOAData,
  generateNextControlCode,
  generateNextTransactionalCode,
  transformPostgresAccountsToCOATree,
  updateCOAMemoryCache,
} from '../../storage/coaStorage';
import { loadLedger } from '../../storage/voucherStorage';
import { formatCurrency } from '../../utils/financialReportHelper';
import { accountsApi } from '../../api/accounts';

export default function ChartOfAccountsPage({ onNavigate }) {
  const [coaData, setCoaData] = useState(() => loadCOAData());
  const [ledger, setLedger] = useState(() => loadLedger());
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Cascading Selection State
  const [selectedTypeId, setSelectedTypeId] = useState('1');
  const [selectedSubTypeId, setSelectedSubTypeId] = useState('11');
  const [selectedControlId, setSelectedControlId] = useState('111');
  const [selectedTxnId, setSelectedTxnId] = useState('1110001');

  // Form Mode: 'VIEW' | 'ADD' | 'EDIT'
  const [formMode, setFormMode] = useState('VIEW');

  // Form Fields for Active Account (Transactional / Control)
  const [accountName, setAccountName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [nicNtn, setNicNtn] = useState('');

  // Fetch accounts from PostgreSQL API
  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const accountsList = await accountsApi.getAccounts();
      const tree = transformPostgresAccountsToCOATree(accountsList);
      setCoaData(tree);
      updateCOAMemoryCache(tree);

      if (tree.accountTypes && tree.accountTypes.length > 0) {
        setSelectedTypeId((prev) => (tree.accountTypes.some((t) => t.id === prev) ? prev : tree.accountTypes[0].id));
      }
      if (tree.subTypes && tree.subTypes.length > 0) {
        setSelectedSubTypeId((prev) => (tree.subTypes.some((s) => s.id === prev) ? prev : tree.subTypes[0].id));
      }
      if (tree.controlAccounts && tree.controlAccounts.length > 0) {
        setSelectedControlId((prev) => (tree.controlAccounts.some((c) => c.id === prev) ? prev : tree.controlAccounts[0].id));
      } else {
        setSelectedControlId(null);
      }
      if (tree.transactionalAccounts && tree.transactionalAccounts.length > 0) {
        setSelectedTxnId((prev) => (tree.transactionalAccounts.some((t) => t.id === prev) ? prev : tree.transactionalAccounts[0].id));
      } else {
        setSelectedTxnId(null);
      }
    } catch (err) {
      console.error('Failed to load accounts from REST API:', err);
      setError(err.message || 'Failed to connect to PostgreSQL accounts API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  // 1. Filtered Hierarchical Lists from Real Database
  const filteredSubTypes = useMemo(() => {
    return coaData.subTypes.filter((st) => st.accountTypeId === selectedTypeId);
  }, [coaData.subTypes, selectedTypeId]);

  const filteredControlAccounts = useMemo(() => {
    return coaData.controlAccounts.filter(
      (ca) =>
        ca.accountTypeId === selectedTypeId &&
        ca.subTypeId === selectedSubTypeId
    );
  }, [coaData.controlAccounts, selectedTypeId, selectedSubTypeId]);

  const filteredTxnAccounts = useMemo(() => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return coaData.transactionalAccounts.filter(
        (ta) =>
          ta.id.toLowerCase().includes(q) ||
          ta.name.toLowerCase().includes(q) ||
          (ta.contactPerson && ta.contactPerson.toLowerCase().includes(q))
      );
    }
    return coaData.transactionalAccounts.filter(
      (ta) =>
        ta.accountTypeId === selectedTypeId &&
        ta.subTypeId === selectedSubTypeId &&
        ta.controlAccountId === selectedControlId
    );
  }, [
    coaData.transactionalAccounts,
    selectedTypeId,
    selectedSubTypeId,
    selectedControlId,
    searchQuery,
  ]);

  // Synchronize active account form fields
  useEffect(() => {
    if (formMode === 'VIEW' || formMode === 'EDIT') {
      const activeTxn = coaData.transactionalAccounts.find(
        (t) => t.id === selectedTxnId
      );
      if (activeTxn) {
        setAccountName(activeTxn.name || '');
        setContactPerson(activeTxn.contactPerson || '');
        setPhoneNumber(activeTxn.mobile || '');
        setNicNtn(activeTxn.nicNtn || '');
      } else {
        const activeCtrl = coaData.controlAccounts.find(
          (c) => c.id === selectedControlId
        );
        if (activeCtrl) {
          setAccountName(activeCtrl.name || '');
          setContactPerson('');
          setPhoneNumber('');
          setNicNtn('');
        }
      }
    }
  }, [
    selectedTxnId,
    selectedControlId,
    formMode,
    coaData.transactionalAccounts,
    coaData.controlAccounts,
  ]);

  // Resolve Active Hierarchy Path for Breadcrumb
  const currentType = coaData.accountTypes.find((t) => t.id === selectedTypeId);
  const currentSubType = coaData.subTypes.find((st) => st.id === selectedSubTypeId);
  const currentControl = coaData.controlAccounts.find((c) => c.id === selectedControlId);
  const currentTxn = coaData.transactionalAccounts.find((t) => t.id === selectedTxnId);

  // Compute Current Account Ledger Balance strictly from real ledger entries
  const currentAccountBalance = useMemo(() => {
    if (!selectedTxnId) return { debit: 0, credit: 0, net: 0, text: '0.00', isCr: false, isDr: false };
    let debit = 0;
    let credit = 0;
    ledger.forEach((entry) => {
      if (entry.accountId === selectedTxnId) {
        debit += Number(entry.debit) || 0;
        credit += Number(entry.credit) || 0;
      }
    });
    const net = debit - credit;
    const formatted = formatCurrency(Math.abs(net));
    const isCr = net < 0;
    const isDr = net > 0;
    return { debit, credit, net, formatted, isCr, isDr };
  }, [selectedTxnId, ledger]);

  // Tree Selection Handlers
  const handleSelectType = (typeId) => {
    setSelectedTypeId(typeId);
    const subTypes = coaData.subTypes.filter((st) => st.accountTypeId === typeId);
    const firstSub = subTypes[0] ? subTypes[0].id : null;
    setSelectedSubTypeId(firstSub);

    if (firstSub) {
      const controls = coaData.controlAccounts.filter(
        (ca) => ca.accountTypeId === typeId && ca.subTypeId === firstSub
      );
      const firstCtrl = controls[0] ? controls[0].id : null;
      setSelectedControlId(firstCtrl);

      if (firstCtrl) {
        const txns = coaData.transactionalAccounts.filter(
          (ta) =>
            ta.accountTypeId === typeId &&
            ta.subTypeId === firstSub &&
            ta.controlAccountId === firstCtrl
        );
        setSelectedTxnId(txns[0] ? txns[0].id : null);
      } else {
        setSelectedTxnId(null);
      }
    } else {
      setSelectedControlId(null);
      setSelectedTxnId(null);
    }
    setFormMode('VIEW');
  };

  const handleSelectSubType = (subTypeId) => {
    setSelectedSubTypeId(subTypeId);
    const controls = coaData.controlAccounts.filter(
      (ca) =>
        ca.accountTypeId === selectedTypeId && ca.subTypeId === subTypeId
    );
    const firstCtrl = controls[0] ? controls[0].id : null;
    setSelectedControlId(firstCtrl);

    if (firstCtrl) {
      const txns = coaData.transactionalAccounts.filter(
        (ta) =>
          ta.accountTypeId === selectedTypeId &&
          ta.subTypeId === subTypeId &&
          ta.controlAccountId === firstCtrl
      );
      setSelectedTxnId(txns[0] ? txns[0].id : null);
    } else {
      setSelectedTxnId(null);
    }
    setFormMode('VIEW');
  };

  const handleSelectControl = (controlId) => {
    setSelectedControlId(controlId);
    const txns = coaData.transactionalAccounts.filter(
      (ta) =>
        ta.accountTypeId === selectedTypeId &&
        ta.subTypeId === selectedSubTypeId &&
        ta.controlAccountId === controlId
    );
    setSelectedTxnId(txns[0] ? txns[0].id : null);
    setFormMode('VIEW');
  };

  const handleSelectTxn = (txn) => {
    setSelectedTxnId(txn.id);
    setSelectedControlId(txn.controlAccountId);
    setSelectedSubTypeId(txn.subTypeId);
    setSelectedTypeId(txn.accountTypeId);
    setFormMode('VIEW');
  };

  // CRUD Handlers
  const handleAddControlAccount = () => {
    if (!selectedSubTypeId) {
      alert('Please select a Sub Type first to create a Control Account.');
      return;
    }
    setFormMode('ADD_CONTROL');
    setAccountName('');
    setContactPerson('');
    setPhoneNumber('');
    setNicNtn('');
  };

  const handleAddNewAccount = () => {
    if (!selectedControlId) {
      alert('Please select or create a Control Account first.');
      return;
    }
    setFormMode('ADD');
    setAccountName('');
    setContactPerson('');
    setPhoneNumber('');
    setNicNtn('');
  };

  const handleSaveAccount = async (e) => {
    if (e) e.preventDefault();
    if (!accountName.trim()) {
      alert('Please enter a valid Account Name.');
      return;
    }

    if (formMode === 'ADD_CONTROL') {
      if (!selectedSubTypeId) {
        alert('Please select a Sub Type first.');
        return;
      }
      const newCode = generateNextControlCode(
        selectedSubTypeId,
        coaData.controlAccounts
      );
      const parentType = coaData.accountTypes.find((t) => t.id === selectedTypeId);
      const accType = parentType?.accountType || 'ASSET';

      try {
        await accountsApi.createAccount({
          code: newCode,
          name: accountName.trim(),
          level: 'CONTROL',
          accountType: accType,
          parentId: selectedSubTypeId,
        });
        await fetchAccounts();
        setSelectedControlId(newCode);
        setFormMode('VIEW');
      } catch (err) {
        console.error('Failed to create control account:', err);
        alert(err.message || 'Failed to create control account in database.');
      }
    } else if (formMode === 'ADD') {
      const parentControl = coaData.controlAccounts.find((c) => c.id === selectedControlId);
      if (!parentControl || !parentControl.pgId) {
        alert('Parent control account PostgreSQL reference not found. Please create a Control Account first.');
        return;
      }
      const newCode = generateNextTransactionalCode(
        selectedControlId,
        coaData.transactionalAccounts
      );
      const parentType = coaData.accountTypes.find((t) => t.id === selectedTypeId);
      const accType = parentType?.accountType || 'ASSET';
      const normalBal = (accType === 'ASSET' || accType === 'EXPENSE') ? 'DEBIT' : 'CREDIT';
      const roleMap = {
        ASSET: 'ASSET',
        LIABILITY: 'LIABILITY',
        EQUITY: 'EQUITY',
        INCOME: 'REVENUE',
        EXPENSE: 'EXPENSE',
      };
      const role = roleMap[accType] || 'ASSET';

      try {
        await accountsApi.createAccount({
          code: newCode,
          name: accountName.trim(),
          level: 'TRANSACTIONAL',
          accountType: accType,
          parentId: parentControl.pgId,
          normalBalance: normalBal,
          reportRole: role,
        });
        await fetchAccounts();
        setSelectedTxnId(newCode);
        setFormMode('VIEW');
      } catch (err) {
        console.error('Failed to create account:', err);
        alert(err.message || 'Failed to create account in database.');
      }
    } else if (formMode === 'EDIT') {
      const activeTxn = coaData.transactionalAccounts.find((t) => t.id === selectedTxnId);
      const activeCtrl = coaData.controlAccounts.find((c) => c.id === selectedControlId);
      const targetPgId = activeTxn ? activeTxn.pgId : (activeCtrl ? activeCtrl.pgId : null);

      if (!targetPgId) {
        alert('Target account PostgreSQL reference not found.');
        return;
      }

      try {
        await accountsApi.updateAccountName(targetPgId, accountName.trim());
        await fetchAccounts();
        setFormMode('VIEW');
      } catch (err) {
        console.error('Failed to update account:', err);
        alert(err.message || 'Failed to update account name in database.');
      }
    }
  };

  const handleCancelEdit = () => {
    setFormMode('VIEW');
    const activeTxn = coaData.transactionalAccounts.find(
      (t) => t.id === selectedTxnId
    );
    if (activeTxn) {
      setAccountName(activeTxn.name || '');
      setContactPerson(activeTxn.contactPerson || '');
      setPhoneNumber(activeTxn.mobile || '');
      setNicNtn(activeTxn.nicNtn || '');
    } else {
      setAccountName('');
      setContactPerson('');
      setPhoneNumber('');
      setNicNtn('');
    }
  };

  const handleDeleteAccount = async () => {
    if (!selectedTxnId) return;

    const activeTxn = coaData.transactionalAccounts.find((t) => t.id === selectedTxnId);
    if (!activeTxn || !activeTxn.pgId) {
      alert('Target account PostgreSQL reference not found.');
      return;
    }

    // Check for existing ledger postings for referential integrity
    const hasPostings = ledger.some((entry) => entry.accountId === selectedTxnId);
    if (hasPostings) {
      alert(
        `Cannot delete Account "${accountName}" (${selectedTxnId}) because it has existing ledger postings or historical transactions.`
      );
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to deactivate Account "${accountName}" (${selectedTxnId}) in PostgreSQL database?`
    );
    if (!confirmed) return;

    try {
      await accountsApi.deactivateAccount(activeTxn.pgId);
      await fetchAccounts();
      const remaining = coaData.transactionalAccounts.filter(
        (t) => t.controlAccountId === selectedControlId && t.id !== selectedTxnId
      );
      setSelectedTxnId(remaining[0] ? remaining[0].id : null);
      setFormMode('VIEW');
    } catch (err) {
      console.error('Failed to deactivate account:', err);
      alert(err.message || 'Failed to deactivate account in database.');
    }
  };

  const handleRefresh = async () => {
    await fetchAccounts();
    const refreshedLedger = loadLedger();
    setLedger(refreshedLedger);
    setFormMode('VIEW');
  };

  const handlePrintStatement = () => {
    window.print();
  };

  const handleViewLedger = () => {
    if (onNavigate && selectedTxnId) {
      onNavigate('ledger', { targetAccountId: selectedTxnId });
    }
  };

  // Derive active account code badge
  const activeCodeDisplay =
    formMode === 'ADD_CONTROL'
      ? generateNextControlCode(
          selectedSubTypeId,
          coaData.controlAccounts
        )
      : formMode === 'ADD'
      ? generateNextTransactionalCode(
          selectedControlId,
          coaData.transactionalAccounts
        )
      : currentTxn
      ? (currentTxn.code || currentTxn.id)
      : currentControl
      ? (currentControl.code || currentControl.id)
      : '---';

  return (
    <section className="page active">
      {/* 1. Viewport Toolbar (Cleaned of duplicate title block) */}
      <div className="coa-toolbar">
        <div className="coa-toolbar-left">
          <div className="coa-search-wrap">
            <Search size={14} className="coa-search-icon" />
            <input
              type="text"
              className="coa-search-input"
              placeholder="Search accounts by title or code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <span style={{ fontSize: '11.5px', color: '#88807B' }}>
            {filteredTxnAccounts.length} {filteredTxnAccounts.length === 1 ? 'account' : 'accounts'} in view
          </span>
        </div>

        <div className="coa-toolbar-right">
          <button
            className="coa-action-icon-btn"
            type="button"
            onClick={handleRefresh}
            title="Refresh accounts from database"
          >
            <RotateCcw size={14} />
            <span>Refresh</span>
          </button>

          <button
            className="btn light"
            type="button"
            onClick={handleAddControlAccount}
            style={{
              padding: '7px 12px',
              fontSize: '12px',
            }}
            title="Create a new Control Account under selected Sub Type"
          >
            <Plus size={14} />
            <span>New Control</span>
          </button>

          <button
            className="btn"
            type="button"
            onClick={handleAddNewAccount}
            style={{
              background: '#1C1614',
              borderColor: '#1C1614',
              color: '#FFFFFF',
              padding: '7px 14px',
              fontSize: '12px',
            }}
          >
            <Plus size={14} strokeWidth={2.5} />
            <span>New Account</span>
          </button>
        </div>
      </div>

      {/* 2. Two-Pane Split Layout (Master-Detail Explorer) */}
      <div className="coa-split-container">
        {/* Left Pane: Hierarchical Explorer (4 Linked Columns with Fixed/Flex Ratios) */}
        <div className="coa-explorer-pane">
          {/* Column 1: Type (90px flex-shrink-0) */}
          <div className="coa-tree-col-1">
            <div className="coa-column-header">
              <span>1. Type</span>
              <span className="coa-column-count">{coaData.accountTypes.length}</span>
            </div>
            <div className="coa-column-body">
              {coaData.accountTypes.map((type) => (
                <div
                  key={type.id}
                  className={`coa-row-item ${
                    selectedTypeId === type.id ? 'active' : ''
                  }`}
                  onClick={() => handleSelectType(type.id)}
                  title={`${type.id} - ${type.name}`}
                >
                  <span className="coa-item-code">{type.id}</span>
                  <span className="coa-item-title">{type.name}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Column 2: Sub Type (120px flex-shrink-0) */}
          <div className="coa-tree-col-2">
            <div className="coa-column-header">
              <span>2. Sub Type</span>
              <span className="coa-column-count">{filteredSubTypes.length}</span>
            </div>
            <div className="coa-column-body">
              {filteredSubTypes.length === 0 ? (
                <div className="coa-empty-column">No sub types</div>
              ) : (
                filteredSubTypes.map((subType) => (
                  <div
                    key={subType.id}
                    className={`coa-row-item ${
                      selectedSubTypeId === subType.id ? 'active' : ''
                    }`}
                    onClick={() => handleSelectSubType(subType.id)}
                    title={`${subType.id} - ${subType.name}`}
                  >
                    <span className="coa-item-code">{subType.id}</span>
                    <span className="coa-item-title">{subType.name}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Column 3: Control Accounts (flex-1 min-w-[170px]) */}
          <div className="coa-tree-col-3">
            <div className="coa-column-header">
              <span>3. Control</span>
              <span className="coa-column-count">{filteredControlAccounts.length}</span>
            </div>
            <div className="coa-column-body">
              {filteredControlAccounts.length === 0 ? (
                <div className="coa-empty-column" style={{ padding: '16px', textAlign: 'center' }}>
                  <p style={{ marginBottom: '8px', color: '#88807B' }}>No control accounts</p>
                  <button
                    className="btn light"
                    type="button"
                    onClick={handleAddControlAccount}
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                  >
                    + Add Control
                  </button>
                </div>
              ) : (
                filteredControlAccounts.map((ctrl) => (
                  <div
                    key={ctrl.id}
                    className={`coa-row-item ${
                      selectedControlId === ctrl.id ? 'active' : ''
                    }`}
                    onClick={() => handleSelectControl(ctrl.id)}
                    title={`${ctrl.id} - ${ctrl.name}`}
                  >
                    <span className="coa-item-code">{ctrl.id}</span>
                    <span className="coa-item-title">{ctrl.name}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Column 4: Transactional Accounts (flex-1 min-w-[180px]) */}
          <div className="coa-tree-col-4">
            <div className="coa-column-header">
              <span>4. Transactional</span>
              <span className="coa-column-count">{filteredTxnAccounts.length}</span>
            </div>
            <div className="coa-column-body">
              {filteredTxnAccounts.length === 0 ? (
                <div className="coa-empty-column">No accounts</div>
              ) : (
                filteredTxnAccounts.map((txn) => (
                  <div
                    key={txn.id}
                    className={`coa-row-item ${
                      selectedTxnId === txn.id ? 'active' : ''
                    }`}
                    onClick={() => handleSelectTxn(txn)}
                    title={`${txn.code || txn.id} - ${txn.name}`}
                  >
                    <span className="coa-item-code">{txn.code || txn.id}</span>
                    <span className="coa-item-title">{txn.name}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Pane: Account Detail & Action Drawer (52% width) */}
        <div className="coa-detail-pane">
          {/* Clean Single-Line Right Detail Header */}
          <div className="coa-detail-header">
            <div className="coa-detail-header-left">
              <span
                className={`coa-code-pill ${
                  formMode === 'ADD' || formMode === 'ADD_CONTROL' ? 'new' : ''
                }`}
              >
                {formMode === 'ADD_CONTROL' ? 'NEW CTRL' : formMode === 'ADD' ? 'NEW ACC' : activeCodeDisplay}
              </span>
              <div className="coa-breadcrumb-inline" title={`${currentType?.name || 'Asset'} › ${currentSubType?.name || 'Current Assets'} › ${currentControl?.name || 'Control Account'}`}>
                <span>{currentType?.name || 'Asset'}</span>
                <ChevronRight size={12} color="#A09893" style={{ flexShrink: 0 }} />
                <span>{currentSubType?.name || 'Current Assets'}</span>
                <ChevronRight size={12} color="#A09893" style={{ flexShrink: 0 }} />
                <span className="current">
                  {currentControl?.name || 'Control Account'}
                </span>
              </div>
            </div>

            {/* Action Strip */}
            <div className="coa-detail-actions">
              <button
                className="coa-action-icon-btn"
                type="button"
                onClick={handlePrintStatement}
                title="Print Account Statement"
              >
                <Printer size={13} />
                <span>Print</span>
              </button>

              <button
                className="coa-action-icon-btn"
                type="button"
                onClick={handleViewLedger}
                disabled={!selectedTxnId}
                title="View Account General Ledger"
              >
                <FileSpreadsheet size={13} />
                <span>Ledger</span>
              </button>

              <button
                className="coa-action-icon-btn danger"
                type="button"
                onClick={handleDeleteAccount}
                disabled={!selectedTxnId || formMode === 'ADD' || formMode === 'ADD_CONTROL'}
                title="Delete Account"
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </button>
            </div>
          </div>

          {/* Form Body (Tightened py-2 px-3 text-xs) */}
          <div className="coa-detail-body">
            <form onSubmit={handleSaveAccount}>
              <div className="coa-form-grid">
                {/* Field 1: Account Title */}
                <div className="full-width">
                  <label className="coa-field-label">
                    {formMode === 'ADD_CONTROL' ? 'Control Account Name' : 'Account Name'}
                  </label>
                  <input
                    type="text"
                    className="coa-input"
                    placeholder={formMode === 'ADD_CONTROL' ? 'e.g., Receivables Control' : 'e.g., Customer Receivables - Retail'}
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    disabled={formMode === 'VIEW'}
                    required
                  />
                </div>

                {/* Field 2: Parent Association */}
                <div className="full-width">
                  <label className="coa-field-label">
                    {formMode === 'ADD_CONTROL' ? 'Parent Sub Type' : 'Parent Control Account'}
                  </label>
                  <div className="coa-control-badge-select">
                    <span>
                      {formMode === 'ADD_CONTROL'
                        ? (currentSubType ? `${currentSubType.id} - ${currentSubType.name}` : 'No Sub Type Selected')
                        : (currentControl ? `${currentControl.id} - ${currentControl.name}` : 'No Control Account Selected')}
                    </span>
                    <span style={{ fontSize: '11px', color: '#88807B' }}>
                      {formMode === 'ADD_CONTROL' ? 'Level 2 Sub Type' : 'Level 3 Control'}
                    </span>
                  </div>
                </div>

                {/* Contact fields only for transactional accounts */}
                {formMode !== 'ADD_CONTROL' && (
                  <>
                    {/* Field 3: Contact Person */}
                    <div>
                      <label className="coa-field-label">Contact Person</label>
                      <input
                        type="text"
                        className="coa-input"
                        placeholder="Primary contact name"
                        value={contactPerson}
                        onChange={(e) => setContactPerson(e.target.value)}
                        disabled={formMode === 'VIEW'}
                      />
                    </div>

                    {/* Field 4: Phone Number */}
                    <div>
                      <label className="coa-field-label">Phone Number</label>
                      <input
                        type="text"
                        className="coa-input"
                        placeholder="0300-1234567"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        disabled={formMode === 'VIEW'}
                      />
                    </div>

                    {/* Field 5: Tax Identifiers */}
                    <div className="full-width">
                      <label className="coa-field-label">CNIC / NTN Number</label>
                      <input
                        type="text"
                        className="coa-input"
                        placeholder="35201-XXXXXXX-X or NTN identifier"
                        value={nicNtn}
                        onChange={(e) => setNicNtn(e.target.value)}
                        disabled={formMode === 'VIEW'}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Field 6: Emphasized Current Net Ledger Balance */}
              <div className="coa-balance-box">
                <div>
                  <div className="coa-field-label" style={{ marginBottom: '2px' }}>
                    Current Net Ledger Balance
                  </div>
                  <div style={{ fontSize: '11px', color: '#88807B' }}>
                    Real-time reconciled ledger balance
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="coa-balance-amount">
                    Rs. {currentAccountBalance.formatted}
                  </span>
                  <span
                    className={`coa-balance-pill ${
                      currentAccountBalance.isCr
                        ? 'cr'
                        : currentAccountBalance.isDr
                        ? 'dr'
                        : 'zero'
                    }`}
                  >
                    {currentAccountBalance.isCr
                      ? 'Cr (Credit)'
                      : currentAccountBalance.isDr
                      ? 'Dr (Debit)'
                      : '0.00 Reconciled'}
                  </span>
                </div>
              </div>
            </form>
          </div>

          {/* Form Action Footer */}
          <div className="coa-detail-footer">
            <div className="coa-detail-footer-left">
              <span>Account Status: </span>
              <strong style={{ color: 'var(--success)' }}>Active & Verified</strong>
            </div>

            <div className="coa-detail-footer-right">
              {formMode === 'VIEW' ? (
                <button
                  className="btn light"
                  type="button"
                  onClick={() => setFormMode('EDIT')}
                  disabled={!selectedTxnId}
                  style={{
                    padding: '6.5px 15px',
                    fontSize: '12px',
                    fontWeight: '600',
                  }}
                >
                  <Edit3 size={13} />
                  <span>Edit Account</span>
                </button>
              ) : (
                <>
                  <button
                    className="btn light"
                    type="button"
                    onClick={handleCancelEdit}
                    style={{
                      padding: '6.5px 14px',
                      fontSize: '12px',
                      fontWeight: '600',
                    }}
                  >
                    <X size={13} />
                    <span>Discard Changes</span>
                  </button>

                  <button
                    className="btn"
                    type="button"
                    onClick={handleSaveAccount}
                    style={{
                      background: '#1C1614',
                      borderColor: '#1C1614',
                      color: '#FFFFFF',
                      padding: '6.5px 15px',
                      fontSize: '12px',
                      fontWeight: '600',
                    }}
                  >
                    <Check size={14} />
                    <span>Save Account</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
