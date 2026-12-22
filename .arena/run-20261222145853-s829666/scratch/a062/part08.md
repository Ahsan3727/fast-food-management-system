
---

## 7. Architecture and technology

### 7.1 Target architecture

```mermaid
flowchart LR
  subgraph Clients
    CW["Customer web<br/>React + Vite + service worker"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS"]
  end

  subgraph Edge
    CDN["Static hosting / CDN<br/>customer · admin · rider<br/>CSP · HSTS"]
    API["NestJS API<br/>REST /v1 + Socket.IO<br/>always-on · one region"]
  end

  subgraph Data["Data (same region as API)"]
    MDB[("MongoDB Atlas<br/>replica set · backups")]
    RDS[("Redis<br/>cache · BullMQ · socket adapter · rate limits")]
  end

  subgraph Workers
    WK["Dispatch worker<br/>BullMQ"]
    OUT["Outbox worker<br/>ledger · loyalty · push"]
    REC["Nightly reconciliation<br/>ledger · loyalty"]
  end

  subgraph External
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    OBS["Sentry · pino logs · uptime · metrics"]
    SECS["Secret store<br/>CI secrets · gitleaks"]
    BAK[("Backup storage<br/>mongodump / Atlas")]
    TILES["Map tiles<br/>MapTiler / Stadia / self-hosted"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  CW --> TILES
  RA --> TILES
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  RDS --> WK
  RDS --> OUT
  WK --> FCM
  OUT --> MDB
  OUT --> FCM
  MDB --> REC
  REC --> MDB
  MDB --> BAK
  API --> OBS
  CW --> OBS
  AW --> OBS
  RA --> OBS
  SECS --> API
```

Key properties versus today: one always-on API (a second instance only when needed), everything in one region, Redis for cache + queue + socket adapter + shared rate limits, Mongo transactions or an outbox for money writes, an idempotent reconciliation job, integration tests around the money paths, secrets supplied at deploy time and scanned in CI, observability in the API and all three frontends, and a service worker on the customer web app.

### 7.2 Keep or replace, layer by layer

| Layer | Current | Decision | Target | Numbers / measurable benefit | Effort | Risk |
|---|---|---|---|---|---|---|
| **Hosting & region** | Render free, Singapore; Atlas/Redis regions undocumented | **Replace** | Always-on paid API; API + Atlas + Redis in one region, Mumbai (`ap-south-1`) preferred after measurement | Removes idle-sleep failures; Chiniot→Mumbai RTT ≈ 40–80 ms vs ≈ 120–180 ms to Singapore; cost ≈ $5–15/mo API + $10–15 Redis + Atlas (see D2) | M | Low–Medium: one migration window for the DB |
| **API framework** | NestJS 10 on Express | **Keep** | NestJS 10/11, modular monolith | No rewrite: the domain is already modular; a rewrite would not improve latency at ~8 orders/min | S (Nest 11 with Node 24) | Low |
| **Runtime** | Node 20 (EOL April 2026) | **Replace** | Node 24 LTS (22 fallback) | Security patches resume; no benchmark claim | S | Low–Medium (native `argon2`) |
| **Language** | TypeScript 5.6 strict | **Keep** | TS 5.9+, strict + `no-explicit-any` budget | ~180 `any`s today → ≤ 60 | S | Low |
| **Database** | MongoDB Atlas + Mongoose 8 | **Keep** | Same + transactions/outbox + Atlas backups + reviewed indexes | Money writes become all-or-nothing; M10+ continuous backup or daily `mongodump` (RPO 24 h, RTO 2 h) | M | Medium: transactions need a replica set (Atlas has one) |
| **Cache / queue** | Redis + BullMQ (dispatch timeout) | **Keep, expand** | Paid Redis; BullMQ for dispatch, outbox, reconciliation, push retries | Closes the CQ-10/CQ-11 windows without new technology; 500k req/day free-tier limit removed | S–M | Low |
| **Real-time** | Socket.IO + Redis adapter, WebSocket-only server | **Keep, fix** | Polling fallback, batched fleet updates, room leave, join throttle | One socket per client; bounded fan-out at 125 riders × 10 staff tabs | S | Low |
| **API contract** | Hand-written DTOs + hand-written frontend types | **Replace** | `@nestjs/swagger` → `openapi.json` → generated `packages/api-client` | 42 DTO classes; 4 confirmed contract bugs become compile errors; 3 frontends share one contract | M–L (5–8 days) | Medium: migration churn |
| **Frontend stack** | React 18 + Vite 5 + TanStack Query 5 + Zustand 5 | **Keep** | Same, lazy routes, local fonts, web push later | No rewrite; bundle budgets enforce the win | S–M | Low |
| **Mobile packaging** | Capacitor 8 (customer + rider) | **Keep** | Same + CI-built APK/AAB | A React Native rewrite would cost months | S | Low |
| **Auth** | Custom JWT + refresh rotation, guest sign-in | **Keep, harden** | Device trust + OTP/PIN for returning customers; password reset; token families; separate QR secret | Closes the Critical takeover and the High lifecycle gaps | M | Medium: OTP friction (D1) |
| **Push** | FCM native only | **Keep, complete** | FCM + `google-services.json` in CI; web push later | Push works in the killed app; no change of vendor | S | Low |
| **Maps / tiles** | Leaflet + public OSM tiles | **Keep Leaflet; replace tiles** | MapTiler / Stadia / self-hosted OSM-compatible | Removes public-tile throttling; $0–20/mo at pilot volume (D3) | S (≈ 2 h) | Low–Medium: offline caching terms |
| **Observability** | Console logs + `/v1/health` | **Add** | Sentry (API + 3 apps), pino + request IDs, uptime, metrics, alerts | From 0 error tracking / 0 alerts to every 5xx with a request ID and a page in ≤ 2 min | M | Medium: PII scrubbing |
| **Secrets & config** | Env files; populated `.env` inside a tracked zip | **Replace practice** | CI/Render env groups, gitleaks, push protection, rotation calendar | A secret can no longer be committed unnoticed | S–M | Medium: history rewrite |
| **CI/CD** | Lint/test/build | **Keep, extend** | + gitleaks, audit, Docker build, integration/e2e, coverage, bundle budgets, staging deploy, migrations | Every release gate becomes automatic | S–M | Low |
| **Testing** | Jest + Vitest, mocked persistence, 1 contract e2e | **Keep, extend** | + Mongo integration specs, lifecycle e2e, component tests, k6 load tests | Money paths tested against real semantics; budgets measured | L (3–5 days + ongoing) | Medium: flakiness |
| **Payments** | COD only | **Keep** | COD now; provider abstraction later | Business rule | L later | Medium later |
| **Admin charts/printing** | Recharts + browser 80 mm print | **Keep** | Same; thermal bridge in Phase 3 | Adequate for one kitchen | S | Low |

### 7.3 Deployment topology

- **Production:** API (always-on, one region), Atlas replica set, Redis, three static sites, FCM, Cloudinary, Sentry.
- **Staging:** the same shape on smaller plans with a separate database, Redis namespace and FCM sandbox.
- **Local:** Docker Compose for Mongo + Redis, or Atlas M0 + Upstash for convenience.
- **Region rule:** never split API and database across regions. If Atlas must stay where it is, the API and Redis move to it; the mobile clients are the only cross-region hop and that is unavoidable.
