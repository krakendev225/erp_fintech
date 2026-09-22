import { apiClient } from './client.js';

export const vouchersApi = {
  getVouchers: () => apiClient.get('/vouchers'),
  createVoucher: (voucherData) => apiClient.post('/vouchers', voucherData),
};
