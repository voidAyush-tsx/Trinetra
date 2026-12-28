FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS tools
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.16.1 --no-audit --no-fund
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# An optional named context provides an offline pnpm v11 package cache.
# Writes to the bind mount are discarded. No package store in runtime layers.
FROM scratch AS packages
FROM tools AS deps
RUN --mount=from=packages,target=/store,rw \
    if test -f /store/v11/index.db; then offline=--offline; fi; \
    XDG_CACHE_HOME=/store/cache pnpm install --store-dir=/store --frozen-lockfile ${offline:-}


FROM deps AS build
COPY . .
RUN node node_modules/next/dist/bin/next build && rm -rf .next/cache .next/diagnostics

FROM tools AS production
RUN --mount=from=packages,target=/store,rw \
    if test -f /store/v11/index.db; then offline=--offline; fi; \
    XDG_CACHE_HOME=/store/cache pnpm install --store-dir=/store --prod --frozen-lockfile ${offline:-}

FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 APP_ENV=staging PORT=8080
COPY --from=production /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY package.json tsconfig.json ./
COPY db/migrations ./db/migrations
COPY src/server ./src/server
COPY src/workflow ./src/workflow
COPY src/domain ./src/domain
COPY src/agents ./src/agents
COPY src/worker ./src/worker
COPY scripts/staging.ts scripts/web.mjs scripts/entrypoint.sh ./scripts/
USER node
EXPOSE 8080
ENTRYPOINT ["/bin/sh","scripts/entrypoint.sh"]
CMD ["web"]
