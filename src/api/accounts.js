import { apiClient } from './client.js';

export const accountsApi = {
  getAccounts: () => apiClient.get('/accounts'),
  createAccount: (accountData) => apiClient.post('/accounts', accountData),
  updateAccountName: (id, name) => apiClient.patch(`/accounts/${id}`, { name }),
  deactivateAccount: (id) => apiClient.patch(`/accounts/${id}/deactivate`),
};
