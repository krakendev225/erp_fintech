import { AuthService } from '../services/AuthService.js';

/**
 * Express middleware enforcing server-authoritative JWT & Session authentication.
 * Extracts Bearer access token, validates signature, and verifies active session state in PostgreSQL.
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || req.headers.Authorization;
    let token = null;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Authorization header missing or malformed.',
      });
    }

    const { user, sessionId } = await AuthService.validateToken(token);
    req.user = {
      ...user,
      sessionId,
    };

    next();
  } catch (err) {
    const status = err.status || 401;
    return res.status(status).json({
      success: false,
      error: err.message || 'Unauthorized.',
    });
  }
}
