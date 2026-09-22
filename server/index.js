import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import path from 'path';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import accountRoutes from './routes/accountRoutes.js';
import voucherRoutes from './routes/voucherRoutes.js';
import ledgerRoutes from './routes/ledgerRoutes.js';
import stockRoutes from './routes/stockRoutes.js';
import invoiceRoutes from './routes/invoiceRoutes.js';
import returnRoutes from './routes/returnRoutes.js';
import migrationRoutes from './routes/migrationRoutes.js';
import openingBalanceRoutes from './routes/openingBalanceRoutes.js';

import { AuthService } from './services/AuthService.js';
import { requireAuth } from './middleware/requireAuth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { prisma } from './db/prismaClient.js';
import { validateEnv } from './config/envValidator.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';

dotenv.config();

// Startup Environment Validation
validateEnv();

const app = express();
const PORT = process.env.PORT || 5000;

// Configure Proxy Trust for Traefik/Dokploy/NGINX reverse proxies
const trustProxyHops = process.env.TRUST_PROXY_HOPS !== undefined ? Number(process.env.TRUST_PROXY_HOPS) : 1;
app.set('trust proxy', trustProxyHops);

// HTTP Security Headers
app.use(securityHeaders);

// CORS configuration
const corsOriginSetting = process.env.CORS_ORIGIN || true;
app.use(cors({
  credentials: true,
  origin: corsOriginSetting,
}));

app.use(cookieParser());
app.use(express.json({ limit: '50mb' }));

// Boot Admin user idempotently on application startup
AuthService.bootstrapAdmin();

// Deep Database Health Check Route (Liveness & Readiness)
app.get('/api/health', async (req, res) => {
  const startTime = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - startTime;
    res.json({
      status: 'ok',
      database: 'connected',
      message: 'Phase 16A PostgreSQL Accounting API Operational',
      latencyMs,
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

// Apply API Rate Limiting to REST API routes
app.use('/api', apiRateLimiter);

app.use('/api/auth', authRoutes);

// Protected domain routes (Requires valid Bearer JWT and active Session)
app.use('/api/users', requireAuth, userRoutes);
app.use('/api/accounts', requireAuth, accountRoutes);
app.use('/api/vouchers', requireAuth, voucherRoutes);
app.use('/api/ledger', requireAuth, ledgerRoutes);
app.use('/api/stock', requireAuth, stockRoutes);
app.use('/api/invoices', requireAuth, invoiceRoutes);
app.use('/api/returns', requireAuth, returnRoutes);
app.use('/api/opening-balances', requireAuth, openingBalanceRoutes);

// Compatibility migration route
app.use('/api/migration', migrationRoutes);

// 404 Fallback for unknown API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: `API route '${req.originalUrl}' not found.` });
});

// Production Static Frontend Asset Serving & SPA Routing Fallback
if (process.env.NODE_ENV === 'production') {
  const distDir = path.resolve('dist');
  app.use(express.static(distDir));

  // SPA fallback for non-API client routes
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(path.join(distDir, 'index.html'));
    }
  });
}

// Centralized Global Error Handling Middleware
app.use(errorHandler);

// Graceful Connection Teardown Event Handlers
const gracefulShutdown = async (signal) => {
  console.log(`Received ${signal}. Disconnecting Prisma client...`);
  try {
    await prisma.$disconnect();
    console.log('Prisma client disconnected cleanly.');
  } catch (err) {
    console.error('Error during Prisma disconnect:', err);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
  });
}

export default app;
