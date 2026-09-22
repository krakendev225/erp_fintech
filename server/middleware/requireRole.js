/**
 * Express middleware enforcing Role-Based Access Control (RBAC).
 * Expects requireAuth middleware to have already attached database-backed req.user.
 * Usage: requireRole('ADMIN', 'ACCOUNTANT')
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required before checking authorization.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Forbidden: Insufficient privileges. Required role: ${allowedRoles.join(' or ')}.`,
      });
    }

    next();
  };
}
