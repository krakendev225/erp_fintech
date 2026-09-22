import { apiClient } from './client.js';

export const invoicesApi = {
  getPurchaseInvoices: () => apiClient.get('/invoices/purchase'),
  createPurchaseInvoice: (invoiceData) => apiClient.post('/invoices/purchase', invoiceData),
  getSalesInvoices: () => apiClient.get('/invoices/sales'),
  createSalesInvoice: (invoiceData) => apiClient.post('/invoices/sales', invoiceData),
};
