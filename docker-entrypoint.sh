#!/bin/sh
set -e

# Optional fallback migration entrypoint
# Note: Primary production deployment path executes 'npx prisma migrate deploy' in CI/CD before container startup.
if [ "$RUN_MIGRATIONS_ON_STARTUP" = "true" ]; then
  echo "[Entrypoint] Running database migrations..."
  if ! npx prisma migrate deploy; then
    echo "❌ [Entrypoint Error] Database migration failed! Halting application container startup."
    exit 1
  fi
  echo "✅ [Entrypoint] Database migrations applied successfully."
fi

exec "$@"
