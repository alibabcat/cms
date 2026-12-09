# Build context is the repo root: docker build -f apps/server/Dockerfile .
ARG NPM_REGISTRY=https://npm.telemex.ir

FROM docker.arvancloud.ir/library/node:22-alpine
ARG NPM_REGISTRY
ENV NODE_ENV=production
ENV PORT=3000

# Prisma's query engine links against OpenSSL, which the alpine image lacks.
RUN apk add --no-cache openssl

RUN --mount=type=cache,target=/root/.npm \
    npm install -g pnpm@11.8.0 --registry=$NPM_REGISTRY
RUN pnpm config set registry $NPM_REGISTRY

WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/server/package.json ./apps/server/package.json
COPY apps/website/package.json ./apps/website/package.json
COPY packages ./packages
# The package's postinstall runs `prisma generate`, which needs the schema.
COPY apps/server/prisma ./apps/server/prisma
# Not --prod: the Prisma CLI (a devDependency) runs at container start to push
# the schema (docker-entrypoint.sh).
RUN --mount=type=cache,target=/pnpm-store \
    pnpm install --filter @kiawosch/server --prefer-frozen-lockfile --store-dir=/pnpm-store

COPY apps/server/src ./apps/server/src
COPY apps/server/uploads ./apps/server/uploads

# The catalogues are static files the website owns; the server reads them to
# price orders, label purchases and score the questionnaire
# (lib/catalogue.js, lib/questionnaire.js), at the same relative path as in dev.
COPY apps/website/src/data ./apps/website/src/data

COPY apps/server/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

WORKDIR /app/apps/server
EXPOSE ${PORT}
ENTRYPOINT ["docker-entrypoint.sh"]
# Configuration arrives as real env vars; config.js reads API_PORT, then PORT.
CMD ["node", "src/index.js"]
