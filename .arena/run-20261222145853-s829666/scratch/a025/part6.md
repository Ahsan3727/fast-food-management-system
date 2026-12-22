---

## 7. Architecture and technology

### 7.1 Target architecture

```mermaid
flowchart LR
  subgraph Clients
    CW["Customer web<br/>React 18 + Vite"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React 18 + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS"]
  end

  subgraph Edge
    CDN["Static hosting<br/>SPA rewrites + security headers"]
    API["NestJS API<br/>REST /v1 + Socket.IO<br/>Render Starter · always on"]
  end

  subgraph Data
    MDB[("MongoDB Atlas<br/>replica set · M10+<br/>continuous backup")]
    RDS[("Redis<br/>cache · BullMQ · socket adapter · throttler")]
  end

  subgraph Workers
    WK["Dispatch worker"]
    OUT["Outbox processor +<br/>nightly reconciliation"]
  end

  subgraph External
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    TILES["OSM-compatible tiles<br/>MapTiler / Stadia / self-hosted"]
    OBS["Sentry · uptime monitor · pino logs"]
    SECS["GitHub secrets + Render env group<br/>gitleaks in CI"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  API --> TILES
  RDS --> WK
  WK --> FCM
  MDB --> OUT
  OUT --> MDB
  OUT --> FCM
  API --> OBS
  SECS --> API
```

What changes versus today: one always-on API; API, Atlas and Redis in the same region; transactions and an outbox for money writes; Redis for cache, queue, socket adapter and rate limits; a reconciliation job; secrets supplied at deploy time and scanned in CI; Sentry and uptime monitoring on the API and the three frontends. The mobile apps stay Capacitor, and the customer web app gains a service worker. The domain design (state machine, atomic claim, OTP cap, signed settlement QR) is kept.

### 7.2 Keep or replace, layer by layer

