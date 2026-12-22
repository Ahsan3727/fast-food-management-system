
---

# 7. Architecture and technology

The target keeps the current stack. The review's technology table is followed: no framework rewrite, only infrastructure, contract tooling, observability and secrets practice change. Every "replace" below states its benefit, effort and risk.

## 7.1 Target architecture

```mermaid
flowchart LR
  subgraph Clients["Clients (Chiniot)"]
    CW["Customer web<br/>React 18 + Vite + PWA"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS"]
  end

  subgraph Edge["Edge / static"]
    CDN["Static hosting + CDN<br/>CSP headers"]
    API["NestJS API<br/>REST /v1 + Socket.IO<br/>Fly.io Mumbai (bom)"]
  end

  subgraph Data["Data (same region)"]
    MDB[("MongoDB Atlas<br/>ap-south-1 · replica set · backups")]
    RDS[("Redis<br/>cache · BullMQ · adapter · throttler")]
  end

  subgraph Workers["Workers / jobs"]
    DISP["Dispatch timeout"]
    REC["Ledger reconciliation"]
    OUT["Outbox sender<br/>FCM + sockets"]
    PRES["Presence sweep"]
  end

  subgraph External["External"]
    FCM["Firebase Cloud Messaging"]
    OTP["SMS / WhatsApp provider"]
    CLD["Cloudinary"]
    MAP["OSM-compatible tiles"]
    OBS["Sentry · uptime · logs · metrics"]
    SEC["CI secrets · gitleaks · Dependabot"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> OTP
  API --> CLD
  API --> OBS
  CW --> MAP
  CA --> MAP
  RA --> MAP
  RDS --> DISP
  RDS --> REC
  RDS --> OUT
  RDS --> PRES
  OUT --> FCM
  SEC --> API
```

Key properties versus today: one always-on API in the user's region; Redis used for cache, queue, socket adapter and rate limits; Mongo transactions plus an outbox for money writes; idempotent workers; secrets supplied at deploy time and scanned in CI; observability on the API and all three frontends.

## 7.2 Keep or replace, layer by layer

