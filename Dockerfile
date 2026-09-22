# --- Stage 1: Build Stage ---
FROM node:20-slim AS builder

WORKDIR /app

# Install openssl & ca-certificates required for Prisma Client generation
RUN apt-get update -y && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# Copy package descriptors & install exact dependencies from lockfile
COPY package*.json ./
RUN npm ci

# Copy Prisma schema & generate Prisma Client for Debian OpenSSL 3.0.x
COPY prisma ./prisma/
RUN ./node_modules/.bin/prisma generate

# Copy source code and build production Vite bundle
COPY . .
RUN npm run build

# --- Stage 2: Runner Stage ---
FROM node:20-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

# Install curl, openssl, and ca-certificates for production runtime
RUN apt-get update -y && apt-get install -y curl openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# Copy package descriptors & install production-only dependencies
COPY package*.json ./
RUN npm ci --only=production

# Copy generated Prisma Client & engine from builder stage
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/server ./server
COPY --from=builder /app/docker-entrypoint.sh ./docker-entrypoint.sh

# Change ownership to non-root node user
RUN chmod +x ./docker-entrypoint.sh && chown -R node:node /app

USER node

EXPOSE 5000

# Container Healthcheck (Liveness & Readiness)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:5000/api/health || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "server/index.js"]
