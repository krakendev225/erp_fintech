/**
 * Proxy-Aware Sliding Window Rate Limiter Middleware
 * Note: Storage is process-local memory suitable for single-instance deployments.
 * Multi-instance / clustered deployments require a shared store (e.g. Redis).
 */

const failedLoginStore = new Map(); // ip -> { count, resetAt }
const apiReqStore = new Map();      // ip -> { count, resetAt }

/**
 * Record a failed login attempt for an IP.
 */
export function recordFailedLogin(ip) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000; // 15 minutes
  const entry = failedLoginStore.get(ip);

  if (!entry || now > entry.resetAt) {
    failedLoginStore.set(ip, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

/**
 * Reset failed login counter for an IP upon successful authentication.
 */
export function resetFailedLogin(ip) {
  failedLoginStore.delete(ip);
}

/**
 * Middleware enforcing login brute-force rate limit (5 failed attempts / 15 min).
 */
export function authRateLimiter(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = failedLoginStore.get(ip);

  if (entry && now <= entry.resetAt && entry.count >= 5) {
    const retrySecs = Math.ceil((entry.resetAt - now) / 1000);
    res.setHeader('Retry-After', retrySecs);
    return res.status(429).json({
      success: false,
      error: `Too many failed login attempts from this IP. Please try again in ${retrySecs} seconds.`,
    });
  }

  next();
}

/**
 * Middleware enforcing general API request rate limit (100 requests / 1 min).
 */
export function apiRateLimiter(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxRequests = 100;

  let entry = apiReqStore.get(ip);

  if (!entry || now > entry.resetAt) {
    entry = { count: 1, resetAt: now + windowMs };
    apiReqStore.set(ip, entry);
  } else {
    entry.count += 1;
  }

  if (entry.count > maxRequests) {
    const retrySecs = Math.ceil((entry.resetAt - now) / 1000);
    res.setHeader('Retry-After', retrySecs);
    return res.status(429).json({
      success: false,
      error: 'Too many API requests from this IP. Please try again later.',
    });
  }

  next();
}

// Utility for clearing stores in unit test reset
export function _resetRateLimiterStores() {
  failedLoginStore.clear();
  apiReqStore.clear();
}
