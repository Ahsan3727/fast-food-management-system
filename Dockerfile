# Production Dockerfile for FastFood NestJS API
# Builds from source in a separate stage so the image can never ship stale dist/.

# ── Build stage ────────────────────────────────
FROM node:20-slim AS build
WORKDIR /app
RUN corepack enable
   

COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fastfood/shared-types build \
 && pnpm --filter @fastfood/utils build \
 && pnpm --filter @fastfood/api build

# ── Runtime stage ──────────────────────────────
FROM node:20-slim
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV NODE_PATH=/app/apps/api/node_modules

# dumb-init forwards SIGTERM so enableShutdownHooks() can drain connections.
RUN apt-get update \
 && apt-get install -y --no-install-recommends dumb-init \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build /app /app
RUN chown -R node:node /app

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "apps/api/dist/main.js"]
