/**
 * HTTP Security Headers Middleware
 * Sets standard security headers across all incoming HTTP responses.
 */
export function securityHeaders(req, res, next) {
  // HSTS (Strict-Transport-Security)
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Prevent clickjacking via frame embedding
  res.setHeader('X-Frame-Options', 'DENY');

  // Referrer policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Content-Security-Policy (CSP)
  const corsOrigin = process.env.CORS_ORIGIN || "'self'";
  const connectSrc = corsOrigin.startsWith('http') ? `'self' ${corsOrigin}` : "'self'";

  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    `connect-src ${connectSrc}`,
  ].join('; ');

  res.setHeader('Content-Security-Policy', `${cspDirectives};`);

  next();
}
