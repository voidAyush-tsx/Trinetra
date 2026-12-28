FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.16.1 --no-audit --no-fund
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build && rm -rf .next/cache .next/diagnostics

FROM deps AS production
RUN CI=true pnpm install --offline --prod --frozen-lockfile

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
