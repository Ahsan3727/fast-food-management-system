
---

## 7. Architecture and technology

### 7.1 Target architecture

The shape stays a modular monolith with one API, one database, one Redis, and four clients. What changes is that every edge is now hardened and every money write has a durable path.

```mermaid
flowchart LR
  subgraph Clients["Clients"]
    CW["Customer web<br/>React + Vite + PWA"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + bg GPS + FCM"]
  end

  subgraph Edge["Edge"]
    CDN["Static hosting / CDN<br/>CSP headers"]
    API["NestJS API<br/>REST /v1 + Socket.IO"]
  end

  subgraph Data["Data (one region)"]
    MDB[("MongoDB Atlas replica set<br/>transactions + PITR backups")]
    RDS[("Redis (paid)<br/>cache + BullMQ + socket adapter + rate limits")]
  end

  subgraph Workers["Workers and jobs"]
    WK["Dispatch worker<br/>BullMQ"]
    WD["Order watchdog<br/>every minute"]
    REC["Ledger reconciliation<br/>nightly"]
    OUT["Outbox consumer<br/>idempotent"]
  end

  subgraph External["External"]
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    OBS["Sentry + uptime + metrics"]
    SECS["Secrets<br/>Render env group / GH Actions"]
    OSM["OSM-compatible tiles"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  API --> OSM
  RDS --> WK
  WK --> FCM
  API --> OUT
  OUT --> MDB
  MDB --> REC
  WD --> API
  API --> OBS
  SECS --> API
```

### 7.2 Keep or replace, layer by layer

Every replacement below states the benefit, the migration effort and the risk. No framework is rewritten.

| Layer | Current | Decision | Target | Benefit / numbers | Effort | Risk |
|---|---|---|---|---|---|---|
| **API hosting** | Render free, Singapore | **Replace tier** | Render Starter (always-on) in the same region as Atlas and Redis | Removes the idle-sleep failure class entirely. Cost ≈ $7/month. | S | Low |
| **Region** | Singapore API; Atlas/Redis unknown | **Replace (co-locate)** | All three in one region. Launch: Singapore. Later: evaluate Mumbai-adjacent hosting (Fly.io `bom`) | Chiniot → Singapore RTT ≈ 120–180 ms; Chiniot → Mumbai ≈ 40–80 ms (estimates). In-region DB round trips drop from ~50 ms to ~2 ms. | S–M | Medium if Atlas moves (maintenance window) |
| **Runtime** | Node 20 (EOL) | **Replace** | Node 24 LTS (22 fallback) | Security patches resume. No speed claim. | S | Low–Medium (native argon2) |
| **Framework** | NestJS 10 | **Keep** | NestJS 10 (plan the 11 upgrade with Node 24) | Guards, DI and modules already carry the domain; a rewrite would not improve latency at ~0.14 orders/s. | S for the upgrade | Low |
| **Database** | MongoDB Atlas + Mongoose 8 | **Keep, add transactions** | Same + `withTransaction` for money writes, Atlas M10+ with PITR | Transactions close the crash window between order and ledger; backups give RPO ≤ 15 min. | M | Medium (retry handling) |
| **Outbox / reconciliation** | None | **Add** | `OutboxEvent` + idempotent consumer + nightly reconciliation | At-least-once side effects without double credit; every mismatch is reported. | M | Low–Medium |
| **Cache/queue** | Redis + BullMQ (dispatch only) | **Keep, expand** | Paid Redis; BullMQ for dispatch, push retries, outbox, reconciliation | One technology for cache, queue, adapter and rate limits; 250 MB is plenty at this scale. | M | Low |
| **Real-time** | Socket.IO + Redis adapter | **Keep, harden** | Polling fallback enabled, one customer socket, rooms left on unmount, batched fleet updates | The adapter already scales across instances; the flaws are restrictions and hygiene, not the technology. | S | Low |
| **API contract** | Hand-written both sides | **Replace tooling** | `@nestjs/swagger` → generated typed client; delete the unused Zod module | Four confirmed contract bugs (CQ-01/02/03/15) become compile errors instead of runtime 400s. | L (5–8 days) | Medium (churn across 3 apps) |
| **Observability** | Console logs + health endpoint | **Add** | Sentry + pino request IDs + uptime + basic metrics | From 0 error tracking and 0 alerts to an alert within minutes. | M | Medium (PII scrubbing) |
| **Maps/tiles** | Leaflet + public OSM tiles | **Keep Leaflet, replace tiles** | Commercial or self-hosted OSM-compatible tiles | Public tiles are best-effort; a blank map breaks tracking. A URL swap. | S | Low–Medium (cost, offline terms) |
| **Push** | FCM, native only | **Keep, complete** | FCM with `google-services.json` in CI; web push later | Rider offers work with the app killed. | S–M | Low (device matrix) |
| **Auth** | Custom JWT + rotation | **Keep, harden** | OTP/device trust for customers, password reset, token families, separate QR secret | Managed auth would lose the custom roles; the primitives are already good. | M–L | Medium (customer friction) |
| **Secrets** | Env files + a committed archive | **Replace practice** | Render env group + GitHub secrets + gitleaks + push protection | After rotation, a secret cannot be committed again without failing CI. | S–M | Medium (history rewrite, maintenance window) |
| **CI/CD** | Lint/test/build | **Keep, extend** | + integration/e2e, coverage gate, audit, CodeQL, gitleaks, Docker, load (nightly), staging deploy, migrations | The pipeline becomes a release gate, not just a check. | M | Low |
| **Frontend state** | TanStack Query + Zustand | **Keep** | Shared query defaults and key factories, one API client | No library change; the duplication is the problem (CQ-19). | S–M | Low |
| **Mobile packaging** | Capacitor 8 | **Keep** | Capacitor 8 + CI-built signed AAB | A React Native rewrite costs months with no measured gain for map + forms. | S | Low |
| **Payments** | COD only | **Keep now** | COD; later providers behind one interface | The business rule requires COD to keep working. | L later | Medium later |
| **Admin charts/printing** | Recharts, browser print | **Keep** | Same; evaluate a thermal bridge later | Adequate for one kitchen. | S | Low |

