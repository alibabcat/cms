# Build context is the repo root: docker build -f apps/website/Dockerfile .
ARG NPM_REGISTRY=https://npm.telemex.ir

FROM docker.arvancloud.ir/library/node:22-alpine AS base
ARG NPM_REGISTRY
RUN --mount=type=cache,target=/root/.npm \
    npm install -g pnpm@11.8.0 --registry=$NPM_REGISTRY
RUN pnpm config set registry $NPM_REGISTRY

FROM base AS deps
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/server/package.json ./apps/server/package.json
COPY apps/website/package.json ./apps/website/package.json
COPY packages ./packages
RUN --mount=type=cache,target=/pnpm-store \
    pnpm install --filter @kiawosch/website... --prefer-frozen-lockfile --store-dir=/pnpm-store

FROM base AS builder
WORKDIR /app
COPY --from=deps /app ./
COPY apps/website ./apps/website
# next.config.mjs hands these to the bundler through `env`, so Next inlines
# them wherever they are read. That happens at build time: setting them only
# at runtime would leave the localhost defaults baked into the client bundle.
ARG API_ORIGIN=http://api:3000
ARG SITE_URL=http://localhost:3000
ARG NEXT_PUBLIC_USER_PANEL_URL
ARG NEXT_PUBLIC_ENAMAD_URL
ARG NEXT_PUBLIC_ZIBAL_TRUST_URL
ARG NEXT_PUBLIC_GA_ID
ENV API_ORIGIN=${API_ORIGIN} \
    SITE_URL=${SITE_URL} \
    NEXT_PUBLIC_USER_PANEL_URL=${NEXT_PUBLIC_USER_PANEL_URL} \
    NEXT_PUBLIC_ENAMAD_URL=${NEXT_PUBLIC_ENAMAD_URL} \
    NEXT_PUBLIC_ZIBAL_TRUST_URL=${NEXT_PUBLIC_ZIBAL_TRUST_URL} \
    NEXT_PUBLIC_GA_ID=${NEXT_PUBLIC_GA_ID}
# pnpm 11 checks the install against the workspace before `run` and, finding the
# packages the filtered install above left out, tries to reinstall (which aborts
# without a TTY). Everything this build needs is installed, so skip the check.
RUN pnpm --config.verify-deps-before-run=false --filter @kiawosch/website build

FROM docker.arvancloud.ir/library/node:22-alpine AS runner
ENV NODE_ENV=production
ENV PORT=3000
# Not a standalone build: next.config.mjs is evaluated at boot (it owns the
# /api and /uploads rewrites to the server), so the real node_modules ship.
# pnpm's links are relative and stay inside /app, so COPY keeps them working.
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/website ./apps/website
WORKDIR /app/apps/website

EXPOSE ${PORT}

# scripts/next.mjs runs `next start` on WEB_PORT, falling back to PORT.
CMD ["node", "scripts/next.mjs", "start"]