| Layer | Current | Decision | Recommended | Measurable benefit | Effort | Risk |
|---|---|---|---|---|---|---|
| **Backend framework** | NestJS 10 on Express | **Keep** | NestJS 10/11 modular monolith | A rewrite would not improve 8 orders/min; guards and modules already carry the domain. | None now; S for the major upgrade | Low |
| **Runtime** | Node 20 (EOL) | **Upgrade** | Node 24 LTS (22 fallback) | Security patches resume; no benchmarked speed claim. | S (0.5–1 day) | Low–Medium: native `argon2` rebuild |
| **Language** | TypeScript 5.6 strict | **Keep** | TS 5.9+, strict, `no-explicit-any` budget | Already strict; tightening is incremental. | S | Low |
| **Database/ORM** | Atlas + Mongoose 8 | **Keep** | Same + transactions, M10+ backups, reviewed indexes | The data is document-shaped and indexed; Postgres would be a rewrite with no measured win. | S for backups; M for transactions | Medium: retry handling |
| **Cache/queue** | Redis + BullMQ (dispatch only) | **Keep, expand** | Paid Redis; queues for dispatch, FCM retries, reconciliation, settlement export | Closes the CQ-10/CQ-11 windows without new technology. | S–M | Low: monitor queue depth |
| **Real-time** | Socket.IO + Redis adapter | **Keep** | Polling fallback, batched fleet feed, room leave | The adapter already scales; the flaws are policy, not technology. | S (minutes) | Low |
| **API contract** | Hand-written DTOs + hand-written frontend types | **Replace** | `@nestjs/swagger` → generated typed client (alternative: `nestjs-zod` reusing the shared Zod schemas) | The 4 confirmed contract bugs become compile-time errors; 42 DTOs become one documented contract; 4+ duplicated type sites disappear. | M–L (5–8 days) | Medium: client churn across 3 apps; migrate admin first |
| **Customer frontend** | React 18 + Vite + TanStack Query + Zustand | **Keep** | Same + lazy routes, local fonts, web push | Good stack for this team; no rewrite warranted. | S–M | Low |
| **Rider frontend** | React 18 + Vite + Capacitor 8 | **Keep** | Same + verified background GPS/push | Plugins already chosen; finish configuration. | S | Medium: Android background restrictions |
| **Admin frontend** | React 18 + Vite + Recharts | **Keep** | Same | Already code-split and functional. | S | Low |
| **Frontend state** | TanStack Query 5 + Zustand 5 | **Keep** | Same, shared defaults and query-key factories | Query already gives cache/retry/refetch; replacing adds code with no measured win. The problems are duplication and defaults. | S | Low |
| **Mobile packaging** | Capacitor 8 | **Keep** | Capacitor 8 + CI-built AAB | React Native would cost months for a map + forms app. | S | Low |
| **Maps/tiles** | Leaflet + public OSM tiles | **Keep Leaflet; replace tiles** | MapTiler/Stadia or self-hosted OSM-compatible tiles | Removes public-tile throttling that can blank live tracking; cost moves from $0 to metered (free tiers cover test/small volume). | S (~2 h) | Low–Medium: offline-cache terms and per-tile cost |
| **Push** | FCM native only | **Keep, complete** | FCM + `google-services.json` in CI; web push for customer web | Push already exists in code; the gap is configuration and device testing. | S | Low: device matrix |
| **Auth** | Custom JWT + refresh rotation | **Keep, harden** | Same + OTP/PIN, device trust, password reset, token-family reuse detection | A managed provider would lose custom roles and add lock-in; the primitives are good. | M | Medium: OTP changes customer UX |
| **Secrets/config** | Env files + dashboard; populated `.env` in a zip | **Replace practice** | Deploy-time secrets + gitleaks + push protection | From "credentials recoverable from any clone" to "a secret cannot be committed without failing CI". | S–M (1–2 days) | Medium: history rewrite and rotation logout |
| **API hosting/region** | Render free, Singapore | **Replace** | Fly.io Mumbai `bom` (or Render Starter Singapore) | Removes idle sleep; Chiniot→Mumbai ≈ 40–80 ms RTT vs ≈ 120–180 ms to Singapore; order-create server p50 ≈ 50–65 ms in-region vs ≈ 0.9–1.1 s cross-region. Cost $0 → ~$5–10/month. | S (~1 h) + DB move window | Low: cost and one maintenance window |
| **Static hosting** | Render static sites | **Keep** | Render (Cloudflare optional) | Works; Cloudflare is an optional edge improvement. | S | Low |
| **CI/CD** | GitHub Actions lint/test/build | **Keep, extend** | + integration, coverage, secret scan, audit, Docker build, staging deploy, migration step | Turns the pipeline into a release gate. | S–M | Low: more CI minutes |
| **Payments** | COD only | **Keep** (business rule) | COD now; provider abstraction later | Do not break COD. | L when added | Medium when added |
| **Observability** | Console logs + health | **Replace/add** | Sentry + pino + request IDs + uptime + metrics | From 0 error tracking and 0 alerts to every 5xx captured and an alert within minutes. | M (2–3 days) | Medium: PII in error reports; scrub and sample |
| **Testing** | Jest + Vitest, mocked persistence, no coverage gate | **Keep, extend** | + `mongodb-memory-server` integration, lifecycle e2e, coverage gate | Today no test touches real Mongo semantics and none walks the lifecycle; the money paths are exactly where mocks diverge. | M (3–5 days) | Medium: flakiness; pin versions |
| **Admin charts/printing** | Recharts, browser 80 mm print | **Keep** | Same; thermal bridge later | Adequate for one kitchen. | S | Low |

## 7.3 Region and latency budget (target)

| Segment | Cross-region (Singapore DB/API) | In-region (Mumbai, all three) |
|---|---|---|
| Order-create server p50 | ~0.9–1.1 s | ~50–65 ms |
| Order-create server p95 budget | not met | ≤ 250 ms |
| Client RTT Chiniot → API | ~120–180 ms | ~40–80 ms |
| On-device p95 budget | not met | ≤ 500 ms |
| Menu list p95 | > 80 ms | ≤ 80 ms (cached) |
| Admin board p95 | > 150 ms | ≤ 150 ms |
| Rider GPS end-to-end | > 500 ms | ≤ 500 ms |

The region is the largest and cheapest lever on perceived speed. The round-trip count is second (P2-06). TLS adds two RTT on a cold connection, so clients keep connections alive.

---

# 8. Quality strategy

## 8.1 Test pyramid and tools

| Level | Tool | Where | What it proves |
|---|---|---|---|
| Unit (API) | Jest + ts-jest | `apps/api/src/**/*.spec.ts` | Pure logic, pricing, state machine, guards |
| Unit (frontends) | Vitest + Testing Library | `apps/*/src/**/*.spec.{ts,tsx}` | Stores, utilities, component states |
| Integration (API, real Mongo) | Jest + `mongodb-memory-server` (pinned) + real Redis | `apps/api/test/integration/*.int-spec.ts` | Atomic filters, transactions, OTP caps, settlement, promo, idempotency |
| Contract e2e | Jest + supertest (existing `contract.e2e-spec.ts`) | `apps/api/test` | Routes, guards, DTO validation |
| Lifecycle e2e | Jest + supertest + real services + ephemeral Mongo/Redis | `apps/api/test/lifecycle.e2e-spec.ts` | The whole order loop and its side effects |
| Load | k6 | `load/k6` | Throughput, p95, error rate, backlog |
| Frontend performance | Lighthouse CI + size budgets | `.github/workflows/performance.yml` | Bundle and LCP budgets |
| Android | Manual device matrix + CI manifest assertion | physical devices | Push when killed, background GPS, deep links |
| Security | gitleaks, `pnpm audit`, CodeQL, Trivy | CI | No secrets, no known high vulns |

