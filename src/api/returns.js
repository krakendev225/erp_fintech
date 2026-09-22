import { apiClient } from './client.js';

export const returnsApi = {
  getPurchaseReturns: () => apiClient.get('/returns/purchase'),
  createPurchaseReturn: (returnData) => apiClient.post('/returns/purchase', returnData),
  getSalesReturns: () => apiClient.get('/returns/sales'),
  createSalesReturn: (returnData) => apiClient.post('/returns/sales', returnData),
};
