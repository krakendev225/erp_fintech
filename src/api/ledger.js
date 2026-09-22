import { apiClient } from './client.js';

export const ledgerApi = {
  getLedger: (accountId, startDate, endDate) => {
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    const queryString = params.toString();
    const url = `/ledger/${accountId}${queryString ? `?${queryString}` : ''}`;
    return apiClient.get(url);
  },
};
