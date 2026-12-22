## 7. Architecture and technology

### 7.1 Target architecture

```mermaid
flowchart LR
  subgraph Clients
    CW["Customer web<br/>React + Vite + PWA"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS"]
  end

  subgraph Edge
    CDN["Static hosting / CDN<br/>customer · admin · rider"]
    API["NestJS API<br/>REST /v1 + Socket.IO<br/>always-on, one region"]
  end

  subgraph Data
    MDB[("MongoDB Atlas<br/>replica set · M10+ · continuous backups")]
    RDS[("Redis (paid)<br/>cache · BullMQ · socket adapter · rate limits")]
  end

  subgraph Workers["BullMQ workers"]
    WK["Dispatch timeout"]
    OUT["Outbox → FCM / socket"]
    REC["Nightly ledger reconciliation"]
    PRE["Presence sweep"]
  end

  subgraph External
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    MAP["OSM-compatible tiles<br/>MapTiler / Stadia"]
    OBS["Sentry · uptime monitor · pino logs"]
    SECS["GitHub Actions secrets<br/>Render env group · gitleaks"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  CW -. tiles .-> MAP
  RA -. tiles .-> MAP
  RDS --> WK
  RDS --> OUT
  RDS --> REC
  RDS --> PRE
  WK --> OUT
  OUT --> FCM
  OUT --> API
  MDB --> REC
  REC --> MDB
  API --> OBS
  SECS --> API
```

Key properties versus today: one always-on API (a second instance only when needed), Redis doing cache + queue + socket adapter + rate limits, Mongo transactions for the money writes with an outbox for notifications, a reconciliation job, a presence sweep, integration tests around the money paths, secrets supplied at deploy time and scanned in CI, and observability on the API and all three frontends. Mobile stays Capacitor; the customer web app gains a service worker.

### 7.2 Keep / replace decisions per layer

| Layer | Current | Decision | Recommended | Numbers (benefit, effort, risk) |
|---|---|---|---|---|
| **Hosting and region** | Render free, `singapore`; Atlas/Redis regions undocumented | **Replace** | Render Starter (always-on) in one region together with Atlas and Redis; evaluate a Mumbai API host only if the measured p95 misses the budget | Benefit: removes the idle-sleep failure class and keeps WebSockets alive. Client RTT Chiniot → Singapore is ~120–180 ms vs ~40–80 ms to Mumbai (estimates). Cost: ~$7/month for the API plus Redis; effort S (1 hour); risk low, one maintenance window if the database moves. |
| **Database transactions / outbox** | Mongoose 8, no `$session`/`withTransaction` anywhere | **Keep DB, add transactions + outbox** | Atlas replica set + `session.withTransaction` for order/ledger/loyalty/audit; outbox collection consumed by a BullMQ worker | Benefit: a crash can no longer leave a delivered order without rider cash. Effort M–L (3–5 days including tests); risk medium (retry handling, a transaction can fail while the rider is at the door, so the UI must offer a safe retry). |
| **Cache / queue** | Redis optional; BullMQ used only for the dispatch timeout; Upstash free-tier tuning | **Keep, expand** | Paid Redis: menu cache (60 s TTL + ETag), config invalidation pub/sub, throttler storage, dispatch, outbox/FCM retries, reconciliation, presence | Benefit: menu reads drop from one Mongo query per browse to a cache hit; rate limits stop multiplying per instance. Effort S–M (2–4 days); risk low (queue depth needs monitoring). |
| **Real-time** | Socket.IO + Redis adapter; WebSocket-only on the server; per-rider fan-out; no `leave` | **Keep, fix** | Socket.IO with polling fallback, one app-level socket per client, batched fleet snapshot (≤ 1/s), `leave:order`, throttled `join:order` | Benefit: 100 riders × 10 staff tabs go from ~1,000 message deliveries/s to ≤ 10 fleet snapshots/s. Effort M (2–3 days); risk low (polling increases connections). |
| **API contract** | Hand-written class-validator DTOs and hand-written frontend types | **Replace** | `@nestjs/swagger` → OpenAPI → `openapi-typescript` client in `packages/api-client`; Zod for socket payloads | Benefit: the four confirmed contract bugs (CQ-01/02/03/15) become compile-time errors; 42 DTO classes (19 exported + 23 file-local, 10 in `orders.controller.ts`) become one documented contract. Effort M–L (5–8 days); risk medium (client churn across three apps; migrate admin first). |
| **Observability** | Console logs + `GET /v1/health`; pino installed but unused | **Replace/Add** | Sentry (API + 3 frontends), pino with request ids and PII redaction, uptime check every minute, p50/p95 per endpoint, BullMQ/Redis/Mongo slow-query dashboards | Benefit: from 0 error tracking, 0 request ids and 0 uptime alerts to an alert within 5 minutes and a request id on every 5xx. Effort M (2–3 days); risk medium (PII in error payloads → scrub `phone`, `address`, `authorization` in `beforeSend`). |
| **Maps tiles** | Leaflet + public OSM tiles | **Keep Leaflet, replace tile source** | MapTiler or Stadia (OSM-compatible) with a key in env, attribution, documented cache policy | Benefit: no public-tile throttling; a blank map breaks tracking. Effort S (~2 hours); risk low–medium (per-1,000-tile cost, offline caching terms). |
| **Push** | FCM code exists; no `google-services.json`; native only | **Keep, complete** | FCM in both APKs via CI secret, notification channel, deep links; web push for the customer web app | Benefit: a rider gets an offer with the app killed, which is required for dispatch. Effort S–M (2–3 days including device testing); risk low (device matrix only). |
| **Auth** | Custom JWT + refresh rotation; passwordless customer | **Keep, harden** | Same + device trust and OTP for returning customers, password reset, token families, per-identifier lockout, separate settlement secret | Benefit: closes the account-takeover path and the no-recovery path. Effort M (4–6 days); risk medium (OTP friction may lower conversion; measure during the pilot). |
| **Runtime** | Node 20 (EOL April 2026) | **Upgrade** | Node 24 LTS (22 if a dependency lags) | Benefit: security patches resume. Effort S (0.5–1 day); risk low–medium (`argon2` native rebuild). |
| **Backend framework** | NestJS 10 | **Keep** | NestJS 10, plan a major upgrade with Node | No rewrite: guards, DI and modules already carry the domain. Effort S for the upgrade; risk low. |
| **Database / ORM** | MongoDB Atlas + Mongoose 8 | **Keep** | Same + transactions, M10 backups, reviewed indexes | A Postgres move is a rewrite with no measured win at 8 orders/min. Effort S–M; risk medium (transactions need a replica set, which Atlas provides). |
| **Frontend stack** | React 18 + Vite 5 + TanStack Query + Zustand | **Keep** | Same + lazy routes, local fonts, web push | No framework migration. Effort S–M; risk low. |
| **Mobile packaging** | Capacitor 8 | **Keep** | Capacitor 8 + CI-built APK/AAB | A React Native rewrite costs months. Effort S; risk low. |
| **Payments** | COD only | **Keep (business rule)** | COD now; online providers later behind an interface | Do not break COD. Effort L when added; risk medium (reconciliation, refunds, webhooks). |
| **Testing** | Jest + Vitest, 79 API unit tests, 1 contract e2e, 109 frontend tests, all mocked persistence | **Keep, extend** | + `mongodb-memory-server` integration specs, lifecycle e2e, component tests, k6 load, coverage gates | Benefit: today no API test touches real Mongo semantics and none walks the lifecycle. Effort M–L (5–8 days); risk medium (e2e flakiness; pin the Mongo version). |

