import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  RotateCcw,
} from 'lucide-react';
import {
  loadCOAData,
  generateNextControlCode,
  generateNextTransactionalCode,
  transformPostgresAccountsToCOATree,
  updateCOAMemoryCache,
} from '../../storage/coaStorage';
import { loadLedger } from '../../storage/voucherStorage';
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

  // Control Account Form State
  const [controlFormMode, setControlFormMode] = useState('VIEW'); // 'VIEW' | 'ADD' | 'EDIT'
  const [controlName, setControlName] = useState('');

  // Transactional Account Form State
  const [txnFormMode, setTxnFormMode] = useState('VIEW'); // 'VIEW' | 'ADD' | 'EDIT'
  const [txnName, setTxnName] = useState('');
  const [txnContact, setTxnContact] = useState('');
  const [txnNicNtn, setTxnNicNtn] = useState('');

  // Fetch accounts from PostgreSQL REST API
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

  // Derived filtered lists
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
          (ta.code && ta.code.toLowerCase().includes(q)) ||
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

  // Synchronize active form states
  const currentControl = useMemo(() => {
    return coaData.controlAccounts.find((c) => c.id === selectedControlId || c.code === selectedControlId);
  }, [coaData.controlAccounts, selectedControlId]);

  const currentTxn = useMemo(() => {
    return coaData.transactionalAccounts.find((t) => t.id === selectedTxnId || t.code === selectedTxnId);
  }, [coaData.transactionalAccounts, selectedTxnId]);

  useEffect(() => {
    if (controlFormMode === 'VIEW') {
      setControlName(currentControl?.name || '');
    }
  }, [currentControl, controlFormMode]);

  useEffect(() => {
    if (txnFormMode === 'VIEW') {
      setTxnName(currentTxn?.name || '');
      setTxnContact(currentTxn?.contactPerson || currentTxn?.mobile || '');
      setTxnNicNtn(currentTxn?.nicNtn || '');
    }
  }, [currentTxn, txnFormMode]);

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
    setControlFormMode('VIEW');
    setTxnFormMode('VIEW');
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
    setControlFormMode('VIEW');
    setTxnFormMode('VIEW');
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
    setControlFormMode('VIEW');
    setTxnFormMode('VIEW');
  };

  const handleSelectTxn = (txn) => {
    setSelectedTxnId(txn.id);
    setSelectedControlId(txn.controlAccountId);
    setSelectedSubTypeId(txn.subTypeId);
    setSelectedTypeId(txn.accountTypeId);
    setTxnFormMode('VIEW');
    setControlFormMode('VIEW');
  };

  // Control Account Handlers
  const handleAddControlClick = () => {
    setControlFormMode('ADD');
    setControlName('');
  };

  const handleSaveControl = async () => {
    if (!controlName.trim()) {
      alert('Please enter a Control Account Name.');
      return;
    }
    if (controlFormMode === 'ADD') {
      const newCode = generateNextControlCode(selectedSubTypeId, coaData.controlAccounts);
      const parentType = coaData.accountTypes.find((t) => t.id === selectedTypeId);
      const accType = parentType?.accountType || 'ASSET';
      try {
        await accountsApi.createAccount({
          code: newCode,
          name: controlName.trim(),
          level: 'CONTROL',
          accountType: accType,
          parentId: selectedSubTypeId,
        });
        await fetchAccounts();
        setSelectedControlId(newCode);
        setControlFormMode('VIEW');
      } catch (err) {
        alert(err.message || 'Failed to create control account.');
      }
    } else if (controlFormMode === 'EDIT') {
      if (!currentControl || !currentControl.pgId) {
        alert('Control account PostgreSQL reference missing.');
        return;
      }
      try {
        await accountsApi.updateAccountName(currentControl.pgId, controlName.trim());
        await fetchAccounts();
        setControlFormMode('VIEW');
      } catch (err) {
        alert(err.message || 'Failed to update control account.');
      }
    }
  };

  const handleCancelControl = () => {
    setControlFormMode('VIEW');
    if (currentControl) setControlName(currentControl.name || '');
  };

  const handleDeleteControl = async () => {
    if (!currentControl || !currentControl.pgId) {
      alert('Please select a control account to delete.');
      return;
    }
    const hasChildren = coaData.transactionalAccounts.some((t) => t.controlAccountId === currentControl.id);
    if (hasChildren) {
      alert(`Cannot delete Control Account "${currentControl.name}" because it contains transactional accounts.`);
      return;
    }
    if (!window.confirm(`Deactivate Control Account "${currentControl.name}" (${currentControl.code || currentControl.id})?`)) return;
    try {
      await accountsApi.deactivateAccount(currentControl.pgId);
      await fetchAccounts();
      setControlFormMode('VIEW');
    } catch (err) {
      alert(err.message || 'Failed to delete control account.');
    }
  };

  // Transactional Account Handlers
  const handleAddTxnClick = () => {
    setTxnFormMode('ADD');
    setTxnName('');
    setTxnContact('');
    setTxnNicNtn('');
  };

  const handleSaveTxn = async () => {
    if (!txnName.trim()) {
      alert('Please enter an Account Name.');
      return;
    }
    if (txnFormMode === 'ADD') {
      if (!currentControl || !currentControl.pgId) {
        alert('Please select a Control Account first.');
        return;
      }
      const newCode = generateNextTransactionalCode(selectedControlId, coaData.transactionalAccounts);
      const parentType = coaData.accountTypes.find((t) => t.id === selectedTypeId);
      const accType = parentType?.accountType || 'ASSET';
      const normalBal = (accType === 'ASSET' || accType === 'EXPENSE') ? 'DEBIT' : 'CREDIT';
      const roleMap = { ASSET: 'ASSET', LIABILITY: 'LIABILITY', EQUITY: 'EQUITY', INCOME: 'REVENUE', EXPENSE: 'EXPENSE' };

      try {
        await accountsApi.createAccount({
          code: newCode,
          name: txnName.trim(),
          level: 'TRANSACTIONAL',
          accountType: accType,
          parentId: currentControl.pgId,
          normalBalance: normalBal,
          reportRole: roleMap[accType] || 'ASSET',
        });
        await fetchAccounts();
        setSelectedTxnId(newCode);
        setTxnFormMode('VIEW');
      } catch (err) {
        alert(err.message || 'Failed to create transactional account.');
      }
    } else if (txnFormMode === 'EDIT') {
      if (!currentTxn || !currentTxn.pgId) {
        alert('Transactional account PostgreSQL reference missing.');
        return;
      }
      try {
        await accountsApi.updateAccountName(currentTxn.pgId, txnName.trim());
        await fetchAccounts();
        setTxnFormMode('VIEW');
      } catch (err) {
        alert(err.message || 'Failed to update transactional account.');
      }
    }
  };

  const handleCancelTxn = () => {
    setTxnFormMode('VIEW');
    if (currentTxn) {
      setTxnName(currentTxn.name || '');
      setTxnContact(currentTxn.contactPerson || currentTxn.mobile || '');
      setTxnNicNtn(currentTxn.nicNtn || '');
    }
  };

  const handleDeleteTxn = async () => {
    if (!currentTxn || !currentTxn.pgId) {
      alert('Please select a transactional account to delete.');
      return;
    }
    const hasPostings = ledger.some((entry) => entry.accountId === currentTxn.id || entry.accountId === currentTxn.code);
    if (hasPostings) {
      alert(`Cannot delete Account "${currentTxn.name}" because it has existing ledger postings.`);
      return;
    }
    if (!window.confirm(`Deactivate Account "${currentTxn.name}" (${currentTxn.code || currentTxn.id})?`)) return;
    try {
      await accountsApi.deactivateAccount(currentTxn.pgId);
      await fetchAccounts();
      setTxnFormMode('VIEW');
    } catch (err) {
      alert(err.message || 'Failed to delete account.');
    }
  };

  const handleExit = () => {
    if (onNavigate) {
      onNavigate('main');
    }
  };

  const nextControlCode = generateNextControlCode(selectedSubTypeId, coaData.controlAccounts);
  const nextTxnCode = generateNextTransactionalCode(selectedControlId, coaData.transactionalAccounts);

  return (
    <section className="page active" style={{ padding: '16px' }}>
      {/* Header Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', background: '#FFFFFF', padding: '12px 16px', borderRadius: '8px', border: '1px solid #E7E3DC' }}>
        <div>
          <h2 style={{ fontSize: '18px', fontWeight: '700', color: '#1C1614', margin: 0, textTransform: 'uppercase' }}>CHART OF ACCOUNTS</h2>
          <div style={{ fontSize: '12px', color: '#88807B', marginTop: '2px' }}>COMPANY: Test Company</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="coa-search-wrap">
            <Search size={14} className="coa-search-icon" />
            <input
              type="text"
              className="coa-search-input"
              placeholder="Search accounts..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button className="erp-btn-secondary" onClick={fetchAccounts} title="Refresh Accounts">
            <RotateCcw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* TOP SECTION: 4 TABLES SIDE-BY-SIDE */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        {/* Column 1: Type Of Account */}
        <div className="coa-table-card">
          <div className="coa-table-title">Type Of Account</div>
          <div className="coa-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>ID</th>
                  <th style={{ width: '70%' }}>Type Of Account</th>
                </tr>
              </thead>
              <tbody>
                {coaData.accountTypes.map((type) => (
                  <tr
                    key={type.id}
                    className={selectedTypeId === type.id ? 'active-row' : ''}
                    onClick={() => handleSelectType(type.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ fontWeight: '600' }}>{type.id}</td>
                    <td>{type.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column 2: Sub Type Accounts */}
        <div className="coa-table-card">
          <div className="coa-table-title">Sub Type Accounts</div>
          <div className="coa-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>ID</th>
                  <th style={{ width: '70%' }}>Sub Type Of Account</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubTypes.map((subType) => (
                  <tr
                    key={subType.id}
                    className={selectedSubTypeId === subType.id ? 'active-row' : ''}
                    onClick={() => handleSelectSubType(subType.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ fontWeight: '600' }}>{subType.id}</td>
                    <td>{subType.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column 3: Control Accounts */}
        <div className="coa-table-card">
          <div className="coa-table-title">Control Accounts</div>
          <div className="coa-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>ID</th>
                  <th style={{ width: '70%' }}>Control Account</th>
                </tr>
              </thead>
              <tbody>
                {filteredControlAccounts.map((ctrl) => (
                  <tr
                    key={ctrl.id}
                    className={selectedControlId === ctrl.id ? 'active-row' : ''}
                    onClick={() => handleSelectControl(ctrl.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ fontWeight: '600' }}>{ctrl.code || ctrl.id}</td>
                    <td>{ctrl.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column 4: Transactional Accounts */}
        <div className="coa-table-card">
          <div className="coa-table-title">Transactional Accounts</div>
          <div className="coa-table-container">
            <table className="erp-table compact">
              <thead>
                <tr>
                  <th style={{ width: '35%' }}>ID</th>
                  <th style={{ width: '65%' }}>Transactional Account</th>
                </tr>
              </thead>
              <tbody>
                {filteredTxnAccounts.map((txn) => (
                  <tr
                    key={txn.id}
                    className={selectedTxnId === txn.id ? 'active-row' : ''}
                    onClick={() => handleSelectTxn(txn)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ fontWeight: '600', color: '#C27A4E' }}>{txn.code || txn.id}</td>
                    <td>{txn.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* BOTTOM SECTION: 2 FORM PANELS SIDE-BY-SIDE */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '16px',
        }}
      >
        {/* Left Form: Control Account */}
        <div className="coa-form-card">
          <div className="coa-form-header">
            <span>Control Account</span>
            <span className="coa-form-mode-tag">
              {controlFormMode === 'ADD' ? 'TO ADD CONTROL ACCOUNT' : controlFormMode === 'EDIT' ? 'TO EDIT CONTROL ACCOUNT' : 'CONTROL ACCOUNT DETAILS'}
            </span>
          </div>

          <div className="coa-form-body">
            <div className="coa-form-row">
              <label>Account Type Code</label>
              <input type="text" className="erp-filter-readonly" readOnly value={selectedTypeId || ''} />
            </div>

            <div className="coa-form-row">
              <label>Sub Type Code</label>
              <input type="text" className="erp-filter-readonly" readOnly value={selectedSubTypeId || ''} />
            </div>

            <div className="coa-form-row">
              <label>Control Code</label>
              <input
                type="text"
                className="erp-filter-readonly"
                readOnly
                value={controlFormMode === 'ADD' ? nextControlCode : (currentControl?.code || selectedControlId || '')}
              />
            </div>

            <div className="coa-form-row">
              <label>Add New Control</label>
              <input
                type="text"
                className="erp-filter-input"
                placeholder="Control Account Name"
                value={controlName}
                disabled={controlFormMode === 'VIEW'}
                onChange={(e) => setControlName(e.target.value)}
              />
            </div>

            {/* Buttons Row 1 */}
            <div className="coa-btn-group" style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={handleAddControlClick}
                disabled={controlFormMode === 'ADD'}
              >
                ➕ Add
              </button>
              <button
                type="button"
                className="erp-btn-primary"
                onClick={handleSaveControl}
                disabled={controlFormMode === 'VIEW'}
              >
                💾 Save
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={handleCancelControl}
                disabled={controlFormMode === 'VIEW'}
              >
                ✕ Cancel
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={handleExit}
              >
                🚪 Exit
              </button>
            </div>

            {/* Buttons Row 2 */}
            <div className="coa-btn-group">
              <button
                type="button"
                className="erp-btn-secondary danger"
                onClick={handleDeleteControl}
                disabled={!selectedControlId || controlFormMode !== 'VIEW'}
              >
                🗑️ Delete
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={() => setControlFormMode('EDIT')}
                disabled={!selectedControlId || controlFormMode !== 'VIEW'}
              >
                ✏️ Edit
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={fetchAccounts}
              >
                🔄 Refresh
              </button>
            </div>
          </div>
        </div>

        {/* Right Form: Transactional Account */}
        <div className="coa-form-card">
          <div className="coa-form-header">
            <span>Transactional Account</span>
            <span className="coa-form-mode-tag">
              {txnFormMode === 'ADD' ? 'TO ADD TRANSACTIONAL ACCOUNT' : txnFormMode === 'EDIT' ? 'TO EDIT TRANSACTIONAL ACCOUNT' : 'TRANSACTIONAL ACCOUNT DETAILS'}
            </span>
          </div>

          <div className="coa-form-body">
            <div className="coa-form-row">
              <label>Account Code</label>
              <input
                type="text"
                className="erp-filter-readonly"
                readOnly
                value={txnFormMode === 'ADD' ? nextTxnCode : (currentTxn?.code || selectedTxnId || '')}
              />
            </div>

            <div className="coa-form-row">
              <label>Add New Account</label>
              <input
                type="text"
                className="erp-filter-input"
                placeholder="Account Name"
                value={txnName}
                disabled={txnFormMode === 'VIEW'}
                onChange={(e) => setTxnName(e.target.value)}
              />
            </div>

            <div className="coa-form-row">
              <label>Contact Person / Mobile</label>
              <input
                type="text"
                className="erp-filter-input"
                placeholder="Contact Person / Mobile"
                value={txnContact}
                disabled={txnFormMode === 'VIEW'}
                onChange={(e) => setTxnContact(e.target.value)}
              />
            </div>

            <div className="coa-form-row">
              <label>ADD / NIC / NTN</label>
              <input
                type="text"
                className="erp-filter-input"
                placeholder="Address / NIC / NTN"
                value={txnNicNtn}
                disabled={txnFormMode === 'VIEW'}
                onChange={(e) => setTxnNicNtn(e.target.value)}
              />
            </div>

            {/* Buttons Row 1 */}
            <div className="coa-btn-group" style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={handleAddTxnClick}
                disabled={txnFormMode === 'ADD'}
              >
                ➕ Add
              </button>
              <button
                type="button"
                className="erp-btn-primary"
                onClick={handleSaveTxn}
                disabled={txnFormMode === 'VIEW'}
              >
                💾 Save
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={handleCancelTxn}
                disabled={txnFormMode === 'VIEW'}
              >
                ✕ Cancel
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={() => window.print()}
              >
                🖨️ Print
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={handleExit}
              >
                🚪 Exit
              </button>
            </div>

            {/* Buttons Row 2 */}
            <div className="coa-btn-group">
              <button
                type="button"
                className="erp-btn-secondary danger"
                onClick={handleDeleteTxn}
                disabled={!selectedTxnId || txnFormMode !== 'VIEW'}
              >
                🗑️ Delete
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={() => setTxnFormMode('EDIT')}
                disabled={!selectedTxnId || txnFormMode !== 'VIEW'}
              >
                ✏️ Edit
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                onClick={fetchAccounts}
              >
                🔄 Refresh
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
