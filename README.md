# FastFood Management System

Single-restaurant fast-food ordering, kitchen dispatch, and cash-on-delivery (COD) logistics monorepo for **Chiniot, Punjab** (`31.72, 72.9789`, `15 km` max delivery radius, **PKR** integer **paisa**, **Asia/Karachi** reporting timezone).

## Architecture

| Workspace | Role | Stack |
|---|---|---|
| `apps/api` | REST (`/v1`) & Socket.IO backend | NestJS 10, Mongoose/MongoDB, Redis/BullMQ, FCM, Cloudinary |
| `apps/customer` | Customer web + Capacitor Android app | React 18, Vite, TanStack Query, Zustand, Leaflet + OSM |
| `apps/admin` | Kitchen & operations portal | React 18, Vite, Recharts, jsQR settlement scanner |
| `apps/rider` | Rider dispatch & delivery Android app | React 18, Vite, Background Geolocation, QR ledger |
| `packages/shared-types` | Shared enums, socket events, status metadata, Zod contracts | TypeScript, Zod |
| `packages/utils` | Integer paisa formatting, phone normalization, Haversine checks | TypeScript |
| `packages/ui` | Shared UI primitives and CSS design tokens | React 18, CSS Variables |
| `packages/api-client` | Shared Axios client, single-flight token refresh, generated OpenAPI types | TypeScript, Axios |

## Core Invariants

1. **Money in integer paisa:** `100 paisa = Rs. 1` across DB schemas, DTOs, and UI math (`packages/utils`).
2. **COD only:** Delivery completion verifies a 6-digit doorstep OTP (5-attempt lockout), adds rider unsettled cash atomically inside a MongoDB transaction, and supports single-use HMAC-signed rider settlement QR codes (`SETTLEMENT_QR_SECRET`).
3. **Server-enforced service area:** Restaurant coordinates (`31.72, 72.9789`) and `<= 15 km` Haversine check live in `packages/utils`.

## Quick Start

- **Prerequisites:** Node.js `>= 20` (pinned `.nvmrc`: `22`), `pnpm@9.12.3`, MongoDB URI (replica set recommended for transactions; Redis optional in local dev).

```bash
pnpm install

# Copy env templates and generate local config
cp apps/api/.env.example apps/api/.env
cp apps/customer/.env.example apps/customer/.env
cp apps/admin/.env.example apps/admin/.env
cp apps/rider/.env.example apps/rider/.env
# Or run interactive bootstrap:
node scripts/setup-env.mjs

# Build shared packages & start dev stack
pnpm --filter @fastfood/shared-types build
pnpm --filter @fastfood/utils build
pnpm --filter @fastfood/api-client build
pnpm dev
```

## Verification Commands

- `pnpm env:check` — Validates `.env.example` schemas across all 4 apps.
- `pnpm generate:contract` — Generates `contracts/openapi.json` without requiring a live Mongo connection (`OPENAPI_GENERATE=1`).
- `pnpm check:size` — Enforces the 400-line file-size budget across source files.
- `node scripts/check-tokens.mjs` — Ensures zero undefined CSS variable tokens across frontends.
- `node scripts/check-bundle-budgets.mjs --strict` — Enforces initial gzipped JS budgets (`<= 180 KB` customer/rider, `<= 200 KB` admin).
- `pnpm --filter @fastfood/api migrations:status` — Checks applied MongoDB migrations ledger.
- `pnpm typecheck && pnpm lint && pnpm test` — Runs full TypeScript, ESLint, and unit suites across workspaces.

## Further Documentation

- [Project Handbook](./PROJECT.md)
- [Testing & Screen-Stage Matrix](./docs/TESTING.md)
- [Operations & Backups](./docs/OPERATIONS.md)
- [Performance & Load Testing](./docs/PERFORMANCE.md)
- [Incident Runbook](./docs/RUNBOOK.md)
- [Android Device Checklist](./docs/DEVICE_TESTS.md)