## 8.2 Tests to add (exact files)

- `apps/api/test/integration/rider-claim.int-spec.ts` — two concurrent accepts, exactly one winner.
- `apps/api/test/integration/otp-cap.int-spec.ts` — 5 wrong OTPs lock delivery; the 6th is rejected; re-dispatch resets.
- `apps/api/test/integration/settlement.int-spec.ts` — over-payment rejected, double settle is idempotent, QR single-use.
- `apps/api/test/integration/delivery-finalisation.int-spec.ts` — injected failure leaves no delivered order without ledger/loyalty.
- `apps/api/test/integration/promo-usage.int-spec.ts` — global and per-user limits, refund on cancel.
- `apps/api/test/integration/idempotency.int-spec.ts` — duplicate submit returns the same order.
- `apps/api/test/lifecycle.e2e-spec.ts` — create → accept → prepare → ready → accept → pickup → OTP → ledger → loyalty → socket events.
- `apps/api/test/realtime.e2e-spec.ts` — join/leave, ownership denial, polling transport.
- `apps/api/src/modules/app-config/app-config.spec.ts` — 16 km rejected, 15 accepted, every settings field accepted.
- `apps/customer/src/screens/CheckoutScreen.spec.tsx` — totals, phone formats, radius state, loyalty points, idempotency persistence.
- `apps/customer/src/screens/TrackOrderScreen.spec.tsx` — terminal states, OTP card, rider card, reconnect.
- `apps/customer/src/screens/OrdersScreen.spec.tsx` — pagination past 50.
- `apps/admin/src/pages/StoreAndPromosPage.spec.tsx` — all fields save, promo limit shown.
- `apps/admin/src/pages/DashboardPage.spec.tsx` — exceptions column, per-status queries.
- `apps/rider/src/components/DeliveryRequestSheet.spec.tsx` — server expiry countdown, stale cancel ignored.
- `apps/admin/src/components/OrderDrawer.spec.tsx` — cash discrepancy display.
- `load/k6/order-flow.js`, `load/k6/tracking.js`, `load/k6/menu.js`.

## 8.3 Coverage gates

| Package | Lines | Branches | Functions |
|---|---|---|---|
| `apps/api` | ≥ 80% | ≥ 70% | ≥ 80% |
| `packages/shared-types`, `packages/utils` | ≥ 90% | ≥ 80% | ≥ 90% |
| `apps/customer` | ≥ 70% | ≥ 60% | ≥ 70% |
| `apps/admin`, `apps/rider` | ≥ 60% | ≥ 50% | ≥ 60% |

Gates are enforced in CI with `--coverage` and fail the build. They start at the current measured value for each package (measure first, then ratchet up; never lower a gate).

## 8.4 Performance budgets enforced in CI

- API p95 (from k6): order create ≤ 250 ms, menu ≤ 80 ms, board ≤ 150 ms, tracking snapshot ≤ 100 ms.
- On-device order-create p95 ≤ 500 ms (measured by k6 with a network profile, or a Playwright trace).
- Bundles: customer early JS ≤ 160 KB gzip, rider ≤ 160 KB, admin ≤ 220 KB.
- Lighthouse: LCP ≤ 2.5 s, TBT ≤ 300 ms, CLS ≤ 0.1 on a throttled mobile profile.
- A regression over 10% vs the stored baseline fails the PR.

## 8.5 Real-device Android tests

Before go-live, run this matrix on at least two physical devices (one low-end, one mid-range):

1. Customer: install, sign in, place an order, kill the app, receive a status push, tap it, land on tracking.
2. Rider: go online, receive an offer with the app killed, accept, go to pickup, lock the screen for 5 minutes with background GPS on, confirm the admin fleet still shows movement, deliver with OTP.
3. Both: airplane mode for 30 s then recovery; battery optimisation on (document the required exception); deep link from a push in a cold start.

## 8.6 Test data and environments

- Deterministic seed script for staging (menu, 50 customers, 100 orders in mixed states, 5 riders).
- Integration tests use ephemeral Mongo (pinned version) and a real Redis (Docker or a local instance in CI).
- No test ever points at production. A guard in `test/setup` refuses a `MONGO_URI` containing the production host.
- Time is faked where the code depends on Asia/Karachi day boundaries.

---

# 9. Production operations

## 9.1 Environments