| Layer | Decision | Why, with numbers | Migration effort | Risk |
|---|---|---|---|---|
| **Backend framework** | **Keep** NestJS 10/11 modular monolith | No measured latency or cost win from a rewrite at ~8 orders/min; guards, DI and modules already carry the domain. | None now; S for the Nest 11 upgrade with Node 24. | Low. |
| **Runtime** | **Replace/upgrade** Node 20 → Node 24 LTS (22 fallback) | Node 20 is EOL since April 2026: zero security patches today. | S (½–1 day): `Dockerfile`, `ci.yml`, `engines`, `.nvmrc`, rebuild `argon2`. | Low–Medium: native addon must build; fallback 22. |
| **Database** | **Keep** MongoDB Atlas + Mongoose 8, add transactions and backups | The data is document-shaped and the indexes are good. Transactions need a replica set, which Atlas already is. M10+ costs about US$57/month at list price and adds continuous backups (confirm in console). A Postgres move is a multi-week rewrite with no measured win. | S for backups; M for transactions/outbox. | Medium: transaction retries and write conflicts must be handled. |
| **Cache/queue** | **Keep, expand** Redis + BullMQ | Already used for dispatch timeouts and the socket adapter. A paid tier removes the 500k/day free limit (PF-11) and lets Redis hold the menu cache, throttler and config invalidation. | S–M. | Low: watch queue depth. |
| **Real-time** | **Keep** Socket.IO + Redis adapter | The adapter is wired and scales across instances. The problems are the WebSocket-only restriction, room leaks and fan-out, not the technology. | S (enable polling, batch fleet snapshots, room leave). | Low. |
| **API contract** | **Replace practice**, not code: `packages/shared-types` Zod is the single contract; `nestjs-zod` DTOs; infer frontend types | Closes ST-03, CQ-18 and the class behind CQ-01/02/03/15. Cheaper than OpenAPI codegen for 42 DTOs and 3 frontends, and gives runtime validation on both sides. Swagger can still be exported for docs. | M–L (5–7 days), module by module. | Medium: `nestjs-zod` compatibility; keep class-validator until each module is migrated. |
| **Frontend frameworks/state** | **Keep** React 18 + Vite + TanStack Query + Zustand | No replacement fixes a finding; extract the shared client instead (P2-08). | S–M. | Low. |
| **Mobile packaging** | **Keep** Capacitor 8 | A React Native rewrite costs months and fixes nothing on the list. | S (push/GPS configuration). | Medium: Android background restrictions, tested on real devices. |
| **Maps** | **Keep Leaflet, replace tile source** with a commercial or self-hosted OSM-compatible provider | Public OSM tiles are best-effort and can be throttled or blocked, which blanks the tracking map. Cost is $0 on free tiers for small volume, then metered per 1,000 tiles (confirm the provider's price). | S (~2 hours: tile URL + key + attribution). | Low–Medium: provider lock-in is low (URL swap); check offline-cache terms for riders. |
| **Push** | **Keep FCM**, complete native configuration, add web push | The JS code exists; the missing `google-services.json` is the blocker. | S–M. | Low: device-matrix testing only. |
| **Auth** | **Keep** custom JWT + refresh rotation, harden | The primitives (argon2, hashed single-use refresh, DB-checked JWT, Helmet, CORS allowlist) are good. A managed provider would lose the custom roles and add lock-in. | M. | Medium: OTP changes customer UX; device trust limits the friction. |
| **Observability** | **Add** Sentry + pino + request IDs + uptime + metrics | From 0 error tracking, 0 request IDs and 0 alerts to every 5xx captured and an alert within minutes. Cost ~$0–26/month at this scale. | M (2–3 days). | Medium: PII in error reports; scrub in `beforeSend`. |
| **Search** | **Keep** MongoDB, add Atlas Search | Substring semantics must stay ("chick" → Chicken Burger), and regex cannot use an index. Atlas Search is available on M10+; the exact cost is included in the cluster tier at this scale (confirm). | M. | Low–Medium: index deployment step; keep regex behind a flag. |
| **Payments** | **Keep** COD; Phase 3 provider abstraction | Business rule. | L when added. | Medium when added: reconciliation, refunds, webhooks. |
| **Hosting and region** | **Keep** Render for now, upgrade to Starter; **co-locate** API, Atlas and Redis in Singapore (or the same region Render serves) | Chiniot → Singapore is ~120–180 ms RTT; cross-region DB hops are ~50 ms each versus ~2 ms in-region. With 9–21 serial DB round trips in order creation, co-location saves roughly 450–1,050 ms per order. Render has no India region, so moving only part of the stack would be worse. Cost: about US$7 (API) + US$57 (Atlas M10) + ~US$10 (Redis) ≈ US$75/month, plus optional Sentry/maps. Re-measure after co-location; only consider a Mumbai-capable host (for example Fly.io if it has one) if p95 still misses the budget. | S (1 hour) + a window if Atlas moves. | Low–Medium: cost, plus downtime during an Atlas move; keep the old cluster readable for 7 days. |

**Explicitly rejected:** a Postgres move, a React Native rewrite, microservices, a gateway rewrite, and moving the whole stack to a new host before measuring. Each costs weeks to months and none closes a top-ten finding.

---

## 8. Quality strategy

The target is not "more tests"; it is **tests that would catch the failures that lose money, orders or trust**, plus gates that keep the evidence true.

### 8.1 The test pyramid

| Layer | Tool | What it proves | Where | Gate |
|---|---|---|---|---|
| Unit | Jest (API), Vitest (frontends) | Pure logic: pricing, state machine, OTP compare, normaliser, `isSoldOut`, QR signing, date helpers | Next to the source (`*.spec.ts`) | Must pass; coverage counts toward the gate |
| Integration | Jest + `mongodb-memory-server` (replica set) | Mongo semantics that mocks cannot show: atomic claim, OTP `$lt` cap, settlement `$gte`, transaction rollback, promo refund, presence expiry | `apps/api/test/integration/` | Must pass on every PR |
| Contract | Jest + the real `ValidationPipe` | Every frontend payload the app can send is accepted (or rejected for the right reason), and the shared schema matches the DTO | `apps/api/test/contract.e2e-spec.ts` + a drift test | Must pass |
| Lifecycle E2E | Jest (API) | The whole order: create → accept → prepare → ready → rider accept → pick up → OTP deliver → ledger, loyalty, promo and emitted events | `apps/api/test/order-lifecycle.e2e-spec.ts` | Must pass on every PR |
| Component | Testing Library + Vitest | The screens where money and identity are shown: Checkout, TrackOrder, Orders, admin StoreAndPromos, rider offer sheet | `apps/*/src/**/*.spec.tsx` | Must pass |
| Load | k6 | 500 orders/hour with p95 within budget | `tests/load/` | Nightly on staging; smoke (10 orders) on PR |
| Device | Manual checklist | Push with the app killed, background GPS, OTP flow, offline tracking | `docs/operations/device-matrix.md` | Before every release |

### 8.2 Integration tests against real Mongo

Use `mongodb-memory-server` configured as a single-node replica set so transactions work, and pin its version. Keep the existing unit tests. The mandatory specs are:

1. `rider-claim.int-spec.ts` — two concurrent accepts; exactly one wins; the loser gets a friendly conflict; no rider ends with two active orders.
2. `otp-lockout.int-spec.ts` — five wrong codes lock, a sixth is rejected without a write, re-dispatch resets to zero, and an admin override is audited.
3. `settlement.int-spec.ts` — over-payment is rejected by `$gte`; a double tap settles once; a reused QR returns `alreadySettled`; a tampered QR is rejected.
4. `delivery-finalisation.int-spec.ts` — the order, rider ledger, loyalty and outbox all commit or none; a forced failure mid-way leaves nothing partially written; a retry is idempotent.
5. `order-create.int-spec.ts` — duplicate idempotency returns the same order; out-of-range pin rejected; stock underflow rejected; cancelled order restores stock/points/promo.
6. `promo-refund.int-spec.ts` and `presence-expiry.int-spec.ts`.

### 8.3 The lifecycle E2E scenario

One test that seeds a restaurant, menu with stock, a rider and a customer, then: quote → create (assert total, order number, stock decrement) → kitchen transitions → READY (assert offer event) → rider accept (assert assignment) → PICKED_UP → deliver with the OTP (assert DELIVERED, `deliveredAt`, ledger +1000, loyalty +points, payment collected) → rate (assert averages) → reorder. It also asserts the socket events captured on a fake gateway. It fails on any regression in the state machine or its side effects.

### 8.4 Frontend component tests

- **Checkout:** loyalty points slider shows the server total; out-of-radius pin blocks submit; phone formats accepted/rejected; a promo while signed out opens the modal; a 409 price change shows old vs new.
- **Tracking:** snapshot renders status, ETA and OTP; a socket disconnect shows "Reconnecting"; a reconnect refetches; a terminal status shows the closing card.
- **Orders:** pagination reaches beyond 50; rating displays after submit.
- **Admin settings/promos:** every field saves; a 16 km value is not editable; a capped promo shows used/limit.
- **Rider offer sheet:** countdown from `expiresAt`; expired closes; accept calls the endpoint once.

### 8.5 Load tests

k6 scenario with three virtual user types (browser 60%, orderer 30%, rider 10%): browse and search, quote and create (with a realistic 3-item cart), kitchen transitions, rider accept/pickup/deliver. Thresholds: `http_req_duration{name:order_create} p(95) < 250ms` (server), `http_req_failed < 0.1%`, `checks > 99.9%`, and a custom `order_success` rate > 99.5%. Run 30 minutes at 500 orders/hour against staging, commit the report to `tests/load/reports/`.

500 orders/hour is a **stress target, not a plausible single-restaurant peak**. The review's capacity model shows the rider fleet and the kitchen, not the API, are the real limits (about 125 riders at a 15-minute round trip for 500 orders/hour). The load test exists to prove the API and the database are not the bottleneck, and the rider/kitchen numbers are what the owner plans shifts with (P3-04).

### 8.6 Real-device Android tests

Two physical devices (one Android 13–14, one 15+; ideally the riders' own phone models), on the internal testing track: cold start, offline start, push with the app killed, deep link, background GPS with the screen off for 30 minutes, battery drain measured, OTP delivery, and a full order placed by a real rider. Results go in `docs/operations/device-matrix.md` with device, OS and pass/fail.

### 8.7 Coverage gates and performance budgets in CI

| Gate | Threshold | Tool |
|---|---|---|
| API coverage | lines ≥ 70%, branches ≥ 60% | Jest `--coverage` |
| Frontend coverage | lines ≥ 60% (raise 5 points per phase) | Vitest `--coverage` |
| `any` budget | ≤ 20 in source | ESLint |
| Bundle gzip | customer ≤ 180 KB, rider ≤ 180 KB, admin ≤ 220 KB initial JS | `size-limit` |
| First screen | LCP ≤ 2.5 s on a simulated mid-tier mobile, Lighthouse performance ≥ 85 | Lighthouse CI |
| API latency | k6 thresholds (8.5) | k6 |
| Security | gitleaks clean, `pnpm audit --prod` no high/critical | CI |
| Build | all apps + Docker image build | CI |

### 8.8 Manual test charters for the pilot

Five charters run before go-live and during the pilot: (1) place an order on a phone with a flaky network; (2) place an order, kill the app, reopen and track; (3) rider completes with OTP and a short cash amount; (4) admin re-dispatches a failed delivery; (5) admin settles a rider by QR and reconciles the ledger. Each has a pass/fail line in the go-live checklist (section 10).
