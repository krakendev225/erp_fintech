import { apiClient } from './client.js';

export const stockApi = {
  // Stock Items
  getStockItems: () => apiClient.get('/stock/items'),
  createStockItem: (itemData) => apiClient.post('/stock/items', itemData),
  updateStockItem: (id, itemData) => apiClient.put(`/stock/items/${id}`, itemData),
  deleteStockItem: (id) => apiClient.delete(`/stock/items/${id}`),
  getItemQuantity: (itemId) => apiClient.get(`/stock/items/${itemId}/quantity`),

  // Categories
  getStockCategories: (options = {}) => {
    const params = new URLSearchParams();
    if (options.activeOnly) params.append('activeOnly', 'true');
    const query = params.toString() ? `?${params.toString()}` : '';
    return apiClient.get(`/stock/categories${query}`);
  },
  createStockCategory: (categoryData) => apiClient.post('/stock/categories', categoryData),
  updateStockCategory: (id, categoryData) => apiClient.patch(`/stock/categories/${id}`, categoryData),
  deleteStockCategory: (id) => apiClient.delete(`/stock/categories/${id}`),

  // SubCategories
  getStockSubCategories: (options = {}) => {
    const params = new URLSearchParams();
    if (options.categoryId) params.append('categoryId', options.categoryId);
    if (options.activeOnly) params.append('activeOnly', 'true');
    const query = params.toString() ? `?${params.toString()}` : '';
    return apiClient.get(`/stock/subcategories${query}`);
  },
  createStockSubCategory: (subCategoryData) => apiClient.post('/stock/subcategories', subCategoryData),
  updateStockSubCategory: (id, subCategoryData) => apiClient.patch(`/stock/subcategories/${id}`, subCategoryData),
  deleteStockSubCategory: (id) => apiClient.delete(`/stock/subcategories/${id}`),
};