| Environment | Purpose | Data | URL |
|---|---|---|---|
| **Local** | Development | Seed / ephemeral | localhost |
| **Staging** | Every PR / release candidate | Separate Mongo M0 + Redis; seeded; anonymised | staging API + 3 static sites |
| **Production** | Real customers | Real | The live domain |

Promotion path: PR → CI green → preview/staging deploy → smoke test → manual production approval (`autoDeploy: false` stays).

## 9.2 CI/CD release gates

Every production release must pass, in order:
1. `pnpm lint`, `pnpm typecheck`.
2. Unit tests (API + frontends).
3. Integration tests (real Mongo/Redis).
4. Contract e2e + lifecycle e2e.
5. Coverage gates.
6. `pnpm build` for all workspaces.
7. gitleaks + `pnpm audit --prod` (no high/critical) + CodeQL + Docker build/scan.
8. Migration `status` (no pending unknown migration) and a dry run on a staging restore.
9. Staging deploy + smoke: health, app-config, guest order, rider accept, OTP deliver, settlement preview.
10. Manual approval, production deploy, migrations, health check, smoke.
11. Automatic rollback to the previous release if the health check or smoke fails.

## 9.3 Secrets management

- Stored in Render/Fly environment groups and GitHub Actions secrets; never in the repo.
- `.env` files are local only and gitignored; `.env.example` is generated from the env schema and contains no real values.
- Rotation: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `SETTLEMENT_QR_SECRET`, Mongo and Redis credentials, Cloudinary, FCM service account, OTP provider keys. Quarterly, and immediately on suspicion.
- Access: two people maximum; a written record of who holds production access.
- Scanning: gitleaks in pre-commit and CI, GitHub push protection on.

## 9.4 Backups and restore

- Atlas continuous backup (M10+) with a 7-day point-in-time window, or a nightly `mongodump` to S3 with 30-day retention.
- **RPO:** ≤ 15 minutes (continuous) or ≤ 24 hours (dump). **RTO:** ≤ 2 hours.
- A restore drill every quarter into staging, documented with date, duration and row counts.
- Redis is treated as reconstructible; no restore promise for ephemeral rider locations.

## 9.5 Monitoring, alerts and SLOs

| Signal | Alert threshold | Action |
|---|---|---|
| Uptime `/v1/health` | 2 consecutive failures | Page the on-call |
| 5xx rate | > 1% for 5 min | Page |
| p95 order create | > 250 ms for 10 min | Warn |
| BullMQ dispatch queue depth | > 50 or oldest job > 2 min | Warn |
| Mongo connections | > 80% of pool | Warn |
| Redis memory | > 80% | Warn |
| Delivery reconciliation delta | any nonzero | Warn + review |
| Backup job | failed | Warn |
| Sentry new error spike | > 10 events/min | Warn |

SLOs: API availability 99.9%, order-create success 99.5%, delivery completion 99.9%, p95 budgets as in Section 8.4. Error-budget policy in P3-01.

## 9.6 Incident runbook

`docs/runbook-incidents.md` covers, with commands and owners:
1. **API down** — check Render/Fly status, recent deploy, health; roll back; verify DB/Redis.
2. **Mongo down / slow** — Atlas status, connection count, slow query log; fail read-only? The API has no read-only mode, so degrade with clear 503s.
3. **Redis down** — the API must keep taking orders: dispatch queue `try/catch` already exists for READY; rate limiting falls back to memory; sockets lose the adapter but reconnect. Verify order creation still works.
4. **Socket storm / memory** — restart one instance at a time; check room counts; disable fleet feed batching flag.
5. **Ledger mismatch** — freeze settlements (admin notice), run the reconciliation report, compare orders vs ledger, correct with a documented adjustment (never delete).
6. **Secret leak** — rotate, revoke sessions, purge if committed, audit access logs.
7. **Rider app crash loop** — roll back the static deploy; riders can use the web URL.
8. **Data restore** — follow `runbook-restore.md`; announce a maintenance page.

## 9.7 Data migrations

- `migrate-mongo` with a `migrations` ledger.
- Every migration: idempotent, tested on a restored staging copy, timed, with a documented repair/down path.
- Deploy order: backup → migration → new code (or backward-compatible migration first, then code).
- A failed migration stops the release; the old code must still run against the half-migrated data (expand/contract pattern).

## 9.8 Play Store release steps

1. Owner provides the privacy policy URL, terms and the data safety answers (the plan schedules them).
2. Generate/upload a signed AAB with a keystore held in a secret manager; never commit the keystore.
3. Bump `versionCode` and `versionName` in the Android project; target SDK 36.
4. Internal testing track → closed track with the owner and 2 riders → production with staged rollout (10% → 50% → 100%).
5. Verify push, background location disclosure, permissions rationale and the notification channel on a real device from the Play build.
6. Keep the web app as the fallback URL in the store listing.