### 7.3 Data model additions

| Collection / field | Purpose | Notes |
|---|---|---|
| `orders.deliveredAt` | Correct revenue day and delivery SLA metrics | Set in the delivery transaction; indexed with status |
| `orders.cashDiscrepancyPaisa` | Already written; now surfaced | No schema change |
| `orders.idempotencyKey` | Already exists | Keep the unique partial index on `(customerId, idempotencyKey)` |
| `users.deviceTrust[]` `{ deviceIdHash, createdAt, lastSeenAt, expiresAt }` | Customer device trust | 180-day expiry; never store the raw device id |
| `refresh_tokens.familyId`, `jti`, `replacedByHash`, `graceUntil` | Reuse detection and the 10 s rotation grace | TTL index unchanged |
| `audit_logs` `{ actorId, action, targetId, before, after, at, ip }` | Privileged-action trail | Append-only; redacted |
| `settlement_nonces` `{ jti, riderId, amountPaisa, expiresAt, usedAt }` | Single-use settlement QR | TTL index on `expiresAt` |
| `outbox_events` `{ type, payload, status, attempts, createdAt, processedAt }` | Reliable post-commit notifications | Idempotent consumer keyed by `_id` |
| `riders.lastSeenAt` | Presence | Updated by heartbeat; swept after 5 minutes |
| `menu_items.autoSoldOut` | Distinguish stock sold-out from a staff 86 | Cleared only by the stock path |
| `store_settings.maxDeliveryRadiusKm` | Stays, but the DTO is clamped | Business rule 15 km |

### 7.4 Index list to verify with `explain`

| Query | Collection | Index |
|---|---|---|
| Customer history | orders | `{ customerId: 1, createdAt: -1 }` |
| Admin board by status | orders | `{ status: 1, createdAt: -1 }` (exists) |
| Order idempotency | orders | unique partial `{ customerId: 1, idempotencyKey: 1 }` |
| Rider active order | orders | `{ riderId: 1, status: 1 }` |
| Rider active-order uniqueness check | orders | same |
| Menu search | menu_items | Atlas Search index (autocomplete on name, description, categoryName) |
| Order search | orders | Atlas Search index (orderNumber, customerName, customerPhone) |
| Refresh lookup | refresh_tokens | `{ tokenHash: 1 }` unique + TTL `expiresAt` |
| Promo per-user | promo_codes | `{ code: 1 }` unique |
| Phone OTP | phone_otps | `{ phone: 1 }` unique + TTL |
| Rider settlement nonce | settlement_nonces | `{ jti: 1 }` unique + TTL |

The acceptance is not the list; it is `pnpm perf:explain` showing `IXSCAN` and a `nReturned`/`docsExamined` ratio close to 1 for each query, committed under `docs/perf/`.

### 7.5 What must not change

The single-restaurant model in Chiniot, the 15 km maximum radius, COD as the only live payment method, the rider ledger and settlement, the 6-digit delivery OTP, Leaflet with OSM-style tiles, FCM push, integer paisa and server-side pricing. None of the packages above alters any of them; the only radius work is a clamp (ST-11), and online payments appear only in Phase 3 behind a provider interface while COD stays the default.
