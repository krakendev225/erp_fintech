import { apiClient } from './client.js';

export const stockApi = {
  getStockItems: () => apiClient.get('/stock/items'),
  createStockItem: (itemData) => apiClient.post('/stock/items', itemData),
  updateStockItem: (id, itemData) => apiClient.put(`/stock/items/${id}`, itemData),
  deleteStockItem: (id) => apiClient.delete(`/stock/items/${id}`),
  getItemQuantity: (itemId) => apiClient.get(`/stock/items/${itemId}/quantity`),
};
