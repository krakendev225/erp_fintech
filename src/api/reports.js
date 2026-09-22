import { apiClient } from './client.js';

/**
 * Data-fetching API wrapper for Pehnawa ERP reporting layer.
 * Strictly fetches PostgreSQL authoritative domain data without performing business/accounting calculations.
 */
export const reportsApi = {
  /**
   * Fetch General Ledger entries for a specific account in [startDate, endDate]
   */
  async getAccountLedger(accountId, startDate = '', endDate = '') {
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    const query = params.toString() ? `?${params.toString()}` : '';
    return apiClient.get(`/ledger/${accountId}${query}`);
  },

  /**
   * Fetch all General Ledger entries across all accounts in [startDate, endDate]
   */
  async getAllLedgerEntries(startDate = '', endDate = '') {
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    const query = params.toString() ? `?${params.toString()}` : '';
    return apiClient.get(`/ledger${query}`);
  },

  /**
   * Fetch full Chart of Accounts for reporting
   */
  async getAccounts() {
    return apiClient.get('/accounts');
  },

  /**
   * Fetch all Purchase Invoices for reporting
   */
  async getPurchaseInvoices() {
    return apiClient.get('/invoices/purchase');
  },

  /**
   * Fetch all Sales Invoices for reporting
   */
  async getSalesInvoices() {
    return apiClient.get('/invoices/sales');
  },

  /**
   * Fetch all Stock Master items for reporting
   */
  async getStockItems() {
    return apiClient.get('/stock/items');
  },

  /**
   * Fetch all Stock Movements for reporting
   */
  async getStockMovements() {
    return apiClient.get('/stock/movements');
  },
};
