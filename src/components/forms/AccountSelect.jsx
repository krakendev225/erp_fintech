import { useAccounts } from '../../context/AccountContext';

export default function AccountSelect({
  value,
  onChange,
  accounts: customAccounts,
  getValidAccounts,
  placeholder = '-- Select Account --',
  emptyMessage = 'No valid accounts available.',
  loadingMessage,
  disabled = false,
  className = 'erp-filter-select',
  style = {},
  name,
  ...props
}) {
  const { loading, error, refetchAccounts, transactionalAccounts } = useAccounts();

  let validAccounts = [];
  if (Array.isArray(customAccounts)) {
    validAccounts = customAccounts;
  } else if (typeof getValidAccounts === 'function') {
    validAccounts = getValidAccounts();
  } else {
    validAccounts = transactionalAccounts;
  }

  // Derive explicit loading message so it never displays emptyMessage when loading is true
  let derivedLoadingMessage = loadingMessage;
  if (!derivedLoadingMessage) {
    if (emptyMessage && emptyMessage.startsWith('No valid ')) {
      derivedLoadingMessage = emptyMessage.replace('No valid ', 'Loading ').replace(' available.', '...');
    } else {
      derivedLoadingMessage = 'Loading accounts...';
    }
  }

  if (loading) {
    return (
      <select
        className={className}
        style={{ ...style, opacity: 0.7 }}
        disabled
        name={name}
        {...props}
      >
        <option value="">{derivedLoadingMessage}</option>
      </select>
    );
  }

  if (error) {
    return (
      <select
        className={className}
        style={{ ...style, borderColor: '#EF4444' }}
        disabled={disabled}
        value=""
        onChange={() => refetchAccounts()}
        name={name}
        title={`Error: ${error}. Click to retry.`}
        {...props}
      >
        <option value="">Unable to load accounts. Retry</option>
      </select>
    );
  }

  if (!validAccounts || validAccounts.length === 0) {
    return (
      <select
        className={className}
        style={{ ...style, color: '#9CA3AF' }}
        disabled={disabled}
        value=""
        onChange={onChange}
        name={name}
        {...props}
      >
        <option value="">{emptyMessage}</option>
      </select>
    );
  }

  return (
    <select
      className={className}
      style={style}
      disabled={disabled}
      value={value || ''}
      onChange={onChange}
      name={name}
      {...props}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {validAccounts.map((acc) => (
        <option key={acc.id} value={acc.id}>
          {acc.code} — {acc.name}
        </option>
      ))}
    </select>
  );
}
