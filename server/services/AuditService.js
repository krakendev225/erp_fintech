import { prisma } from '../db/prismaClient.js';

export class AuditService {
  /**
   * Log an audit event asynchronously in PostgreSQL.
   * Will not throw errors or disrupt caller transaction.
   */
  static async logEvent({ req, userId, username, action, entity, entityId, details }) {
    try {
      const activeUserId = userId || (req && req.user ? req.user.id : null);
      const activeUsername = username || (req && req.user ? req.user.username : null);
      const ipAddress = req
        ? req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || null
        : null;
      const userAgent = req ? req.headers['user-agent'] || null : null;

      const detailsString =
        typeof details === 'object' ? JSON.stringify(details) : details ? String(details) : null;

      await prisma.auditLog.create({
        data: {
          userId: activeUserId,
          username: activeUsername,
          action,
          entity,
          entityId: entityId ? String(entityId) : null,
          details: detailsString,
          ipAddress: Array.isArray(ipAddress) ? ipAddress[0] : ipAddress,
          userAgent,
        },
      });
    } catch (err) {
      console.error('[AuditService] Failed to record audit log:', err.message);
    }
  }

  /**
   * Fetch audit logs for audit trail report/view.
   */
  static async getAuditLogs({ limit = 100, action, userId } = {}) {
    const where = {};
    if (action) where.action = action;
    if (userId) where.userId = userId;

    return await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 500),
    });
  }
}
