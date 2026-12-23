# Production Dockerfile for FastFood NestJS API
# Builds from source and deploys only production dependencies (SEC-11, SEC-17).

# ── Build stage ────────────────────────────────
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable

COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fastfood/shared-types build \
 && pnpm --filter @fastfood/utils build \
 && pnpm --filter @fastfood/api build
RUN pnpm --filter @fastfood/api deploy --prod /prod/api

# ── Runtime stage ──────────────────────────────
FROM node:22-slim
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

# dumb-init forwards SIGTERM so enableShutdownHooks() can drain connections.
RUN apt-get update \
 && apt-get install -y --no-install-recommends dumb-init \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build /prod/api /app
COPY --from=build /app/apps/api/dist /app/dist
COPY --from=build /app/apps/api/migrations /app/migrations
RUN chown -R node:node /app

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/main.js"]
