---

## 7. Architecture and technology

The rule from the brief: keep the stack unless a replacement has a clearly measurable gain that is worth its cost, and every replace decision needs a benefit, a migration effort and a risk. The short verdict: **keep the framework, database, real-time and mobile packaging; replace the hosting tier/region, the contract practice, the observability stack, the secret handling and the map tile source; expand Redis and testing.**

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
    CDN["Static hosting / CDN<br/>customer · admin · rider"]
    API["NestJS API<br/>REST /v1 + Socket.IO"]
  end

  subgraph Data
    MDB[("MongoDB Atlas<br/>replica set · transactions · backups")]
    RDS[("Redis<br/>cache · BullMQ · socket adapter · throttler")]
  end

  subgraph Workers
    DSP["Dispatch worker<br/>BullMQ"]
    FIN["Finalisation outbox<br/>idempotent ledger consumer"]
    REC["Nightly reconciliation<br/>orders vs ledger vs loyalty"]
  end

  subgraph External
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    OBS["Sentry · uptime monitor · logs/metrics"]
    MAPS["Map tiles<br/>commercial OSM-compatible"]
    SECS["Secret store + scanning<br/>CI secrets · gitleaks"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  API --> MAPS
  RDS --> DSP
  MDB --> FIN
  FIN --> MDB
  MDB --> REC
  REC --> MDB
  API --> OBS
  SECS --> API
```

Key differences from today: one always-on API (two only when needed), Redis in one region serving cache + queue + adapter + rate limits, Mongo transactions (or an outbox) for money writes, an idempotent reconciliation job, a generated API contract, secrets supplied at deploy time and scanned in CI, and observability on the API and all three frontends. Staging mirrors the same diagram with its own database and Redis (P2-15).

### 7.2 Keep or replace, per layer

| Layer | Current | Decision | Why (with numbers) | Effort | Risk |
|---|---|---|---|---|---|
| **Hosting & region** | Render free, `singapore`; frontends on Render static | **Replace tier and confirm region** | Free instances sleep and drop WebSockets (the file says so itself). Always-on removes that failure class for ~$7/month. Region: Chiniot → Singapore RTT ≈ 120–180 ms vs Chiniot → Mumbai ≈ 40–80 ms, and order-create server p50 is ≈ 50–65 ms in-region vs ≈ 0.9–1.1 s cross-region. Co-locate API + Mongo + Redis; choose the region the data services can share (Section 11, D2). | S | Low; a region move needs a maintenance window |
| **Database** | MongoDB Atlas + Mongoose 8, no transactions | **Keep, add transactions/outbox + backups** | The data is document-shaped and the indexes are good. Transactions need a replica set, which Atlas is. Atlas M10+ with continuous backups is the only way to meet the restore drill (RPO 15 min, RTO 4 h). | S (backups) / M (transactions) | Medium: write conflicts; keep transactions short and retry |
| **Cache / queue** | Redis + BullMQ (dispatch timeout only) | **Keep, expand, pay** | Redis already carries the socket adapter and rider locations. Adding promo/finalisation jobs and shared throttling closes the CQ-10/CQ-11 windows without new technology. A paid tier removes the Upstash free-request tuning (PF-11). | S–M | Low: monitor queue depth |
| **Real-time** | Socket.IO + Redis adapter, WebSocket only | **Keep, enable polling, batch fan-out** | The adapter already scales across instances. The defects are configuration and fan-out, not the technology: ~36 location emits/s at a 125-rider fleet grows linearly with fleet × staff tabs. | S | Low |
| **API contract** | Hand-written DTOs + hand-written frontend types | **Replace** | Four confirmed contract bugs (CQ-01/02/03/15) become compile errors; 42 DTO classes become one documented contract; three frontends stop re-declaring shapes. | M–L (5–8 days) | Medium: churn across three frontends; migrate admin first |
| **Observability** | Console logs + `/v1/health` | **Replace/Add** | From zero error tracking, zero request IDs and zero uptime alerts to every 5xx captured with a request ID and an alert within minutes. | M (2–3 days) | Medium: scrub PII from error reports |
| **Maps / tiles** | Leaflet + public OSM tiles | **Keep Leaflet; replace tile source** | Public OSM tiles are best-effort and can be throttled or blocked; a blank map breaks live tracking. A keyed provider costs per 1,000 tiles (free tiers usually cover this volume); the swap is a URL + key. | S (~2 h) | Low–Medium: check offline-caching terms and cost |
| **Push** | FCM, native only, no `google-services.json` | **Keep, complete** | The JS registration is already correct; the missing piece is the Gradle/Firebase file via CI plus device tests. Web push adds the web customer via a service worker. | S | Low: device-matrix testing only |
| **Auth** | Custom JWT + hashed rotating refresh tokens | **Keep, harden** | The primitives are good (argon2, hashed single-use tokens, DB-checked JWT). Adding phone proof, password reset, token-family reuse detection and lockout is cheaper and less risky than a managed auth migration that would lose the custom roles. | M | Medium: OTP may lower conversion; measure it |
| **Backend framework** | NestJS 10 on Express | **Keep** | Guards, DI and module boundaries already carry the domain; a rewrite would not improve latency at ~8 orders/min. | None | Low |
| **Runtime** | Node 20 (EOL April 2026) | **Upgrade to Node 24 LTS** | Security patches resume. Native `argon2` must be rebuilt; Nest 10 and Mongoose 8 support 24. | S (0.5–1 day) | Low–Medium: fall back to 22 if a dependency lags |
| **Frontend stack** | React 18, Vite 5, TanStack Query 5, Zustand 5 | **Keep** | No measured win from replacing; the real problems are eager bundles, duplicated plumbing and missing tests. | S–M | Low |
| **Mobile packaging** | Capacitor 8 | **Keep** | A React Native rewrite would cost months for a map + forms app. | S | Low |
| **Payments** | COD only | **Keep** (business rule) | COD is the product. Online payments stay a later item behind a provider abstraction (P3-01) and must not break COD. | L when added | Medium when added |

---

## 8. Quality strategy

The goal is that money and state bugs are caught by a machine, not by a customer at the door. Today persistence is mocked everywhere (CQ-25) and no test walks the order lifecycle (CQ-26), which is exactly where a mock and MongoDB disagree.

### 8.1 The test layers

| Layer | Tool | What it covers | Where | Gate |
|---|---|---|---|---|
| **Unit** | Jest (API), Vitest (frontends) | Pure logic: money helpers, state machine, pricing, normalisers, reducers. | `apps/api/src/**/*.spec.ts`, `apps/*/src/**/*.spec.ts` | Must pass, no decrease in count |
| **Integration (real Mongo)** | Jest + `mongodb-memory-server` (replset) | The four money paths: concurrent rider claim, OTP attempt cap/lockout, settlement over-payment, delivery finalisation with an injected failure. | `apps/api/src/modules/orders/*.integration.spec.ts`, `riders.settlement.integration.spec.ts` | Must pass in CI (P1-05) |
| **Lifecycle e2e** | Jest + Supertest + ephemeral Mongo/Redis | Create → kitchen → READY → rider accept → OTP deliver → ledger/loyalty/socket assertions. | `apps/api/test/order-lifecycle.e2e-spec.ts` | Must pass in CI |
| **Contract** | Existing `contract.e2e-spec.ts` + generated OpenAPI diff | Routing, guards, DTO validation, RBAC; no drift between spec and code. | `apps/api/test/`, `openapi.json` | Must pass; drift fails |
| **Frontend component** | Vitest + Testing Library | Checkout totals/phone/radius/idempotency, tracking reconnect/terminal states, order pagination, admin settings/promo submit, rider offer countdown. | `apps/customer/src/screens/*.spec.tsx`, `apps/admin/src/pages/*.spec.tsx`, `apps/rider/src/screens/*.spec.tsx` | Must pass; coverage threshold |
| **Load** | k6 | 500 orders/hour for 30 min, browse → order → READY → accept → deliver; socket scenario N riders × M staff tabs. | `tests/load/*.js` | Nightly against staging; p95 budgets |
| **Performance budgets** | Lighthouse CI + bundle-size checks | Customer first screen ≤ 185 KB gzip; rider ≤ 170 KB; admin route ≤ 150 KB; API p95 budgets. | `lighthouserc.json`, `ci.yml` | Fail on regression |
| **Real-device Android** | Manual checklist on Android 10/12/14 | Push with app killed, tap deep link, background GPS 20 min, OTP delivery, offline tracking. | Release checklist | Signed before every store release |
| **Restore drill** | Manual | Restore the latest backup into a scratch DB and verify counts. | `docs/runbook-restore.md` | Quarterly, recorded |

### 8.2 Coverage gates

- API: lines ≥ 80 %, branches ≥ 70 % overall; ≥ 90 % lines on `orders.service.ts`, `riders.module.ts`, `promos.module.ts`, `auth.service.ts`. Start at 60 % in P1-05 and raise in P2-19.
- Frontends: lines ≥ 60 % in P2-19 (raise to 70 % after P2-02/P2-03 tests), with the named screens always above 80 %.
- No coverage gate may be lowered without a written reason in the PR.

### 8.3 Performance budgets enforced in CI

| Metric | Budget | Source |
|---|---|---|
| Order create, server p95 | ≤ 250 ms (in-region) | k6 + API histogram |
| Order create, on-device p95 | ≤ 500 ms | k6 with client RTT factor |
| Menu list p95 | ≤ 80 ms (cached) | k6 |
| Admin board p95 | ≤ 150 ms | k6 |
| Rider location end-to-end | ≤ 500 ms | socket load test |
| Customer first-screen JS | ≤ 185 KB gzip, maps not preloaded | bundle check |
| Rider entry JS | ≤ 170 KB gzip | bundle check |
| Admin per-route JS | ≤ 150 KB gzip | bundle check |
| Error rate under load | < 0.1 % | k6 |

These are targets built on the review's static latency estimate; the first measured run in P2-18 ratifies or tightens them, and once enforced they can only be raised by an owner-approved change.

### 8.4 CI pipeline (target)

1. `pnpm install --frozen-lockfile` on the pinned Node version (20 today; 24 after P2-17).
2. `pnpm lint`, `pnpm typecheck`.
3. `pnpm test` (unit) + the integration specs + the contract e2e + the lifecycle e2e.
4. Frontend tests with coverage; bundle-size check.
5. `pnpm build` all workspaces.
6. `pnpm audit --prod`, gitleaks, CodeQL, Docker build.
7. Deploy to staging; run the staging smoke script.
8. Manual approval → production (Render `autoDeploy: false` stays).

### 8.5 Test data and flakiness policy

- Integration tests use factories (a seeded restaurant, a customer, two riders with known locations, a menu with finite stock) and never production data.
- Every test uses a fresh database name per file; no shared state.
- No arbitrary sleeps: wait on conditions.
- A flaky test is quarantined within a day with an owner and a fix date, never skipped silently.
- Mongo and Node versions are pinned so a driver change cannot silently alter `$gte`/matched-count semantics.
