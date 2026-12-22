---

## 7. Architecture and technology

### 7.1 Target architecture

The architecture stays a modular monolith with a worker process and three SPAs. What changes is the shell around it: transactions/outbox for money, Redis for cache + queue + sockets + rate limits, one region, observability, and a staging environment.

```mermaid
flowchart LR
  subgraph Clients
    CW["Customer web<br/>React + Vite + SW (P3)"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS"]
  end

  subgraph Edge
    CDN["Static hosting / CDN<br/>CSP headers"]
    API["NestJS API<br/>REST /v1 + Socket.IO<br/>one region"]
  end

  subgraph Data
    MDB[("MongoDB Atlas<br/>replica set · transactions<br/>continuous backups")]
    RDS[("Redis<br/>cache · BullMQ · socket adapter<br/>rate limits")]
  end

  subgraph Workers
    WK["BullMQ workers<br/>dispatch · outbox · FCM retries"]
    REC["Nightly reconciliation<br/>ledger · loyalty · settlements"]
    SWP["Presence sweep<br/>stale riders offline"]
  end

  subgraph External
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    MAP["Map tiles<br/>commercial/self-hosted OSM"]
    OBS["Sentry · uptime monitor · logs · metrics"]
    SECS["Secret store<br/>CI secrets · gitleaks · Dependabot"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  CDN --> MAP
  RA --> MAP
  RDS --> WK
  WK --> FCM
  WK --> MDB
  MDB --> REC
  REC --> MDB
  REC --> RDS
  SWP --> MDB
  API --> OBS
  WK --> OBS
  SECS --> API
```

### 7.2 Keep or replace, per layer

Each replacement states the benefit, the migration effort and the risk, as required. "Keep" means the current choice is right for this team and scale.

