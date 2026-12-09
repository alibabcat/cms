#!/bin/sh
set -e

# The project provisions its database with `prisma db push` and keeps no
# migration files, so do the same here. It is idempotent, which makes it safe
# on every restart. Compose already gates start-up on the Postgres healthcheck;
# the retry loop only covers the gap between "accepting connections" and
# "ready to serve".
attempt=1
until pnpm exec prisma db push --skip-generate; do
  if [ "$attempt" -ge 10 ]; then
    echo "database still unreachable after $attempt attempts, giving up" >&2
    exit 1
  fi
  echo "database not ready yet (attempt $attempt), retrying in 3s..."
  attempt=$((attempt + 1))
  sleep 3
done

exec "$@"
