import { apiClient } from './client.js';

export const openingBalancesApi = {
  getOpeningBalances: (params) => apiClient.get('/opening-balances', { params }),
  setOpeningBalance: (data) => apiClient.post('/opening-balances', data),
  bulkSetOpeningBalances: (data) => apiClient.post('/opening-balances/bulk', data),
};
