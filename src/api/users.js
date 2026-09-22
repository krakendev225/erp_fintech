import { apiClient } from './client.js';

/**
 * Typed API wrapper for User Rights & Management endpoints.
 */
export const usersApi = {
  getUsers: () => apiClient.get('/users'),
  createUser: (userData) => apiClient.post('/users', userData),
  updateRole: (userId, role) => apiClient.patch(`/users/${userId}/role`, { role }),
  deactivateUser: (userId) => apiClient.patch(`/users/${userId}/deactivate`),
  resetPassword: (userId, newPassword) => apiClient.patch(`/users/${userId}/password`, { newPassword }),
};