| Layer | Current | Decision | Benefit (measurable) | Effort | Risk |
|---|---|---|---|---|---|
| **Backend framework** | NestJS 10 on Express | **Keep**, upgrade to Nest 11 with Node 24 | No rewrite. The domain, guards and DI already carry the app; a rewrite would not improve latency at ~8 orders/min. | S | Low |
| **Runtime** | Node 20 (EOL April 2026) | **Replace** with Node 24 LTS (22 fallback) | Security patches resume; no benchmarked speed claim. | S (0.5–1 day) | Low–Medium (native `argon2`) |
| **Language** | TypeScript 5.6 strict | **Keep**, tighten `any` budget | Fewer runtime contract bugs; strict already on. | S | Low |
| **Database/ORM** | MongoDB Atlas + Mongoose 8 | **Keep**, add transactions, backups, Atlas M10+ | Money writes become all-or-nothing; a tested restore turns a total loss into an RPO ≤ 1 h / RTO ≤ 2 h target. | S (backups) + M (transactions) | Medium (replica set required; retry handling) |
| **Cache/queue** | Redis + BullMQ (dispatch timeout) | **Keep, expand** (paid Redis, outbox worker, reconciliation, presence sweep) | Closes the CQ-10/CQ-11 windows with technology already deployed; Redis-backed throttling removes per-instance limit drift. | S–M | Low (monitor queue depth) |
| **Real-time** | Socket.IO + Redis adapter | **Keep**, enable polling fallback, batch fleet, add leave/throttle | Survives networks that block WebSockets; staff fan-out from ~72 broadcasts/s at the modeled fleet to ~1 batched snapshot/s. | S (minutes) | Low |
| **API contract** | Hand-written DTOs + hand-written frontend types | **Replace** with `@nestjs/swagger` → generated typed client | Four confirmed contract bugs (CQ-01/02/03/15) become compile-time errors; 42 DTOs become one documented contract; removes 4+ re-declared type sites. | M–L (5–8 days) | Medium (generated-client churn; adopt admin first) |
| **Customer frontend** | React 18 + Vite 5 + TanStack Query + Zustand | **Keep**, lazy routes, local fonts, web push later | Initial gzip from ~202 KB preloaded to ≤ 160 KB. | S–M | Low |
| **Rider frontend** | React 18 + Vite + Capacitor 8 | **Keep**, verified background GPS/push | Entry gzip from 205.7 KB to ≤ 180 KB. | S | Medium (Android background limits) |
| **Admin frontend** | React 18 + Vite + Recharts | **Keep** | Already code-split and functional. | S | Low |
| **Frontend state** | TanStack Query 5 + Zustand 5 | **Keep**, shared client + query key factories | Removes three drifting copies of refresh/socket plumbing (CQ-19). No library change. | S | Low |
| **Mobile packaging** | Capacitor 8 (customer, rider) | **Keep** | A React Native rewrite costs months and fixes none of the top ten. | S | Low |
| **Maps/tiles** | Leaflet + public OSM tiles | **Keep Leaflet; replace tile source** with commercial or self-hosted OSM-compatible tiles | Public OSM tiles are best-effort and can be blocked, which blanks live tracking. Estimated launch volume: ~1M tiles/month (20 riders × 15 deliveries × 2 map sessions × 40 tiles ≈ 24k/day, plus customer browsing ≈ 10k/day), which exceeds typical free tiers (100k/month). Budget roughly $50–150/month for a commercial plan or ~$15–30/month to self-host; verify current pricing. | S (~2 h) | Low–Medium (offline-cache terms; per-tile cost) |
| **Push** | FCM native only | **Keep, complete** (`google-services.json` via CI, device tests); web push in P3-1 | Push works with the app killed; free. | S | Low (device matrix) |
| **Auth** | Custom JWT + refresh rotation | **Keep, harden** (OTP/PIN, reset, family reuse detection, device trust) | A managed provider (Firebase/Supabase) would lose the custom roles and add lock-in; the primitives are already good. OTP cost is the owner's decision (section 11). | M | Medium (friction vs conversion) |
| **Secrets & config** | Env files + dashboard; a populated `.env` in a tracked archive | **Replace practice** with CI secrets + gitleaks + push protection | From "any clone can reach the DB" to "a secret cannot be committed without failing CI". | S–M (1–2 days) | Medium (history rewrite, rotation logs users out) |
| **API hosting** | Render free, Singapore | **Replace** with Render Starter always-on; co-locate Atlas + Redis; evaluate Mumbai-capable hosting | Removes the idle-sleep failure class and, if all three move to Mumbai, cuts client RTT from ~120–180 ms to ~40–80 ms and order-create p50 from ~0.9–1.1 s cross-region to ~50–65 ms in-region. Cost $0 → ~$75–110/month for the full stack. | S (1 h) + region migration window | Low–Medium |
| **Static hosting** | Render static sites | **Keep** (Cloudflare Pages optional) | Works; Cloudflare is an optional edge improvement. | S | Low |
| **CI/CD** | GitHub Actions lint/test/build | **Keep, extend** (secret scan, Docker, audit, coverage, staging deploy, migrations, budgets) | The pipeline becomes a release gate, not just a check. | S–M | Low (CI minutes; parallel jobs) |
| **Payments** | COD only | **Keep** (business rule); provider abstraction for later | Do not break COD; online payment is growth, not a fix. | L when added | Medium when added |
| **Observability** | Console logs + health endpoint | **Replace/Add** Sentry + pino request IDs + uptime + metrics | From 0 error tracking and 0 uptime alerts to every 5xx captured with a request ID and an alert in < 5 min. | M (2–3 days) | Medium (PII in errors; scrub and sample) |
| **Testing** | Jest + Vitest, mocked persistence, 1 contract e2e | **Keep, extend** with real-Mongo integration, lifecycle e2e, coverage gates, k6 | The four money paths stop relying on mocks; a regression in the state machine fails CI. | M (3–5 days) | Medium (e2e flakiness; pin Mongo) |
| **Admin charts/printing** | Recharts, 80 mm browser print | **Keep** | Adequate for one kitchen; thermal bridge later. | S | Low |

**Net position:** two real replacements (Node runtime, API contract tooling), three infrastructure replacements (hosting tier/region, Redis tier, observability), one practice replacement (secrets), and tile-source replacement. No framework or database rewrite.

---

## 8. Quality strategy

### 8.1 Test levels and gates

