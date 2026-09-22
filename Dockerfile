# --- Stage 1: Build Stage ---
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package descriptors & install dependencies
COPY package*.json ./
RUN npm ci

# Copy Prisma schema & generate Prisma Client
COPY prisma ./prisma/
RUN npx prisma generate

# Copy source code and build production Vite bundle
COPY . .
RUN npm run build

# --- Stage 2: Runner Stage ---
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

# Install curl for container health check
RUN apk add --no-cache curl

# Copy dependencies & build output from builder stage
COPY package*.json ./
RUN npm ci --only=production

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
