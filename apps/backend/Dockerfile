# Build context is the repo root: docker build -f apps/backend/Dockerfile .
ARG NPM_REGISTRY=https://npm.telemex.ir

FROM docker.arvancloud.ir/library/node:22-alpine AS base
ARG NPM_REGISTRY
RUN --mount=type=cache,target=/root/.npm \
    npm install -g pnpm@11.8.0 --registry=$NPM_REGISTRY

FROM base AS deps
ARG NPM_REGISTRY
WORKDIR /app
RUN pnpm config set registry $NPM_REGISTRY
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/server/package.json ./apps/server/package.json
COPY apps/website/package.json ./apps/website/package.json
COPY packages ./packages
RUN --mount=type=cache,target=/pnpm-store \
    pnpm install --filter @kiawosch/backend... --prefer-frozen-lockfile --store-dir=/pnpm-store

FROM base AS builder
WORKDIR /app
COPY --from=deps /app ./
COPY . .
# pnpm 11 checks the install against the workspace before `run` and, finding the
# packages the filtered install above left out, tries to reinstall (which aborts
# without a TTY). Everything this build needs is installed, so skip the check.
RUN pnpm --config.verify-deps-before-run=false --filter @kiawosch/backend build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
# Next's standalone server binds to `process.env.HOSTNAME || '0.0.0.0'`, and
# Docker sets HOSTNAME to the container id — which would bind to that single
# interface only. Pin it so the server listens on every interface.
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/backend/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/backend/.next/static ./apps/backend/.next/static

USER nextjs
EXPOSE $PORT

CMD ["node", "apps/backend/server.js"]
