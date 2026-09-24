import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient, setAccessToken, setOnUnauthenticated } from '../src/api/client.js';

describe('Global Auth Bootstrap & Concurrent Refresh Unit Tests', () => {
  beforeEach(() => {
    setAccessToken(null);
    setOnUnauthenticated(null);
    vi.restoreAllMocks();
  });

  it('1. Single refresh for concurrent 401 requests: Multiple simultaneous 401s should trigger only one refresh network request', async () => {
    let refreshCount = 0;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(async (url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/auth/refresh')) {
        refreshCount++;
        return new Response(
          JSON.stringify({
            success: true,
            data: { accessToken: 'new-valid-access-token' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // First call without token yields 401
      const authHeader = options?.headers?.['Authorization'] || options?.headers?.['authorization'];
      if (!authHeader || !authHeader.includes('new-valid-access-token')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Unauthorized' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Retried call with new token yields 200
      return new Response(
        JSON.stringify({ success: true, data: { item: 'success-data' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      // Fire 3 protected requests concurrently
      const [res1, res2, res3] = await Promise.all([
        apiClient.get('http://localhost:5000/api/accounts'),
        apiClient.get('http://localhost:5000/api/vouchers'),
        apiClient.get('http://localhost:5000/api/stock/items'),
      ]);

      expect(res1).toEqual({ item: 'success-data' });
      expect(res2).toEqual({ item: 'success-data' });
      expect(res3).toEqual({ item: 'success-data' });

      // Verify ONLY ONE refresh request was made across all 3 concurrent 401s
      expect(refreshCount).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('2. Failed refresh rejects pending requests and triggers unauthenticated listener', async () => {
    let unauthFired = false;
    setOnUnauthenticated(() => {
      unauthFired = true;
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('/auth/refresh')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Refresh token expired' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const req1 = apiClient.get('http://localhost:5000/api/accounts');
      const req2 = apiClient.get('http://localhost:5000/api/vouchers');

      await expect(req1).rejects.toThrow(/Session expired/i);
      await expect(req2).rejects.toThrow(/Session expired/i);

      expect(unauthFired).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
