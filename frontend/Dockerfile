# syntax=docker/dockerfile:1.7

FROM oven/bun:1.4.4 AS deps

WORKDIR /app

COPY package.json bun.lock ./
COPY patches patches

# Keep dependency downloads cached when workspace manifests change.
RUN bun pm fetch

COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY packages/finance/package.json packages/finance/package.json
COPY packages/sql/package.json packages/sql/package.json
COPY packages/observability/package.json packages/observability/package.json
COPY packages/polp-api/package.json packages/polp-api/package.json

RUN bun i --offline --frozen-lockfile --linker=isolated

FROM deps AS build

WORKDIR /app

ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}

# The API and CDN URLs are not inlined: the deployment provides /public/config.js (see frontend/public/config.js).

COPY . .
RUN --mount=type=secret,id=DATABASE_URL DATABASE_URL="$(cat /run/secrets/DATABASE_URL)" bunx turbo -F frontend build

FROM ghcr.io/static-web-server/static-web-server:2 AS runtime

COPY --from=build /app/frontend/dist /public
COPY frontend/sws.toml /sws.toml

# Scratch-based static binary: no OS packages, so ~no CVEs.
ENV SERVER_ROOT=/public
ENV SERVER_PORT=3000
# SPA fallback: client-side routing handles unknown paths.
ENV SERVER_FALLBACK_PAGE=/public/index.html
# Only adds a Cache-Control override for /config.js; every other option comes from the SERVER_* variables.
ENV SERVER_CONFIG_FILE=/sws.toml

EXPOSE 3000