| Level | What it proves | Where | Tool | Gate |
|---|---|---|---|---|
| **Unit (API)** | Pricing, state machine, OTP cap logic, guards, DTO validation, QR signature, phone normaliser | `apps/api/src/**/*.spec.ts` | Jest | Every PR |
| **Integration (API, real Mongo)** | Atomic claim (two concurrent accepts), OTP attempt cap and lockout, settlement `$gte` over-payment, delivery finalisation with an injected failure, promo consume/refund, transaction rollback | `apps/api/test/integration/*.integration-spec.ts` | Jest + `mongodb-memory-server` (replica set, pinned version) | Every PR |
| **Lifecycle e2e** | create → accept → prepare → ready → rider accept → pickup → OTP deliver → ledger + loyalty + socket events | `apps/api/test/order-lifecycle.e2e-spec.ts` | Jest + ephemeral Mongo/Redis + Socket.IO test client | Every PR |
| **Contract/RBAC e2e** | Routing, guards, DTO validation (keep the existing 546-line suite) | `apps/api/test/contract.e2e-spec.ts` | Jest + supertest | Every PR |
| **Frontend component** | Checkout totals equal the server quote, phone validation, radius indicator, tracking socket-loss fallback and terminal states, cart drift, order history pagination | `apps/*/src/**/*.spec.tsx` | Vitest + Testing Library | Every PR |
| **Store tests** | Cart, auth, layout utilities (existing) | `apps/*/src/store/*.spec.ts` | Vitest | Every PR |
| **Contract drift** | DTO change breaks the frontend at compile time; `openapi.json` matches | `packages/api-contract` | `tsc` + `contract:check` | Every PR |
| **Bundle budgets** | Customer preload ≤ 160 KB gzip, rider entry ≤ 180 KB gzip, map chunk not preloaded | `scripts/check-bundle-budget.mjs` | Node script over `dist` | Every PR |
| **Load** | 500 orders/hour + browse traffic meets p95 budgets, error < 1 % | `tests/load/` | k6 | Nightly + before launch |
| **Android device** | Push with app killed, background GPS with screen off, deep links, OTP flow | Physical devices (3) | Manual checklist, release build | Every release |
| **Restore drill** | Backup restores and the app works | Staging | Manual runbook | Quarterly and before launch |
| **Security scans** | No secrets, no high production vulnerabilities, Docker builds | CI | gitleaks, `pnpm audit --prod`, Dependabot, CodeQL | Every PR |

### 8.2 Coverage gates

- API: lines ≥ 70 %, branches ≥ 60 % overall; the money services (`orders`, `riders`, `promos`, `users` loyalty) ≥ 90 % lines and ≥ 80 % branches.
- Frontends: lines ≥ 60 %, with `CheckoutScreen`, `TrackOrderScreen` and the shared `api-client` ≥ 70 %.
- Coverage is reported as a PR comment and fails under the threshold. Thresholds ratchet up only, never down.

### 8.3 Performance budgets

| Budget | Value | Where enforced |
|---|---|---|
| Order create, server p95 | ≤ 250 ms in-region | CI k6 + histogram alert |
| Order create, on-device p95 | ≤ 500 ms | Load test estimate + Sentry trace |
| Menu list p95 | ≤ 80 ms cached | k6 |
| Admin board p95 | ≤ 150 ms | k6 |
| Rider location end-to-end | ≤ 500 ms | Socket load test |
| Customer initial bundle (gzip, preloaded) | ≤ 160 KB | Bundle budget script |
| Rider entry bundle (gzip) | ≤ 180 KB | Bundle budget script |
| Time to first screen, mid-range Android, 4G | ≤ 3 s | Lighthouse CI job (throttled 4G, mid-range device profile) |

### 8.4 CI pipeline

```
PR:  install → build shared → tokens → lint → typecheck → unit (API+FE) →
     integration → contract drift → lifecycle e2e → frontend component →
     coverage gates → bundle budgets → gitleaks → pnpm audit → docker build
main: the same + deploy staging + staging smoke + migration check
night: full k6 load + dependency scan + full device build (AAB, unsigned)
tag: signed AAB + Play internal upload + production deploy gate
```

Every work package's definition of done is: acceptance criteria demonstrated, tests added at the right level, no new `any` without a budget note, docs updated when behaviour changed, and the full pipeline green.

### 8.5 Test data and isolation

- Ephemeral Mongo/Redis per test file; no shared state; no production data in tests.
- A seed fixture factory (`test/factories/order.factory.ts`) builds orders, riders and promos with valid integer-paisa values.
- Load tests use a dedicated staging database, reset before each run.
- Real-device tests use test accounts with a flagged `isTest` rider so they never touch real cash.
