import { apiClient } from './client.js';

export const healthApi = {
  checkHealth: () => apiClient.get('/health'),
};