**Capacity numbers that justify the choices.** 500 orders/hour is ~8.3 orders/min (~0.14 orders/s). At 10–30 API calls per order that is a few requests per second: one paid API instance is comfortably enough for compute. The first real limits are the rider fleet (500 orders/hour at a 15-minute round trip needs ~125 rider-hours) and the kitchen (an order every 7.2 s; an 8-minute ticket needs ~67 parallel prep slots), not the API. Mongo data at 500 orders/day is roughly 1–2 GB per year including indexes, well inside an M10. Socket fan-out at 20 riders emitting every 3.5 s is ~6 events/s before batching, far below any concern; the plan still batches and cleans rooms so it stays that way at 125 riders.

---

## 8. Quality strategy

The strategy is "test the things that can lose money or trust, automate the rest, and make every number a gate".

### 8.1 The test layers

| Layer | Tool | What it proves | Runs |
|---|---|---|---|
| **API unit** | Jest | Pure logic, pricing maths, state machine, guards, mocks for I/O | Every PR |
| **API integration** | Jest + `mongodb-memory-server` (pinned, replica set) | Real Mongo semantics: rider claim race, OTP cap, settlement `$gte`, delivery transaction/outbox | Every PR |
| **Contract e2e** | Jest + supertest | Routing, guards, DTO validation (including `true` vs `50` for points), RBAC | Every PR |
| **Order lifecycle e2e** | Jest + ephemeral Mongo + Redis | `create → accept → prepare → ready → rider accept → pickup → OTP → delivered`, with ledger, loyalty and socket assertions | Every PR |
| **Frontend unit** | Vitest | Stores, utilities, layout |
| **Frontend component** | Vitest + Testing Library | Checkout (totals, phone, radius, promo), tracking (terminals, OTP, reconnect), cart panel, order detail rating | Every PR |
| **Android** | Manual matrix + Gradle build | FCM while killed, background GPS with screen off, notification deep links, permissions | Every release + CI build |
| **Load** | k6 (or Artillery) | 500 orders/hour, p95 budgets, error rate, queue depth, socket fan-out | Nightly + before release |
| **Security** | `pnpm audit`, CodeQL, gitleaks, Dependabot, Docker scan | No known high vulnerabilities, no committed secrets | Every PR / weekly |
| **Restore drill** | Manual + integrity script | Backups actually restore and money sums match | Quarterly + before launch |

### 8.2 Coverage and quality gates

- API: **services lines ≥ 80%, branches ≥ 65%**; frontends: **lines ≥ 60%**. Thresholds live in `jest.config`/`vitest.config`, so `pnpm test` fails by itself.
- `no-explicit-any`: warning with a per-directory budget (≤ 40 total at 10/10).
- `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` must be green on Node 24.
- OpenAPI drift check, migration check, bundle size check and gitleaks are required jobs.
- A flaky test is quarantined with an issue within one day; retries are capped at one and never hide a failure.

### 8.3 Performance budgets (enforced, not aspirational)

| Metric | Budget | Where enforced |
|---|---|---|
| Order-create server p95 | ≤ 250 ms (in-region) | k6 threshold + metrics alert |
| Order-create on-device p95 | ≤ 500 ms | Load test + real-device trace |
| Menu list p95 | ≤ 80 ms (cached) | k6 + metrics |
| Admin board p95 | ≤ 150 ms | k6 + metrics |
| Rider location end-to-end | ≤ 500 ms | Socket load test |
| Customer initial bundle | ≤ 180 KB gzip | `size-limit` in CI |
| Rider initial bundle | ≤ 180 KB gzip | `size-limit` in CI |
| Admin initial bundle | ≤ 220 KB gzip | `size-limit` in CI |
| Customer LCP (mid-range mobile) | < 2.5 s | Lighthouse CI |
| 500 orders/hour | < 1% errors, no queue backlog | k6 nightly |

### 8.4 Test data and environments

Fixtures and factories (menu, users, orders) live in the test folders; no production data is copied anywhere. Integration tests use one ephemeral Mongo per worker with clean collections between tests. The load test runs against the staging database with seeded data, never production. The Android matrix and the restore drill are the two deliberately manual checks; both have a written record.

### 8.5 Definition of done (per package)

A package ships only when: code reviewed, acceptance criteria demonstrated, tests added and green in CI, no new `any` beyond the budget, the relevant budget not regressed, docs updated (if it changes a contract or an operation), and rollback rehearsed or obvious. This is the same rule the judge would use to check actionability.
