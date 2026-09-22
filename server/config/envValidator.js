/**
 * Production Environment Configuration & Secret Validator
 * Enforces strict environment checks prior to server initialization.
 */
export function validateEnv() {
  const isProd = process.env.NODE_ENV === 'production';
  const strictErrors = [];
  const prodErrors = [];

  // Validate TRUST_PROXY_HOPS if present
  if (process.env.TRUST_PROXY_HOPS !== undefined) {
    const hops = Number(process.env.TRUST_PROXY_HOPS);
    if (!Number.isInteger(hops) || hops < 0) {
      strictErrors.push(`TRUST_PROXY_HOPS must be a non-negative integer (received '${process.env.TRUST_PROXY_HOPS}').`);
    }
  }

  // Validate COOKIE_SAME_SITE if present
  if (process.env.COOKIE_SAME_SITE !== undefined) {
    const val = String(process.env.COOKIE_SAME_SITE).toLowerCase();
    if (!['strict', 'lax', 'none'].includes(val)) {
      strictErrors.push(`COOKIE_SAME_SITE must be one of 'strict', 'lax', or 'none' (received '${process.env.COOKIE_SAME_SITE}').`);
    }
  }

  if (isProd) {
    // DATABASE_URL validation
    if (!process.env.DATABASE_URL) {
      prodErrors.push('DATABASE_URL is missing in production environment.');
    }

    // JWT_SECRET validation
    const jwtSecret = process.env.JWT_SECRET || '';
    const insecureJwtPlaceholders = [
      'pehnawa-erp-jwt-secret-key-2026',
      'production_strong_jwt_secret_min_32_chars',
      'secret',
      'fallback-secret',
    ];

    if (!jwtSecret) {
      prodErrors.push('JWT_SECRET is missing in production environment.');
    } else if (jwtSecret.length < 32) {
      prodErrors.push('JWT_SECRET must be at least 32 characters long in production.');
    } else if (insecureJwtPlaceholders.some((p) => jwtSecret.includes(p))) {
      prodErrors.push('JWT_SECRET uses an insecure development or example placeholder in production.');
    }

    // CORS_ORIGIN validation
    const corsOrigin = process.env.CORS_ORIGIN || '';
    if (!corsOrigin) {
      prodErrors.push('CORS_ORIGIN environment variable is required in production.');
    } else if (!corsOrigin.startsWith('https://')) {
      prodErrors.push(`CORS_ORIGIN must be a valid absolute HTTPS URL in production (received '${corsOrigin}').`);
    }

    // ADMIN_INITIAL_PASSWORD validation if set
    if (process.env.ADMIN_INITIAL_PASSWORD) {
      const adminPass = process.env.ADMIN_INITIAL_PASSWORD;
      const insecurePassPlaceholders = ['Admin@123456', 'Admin@ProductionPassword123', 'password', '123456'];
      if (insecurePassPlaceholders.includes(adminPass)) {
        prodErrors.push('ADMIN_INITIAL_PASSWORD uses an insecure development example password.');
      }
    }
  }

  // Throw immediately if strict syntax/topology errors exist
  if (strictErrors.length > 0) {
    throw new Error(`Environment Configuration Error:\n- ${strictErrors.join('\n- ')}`);
  }

  // Handle production secrets validation errors
  if (prodErrors.length > 0) {
    const errorMsg = `Production Environment Validation Failed:\n- ${prodErrors.join('\n- ')}`;
    if (isProd) {
      throw new Error(errorMsg);
    } else {
      console.warn(`⚠️ [Development Environment Warning]\n- ${prodErrors.join('\n- ')}`);
    }
  }
}
