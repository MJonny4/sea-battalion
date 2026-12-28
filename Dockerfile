# Stage 1: Build shared, frontend, and backend TypeScript bundles with Bun
FROM oven/bun:1.4.4 AS builder
WORKDIR /app

COPY package.json bun.lock tsconfig.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/backend/package.json apps/backend/
COPY apps/game/package.json apps/game/

RUN bun install --frozen-lockfile --ignore-scripts

COPY packages/ packages/
COPY apps/ apps/

RUN bun run build:shared && bun run --cwd apps/backend check && bun run --cwd apps/game check && bun run --cwd apps/game build && bun run --cwd apps/backend build

# Stage 2: Minimal Node 24 runtime (built-in node:sqlite, non-root user)
FROM node:24-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=2569
ENV SEEBATAILLON_DB_PATH=/data/seebataillon.sqlite

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json packages/shared/
COPY --from=builder /app/packages/shared/node_modules packages/shared/node_modules
COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/apps/backend/package.json apps/backend/
COPY --from=builder /app/apps/backend/node_modules apps/backend/node_modules
COPY --from=builder /app/apps/backend/dist apps/backend/dist
COPY --from=builder /app/apps/game/dist apps/game/dist
COPY scripts/backup-sqlite.sh scripts/backup-sqlite.sh

RUN mkdir -p /data && chown node:node /data
USER node

EXPOSE 2569

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:2569/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/backend/dist/index.js"]
