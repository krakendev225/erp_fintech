import { apiClient, setAccessToken } from './client.js';

/**
 * Typed API wrapper for authentication endpoints.
 */
export const authApi = {
  /**
   * Authenticate user credentials
   */
  async login(username, password) {
    const data = await apiClient.post('/auth/login', { username, password });
    if (data && data.accessToken) {
      setAccessToken(data.accessToken);
    }
    return data;
  },

  /**
   * Refresh short-lived access JWT using HttpOnly cookie session
   */
  async refresh() {
    const data = await apiClient.post('/auth/refresh', {});
    if (data && data.accessToken) {
      setAccessToken(data.accessToken);
    }
    return data;
  },

  /**
   * Logout user and revoke active session
   */
  async logout() {
    try {
      await apiClient.post('/auth/logout', {});
    } finally {
      setAccessToken(null);
    }
  },

  /**
   * Fetch active user profile for session
   */
  async getMe() {
    return apiClient.get('/auth/me');
  },
};
