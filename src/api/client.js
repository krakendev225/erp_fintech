import { API_BASE_URL } from './config.js';

export class ApiError extends Error {
  constructor(message, status = 500, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// In-memory Access JWT storage
let memoryAccessToken = null;
let unauthenticatedListener = null;
let refreshPromise = null;

export function setAccessToken(token) {
  memoryAccessToken = token;
}

export function getAccessToken() {
  return memoryAccessToken;
}

export function setOnUnauthenticated(listener) {
  unauthenticatedListener = listener;
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const refreshUrl = `${API_BASE_URL}/auth/refresh`;
        const res = await fetch(refreshUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
        });

        if (!res.ok) {
          throw new Error('Refresh failed');
        }

        const data = await res.json();
        if (!data || !data.success || !data.data || !data.data.accessToken) {
          throw new Error('Invalid refresh response');
        }

        setAccessToken(data.data.accessToken);
        return data.data.accessToken;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function request(path, options = {}) {
  let cleanPath = path;
  if (!cleanPath.startsWith('http')) {
    if (cleanPath.startsWith('/api/')) {
      cleanPath = cleanPath.slice(4);
    } else if (cleanPath.startsWith('api/')) {
      cleanPath = cleanPath.slice(3);
    }
  }

  const url = cleanPath.startsWith('http')
    ? cleanPath
    : `${API_BASE_URL}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
  
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (memoryAccessToken && !headers['Authorization'] && !headers['authorization']) {
    headers['Authorization'] = `Bearer ${memoryAccessToken}`;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeout || 15000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const config = {
      ...options,
      headers,
      credentials: 'include',
      signal: options.signal || controller.signal,
    };

    if (config.body && typeof config.body === 'object' && !(config.body instanceof FormData)) {
      config.body = JSON.stringify(config.body);
    }

    let response = await fetch(url, config);
    clearTimeout(timeoutId);

    // 401 Interceptor with single-retry protection & shared refresh promise for concurrent requests
    const isAuthPath = path.includes('/auth/login') || path.includes('/auth/refresh');
    if (response.status === 401 && !options._retry && !isAuthPath) {
      options._retry = true;
      try {
        const newToken = await refreshAccessToken();
        config.headers['Authorization'] = `Bearer ${newToken}`;
        response = await fetch(url, config);
      } catch (refreshErr) {
        setAccessToken(null);
        if (unauthenticatedListener) {
          unauthenticatedListener();
        }
        throw new ApiError('Session expired. Please log in again.', 401);
      }
    }

    let data;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      data = { text };
    }

    if (!response.ok) {
      const errorMessage =
        (data && (data.error || data.message)) ||
        `HTTP Error ${response.status}: ${response.statusText}`;
      throw new ApiError(errorMessage, response.status, data);
    }

    if (data && data.success === false) {
      throw new ApiError(data.error || 'Request failed', response.status, data);
    }

    return data && data.data !== undefined ? data.data : data;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new ApiError('Request timed out. Please try again.', 408);
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(err.message || 'Network error occurred.', 500);
  }
}

export const apiClient = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
};
