# Operations & Disaster Recovery Guide

## Environments

| Environment | API Host | Frontends | Database / Cache |
|---|---|---|---|
| Local Dev | `http://localhost:5000` | Vite `5173` / `5174` / `5175` | Local MongoDB or Atlas dev; Redis optional |
| Staging | `render.staging.yaml` | Vercel Preview / Render Static | Atlas Staging Cluster + Upstash Staging |
| Production | `render.yaml` | Vercel (`customer`, `admin`, `rider`) | Atlas M10+ Replica Set + Upstash Redis + Cloudinary + FCM |

Never commit `.env` files. All environments validate required variables via Joi (`apps/api/src/app.module.ts`) at startup and resolve config via `.env.example` (`pnpm env:check`).

## Database Migrations Ledger

Schema and index changes live under `apps/api/migrations/` with an explicit `migrations` ledger collection in MongoDB:

1. `20261220-idempotency-index.mjs` — Ensures compound partial-unique `{ customerId: 1, idempotencyKey: 1 }` and drops legacy global `idempotencyKey_1`.
2. `20261221-rider-fixed-salary.mjs` — Backfills `fixedSalaryPaisa: 0` on existing rider records.
3. `20261223-clamp-store-settings.mjs` — Locks persisted `storesettings` coordinates to Chiniot (`31.72, 72.9789`) and clamps radius `<= 15 km`.

Commands:
```bash
pnpm --filter @fastfood/api migrations:status
pnpm --filter @fastfood/api migrations:run
```

## Secrets Management & Zero-Downtime Rotation

- Rotate **every secret immediately** if exposed (`JWT_SECRET`, `JWT_REFRESH_SECRET`, `OTP_PEPPER_SECRET`, `SETTLEMENT_QR_SECRET`, Redis, MongoDB, Cloudinary, FCM).
- **Zero-downtime QR secret rotation:** Set `SETTLEMENT_QR_SECRET` to the new secret and move the previous secret into `SETTLEMENT_QR_SECRET_PREVIOUS` for at least 30 minutes (`SETTLEMENT_QR_TTL_MS`) before clearing `SETTLEMENT_QR_SECRET_PREVIOUS`.

## Redis Rebuildability

Redis holds ephemeral rate-limit caches, rider GPS coordinates, Socket.IO pub/sub adapter state, and delayed dispatch offer jobs. MongoDB is the single source of truth. If Redis restarts or is flushed:

1. `DispatchSweeperService` (`apps/api/src/jobs/dispatch-sweeper.service.ts`) polls every 15s for:
   - `Order.find({ status: 'READY', $or: [{ riderId: null }, { riderId: { $exists: false } }], 'dispatch.offerExpiresAt': { $lte: now } })` and re-alerts online riders.
   - Stale online riders (`lastSeenAt <= now - 5m`) with no active delivery (`RIDER_ASSIGNED` / `PICKED_UP`) and marks them offline.
2. `OrderOutboxService` (`apps/api/src/modules/orders/outbox.service.ts`) drains `order_events` with `{ status: 'pending', nextRetryAt: { $lte: now } }` every 3s with exponential backoff up to dead-letter after 10 attempts.
3. Manual inspection queries in `mongosh`:
   ```js
   db.orders.find({ status: 'READY', riderId: null, 'dispatch.offerExpiresAt': { $lte: new Date() } }).count();
   db.orderevents.find({ status: 'pending' }).count();
   db.orderevents.find({ status: 'dead' }).limit(20);
   ```


## Map Tile Quota & Offline Cache Policy (`WP-24`)

- **Tile Provider Compliance:** `VITE_MAP_TILE_URL` configures MapTiler / Stadia / commercial OSM tiles in staging and production (never bulk-scraping `tile.openstreetmap.org` at fleet scale). At `500 orders/hour` (~`~30` tile loads per tracked customer + rider view), monthly volume is ~`10M` tile requests (~`USD 5–25/mo` depending on commercial tier vs `USD 20` VPS self-hosted tile server).
- **Rider Offline Corridor Cache (`apps/rider/src/lib/tile-cache.ts`):** When an active delivery is loaded online, zooms `13–15` covering pickup (`31.72, 72.9789`) to customer drop-off are warmed into `ff-rider-map-tiles-v1` CacheStorage, strictly capped at **40 tiles per order** and **250 tiles global LRU capacity**.
- **Degraded Behavior:** When offline or rate-limited (`>= 3` tile errors), `ResilientTileLayer` displays a clear offline indicator and keeps the external Google Maps turn-by-turn intent active.
