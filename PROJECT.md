# FastFood Platform — Project Handbook

Single-source reference for the fast-food ordering and delivery system in this repository.

> Scope verified from the current source, config, and git refs. No secret values are included here.
> `apps/api/.env` is gitignored and holds live credentials; never commit it.

## Contents

- [Project snapshot](#project-snapshot)
- [Product model](#product-model)
- [Monorepo layout](#monorepo-layout)
- [Tech stack](#tech-stack)
- [Local development](#local-development)
- [Environment](#environment)
- [Build and quality commands](#build-and-quality-commands)
- [Deployment](#deployment)
- [API overview](#api-overview)
- [Core domain rules](#core-domain-rules)
- [Realtime and background jobs](#realtime-and-background-jobs)
- [Data and scripts](#data-and-scripts)
- [Operations runbook](#operations-runbook)
- [Repository state and gotchas](#repository-state-and-gotchas)
- [Recent change history](#recent-change-history)

## Project snapshot

- Single restaurant, **Chiniot, Punjab** service area.
- Currency: **PKR**; all money is stored and transmitted as **integer paisa** (`100 paisa = Rs. 1`).
- Time zone for analytics/reporting: **Asia/Karachi**.
- Payment model: **cash on delivery only** (`cod`); no online payments.
- Expected scale: roughly **100–500 orders/day** and **5–20 riders**.
- Backend: NestJS REST API at `/v1` with Socket.IO realtime updates.
- Frontends: three React/Vite apps — customer, admin/staff, rider — plus Capacitor support for customer and rider.
- Current deployed API base used by the frontends: `https://fast-food-management-system.onrender.com`.

## Product model

### Customer

- Browses categories and menu items, searches items, builds a cart, and places COD orders.
- Picks the delivery point on a Leaflet map or uses device GPS.
- Completes checkout with name + phone through guest sign-in; no SMS verification code.
- Tracks order status live and sees the 6-digit delivery OTP on the tracking screen.

### Admin / staff

- Manages the live order queue, menu categories/items, users, and analytics.
- Assigns riders manually or lets the dispatch system offer orders to online riders.
- Views rider fixed salary, unsettled COD cash, settlement history, and rider presence.
- Settles rider cash manually or by scanning the rider's short-lived settlement QR.

### Rider

- Signs in with phone/password, goes online/offline, and receives delivery requests.
- Navigates to pickup/dropoff using maps and sees only approximate coordinates for the customer.
- Enters the customer's delivery OTP to complete delivery.
- Sees fixed salary, completed verified runs, unsettled cash ledger, and a settlement QR.

## Monorepo layout

| Path | Purpose |
|---|---|
| `apps/api` | NestJS + MongoDB API, JWT auth, Socket.IO, BullMQ/Redis jobs, FCM push, Cloudinary uploads |
| `apps/customer` | Customer web app; Capacitor-ready Android wrapper |
| `apps/admin` | Admin/staff dashboard |
| `apps/rider` | Rider web app; Capacitor-ready, background geolocation support |
| `packages/shared-types` | Shared enums, constants, socket event names, and Zod schemas |
| `packages/utils` | Shared money/date helpers and the authoritative fixed service area |
| `packages/ui` | Shared UI components/icons/theme/tokens (present on `origin/main`, not in the older local checkout) |
| `render.yaml` | Render blueprint: API web service + customer/admin/rider static sites |
| `Dockerfile` | Production Docker build for the API |
| `start.ps1` | Windows helper that starts API + the three web apps |
| `setup.bat`, `scripts/setup-env.mjs` | Windows environment bootstrap (present on `origin/main`) |
| `scripts/check-tokens.mjs` | Verifies CSS `var(--token)` references are defined in each app's `tokens.css` |

## Tech stack

- **Workspace:** pnpm 9, Turbo 2, TypeScript 5, ESLint 9, Prettier, Vitest/Jest.
- **API:** NestJS 10, Mongoose/MongoDB, JWT, Passport guard, class-validator, Joi, Zod, Helmet, compression, Socket.IO, BullMQ, ioredis, Firebase Admin (FCM), Cloudinary.
- **Web apps:** React 18, Vite 5, React Router 6, TanStack Query 5, Zustand 5, Axios, react-hook-form, react-hot-toast, Leaflet/react-leaflet, Recharts (admin).
- **Rider QR:** `react-qr-code` in the rider app; `jsqr` plus camera/paste fallback in the admin scan dialog.
- **Mobile packaging:** Capacitor in customer and rider apps (Android project support; push, geolocation, haptics, status-bar, splash-screen, network plugins).
- **Shared UI:** `@fastfood/ui` centralizes `Icon`, `StatusBadge`, `ConnectionBanner`, `EmptyState`, `Skeleton`, and theme tokens on `origin/main`.
- **Money invariant:** integer paisa everywhere; never store decimal rupees.

## Local development

### Prerequisites

- Node.js >= 20
- pnpm >= 9 (`packageManager` pins `pnpm@9.12.3`)
- MongoDB connection string
- Redis optional locally; required for full BullMQ behavior and the Socket.IO Redis adapter in real deployments

### Quick start

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
# edit apps/api/.env
pnpm dev
```

From `origin/main`, Windows users can run:

```powershell
./setup.bat
```

`setup.bat` runs `scripts/setup-env.mjs`, installs dependencies, and builds `shared-types` + `utils`.
The env script accepts `--force` to overwrite existing `.env` files and `--root <path>` to target another checkout.

### Individual apps

```bash
pnpm --filter @fastfood/api dev
pnpm --filter @fastfood/customer dev
pnpm --filter @fastfood/admin dev
pnpm --filter @fastfood/rider dev
```

Windows helper:

```powershell
./start.ps1
```

Default local URLs:

- Customer: `http://localhost:5173`
- Rider: `http://localhost:5174`
- Admin: `http://localhost:5175`
- API: `http://localhost:5000/v1`
- Health: `http://localhost:5000/v1/health`

## Environment

### API (`apps/api/.env`)

Required by Joi validation:

- `MONGO_URI`
- `JWT_SECRET` (minimum 48 characters)
- `JWT_REFRESH_SECRET` (minimum 48 characters)

Common runtime values:

```env
PORT=5000
NODE_ENV=development
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
CORS_ORIGINS=http://localhost:5173,http://localhost:5174,http://localhost:5175,https://localhost
TRUST_PROXY_HOPS=0

REDIS_URL=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
FCM_SERVICE_ACCOUNT_JSON=

RESTAURANT_NAME=FastFood
RESTAURANT_PHONE=+92 300 1234567
DELIVERY_FEE_PAISA=10000
FREE_DELIVERY_OVER_PAISA=100000
```

`envInt`/`envFloat` in `apps/api/src/common/env.ts` prevent malformed numeric env values from becoming `NaN`/`null`.

### Service area env keys are legacy

The service area is fixed in code in `packages/utils/src/restaurant.ts`:

- `RESTAURANT_ADDRESS = Chiniot, Punjab`
- `RESTAURANT_LAT = 31.72`
- `RESTAURANT_LNG = 72.9789`
- `MAX_DELIVERY_RADIUS_KM = 15`

These code constants are imported by both the API and frontends. `RESTAURANT_LAT`, `RESTAURANT_LNG`, and `MAX_DELIVERY_RADIUS_KM` env values are intentionally ignored, so stale Render/local values cannot reject valid Chiniot addresses.

### Frontend env

Production files:

- `apps/customer/.env.production`
- `apps/admin/.env.production`
- `apps/rider/.env.production`

They point to:

- `VITE_API_URL=https://fast-food-management-system.onrender.com`
- `VITE_SOCKET_URL=https://fast-food-management-system.onrender.com`

`setup-env.mjs` on `origin/main` also writes local `.env` files with the same Render API URLs. It still emits legacy `VITE_RESTAURANT_LAT/VITE_RESTAURANT_LNG` values and SMS/Twilio prompts; those are not used by the current app/API code.

## Build and quality commands

From the repo root:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Useful package commands:

```bash
pnpm --filter @fastfood/api test
pnpm --filter @fastfood/api test:e2e
pnpm --filter @fastfood/api seed
pnpm --filter @fastfood/api clear-orders
pnpm --filter @fastfood/api migrate:idempotency
pnpm --filter @fastfood/api migrate:rider-salary
node scripts/check-tokens.mjs
node scripts/check-tokens.mjs --app admin
```

## Deployment

### Render (`render.yaml`)

- **API web service:** `fast-food-management-system`, Node, Singapore, `plan: free`, `autoDeploy: false`.
- **Build:** builds `shared-types`, `utils`, then `api` from the workspace root.
- **Start:** `node apps/api/dist/main.js`.
- **Health check:** `/v1/health`.
- **Static sites:** `fastfood-customer`, `fastfood-admin`, `fastfood-rider`, each with SPA rewrite `/* -> /index.html`.
- **CORS allowlist:** Render frontend URLs, local dev URLs, and Capacitor `https://localhost`; wildcards are ignored in production.
- **API port on Render:** `10000`; the app also binds a compatibility secondary port.

Secrets configured in the Render dashboard:

- `MONGO_URI`
- `JWT_SECRET`
- `JWT_REFRESH_SECRET`
- `REDIS_URL`
- `FCM_SERVICE_ACCOUNT_JSON`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

`render.yaml` still contains obsolete `RIDER_PAYOUT_PAISA`; per-delivery rider payout was removed and this key is unused.

### Docker

`Dockerfile` builds from source in a separate stage, so the runtime image cannot ship stale `dist/`:

- builds shared packages and API
- runs as a non-root user
- exposes `8080`
- healthcheck hits `/v1/health`
- uses `dumb-init` so SIGTERM drains connections cleanly

## API overview

Base URL: `/v1`

### Health

- `GET /health` — returns status, DB state, Redis state, and timestamp; returns `503` when the DB is not connected.

### Auth

- `POST /auth/login` — admin/rider/staff password login; rate limited.
- `POST /auth/guest` — customer guest sign-in with `phone` and optional `name`; no SMS code; rate limited.
- `POST /auth/refresh` — atomic refresh-token rotation.
- `POST /auth/logout` — authenticated; deletes refresh tokens for the user.

Removed customer SMS verification endpoints (now `404`):

- `POST /auth/otp/request`
- `POST /auth/otp/verify`

The rider doorstep delivery OTP is separate and remains active.

### Users — JWT required

- `GET /users/me`
- `PATCH /users/me`
- `POST /users/me/address`
- `POST /users/me/fcm-token`
- `DELETE /users/me/fcm-token`
- `POST /users/staff` (ADMIN)
- `GET /users?role=&page=&limit=` (ADMIN/STAFF)
- `PATCH /users/:id` (ADMIN; suspend/reactivate)

### Menu

- `GET /menu/categories?includeInactive=true`
- `POST /menu/categories` (ADMIN/STAFF)
- `PATCH /menu/categories/reorder` (ADMIN/STAFF)
- `PATCH /menu/categories/:id` (ADMIN/STAFF)
- `DELETE /menu/categories/:id` (ADMIN)
- `GET /menu?categoryId=&includeUnavailable=`
- `GET /menu/search?q=`
- `GET /menu/:id`
- `POST /menu` / `POST /menu/items` (ADMIN/STAFF)
- `PATCH /menu/items/:id/toggle` (ADMIN/STAFF)
- `PATCH /menu/:id` (ADMIN/STAFF)
- `DELETE /menu/:id` (ADMIN)

### Orders — JWT required

- `POST /orders` — customer places order; supports `Idempotency-Key`; server validates service area and calculates prices.
- `GET /orders/my?page=&limit=`
- `GET /orders/:id/otp` — customer-only delivery OTP for tracking screen.
- `POST /orders/:id/cancel`
- `GET /orders/available` (RIDER)
- `POST /orders/:id/accept` (RIDER; atomic assignment)
- `GET /orders/rider/active` (RIDER)
- `POST /orders/:id/deliver` (RIDER; body includes `otp` and `cashCollectedPaisa`)
- `POST /orders/:id/assign-rider` (ADMIN/STAFF)
- `GET /orders?status=&page=&limit=` (ADMIN/STAFF)
- `PATCH /orders/:id/status` (ADMIN/STAFF/RIDER; state-machine guarded)
- `GET /orders/analytics?days=` (ADMIN/STAFF)
- `GET /orders/:id`

### Riders — JWT required

- `GET /riders/dashboard` (RIDER)
- `POST /riders/status` (RIDER)
- `GET /riders/settlement-qr` (RIDER; signed token with 30-minute TTL)
- `POST /riders/settlement-qr/preview` (ADMIN)
- `POST /riders/settlement-qr/settle` (ADMIN)
- `GET /riders/:userId/settlements` (ADMIN)
- `POST /riders/:userId/settle` (ADMIN)
- `PATCH /riders/:userId/salary` (ADMIN)

### App config and uploads

- `GET /app-config` — public runtime config for the frontends.
- `POST /uploads/image` (ADMIN/STAFF; multipart `file`; Cloudinary).

## Core domain rules

### Roles

`customer`, `rider`, `staff`, `admin` — shared enum in `packages/shared-types`.

### Payment states

`pending -> collected -> settled`. Only `cod` exists as a payment method.

### Order lifecycle

Defined in `apps/api/src/modules/orders/order.state-machine.ts`:

- `PLACED -> ACCEPTED | REJECTED | CANCELLED`
- `ACCEPTED -> PREPARING | CANCELLED`
- `PREPARING -> READY | CANCELLED`
- `READY -> CANCELLED` only through the generic transition; rider assignment uses the dedicated atomic endpoints
- `RIDER_ASSIGNED -> PICKED_UP | CANCELLED` (cancel is admin-only)
- `PICKED_UP -> DELIVERY_FAILED`

`DELIVERED` is **not** reachable through `PATCH /orders/:id/status`. It is only set by `POST /orders/:id/deliver` after OTP verification.

### Pricing and delivery area

- Server recalculates item prices; client-supplied prices are ignored.
- Delivery fee: `DELIVERY_FEE_PAISA` (default `10000` = Rs. 100).
- Free delivery threshold: `FREE_DELIVERY_OVER_PAISA` (default `100000` = Rs. 1000).
- Haversine distance from `31.72, 72.9789` must be <= 15 km; otherwise order creation fails.
- The frontends use the same shared constants for their client-side pre-check.

### Customer identity

- Customer checkout uses `POST /auth/guest` with name + phone.
- No SMS ownership verification exists for customers.
- Security tradeoff: anyone who knows a phone number can access orders tied to that number.
- Guest sign-in will not reuse a phone belonging to a rider/staff/admin account.

### Delivery OTP

- A 6-digit delivery OTP is generated when an order is created.
- Customer sees it on the tracking screen (`GET /orders/:id/otp`, owner-only).
- Rider enters OTP plus cash collected to complete delivery.
- Invalid OTP attempts are capped at 5; correct OTP atomically transitions the order to `DELIVERED`.

### Rider cash and settlement model

- Rider dashboard tracks `unsettledCashPaisa`, `totalDeliveries`, and `fixedSalaryPaisa`.
- On successful OTP delivery, the server records `payment.amountCollectedPaisa` from the rider input but credits the **authoritative order total** to the rider's unsettled cash ledger, not an arbitrary rider-supplied amount.
- Admin can settle manually (`POST /riders/:userId/settle`) or by QR.
- QR flow:
  1. Rider displays a signed token from `GET /riders/settlement-qr`.
  2. Admin previews it with `POST /riders/settlement-qr/preview`.
  3. Admin confirms with `POST /riders/settlement-qr/settle`; the exact outstanding balance is settled in one atomic operation.
  4. Physical cash handover still requires that one admin confirmation tap.
- QR token is HMAC-SHA256 signed with `JWT_SECRET`, expires in 30 minutes, and tampered/expired tokens are rejected. Re-scanning after the balance is clear returns `alreadySettled: true`.
- Settlement history is admin-only (`GET /riders/:userId/settlements`) and appears in the admin cash dialog.
- `fixedSalaryPaisa` is admin-managed only. It is a fixed amount, not payroll, not auto-calculated from deliveries, and not a payout-processing system.

## Realtime and background jobs

- Socket.IO gateway authenticates connections using a JWT handshake token.
- Rooms: `restaurant:main` (admin/staff), `riders:available`, `user:<id>`, `order:<id>`.
- `join:order` verifies order ownership or rider assignment before joining.
- Rider location emits are rate-limited and accepted only from the assigned rider for an active order.
- Rider location is stored in Redis (ephemeral), not MongoDB.
- BullMQ queue `rider-dispatch` handles dispatch-offer timeout; if no rider accepts in time, the admin is alerted.

## Data and scripts

- `apps/api/seed.mjs` — seeds sample data.
- `apps/api/clear-orders.mjs` — clears orders.
- `apps/api/scripts/migrate-idempotency-index.mjs` — ensures the idempotency index behavior.
- `apps/api/scripts/migrate-rider-fixed-salary.mjs` — backfills `fixedSalaryPaisa: 0` for riders missing the field.
- `scripts/check-tokens.mjs` — checks CSS custom-property references.
- `scripts/setup-env.mjs` — interactive env generator (on `origin/main`).
- `setup.bat` — Windows bootstrap: env setup + install + shared package builds (on `origin/main`).

## Operations runbook

1. Merge/push changes to `main`.
2. Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.
3. Run required DB migrations if the change touches rider salary or idempotency.
4. Deploy the API on Render manually (`autoDeploy: false`).
5. Verify `GET /v1/health` and `GET /v1/app-config`.
   - `app-config` must report Chiniot coordinates `31.72`, `72.9789` and radius `15`.
6. Redeploy customer/admin/rider static sites if frontend code changed.
7. Smoke test:
   - guest checkout and order placement
   - live status updates
   - rider delivery OTP
   - admin manual settlement
   - rider settlement QR preview + confirm

## Repository state and gotchas

- At document generation: local `main` was `78dd6e0`; `origin/main` was `11d5076`; local branch was behind by 5 commits.
- Those 5 upstream commits are frontend-focused: shared `@fastfood/ui` package, UI refactors, `setup-env.mjs`, `setup.bat`, token checks, and a committed `fast-food-management-system.zip`. API source did not change between them.
- `fast-food-management-system.zip` on `origin/main` is a generated archive, not source; avoid treating it as code.
- Local checkout had an uncommitted change to `apps/api/scripts/migrate-rider-fixed-salary.mjs` that is effectively BOM/trailing-newline only; the content matches `HEAD`.
- `apps/api/dist` and `packages/*/dist` are tracked. Rebuild before committing source changes that affect them.
- `packages/utils/src/restaurant.ts` is the single source of truth for service area. Update it, tests, docs, and env comments together if the city/radius changes.
- `scripts/setup-env.mjs` still asks for SMS/Twilio and writes stale `VITE_RESTAURANT_LAT/VITE_RESTAURANT_LNG`; current code ignores those values.
- `RIDER_PAYOUT_PAISA` remains in `render.yaml` but is obsolete.
- API startup enables CORS allowlist, Helmet, compression, Mongo operator sanitization, strict validation (`whitelist` + `forbidNonWhitelisted`), global exception handling, rate limiting, and shutdown hooks.
- In production the API also binds a secondary compatibility port (`5000` when primary is `8080`, or vice versa).
- Customer SMS login OTP was removed; rider delivery OTP was not.

## Recent change history

- `f32a123` — backend/deploy hardening: auth, query validation, rate limiting, Render/Docker builds.
- `8ee1ffa`, `ef40504`, `0b19cc9` — design/token/build adjustments.
- `a3bda59` — admin-managed fixed rider salary; removed per-delivery payout estimate.
- `46c56a0` — admin-visible rider settlement history.
- `2fab605` — rider settlement QR and admin scanning flow.
- `4f18d9b` — delivery area changed to Chiniot, Punjab.
- `d764124` — Chiniot service-area constants made authoritative in code; stale env values ignored.
- `78dd6e0` — customer SMS OTP replaced with guest sign-in; rider delivery OTP retained.
- Upstream-only (`origin/main`): `af8de72` setup scripts/zip, `8dcfdc3` merge, `fdccbbc` shared UI package and UI refactor, `d9f3c39`/`11d5076` UI and tsconfig fixes.
