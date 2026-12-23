# FastFood Delivery Platform — Implementation Plan to 10/10

**Project:** `D:\fast-food-management-system` · pnpm + Turborepo monorepo · TypeScript strict
**Baseline:** `REVIEW_REPORT.md` (87 findings, overall 5.9/10) and `CUSTOMER_EXPERIENCE.md` (14 customer-facing problems)
**Code state checked:** HEAD is `334e9ed`, and `git diff --name-only 6a62b15..334e9ed -- apps packages` is empty (the newer commits touch no application source), so no application source changed since the reviewed commit and every source finding in the review is still open. Each Critical/High claim in this plan was re-checked against the identifier in the code, not the line number.
**What this plan is:** a build order, not a rewrite. It keeps NestJS, MongoDB/Mongoose, Redis/BullMQ, Socket.IO, React/Vite, Capacitor, Leaflet and COD. Every "replace" decision in section 7 carries a benefit, an effort and a risk.

---

## Assumptions

These are the readings I had to take. Change one and the affected packages change, nothing else.

1. **"10/10" is a re-review score, not a feeling.** The judge of success is an independent review using the same method as `REVIEW_REPORT.md`: read the code, check each claim against source, score the five areas. So every target in section 2 is written as evidence a reviewer can see in the repository, in CI output, or in an operations record.
2. **The team is 1–2 developers plus the owner, and the owner can make business decisions** (SMS cost, hosting cost, whether OTP is required). Effort sizes follow the review: S ≤ ½ day, M = 1–3 days, L > 3 days or a multi-week migration.
3. **The fixed business rules are constraints, not options:** one restaurant in Chiniot, 15 km delivery radius, cash on delivery only, rider cash ledger and settlement, 6-digit doorstep OTP, Leaflet + OpenStreetMap-style maps, FCM push, money as integer paisa with server-side pricing. No package in this plan changes them. Online payments appear only in Phase 3 as an optional provider behind an abstraction.
4. **`.env` files and `fast-food-management-system.zip` are never read.** `SEC-19` is handled by assuming the values are live, rotating them and purging the archive. The plan only refers to the archive by name.
5. **The review is the newest authoritative document.** Where `AUDIT_AND_ROADMAP.md` or `PROJECT.md` disagree, the review (which checked the code) wins; where the review and the code disagree, the code wins. `CUSTOMER_EXPERIENCE.md` is used for the journey, screens and states, with the review's newer reading for the delivery radius.
6. **"Public launch" means unsupervised customer traffic**, not a supervised pilot. A supervised pilot can start after Phase 1; the plan's go-live checklist (section 10) is for public launch.
7. **Redis is part of production but is never the only copy of a fact.** It is required for the socket adapter, shared rate limits, dispatch accelerators and caching, but every durable fact it helps process (an offer waiting for a rider, an outbox job, a checkout claim, the checkout identity lease) also lives in MongoDB and is rebuilt from there after a Redis loss (§9.4). The checkout identity lease is a Mongo document with Redis as an optional fast path, so a Redis outage can never allow two different-key checkouts (§3.0, §9.6). The single-process in-memory fallback stays for local development only.
8. **Cost figures** are planning estimates in USD, from list prices at the time of writing; the owner should confirm them in each provider's console before committing.

---

## 1. Executive summary

The platform's domain core is strong: server-authoritative pricing in integer paisa, an explicit order state machine, atomic rider claim, a capped delivery OTP, an authoritative rider cash ledger and an HMAC-signed settlement QR. The problems are all at the edges: one leaked-credential archive, a passwordless customer identity, a delivery-completion path that is not atomic with cash and loyalty, several frontend/backend contract mismatches, missing backups/monitoring, and hosting that sleeps.

The plan's shape is therefore: **close the irreversible risks first, make the money path exactly-once, make the customer loop trustworthy in every failure state, then earn the remaining points in performance, contract, tests and operations.**

| Area | Now | Target | What gets it to 10 |
|---|---|---|---|
| **Code quality** | 7.0 | 10 | One generated API contract (no more hand-written types on both sides); money and auth paths covered by integration tests against real Mongo; no source file over 400 lines with an empty size allowlist; one canonical name per concept; a documented `any` budget with a lint ratchet; zero known cross-layer contract bugs. |
| **Structure** | 7.0 | 10 | Staging environment; docs regenerated from the current commit; a migration ledger; no committed build output or archive; one env schema per app; a one-page README; module folders split by Nest convention. |
| **Performance** | 6.5 | 10 | API, Mongo and Redis in one region close to Chiniot; order-create round trips cut from 9–21 to ≤ 10; menu cached; light board DTOs; lazy-loaded map screens; p95 budgets enforced in CI and monitoring; a 500 orders/hour load test that passes. |
| **Security** | 4.5 | 10 | Secrets rotated and purged with scanning in CI; customer identity verified; delivery finalisation atomic and reconciled; complete auth lifecycle with independent device trust; backups with a rehearsed restore; monitoring and audit log; security headers; dependency/container scanning; Node LTS. |
| **Market readiness** | 5.5 | 10 | The complete customer journey with every loading/empty/offline/error state; rider and admin flows at the same depth; push and background GPS proven on real Android devices; production map tiles; a runbook, a go-live checklist, and owner decisions recorded and made. |

**Headline: 5.9 → 10.0.** Thirteen findings are Critical or High and form the launch gate (3 Critical: `SEC-19`, `SEC-01`, `CQ-11`; 10 High: `CQ-01`, `CQ-02`, `CQ-03`, `ST-04`, `ST-11`, `IN-02`, `PF-01`, `SEC-02`, `SEC-03`, `SEC-04`). The other 74 findings and the 14 customer problems are what separate "safe to launch" (about 8/10) from 10/10.

### The Golden Loop: the smallest complete version that actually works

Before widening to every screen and every report, the plan keeps one complete loop working end to end, and extends it one step at a time:

> **A customer places one order → the kitchen sees and accepts it → a rider is offered, accepts and delivers it → the 6-digit OTP closes it → cash lands in the rider ledger exactly once → the admin settles it → a reconciliation report proves the books balance.**

Every work package keeps that loop green. The loop is tested against the failure modes first (double submit, a second tab, network drop, app kill, API crash mid-order, rider reassignment, cash mismatch), because those are the cases that lose money or trust. Only then does the plan add promos, loyalty, analytics, multi-device push and the rest.

### Order of attack, and why

1. **Week 1: stop irreversible harm.** Rotate the leaked credentials (`SEC-19`) and start the customer identity work (`SEC-01`). Both are exploitable before any feature work matters.
2. **Weeks 2–3: make production real, in parallel.** Always-on hosting, one region, paid Redis, Atlas backups, Sentry/uptime, staging, the map tile provider (`PF-01`, `PF-11`, `PF-15`, `SEC-03`, `SEC-04`, `ST-02`), because every later package (tests, load tests, restore drills, a trustworthy map) needs a real environment.
3. **Weeks 2–6: verify identity, then make money exact.** The limited-session scope guard on HTTP and Socket.IO, with pre-verification orders owned by the session rather than the account (`SEC-01`, `CQ-15`), the test harness (`CQ-25`–`CQ-27`), then delivery completion, rider ledger and loyalty as one atomic unit with an outbox and a nightly reconciliation (`CQ-11`, `CQ-09`, `CQ-10`), and the admin contract and radius bugs that block normal operation (`CQ-01`, `CQ-02`, `CQ-03`, `ST-11`).
4. **Weeks 4–8: make the customer loop trustworthy.** Every state, every failure, every screen (`CQ-04`–`CQ-08`, `IN-01`, `IN-04`, `IN-05`, `IN-07`, `IN-08`, and the customer problems not closed earlier: `CE#1`–`#3`, `#5`–`#13`), with the generated contract (`ST-03`) built alongside.
5. **Weeks 7–9: rider/dispatch/auth/mobile closure.** Offer TTL, presence, OTP reset, polling fallback (`IN-03`, `IN-06`, `IN-10`, `IN-11`, `CQ-12`); password reset and token-family reuse detection (`SEC-02`, `SEC-05`, `SEC-06`, `SEC-07`); push and background GPS on real devices (`ST-04`, `IN-02`, `IN-13`).
6. **Weeks 9–12: depth.** The abuse limits that a client cannot reset by rotating its device id (`WP-02b`, after identity is stable), performance work and budgets, socket consolidation, web push, code-quality burn-down, remaining security, docs.
7. **Month 5+:** market-leading items (SLOs, smart dispatch, optional online payments, offline maps, kitchen printing) only after the go-live checklist is fully green.

### What "done" looks like for the owner

- A returning customer must prove the phone is theirs before seeing order history, addresses or loyalty — but a first order still takes under two minutes.
- The cash shown at the door always equals the total on the tracking screen, and the rider ledger always matches the delivered orders.
- Killing the customer app, the rider app, or the API server in the middle of an order never loses the order or shows a wrong status.
- Two tabs, a double tap or a retry after a timeout still create exactly one order.
- A failed delivery stays visible to the customer and to the admin until it is delivered or cancelled.
- Every admin form saves, every promo can be created, and the delivery radius cannot be changed past 15 km from the panel or from a stale database row.
- The tracking map works in production (no public-tile dependency), and a restore from backup and an intentional outage drill have both been done and recorded.

---

## 2. What "10/10" means

A re-reviewer scores by the same method as `REVIEW_REPORT.md`: evidence in the code and configuration. Below is the objective evidence the plan aims to produce for each area, and the packages that produce it. "Zero Critical/High" is a gate for every area, so it is stated once here: **all 3 Critical and all 10 High findings are closed, with tests that would fail if they regressed.**

### 2.1 Code quality → 10

| Evidence a re-reviewer can check | Produced by |
|---|---|
| The four known cross-layer contract bugs (`CQ-01`, `CQ-02`, `CQ-03`, `CQ-15`) have regression tests that use the real `ValidationPipe`, and the API contract is generated from one source so the next mismatch is a compile error. | WP-04, WP-02, WP-13 |
| Money and state paths (rider claim, OTP cap, settlement `$gte`, delivery finalisation, promo consume/refund) are tested against real MongoDB semantics, not mocks. | WP-12, WP-03 |
| Every order path is safe for a session-owned order (`customerId: null`): rider accept, pickup, deliver, rate, cancel, OTP read, admin enrich, kitchen ticket and rider call all pass an integration test, and no direct `customerId.toString()` exists outside the one owner helper. | WP-02 |
| The checkout idempotency claim is crash-safe (pending/completed with a lease) and a fault-injection test proves it. | WP-03, WP-12 |
| One lifecycle e2e test walks create → kitchen → rider accept → OTP deliver → ledger → loyalty → socket events. | WP-12 |
| No hand-written source file over 400 lines (ESLint `max-lines`: error at 400, warn at 250, new files ≤ 250) with an empty size allowlist; `orders.service.ts` (1,187 lines today) split into four cohesive services, the API mega-modules split by Nest convention, and the largest frontend screens split into hooks and section components; `max-lines-per-function` 80 and `complexity` 15 for new code. | WP-17 |
| One canonical name per concept (`usageLimit`; the rider-location events documented as the real triple `rider:location` (client→server), `rider:location:update` (server→order room) and `rider:locations:update` (server→admin fleet); one `POST /menu` route), with a naming note in the review checklist. | WP-17, WP-04 |
| The `any` count is ratcheted: `@typescript-eslint/no-explicit-any` is a warning with a per-directory budget that can only go down; socket payloads and API responses typed from `shared-types`. | WP-17 |
| No dead dependencies (`pino` either wired or removed), no dead code branches, and every `TODO` in a money/auth path either done or linked to an issue. | WP-17 |
| API coverage gate enforced in CI (lines ≥ 70 %, branches ≥ 60 %, money/auth modules ≥ 90 %); frontends ≥ 60 % lines. | WP-12 |

### 2.2 Structure → 10

| Evidence | Produced by |
|---|---|
| A staging environment (API + static sites + separate Mongo/Redis) and a documented promotion path dev → staging → prod. | WP-05 |
| `PROJECT.md` and the audit are regenerated from the current commit; `CUSTOMER_EXPERIENCE.md` remains the journey source; no stale "removed" claims. | WP-19 |
| No `fast-food-management-system.zip`, no committed `dist/` trees; `git ls-files` contains only source and intentional assets. | WP-01 |
| A migration ledger (`migrate-mongo` or equivalent) and every schema change delivered as an ordered migration, including the stored-settings clamp. | WP-19, WP-04 |
| One documented env schema per app, with generated examples and explicit `envFilePath` resolution; no Lahore coordinates, no legacy SMS questions. | WP-19 |
| A root `README.md` (what it is, how to run, who owns it) and a `LICENSE`. | WP-19 |
| Node version pinned (`.nvmrc`), Prettier config present, per-package test dependencies declared. | WP-19 |

### 2.3 Performance → 10

| Evidence | Produced by |
|---|---|
| API, Mongo and Redis in one region; the region is documented. Client RTT to the API is roughly 40–80 ms (India region) instead of 120–180 ms (Singapore), measured from Chiniot on a real device. | WP-05 |
| Order create server p95 ≤ 250 ms (in-region), on-device p95 ≤ 500 ms; menu list p95 ≤ 80 ms; admin board p95 ≤ 150 ms; rider-location end-to-end ≤ 500 ms. Histograms exist per endpoint and CI fails if the load-test budget is exceeded. | WP-15, WP-20a, WP-20b |
| Order creation is ≤ 10 round trips for a 3-item cart (aggregated pre-checks, one `bulkWrite` stock reserve, cached menu, counter, transaction). | WP-15, WP-03 |
| Menu reads are cached in Redis (30–60 s, invalidated on admin write), and the admin board uses a light DTO and active-only query instead of 100 full documents. | WP-15 |
| Customer initial JS ≤ 180 KB gzip and rider entry ≤ 180 KB gzip (maps lazy; rider entry measures 205.7 KB today, so the cut is ≥ 26 KB), admin initial ≤ 200 KB; no map chunk modulepreloaded before first paint; splash is hidden when ready, fonts are local. | WP-14 |
| The socket server accepts polling as fallback; admin fleet updates are batched; rooms are left on unmount; `join:order` is throttled. | WP-08, WP-15 |
| A k6 scenario (browse → order → READY → accept → deliver) passes at 500 orders/hour with error rate < 1 % and the budgets above. | WP-20a, WP-20b |

### 2.4 Security → 10

| Evidence | Produced by |
|---|---|
| No secret in git history: the archive is purged, every key it contained is rotated, gitleaks/trufflehog is green on the full history in CI, and push protection is on. `.dockerignore` excludes archives. | WP-01 |
| A returning customer cannot see order history, addresses or loyalty by typing a phone number, cannot read the tracking or OTP of an existing order over HTTP **or Socket.IO**, cannot place an order that consumes another account's order slots, history or push targets, and cannot redirect another device's push: a limited session is deny-by-default on every HTTP route (a route-enumeration test proves it) and on every socket room and event (a socket-scope test proves it), pre-verification orders belong to the session and not the account, order reads are scoped to the placing session, push tokens are per device, and checkout/guest/API share one phone normaliser. | WP-02 |
| A customer who clears app data, reinstalls or switches browser can still reach an active order: verifying the contact phone claims every unclaimed order with that number into the account, the recovery endpoints return a tracking-only session for an order number plus an OTP to the order's contact phone (a mistyped number goes through the audited staff correction path), and a reinstalled app tracks by polling even when its old push token is dead. | WP-02, WP-11 |
| COD order flooding is bounded by counters that a client cannot reset by rotating its device id: per normalised contact phone `maxActiveCodOrders` active and 5 per 24 h (for limited sessions; a verified session is exempt and a limited one clears it by verifying the number, which an attacker cannot do), per IP 5/min, 20/hour and 50/day on order create, per device 10/day, a captcha on guest sign-in after repeated attempts from one IP, an admin blocklist and a global ordering kill switch; an automated test rotates device ids and still hits the caps. | WP-02b |
| Device trust is an independent record keyed by `(userId, deviceId)`, proven by a hashed device token kept in Android Keystore-backed storage (no device trust on web), with a sliding 90-day expiry and explicit revocation; a 7-day refresh-token family expiry does not force an OTP on a trusted device. | WP-02, WP-06 |
| Delivery completion is atomic with the rider ledger and loyalty, cannot complete for an amount different from the order total without an audited admin override, the ledger records the cash actually collected (a shortfall is a customer receivable or an explicit rider debit, never silent rider debt), an outbox exists, and a nightly reconciliation report shows zero unexplained differences. | WP-03 |
| Password reset/change exists for staff/riders/admins; self-suspension and last-admin suspension are rejected; refresh-token reuse revokes the family and raises an alert; the settlement QR uses its own secret. | WP-06 |
| Backups: Atlas M10+ continuous backups (or scheduled `mongodump` to object storage), a documented restore drill, and a quarterly test. RPO ≤ 15 min, RTO ≤ 4 h. | WP-05 |
| Monitoring: Sentry on API + 3 frontends, pino with request IDs, uptime check on `/v1/health`, latency/5xx/queue-depth metrics, alerts to the owner. | WP-05 |
| An append-only `AuditLog` for salary, staff, suspension, settlement and settings changes. | WP-18 |
| Security headers (CSP, HSTS, X-Frame-Options) on the static sites; magic-byte upload validation; HMAC-peppered OTP storage; settlement QR nonce/single use; identifier-based login backoff; `pnpm audit`, Dependabot, CodeQL, gitleaks and a Docker build in CI; Node 24 LTS. | WP-18, WP-19 |
| Redis-backed HTTP throttle storage so limits do not multiply per instance; the durable abuse counters (WP-02b) are in Mongo. | WP-15 |

### 2.5 Market readiness → 10

| Evidence | Produced by |
|---|---|
| Every one of the 10 customer journey stages has loading, empty, offline and error states listed in the stage-state matrix (§3.2). Where a state cannot exist it is justified in the row instead of skipped: Stage 6 "empty" is the idle form with no order in flight (an empty cart is redirected at Stage 4), and Stage 8 "empty" is the no-code-yet state before `PREPARING`, with a rider who has no active order landing on the dashboard. Every row maps to a named test in WP-12, screens and journey stages alike, including the rider-side Handover tests; a checklist in `docs/TESTING.md` records stage × state → test name, and removing a listed test fails CI. | WP-09, WP-11, WP-12 |
| Push works in the Android builds (FCM file injected in CI; a notification is received and tapped on a real device), and background GPS streams with the screen off. | WP-07 |
| The live board shows every active order and an Exceptions column (`DELIVERY_FAILED`, `REJECTED`, stale unassigned); store settings changes reach open customer sessions. | WP-10 |
| Offer expiry is one server-sent TTL; stale riders auto-offline; a re-dispatched order is not blocked by an old OTP counter. | WP-08 |
| Production uses commercial or self-hosted OSM-compatible tiles with attribution, and a tile failure shows a fallback instead of a blank tracking map. | WP-05b |
| An incident runbook exists and has been exercised once; the go-live checklist (section 10) is fully green; owner decisions (section 11) are recorded. | WP-05, WP-18 |
| Play Store release process documented and rehearsed (signed AAB from CI, internal testing track, staged rollout). | WP-07 |

### 2.6 Evidence map at a glance

| Area | Primary packages | Supporting packages |
|---|---|---|
| Code quality | WP-12, WP-13, WP-17 | WP-03, WP-04 |
| Structure | WP-01, WP-05, WP-19 | WP-13 |
| Performance | WP-05, WP-14, WP-15, WP-20a, WP-20b | WP-03, WP-08 |
| Security | WP-01, WP-02, WP-03, WP-05, WP-06 | WP-02b, WP-11, WP-18 |
| Market readiness | WP-05b, WP-07, WP-09, WP-10, WP-11 | all Phase 1 + WP-20a/WP-20b to WP-26 |

---

## 3. Target customer experience (most important section)

### 3.0 Three invariants that outrank every feature

The customer journey is designed around surviving the worst moment first: a dropped network, a killed app, a second tab, or a restarted server in the middle of an order. Three invariants are non-negotiable and every stage below is checked against them.

1. **The order is never lost and never duplicated.**
   - `POST /v1/orders` is exactly-once per checkout attempt. The client key is `sha256(canonicalPayloadHash + ':' + checkoutDraftId)`; the server prefixes its own identity id (the account for a verified session, the session's guest identity otherwise), so one client can never collide with another identity's claim. The draft `{draftId, payloadHash, updatedAt, completedOrderId?}` is persisted in `localStorage`/IndexedDB under `ff:checkoutDraft:<deviceId>` (not `sessionStorage`, which is per tab), so a reload, a retry after the 15 s axios timeout, or a second tab reads the same draft and derives the same key. Submission is serialised across tabs with the Web Locks API (`ff:checkout:<deviceId>`, with a localStorage lease fallback where Web Locks is unavailable) and, on the server, by a Mongo lease `checkout_locks { _id: identityId, token, orderId?, expiresAt }` (a conditional `findOneAndUpdate` upsert, released by token compare; the Redis `checkout:lock:<identityId>` is only a fast path). The order-creation transaction writes `orderId` onto the lease (conditional on `token`) in the same commit as the order insert, so the lease can name the order once one exists. A concurrent tab never creates a second order: it gets `409 CHECKOUT_IN_PROGRESS { retryAfterMs, orderId? }`. When `orderId` is present the UI links to the in-flight order; when it is absent (the first submission is still inside its transaction) there is nothing to link yet, so the UI shows "Still placing your order…" and polls the same idempotency key (or `GET /orders/my?status=active`) until the claim resolves, instead of inventing an ID or starting a new order. The active-COD cap (`maxActiveCodOrders`, the admin setting, default 2) is not a duplicate guard: it permits that many orders by design.
   - The server keeps the key in a dedicated `order_idempotency` collection `{ _id: sha256(identityId + ':' + key), identityId, state: 'pending' | 'completed', leaseId, leaseUntil, orderId?, createdAt, expiresAt }` with a TTL index on `expiresAt` (24 h), not on the order document.
     - A **completed** claim inside the window returns its stored order.
     - A **pending** claim with a live lease returns `202 { status: 'in_progress', retryAfterMs }`; the client retries the same key with backoff and never creates a new one.
     - A **pending** claim with an expired lease is taken over by a conditional `findOneAndUpdate({ _id, state: 'pending', leaseUntil: { $lt: now } }, { $set: { leaseId: '<new uuid>', leaseUntil: now + 30 s } })`, so exactly one retry wins.
     - The order insert and the claim completion (`{ state: 'completed', orderId }`, conditional on `leaseId` being the lease this request took) commit in **one Mongo transaction with a fencing check**: if the completion matches 0 documents the transaction aborts and the order insert rolls back, so a request that stalled past its lease can never insert a second order after another request took over. A crash still leaves either both writes or a pending claim that expires within 30 s, never a claim with no order.
      - As a second guard, the order carries `checkoutClaimId` with a unique partial index, so two inserts from the same claim are impossible even if the fencing check were wrong. A legitimate repeat order uses a new claim and is unaffected.
     - An expired claim is conditionally deleted before a new insert (the TTL monitor runs every 60 s), and the lookup checks `expiresAt` as well as the TTL index.
   - The order's own `idempotencyKey` field is audit-only.
   - If the customer changes the payload (promo, address, items), the UI first shows "You already have an order in flight" with a link to it when the lease knows the order ID, or a wait notice while the current submission is unresolved.
   - **Draft lifecycle (one rule, tested):** the draft is never rotated while a submission is unresolved. A network error or timeout retries the same `draftId`. When the order response arrives the client writes `completedOrderId` under the same `draftId` before navigating to tracking; a new `draftId` is generated only on the next checkout entry or the next cart change. If the response was lost, reopening checkout sees no `completedOrderId`, retries the same key, and the completed claim (or the active-order list) returns the same order; only then is the draft rotated. A draft older than the 24 h claim window is discarded and replaced. This is what makes both acceptance cases true: the same cart ordered again after success creates a new order, and a kill between submit and response returns the first one.
   - The active-order banner on Home and the tracking screen are both fed by `GET /v1/orders/my?status=active`, where `active` is derived from `STATUS_META` in `packages/shared-types` (the single source: `ACTIVE_ORDER_STATUSES` is generated from the entries with `isActive`). `DELIVERY_FAILED` is non-terminal (it returns to `READY` or is cancelled), so its `isActive` becomes `true` (`packages/shared-types/src/enums.ts:179-184` says `false` today, which would contradict this plan and keep the Orders dot dark). Every `isActive` consumer (`BottomNav`, the Home banner, the admin board grouping) is re-checked after the change, and a shared-types unit test asserts the derived list equals the API's active-order set. A lost screen never means a lost order.

2. **The customer is never charged twice and never pays a different total at the door.**
   - Exactly one total is authoritative: the server's `totalPaisa`, persisted on the order. The checkout preview after `POST /v1/orders` (or the `POST /v1/orders/quote` dry-run) shows the same number the tracking screen and the rider app show.
   - The rider's cash field is **read-only in the normal path**, pre-filled with `totalPaisa`. `POST /v1/orders/:id/deliver` is rejected with 409 `CASH_MISMATCH` unless `cashCollectedPaisa === order.totalPaisa`, enforced server-side in `verifyOtpAndDeliver`, not only in the app.
   - A shortfall is a **non-delivering exception**, not an edit: the rider taps "Amount differs", records the offered amount and a reason, and the order stays `PICKED_UP`. The admin resolves it with one of three audited actions: wait for the remainder, authorise a partial collection with a reason (recording `cashDiscrepancyPaisa` and a receivable), or return the order (`DELIVERY_FAILED`). Only `adminDeliverOverride` can complete an order with a difference, and it always stores the reason and the discrepancy.
   - The exception is one record on the order: `cashException: { offeredPaisa, reason, raisedByRiderId, at, resolution? }`. The rider screen shows the expected total read-only and the offered amount; the customer tracking screen shows "You offered Rs. X, the order total is Rs. Y" with a call-restaurant button; the admin drawer shows both numbers and the four resolutions. `OrderAssignedScreen.tsx`, `TrackOrderScreen.tsx` and `OrderDrawer.tsx` are files of WP-03, each with a component test.
   - An overpayment is recorded as `cashOverPaisa` and returned or credited.
   - The rider ledger records the cash the rider actually collected (`cashCollectedPaisa`), never a number the rider can type downwards. A shortfall is not rider debt: after the audited admin authorisation it is posted as a customer receivable (`{orderId, customerId, amountPaisa, reason, status}`), later collected or written off with a reason. Only an explicit admin decision "rider responsible" (with a reason and an audit entry) creates a separate rider debit for the difference. Settlement therefore balances against the cash the rider holds.
   - The loyalty checkbox sends a **number of points**, not `true`, and the preview shows the server-calculated discount (`CQ-03`, `SEC-08`).
   - Free-delivery eligibility is computed on the pre-discount subtotal, consistently on client and server.
   - A retried delivery is idempotent: the `DELIVERED` transition is a conditional update, and the ledger/loyalty side effects are keyed by order ID so a retry cannot double-credit.

3. **Tracking never lies.**
   - The order state lives in Mongo, not in a socket. Any client can rebuild the truth from `GET /v1/orders/:id` (and `/tracking`), so a server restart, a socket drop or an app kill only costs a few seconds of freshness.
   - The tracking screen uses one app-level socket plus polling fallback (10 s while active, 30 s when idle, jittered backoff), re-joins `order:<id>` on reconnect, leaves the room on unmount, and shows a connection chip ("Live", "Reconnecting", "Polling"). The socket is scoped to this session: a limited session joins `session:<sid>` and never `user:<userId>`, and `join:order` accepts it only when `order.placedBySessionId` equals its session id, so a phone number typed into the guest modal cannot subscribe to another account's tracking.
   - Push notifications carry the order ID and open `/orders/:id/track` (not the order list), so a killed app resumes exactly where the customer was.
   - Last known state is cached locally and rendered immediately on reopen, labelled "last updated X seconds ago" until fresh data arrives. A stale view is never shown as live.
   - `DELIVERY_FAILED` is not terminal: the customer keeps the tracking screen with a warning banner ("Delivery attempt failed — we are re-dispatching"), a Call restaurant button and continued polling, and Home shows a needs-attention banner. The order disappears from view only when it reaches `DELIVERED`, `CANCELLED` or `REJECTED`.
   - Maintenance and force-update gates never hide an active order: `/orders/:id/track`, the order's read endpoints and a call-restaurant link stay reachable under both gates (the gate becomes a banner on those routes), because an operations change must not break the tracking invariant. WP-10 replaces the early returns in `apps/customer/src/App.tsx` (lines 173–221 today) with a route-aware wrapper, and a Playwright test turns maintenance on with an active order and asserts that tracking and the call link still load.

### 3.1 Stage-by-stage target journey

#### Stage 0 — Open the app (`/`)

**Customer sees / can do:** the app shell paints immediately from cache; greeting; active-order banner if one exists (including a needs-attention style for `DELIVERY_FAILED`); store closed / kitchen busy / maintenance / update gates only when they truly apply.

**States:**
- *Loading:* skeleton cards, never a blank screen; splash is hidden when the first screen is ready, not after a fixed 2 s (`PF-12`).
- *Offline:* shell + last cached menu + red offline bar; an order already placed is still trackable from cache and polls on reconnect.
- *Error:* "Could not load menu items" + Retry; maintenance and update-required are full screens rendered before the router **except** for the tracking route and a support/call link, which stay reachable (with a banner) while an active order exists.
- *Empty:* no favourites → a friendly "menu is empty" message with a link to the full menu.

**Calls & events:** `GET /v1/app-config` (stale-while-revalidate, 5 min in memory, persisted last good copy), `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/orders/my?status=active`, session restore via `POST /v1/auth/refresh`; the socket connects after auth and joins `session:<sid>` (a **verified** session also joins `user:<id>`; a limited session never does, matching §3.0 invariant 3 and the room table in §4.3); `store:config:updated` now reaches customers too (`IN-01`).

**Problems closed:** `IN-01`, `PF-12` (startup), `CQ-20` (boot gating), and the offline half of `CE#12`.

**Failure cases it must survive:** API asleep or restarting (retry with backoff, cached shell), expired refresh token (single clean re-auth, no flash of logged-out UI), maintenance mode turned on while browsing (pushed config closes browsing, but an active order's tracking stays reachable), device clock skew (ETA uses server timestamps).

#### Stage 1 — Browse and search (`/menu`, `/search`)

**Customer sees / can do:** category board or Focus accordion, live search, item cards with price, rating, prep time and a correct sold-out chip; search matches partial words.

**States:** menu skeleton; offline banner with stale menu kept (never "menu is empty"); real error with Try again; empty menu message; search prompt before 2 characters; nothing-found with Clear; sold-out items shown with a chip rather than silently vanishing.

**Calls & events:** `GET /v1/menu/categories`, `GET /v1/menu?includeUnavailable=true` where the UI wants to show sold-out items, `GET /v1/menu/search?q=` after 300 ms debounce (≥ 2 chars), ETag/Redis cache in Phase 2.

**Problems closed:** `CQ-07` (`CE#8`), `PF-05` (cache), `PF-04` (search index, Phase 2), and the search side of `CQ-14`.

**Rules:** one shared helper `isSoldOut(item) = !item.isAvailable || item.stockCount === 0` used by `MenuRow`, `FocusMode`, `AddButton`, `HomeScreen` and search; search returns sold-out items at the end with a chip (so a customer does not conclude the dish does not exist), or the UI branch is removed consistently. The two choices are decided once and tested.

#### Stage 2 — Customise (`ItemDetailSheet`, `/menu/:id`)

**Customer sees / can do:** sizes (first preselect), add-ons with live price, quantity capped by `min(20, remaining stock) − already in cart for that line`, low-stock warning, rating and prep time; add is instant with haptic feedback on Android.

**States:** loading details; image fallback; sold-out disables the CTA with a reason; stock conflict on add shows a toast and refreshes the item; product page network error gets a real error state with Retry (not "Item not found"), and `ConnectionBanner` is present.

**Calls & events:** `GET /v1/menu/:id`; cart write to Zustand/localStorage; no server call until checkout.

**Problems closed:** `CQ-06` (`CE#9`: one navigation callback), the error-state half of `CE#9`, `CQ-07`.

#### Stage 3 — Cart (`/cart`, laptop `CartPanel`)

**Customer sees / can do:** distinct lines, stepper/remove, subtotal, delivery fee or FREE, progress to the pre-discount free-delivery threshold, estimated total, "Proceed to checkout" disabled when the store is closed or a line is unavailable.

**States:** empty cart with Browse Menu; live-sync check against `GET /v1/menu?includeUnavailable=true` on mount and focus; sold-out or price-drift banner with old → new price and one-tap **Sync Cart**; offline shows "last checked X ago" and defers the check; checkout blocked with a clear reason.

**Problems closed:** the `CartPanel` store-closed guard and drift check (`CE#10`), price-drift trust, and `CQ-08` (a cancelled order must not silently re-enable an item staff disabled).

**Parity rule:** `/cart` and the laptop `CartPanel` use the same hook (`useCartSync`) and the same disabled reasons. No second implementation.

#### Stage 4 — Checkout and map pin (`/checkout`)

**Customer sees / can do:** contact fields, saved addresses, interactive Leaflet map, GPS button, distance readout, ETA, street address + landmark + notes, save-address choice, offers (promo + loyalty), COD card, full breakdown.

**States and rules:**
- *Loading:* config and saved addresses show a skeleton; the map area shows "Loading map…"; Place Order stays disabled until config, cart and address are ready.
- *Offline:* banner; the pin keeps its last position; submit is disabled with "You're offline - your cart is saved", and the draft is not lost.
- *Error:* app-config failed → full retry; geolocation denied → manual pin with an explanation; promo invalid → the code stays and the reason is shown; quote failed → the last total is labelled "estimated" and the final price still comes from the server.
- *Pin feedback:* the readout is green **only inside** the radius, amber/red outside ("12.4 km away, outside the 15 km delivery area"), and Place Order is disabled outside the radius instead of failing at submit (`CE#6`). Rounding is done once, and messages show the same rounded number as the check.
- *Phone:* one shared normaliser/validator (`normalizePakistaniPhone` + canonical `+923XXXXXXXXX`) used here, in the guest modal and on the API (`CQ-15`, `CE#14`).
- *Promo:* Apply works before sign-in (public validate with subtotal, or a sign-in prompt that preserves the code) instead of a misleading 401 (`CE#3`).
- *Loyalty:* numeric points with rupee value; preview uses the server rule; the final total is the server's.
- *Address save:* default checkbox de-duplicates by `(lat,lng,addressLine,landmark)` against the customer's existing addresses and offers edit instead of creating a duplicate (`CE#10`).
- *Store closed / below minimum / maintenance:* banner + disabled submit with the exact reason.
- *Empty cart:* redirect to `/cart`.

**Calls & events:** `GET /v1/app-config`, `POST /v1/promos/validate`, `POST /v1/users/me/address` (only when the session is verified; a limited session carries the typed address in the order payload), `PATCH /v1/users/me` (name, verified sessions only), `POST /v1/orders/quote` (new dry-run, WP-11) then `POST /v1/orders`.

**Problems closed:** `CE#2` (the loyalty preview matches the door total), `CE#3` (promo before sign-in), `CE#6` (pin outside the radius rejected before submit), `CE#10` (address de-duplication on save), `CE#14` (one phone format), `CQ-03` and `SEC-08` (numeric redemption, explicit DTO conversion).

#### Stage 5 — Identity check (`GuestSignInModal`)

**Target behaviour (decision in section 11):**
- *First order on this device:* name + phone, no OTP. Sign-in always returns a session: a **limited** session for an existing account on an untrusted device (and for a brand-new customer, who has no account data yet). The order is placed under the session's own guest identity (see below); account data (history, addresses, loyalty) is hidden behind "Verify your number".
- *Returning customer on a new device:* the limited session can place an order and follow that order, and `POST /v1/auth/otp/request` + `POST /v1/auth/otp/verify` (existing endpoints) or a 4–6 digit PIN unlocks account data.
- *Same device:* a **device-trust record** keyed by `(userId, deviceId)`, proven by a hashed device token that the Android app keeps in Keystore-backed secure storage (`capacitor-secure-storage-plugin`, never Capacitor Preferences or `localStorage`), skips the OTP for 90 days (sliding on use). Web sessions are not issued device trust - browser storage cannot protect a bearer token from XSS - so the web build verifies with OTP or PIN. It is independent of the 7-day refresh-token family: a customer who is away for 8 days gets a new refresh family but keeps the device trust and no OTP.
- The modal normalises the phone before calling the API and shows which identity is being confirmed.
- Staff, rider, suspended and blocked numbers stay forbidden.
- **The admin setting `otpVerificationRequired` and the env `CUSTOMER_OTP_MODE` never block placing an order.** `CUSTOMER_OTP_MODE` is `off | returning_only | always` (default `returning_only`): it decides when the verification prompt is offered for account data. `returning_only` means an existing account on an untrusted device. The store checkbox is the runtime on/off for that prompt, defaulting from `REQUIRE_CUSTOMER_OTP`; `guestSignIn` no longer consults it.

**What a limited session can and cannot do (enforced server-side, deny by default):**

| Capability | Limited session | Verified session |
|---|---|---|
| `POST /v1/orders` (place an order) | Yes, under the session's guest identity (not the account); `redeemPoints > 0` is refused with 403 `VERIFY_REQUIRED` | Yes, under the account |
| `GET /v1/orders/:id`, `/tracking`, `/otp`, `POST /:id/cancel`, `POST /:id/rate` | Only for orders whose `placedBySessionId` equals this session | All of the user's orders |
| `GET /v1/orders/my` | Filtered to `placedBySessionId = sid` (never the account history) | Full history |
| `GET /v1/users/me` | Redacted: id, name, masked phone, `sessionLevel`; no addresses, no loyalty | Full profile |
| `PATCH /v1/users/me`, address add/delete | 403 `VERIFY_REQUIRED` | Yes |
| `POST/DELETE /v1/users/me/fcm-token` | Only the caller's own device token | All the caller's device tokens |
| Menu, app config, promo validate, auth OTP/refresh/logout | Yes | Yes |
| Socket rooms | `session:<sid>` only; `join:order` only for its own orders | `session:<sid>` + `user:<userId>`; any of its orders |
| Everything else (staff, admin, rider routes; blocklist) | 403 by default | Role rules as today |

The mechanism is a global `SessionScopeGuard` that runs after `JwtAuthGuard` on HTTP **and the same session-level check in the Socket.IO handshake** (§4.3): every route is denied to a limited session unless it carries `@AllowLimited()` (or `@AllowLimited({ ownOrderOnly: true })`), so a new endpoint is closed by default. `GET /v1/users/me` stays allowed but the service redacts it. FCM tokens are stored per device (`deviceTokens: [{ token, sessionId, platform, createdAt, lastSeenAt }]`) instead of one field on the user, and an order's push goes to the placing session's device, plus the user's verified devices only when the order belongs to the account, so a limited session can never redirect another device's notifications.

**A pre-verification order is owned by the session, not the account.** A limited session is not attached to the existing account for ordering: `POST /v1/orders` stores `placedBySessionId = sid`, `contactName` and `contactPhone` (the typed, normalised values) and `customerId = null` (the schema makes it nullable; a verified order sets it to the user id). The active-order cap (`maxActiveCodOrders`) is counted per identity: `customerId` for a verified session, `placedBySessionId` for a limited one. The normalised contact phone carries a second bucket with the same value, but it only constrains limited sessions: a verified session is exempt (its orders count against the account bucket), and a limited session that hits the phone bucket gets `409 PHONE_BUSY { canVerify: true, restaurantPhone }` instead of a plain refusal, so it can verify the number by OTP or PIN, become verified and continue. An attacker who types a victim's number can fill the bucket but can never pass the OTP that clears it, so the victim is delayed by one verification at most, never blocked; the same exemption applies to the per-phone 5-per-24 h ceiling. An attacker who types a victim's phone number therefore cannot consume the victim's order slots, fill the victim's history or push to the victim's devices; the only visible effect is the rider calling the typed contact number, which is inherent to phone-entry checkout and is bounded by the phone and IP limits. When the session verifies the number (OTP or PIN), the server upgrades the session and links every unclaimed order whose normalised `contactPhone` equals the verified number to the account as `claimedByUserId` (idempotent, with `claimedAt`/`claimedBySessionId`), so they are visible, trackable and cancellable from the account. A claimed order is not silently added to the account's history count, active cap or push target set: the account sees a "We found N orders on your number" banner and takes ownership of one with one tap (`customerId = userId`), which stops an attacker from injecting orders or cap pressure into the victim's account by typing their number. Orders placed by the verifying session itself transfer outright. Orders gain `placedBySessionId`, `contactName`, `contactPhone`, `checkoutClaimId`, `claimedByUserId?` and a nullable `customerId` in the schema, plus the indexes `{ placedBySessionId: 1, status: 1, createdAt: -1 }`, `{ contactPhone: 1, createdAt: -1 }` and `{ claimedByUserId: 1, createdAt: -1 }`.

**Recovery after data loss.** Home and Orders offer "Find my order". Verifying the contact phone links the order to the account as above. If the phone is correct, `POST /v1/orders/recover/request` + `/recover/verify` take the order number and send an OTP to the order's contact phone, returning a tracking-only session (no history, no account data). **If the number was mistyped, an OTP to the order's contact phone goes to the wrong phone by definition, so that path does not recover it.** The recovery sheet therefore always shows "Wrong number? Call the restaurant" with the phone number: staff look the order up by order number, verify the caller against the delivery address, the recipient name and the order contents, then either correct the order's contact phone (admin-only, reason required, written to `AuditLog`) so the customer can verify normally, or arrange the handover in person. Checkout also shows the normalised number back ("We will call 0300 1234567") before submit, which prevents most typos. A reinstalled app with a dead FCM token still tracks by polling. The entry stays visible on a limited session with no active order, because that is exactly the state after a reinstall.

**States:**
- *Loading:* "Sending code…" with a 30 s resend countdown, then "Verifying…" with the submit button disabled while a request is in flight.
- *Empty:* a first order on this device asks for name + phone only; no OTP field is shown.
- *Offline:* the order can still be placed as a limited session, but account data stays locked with "Connect to verify your number"; the modal says exactly that instead of spinning forever.
- *Error:* SMS provider down → "We couldn't send the code" + Retry + "Use PIN instead" + "Continue without history"; wrong code → attempts remaining; locked → a cooldown timer; expired → Resend; blocked or suspended number → a clear refusal with the restaurant phone number.

**Problems closed:** `SEC-01`, `CE#4`, and the identity half of `IN-05` (the order payload is rebuilt from the authenticated user, not stale `pendingValues`).

#### Stage 6 — Place order (`POST /v1/orders`)

**Customer sees:** "Placing order…" with a disabled button, then the order number and tracking. If the server is still finishing (202 in progress), the button shows "Still placing your order…" and retries automatically with the same key; it never resubmits with a new one.

**Failure states, each with a recovery action:**
| Failure | What the customer sees | Recovery |
|---|---|---|
| Network timeout / offline | "We couldn't confirm your order" + "Check my orders" | The idempotency key and draft are kept; retry returns the same order if it was created. |
| Claim in progress (202) | "Still placing your order…" | Automatic retry of the same key with backoff, up to 60 s. |
| Another tab is submitting | "This order is being placed in another tab" | Focus that tab, or wait; a server 409 carries `retryAfterMs` and the in-flight order ID when one exists, otherwise the tab waits and polls the same key. |
| Item sold out / stock changed | Which line, new cart proposal | Fix cart, return to checkout. |
| Out of radius | Distance and the rule | Back to pin. |
| Store closed / maintenance | Exact reason | Keep cart, retry later. |
| Promo now invalid or points changed | Old vs new total | One tap to re-price and continue. |
| 429 rate limit | Wait message with seconds | Retry. |
| 5xx | Friendly error + reference ID | Retry idempotently. |

**Backend (target):** one transaction or outbox that reserves stock, increments the order counter, saves the order (with `placedBySessionId`, `contactName`, `contactPhone`, `checkoutClaimId` and a nullable `customerId`), consumes the promo, debits loyalty, and enqueues side effects. The response is the order with its server total. The idempotency claim is the two-phase, fenced, lease-based record described in §3.0: the order insert and the claim completion (conditional on the lease) commit together, a live pending claim answers 202, an expired one is taken over with a new lease id, a stale holder aborts, and a duplicate inside the 24 h window returns the stored order. The server-side checkout lease (Mongo `checkout_locks`, Redis as a fast path) serialises submissions from the same identity across tabs and devices. On success the client persists `completedOrderId` and rotates the draft only on the next checkout (§3.0).

**Problems closed:** `CE#13` (idempotency beyond one mounted session), `CQ-10` (promo consumption), `CQ-03`.

#### Stage 7 — Live tracking (`/orders/:id/track`)

**Customer sees / can do:** map with store, home and rider; status bar with a live dot; 5-step progress with plain-language explanations; ETA countdown ("Arriving soon" at ≤ 5 min); 6-digit doorstep code from `PREPARING` through `PICKED_UP`; rider card with Call; cancel while `PLACED`; restaurant phone link once accepted; terminal banners for `DELIVERED`, `CANCELLED`, `REJECTED` (including `REJECTED`, currently missing); and a non-terminal warning banner for `DELIVERY_FAILED` with "we are re-dispatching" plus Call restaurant.

**States:** loading ("Loading live tracking…"); error with Retry + My Orders; offline banner with last-known state; rider unassigned → "finding a rider"; rider reassigned → rider card updates; delivery failed → warning banner, polling continues; socket disconnected → polling chip; order not found/unauthorised → same safe error (no data leak).

**Calls & events:** `GET /v1/orders/:id`, `GET /v1/orders/:id/tracking`, `GET /v1/orders/:id/otp` (owner only), `POST /v1/orders/:id/cancel`; socket `join:order` / leave, `order:status`, `rider:location:update`, `delivery:unassigned` (new, `IN-06`); FCM data message for status changes.

**Problems closed:** `CQ-04` (rating reads), `IN-06`, `IN-09` (one socket), `PF-03` (map fits once), `PF-16` (leave room), `CE#11` (terminal state, rider vehicle info, cancel UX), `IN-13` (deep link).

**Failure cases:** network loss (poll), app background/kill (FCM + resume), server restart (state from Mongo), rider phone dead (admin re-dispatch), order stuck (admin exception column), delivery failed (customer still sees it), maintenance or force-update turned on mid-order (tracking and the call link stay reachable, §3.0 invariant 3).

#### Stage 8 — Handover (OTP + cash)

**Customer sees:** the code card with "share only with the rider at your door"; if the rider reports an amount problem, the customer sees what was offered next to the expected total and the restaurant is notified; on success a green completion banner with a receipt that shows the total and the amount paid; then rating.

**Rider enters:** the 6-digit OTP and confirms the cash shown read-only (the order total). Five wrong OTP attempts lock the order and show "call the restaurant"; the admin can override with a reason. If the customer hands over a different amount, the rider uses "Amount differs" (offered amount + reason) instead of delivering; the order stays `PICKED_UP` and the admin resolves it: collect the remainder, authorise the partial (the rider is credited what was collected and the shortfall becomes a customer receivable), decide the rider is responsible (a separate debit with a reason), or return the order.

**States:**
- *Loading:* "Confirming delivery…" with the buttons disabled; the OTP is verified before any cash is recorded.
- *Empty:* the code card appears only from `PREPARING`; a rider with no active order lands on the dashboard.
- *Offline (rider):* the deliver tap shows "Waiting for network - delivery not confirmed yet" and retries idempotently; the order stays `PICKED_UP` and cash is not recorded until the server confirms. The customer sees "your rider is completing the delivery", never a premature "delivered".
- *Error:* wrong OTP → attempts remaining; locked → call-restaurant card; cash mismatch → the exception form, not a delivered order; 5xx → retry with the same idempotency key; already delivered → show the delivered state.

**Server:** atomically transitions `PICKED_UP → DELIVERED` only when the OTP is valid and `cashCollectedPaisa === totalPaisa` (or an audited admin override), records `cashCollectedPaisa`, `cashDiscrepancyPaisa`/`cashOverPaisa`, `deliveredAt`, appends the rider ledger entry for the collected cash and credits loyalty exactly once (outbox). A shortfall is written to `receivables` and shown on the reconciliation page; the rider's unsettled balance grows by the collected amount, not the order total. A crash between steps can only leave the order `PICKED_UP` with a retryable "confirm delivery" action, never `DELIVERED` without cash.

**UI ownership:** the rider exception sheet (`CashExceptionSheet.tsx`, opened from `OrderAssignedScreen.tsx`), the customer's offered-vs-expected panel (`TrackOrderScreen.tsx`) and the admin resolution actions (`OrderDrawer.tsx`) are files and tests of WP-03. The deliver button is disabled while an exception is open.

**Problems closed:** `CQ-11`, `CQ-09`, `CQ-12` (attempt reset on re-dispatch), `CE#11`, and the guarantee that the door amount equals the shown total.

#### Stage 9 — Rating and reorder (`/orders`, `/orders/:id`)

**Rating:** reads `order.rating.{foodRating, riderRating, comment}`, shows stars after submit, disables the form, handles 409 as "already rated" (`CQ-04`, `CE#1`). A failed submit is queued in `ff:ratingDraft:<orderId>` (`apps/customer/src/lib/pending-ratings.ts`) and flushed exactly once on reconnect; WP-09 owns the queue, the reconnect hook and the tests (offline submit → reconnect → one rating, never two).

**Orders list:** real page cursor (`page` state or infinite query) with the server's 50-item page, active/past tabs, search, 10 s polling, per-page cache keys, and the Orders dot reading the same cache key (`CQ-05`, `CE#11`). The active tab uses the shared `ACTIVE_ORDER_STATUSES`, so a failed delivery stays listed.

**Reorder:** validates each line against the live menu, adds available lines, and shows what changed (removed/price changed) before replacing the cart.

**Profile:** edit name persists via `PATCH /v1/users/me`; addresses can be added, edited and deleted (the add/edit UI and the `PATCH /v1/users/me/address/:addressId` endpoint are scheduled in WP-09, not deferred); Clear Saved Data asks whether to clear cart and recent searches too (`CE#10`).

**States:**
- *Loading:* skeleton rows for the orders list; a spinner on the rating submit and on reorder validation.
- *Empty:* no orders yet → "Your first order is waiting" with a menu link; not yet rated → the rating prompt.
- *Offline:* the cached list with a banner; rating is kept as a draft with "will send when you're back" and retried on reconnect; reorder is disabled until the menu can be checked.
- *Error:* 409 → "already rated"; 5xx → retry; reorder with sold-out or re-priced lines → the diff screen before the cart changes; expired session → one clean re-login.

**Problems closed:** `CQ-04`, `CQ-05`, `CE#1`, `CE#11`, and `CE#10` for the profile address part.

### 3.2 Screen-state matrix (what "no state left" means)

Every data screen must implement all four columns. This is the checklist the frontend tests assert:

| Screen | Loading | Empty | Offline | Error |
|---|---|---|---|---|
| Home | skeleton cards | friendly empty menu | cached menu + banner | retry |
| Menu | menu skeleton | "menu is empty" | stale menu kept | retry |
| Search | inline spinner | prompt / nothing found | prompt to reconnect | retry |
| Cart | local cart + sync check | empty cart CTA | last check age | sync failed banner |
| Checkout | config skeleton | empty cart redirect | disabled submit + reason | field errors + submit toast |
| Orders | skeleton rows | active/past empty | cached list + banner | retry |
| Order detail | skeleton | not found → back | cached + banner | retry / back |
| Track | "loading live tracking" | not-found safe view | last-known + "updated X ago" | retry + my orders |
| Product | spinner | not found | banner | retry (new) |
| Profile | skeleton | no addresses → add | cached | retry |

And the same four columns per journey stage, which is exactly what section 2.5 claims:

| Stage | Loading | Empty | Offline | Error |
|---|---|---|---|---|
| 0 Open | skeleton cards | friendly empty menu | cached menu + bar | retry / maintenance screen |
| 1 Browse/search | menu skeleton | "menu is empty" | stale menu kept | retry |
| 2 Customise | item skeleton | sold-out CTA with a reason | banner + cached item | retry (never "not found") |
| 3 Cart | local cart + sync check | empty cart CTA | last check age | sync failed banner |
| 4 Checkout | config skeleton | empty cart redirect | submit disabled + reason | field errors + retry |
| 5 Identity | sending / verifying | first order: no OTP field | order as guest, account data locked | SMS down → PIN or guest; wrong code; expired |
| 6 Place order | "Placing order…" | idle form, no order in flight (empty cart redirects at Stage 4) | "couldn't confirm" + retry | the failure table in Stage 6 |
| 7 Track | "loading live tracking" | not-found safe view | last-known state + age | retry + my orders; delivery-failed warning |
| 8 Handover | "confirming delivery" | no code before `PREPARING` | rider: pending retry; customer: in progress | OTP attempts, locked, cash mismatch, 5xx |
| 9 Rating/reorder | skeleton rows + submit spinner | no orders / rating prompt | cached list, rating queued | 409 already rated, 5xx, reorder diff |

---

## 4. Rider, admin and backend flows

### 4.1 Rider app (`apps/rider`)

**Session and presence**
- Login with phone/password; password reset arrives with `SEC-02`; the session restores through the same single-flight refresh as the customer app.
- The online toggle writes `rider.isOnline` server-side, joins/leaves `riders:available`, and starts a **heartbeat**: the socket pings plus a `lastSeenAt` write at most every 60 s. A server sweep (`@Interval` or BullMQ repeatable job) marks a rider offline after 5 min without a socket or GPS ping (`IN-10`). The admin board shows "online, last seen 12 s ago" instead of a lie.
- Going offline or logging out must not strand an active order: the app refuses with "you have an active delivery" and shows it.

**Offer lifecycle (`delivery:request`)**
- The payload includes `orderId`, summary, pickup/dropoff distance, cash to collect and **`expiresAt`**, which is also stored on the order (`dispatch.offerExpiresAt`). The sheet counts down from that server value, not a hard-coded 30 s (`IN-03`). At zero it dismisses with "Offer expired"; the server sweeper (not the phone) decides the offer is over and offers the next rider.
- Accept is a race: the atomic claim returns exactly one winner; the loser sees "Another rider took it" and returns to the dashboard. Accept also checks online state and no other active order (already fixed; keep the tests).
- Decline records a reason; per-rider declines can be tracked later.
- An expired offer is cancelled server-side and removed from every rider's list (`delivery:request:cancelled`).

**Navigation and pickup**
- Map with route line to restaurant, then to customer (customer coordinates are approximate until pickup, as designed).
- "Arrived at restaurant" → slide to confirm pickup (`PICKED_UP`).
- Background GPS runs as a foreground service on Android with a persistent notification; permission-denied, battery-saver and GPS-off states each have a screen explaining what to do. Location updates are buffered offline (bounded queue) and flushed on reconnect.
- Location is emitted at most every 3.5 s; the gateway keeps last-location TTL at 60 s.

**Delivery**
- OTP input with attempt counter; the cash field is read-only (the order total). "Amount differs" opens `CashExceptionSheet` with the offered amount and a required reason; the deliver button stays disabled until the admin resolves it, and the sheet shows the admin's answer (waiting / authorised partial / rider responsible / returned). This flow never marks the order delivered.
- Deliver is retried idempotently after a network failure; the order screen never stays in an ambiguous "delivered?" state.
- Failure flow: reasons (customer unreachable, wrong address, refused) → `DELIVERY_FAILED` → returns to the admin Exceptions column for re-dispatch. Re-dispatch clears `deliveryOtpAttempts` and rotates the OTP (`CQ-12`).
- The unassign event is a dedicated `delivery:unassigned` (not `CANCELLED`) so the rider does not navigate away (`IN-06`).

**Earnings and settlement**
- Screen shows fixed salary, delivered runs, unsettled COD cash and the ledger entries that sum to it.
- Unsettled COD cash is the sum of the cash actually collected per delivered order, not the sum of order totals. A partial collection credits only what was collected; the shortfall appears under receivables, not against the rider, unless the admin explicitly marked the rider responsible (the rider sees the debit and its reason).
- Settlement QR is short-lived, bound to the outstanding amount, and single-use via a nonce (`SEC-14`); it is signed with its own `SETTLEMENT_QR_SECRET` (`SEC-07`).
- Admin scans or settles manually; the rider sees the settlement appear in history within one refresh.

**Push**
- FCM token registered on login and refreshed on change; the notification channel is `fastfood_orders`; an offer notification opens the offer sheet, a status notification opens the active order (`IN-13`).
- The Android build fails loudly if push is expected but `google-services.json` is missing (`ST-04`, `IN-02`).

### 4.2 Admin panel (`apps/admin`)

**Live board (`DashboardPage.tsx`)**
- Columns: New (`PLACED`), In the kitchen (`ACCEPTED`/`PREPARING`), Ready (`READY`), On the road (`RIDER_ASSIGNED`/`PICKED_UP`), **Exceptions** (`DELIVERY_FAILED`, `REJECTED`, unassigned older than 10 min, stuck statuses). Counts, oldest-age timers, new-order sound.
- Data comes from an active-only endpoint (one query per active status with its own limit, or `GET /orders/active`), so an order never falls off the board because 100 newer ones exist (`IN-08`).
- Today the board has a 10 s `staleTime` and no polling (`DashboardPage.tsx:44`, and `main.tsx:18` defaults to 20 s), so it only refreshes on socket invalidation, window focus or manual refresh. WP-15 adds a real `refetchInterval` of 10 s (with a component test) and keeps socket invalidation; every card has the next action inline.
- Exceptions require an action: re-dispatch, assign manually, override delivery, cancel with reason (`IN-07`).

**Order drawer (`OrderDrawer.tsx`)**
- Full order, timeline, customer contact, rider, amounts, OTP attempts, cash expected vs collected with `cashDiscrepancyPaisa` shown (`CQ-09`), notes.
- Actions: accept/reject with reason, mark preparing/ready, assign/unassign/reassign rider, admin-deliver override (reason required, audited), resolve a cash exception (wait for the remainder / authorise a partial / mark the rider responsible / return the order, each with a reason and an audit entry), cancel with reason, reprint kitchen ticket. The drawer shows expected, offered and collected amounts side by side.
- Every action is confirmed for irreversible moves and written to `AuditLog` (`SEC-09`).

**Dispatch**
- Auto-offer to online riders in a deterministic order (Phase 3 makes it nearest-idle-rider); manual assign always available; a no-rider alert after the offer TTL; re-offer button; per-offer expiry visible.
- Failed delivery returns to `READY`, not `PLACED`, and is re-offered without the old OTP counter.

**Store settings and promos (`StoreAndPromosPage.tsx`)**
- Every field the form sends exists in the DTO, or the field is removed from the form (`CQ-01`). A controller test posts the exact form payload through the real `ValidationPipe`.
- `maxDeliveryRadiusKm` is clamped by the DTO to ≤ 15 and shown as "fixed business rule: 15 km" in the UI; a 16 km payload is rejected with a test (`ST-11`). The order read path also clamps, so a stale 100 km row cannot widen delivery (see WP-04).
- The OTP checkbox is labelled "Ask returning customers to verify for account features" and a help line says it never blocks placing an order.
- Promo form/table use `usageLimit` end to end (`CQ-02`), show used/limit, per-user limit, dates and active toggle.
- Changing settings pushes `store:config:updated` to customers as well as staff (`IN-01`).

**Menu (`MenuPage.tsx`)**
- Paisa inputs convert once (no 100×), image upload validated by magic bytes, sold-out/stock both editable with a warning when the combination is contradictory, category reorder, duplicate route removed.

**Riders and settlements (`RidersPage.tsx`, `SettleDialog`, `ScanSettlementDialog`)**
- Create rider works for `Role.RIDER` (already fixed; keep the regression test).
- Ledger, salary change (audited), settle by scan or manually; concurrent QR settle returns "already settled" instead of a generic 400.

**Analytics (`AnalyticsPage.tsx`)**
- **Endpoints:** `GET /v1/admin/analytics/summary` (JSON) and `GET /v1/admin/analytics/export` (CSV), both behind `JwtAuthGuard` with `@Roles(Role.ADMIN)` (staff get 403; the page lives under `AdminLayout`).
- **DTO (`AnalyticsQueryDto`):** `from` and `to` as `YYYY-MM-DD` (required, `from <= to`, span ≤ 366 days), `groupBy: 'day' | 'week' | 'month'` (default `day`), validated by the global `ValidationPipe`.
- **Day boundaries:** Pakistan is a fixed UTC+05:00 (no DST), so `karachiDayStartUtc('2026-12-22')` returns `2026-12-21T19:00:00Z`. `from` is inclusive at local midnight and `to` is exclusive at the next local midnight. Never use the server's local timezone or `new Date('YYYY-MM-DD')` (which parses as UTC); a helper with unit tests does the conversion.
- **Aggregation:** `$match { status: 'DELIVERED', deliveredAt: { $gte: fromUtc, $lt: toUtc } }` → `$group { _id: { $dateToString: { format, date: '$deliveredAt', timezone: 'Asia/Karachi' } }, orders: { $sum: 1 }, revenuePaisa: { $sum: '$totalPaisa' }, avgOrderPaisa: { $avg: '$totalPaisa' } }` → `$sort { _id: 1 }`, then the missing buckets are filled with zero on the server so the chart axis is continuous (`format` is `%Y-%m-%d`, `%G-W%V` (ISO week) or `%Y-%m`).
- **Index:** `{ status: 1, deliveredAt: 1 }` on orders, added by the WP-17 migration; `deliveredAt` is written in the delivery transaction (WP-03).
- **Week label:** the bucket key is the ISO week (`%G-W%V`) computed in Asia/Karachi and the label shown (e.g. "2026-W51 · 14–20 Dec") is derived from that same key, so the label cannot disagree with the data (`CQ-24`).
- **Revenue definition:** the sum of `totalPaisa` over `DELIVERED` orders (after WP-03 the collected cash equals the total; the reconciliation report is the cross-check). Cancelled and rejected orders are excluded by the status match; the payment method joins the filter when online payments arrive (Phase 3).
- **Frontend states:** loading skeleton; empty ("No delivered orders in this range") with the range kept; error with Retry and the request ID; stale data shown while re-fetching; the range and `groupBy` live in the URL so a reload keeps them; one query key per range.
- **CSV export:** streamed from the same aggregation with columns `bucket,orders,revenue_pkr,avg_order_pkr` and a final `TOTAL` row; `Content-Type: text/csv`, filename `analytics-<from>-<to>-<groupBy>.csv`; no client-side aggregation.
- **Tests:** an integration test with orders at 23:30 and 00:10 Asia/Karachi across a UTC day boundary (each lands in its local day), a week that spans a month end, an empty range, `from > to` → 400, staff → 403, a CSV snapshot, and a component test for loading/empty/error.

**Kitchen printing**
- A kitchen ticket prints on acceptance (item lines, notes, order number, time), reprints on demand, and has a visible failure fallback (browser dialog blocked → show the ticket on screen). Phase 3 evaluates a thermal-printer bridge.

**Users (`CustomersPage.tsx`)**
- Self-suspension and last-admin suspension rejected (`SEC-05`), blocklist action with reason, and an audit entry.

### 4.3 Backend flows (`apps/api`)

**Order state machine (`order.state-machine.ts`)**

| From | To | Actor | Guard |
|---|---|---|---|
| PLACED | ACCEPTED / REJECTED | staff/admin | order open, store open |
| ACCEPTED | PREPARING | staff/admin | |
| PREPARING | READY | staff/admin | |
| READY | RIDER_ASSIGNED | rider/dispatch/admin | atomic claim |
| RIDER_ASSIGNED | PICKED_UP | assigned rider | pickup confirmed |
| PICKED_UP | DELIVERED | assigned rider | OTP valid (≤ 5 attempts), cash recorded |
| PICKED_UP | DELIVERY_FAILED | assigned rider/admin | reason |
| DELIVERY_FAILED | READY | admin | clears rider, resets OTP attempts, rotates OTP |
| PLACED | CANCELLED | customer/staff/admin | stock and loyalty refunded |
| any pre-delivery | CANCELLED | admin | reason, audited |

Illegal transitions return 409 with the current state; the conditional Mongo update is the source of truth (no read-then-write races). `DELIVERY_FAILED` is non-terminal and belongs to the active set.

**Order lifecycle and idempotency**
- `POST /v1/orders` acquires the two-phase claim (§3.0), then the Mongo checkout lease (Redis fast path), then runs the creation transaction: stock reservation, counter, order insert, promo consume, loyalty debit, claim completion. On a handled failure before commit, the claim is released; on an ambiguous failure it is left to expire in ≤ 30 s and a retry takes over.
- `GET /v1/orders/my?status=active` accepts `active` and expands it through `ACTIVE_ORDER_STATUSES` (seven statuses) with the index `{ customerId: 1, status: 1, createdAt: -1 }`; a limited session runs the same query on `placedBySessionId` with `{ placedBySessionId: 1, status: 1, createdAt: -1 }`.
- The active-COD count uses the same constant (today it lists six statuses and misses `DELIVERY_FAILED`, `orders.service.ts:177-189`).

**Order identity (session-owned orders)**
- One helper `resolveOrderOwner(order)` in `apps/api/src/modules/orders/order-owner.ts` returns `{ type: 'account', userId }` when `order.customerId` is set, otherwise `{ type: 'session', sessionId: order.placedBySessionId }`. `assertCustomerAccess(order, auth)` and `emitOrderEvent(order, …)` are built on it. `assertCustomerAccess` also grants a verified account read/track/cancel access to an order linked by `claimedByUserId` (the found-orders case), without making it the owner for caps or push.
- Every use of `customerId` as an identity is migrated, not only the `.toString()` dereferences: `getById` ownership (`orders.service.ts:445`), `assignRider` push/notify (`:705`, `:714`), `riderAccept` (`:809`, `:815`), `rateOrder` (`:987`), `getOtpForCustomer` (`:1074`), `finalizeDeliverySideEffects` (`:956`, `:960`, `:966`), the rider/order notification helpers (`:1239`, `:1247`), `listForCustomer` (`:428-433`, which queries `placedBySessionId` for a limited session), and **`cancel` (`:1021-1051`), whose atomic update filters on the raw `customerId` (`{ _id: orderId, customerId, status: order.status }`, `:1033`) and writes `statusHistory.by: customerId` (`:1037`)**. `cancel` resolves the owner first, checks access with `assertCustomerAccess`, then builds its filter with `ownerFilter(order)` (the session id for a session-owned order, the account id otherwise) and records `statusHistory.by` as an actor reference (`user:<id>` or `session:<sid>`), so a limited session can cancel its own order and the history shows who acted. Loyalty refund/credit is skipped when the owner is a session (a limited session never redeems; earned points are credited when the order is claimed). Rider and admin paths use the owner helper or the stored contact fields instead of dereferencing `customerId`.
- `enrichOrders` (`:375-425`) falls back to `contactName`/`contactPhone` stored on the order, so the admin drawer, kitchen ticket (`printKot.ts:58-59`) and rider Call button (`OrderAssignedScreen.tsx:491-520`) keep the customer's name and phone.
- Order schema: `customerId` becomes `required: false`; new indexes `{ placedBySessionId: 1, status: 1, createdAt: -1 }` and `{ contactPhone: 1, createdAt: -1 }`; the unique partial index on `{ customerId, idempotencyKey }` is replaced by a unique partial index on `{ checkoutClaimId }`, because a null `customerId` must not make unrelated guest orders collide.
- A lint rule (`no-restricted-syntax` on `order.customerId` member access) plus a jest grep test forbids reading `customerId` outside `order-owner.ts` (`create()` may keep the raw id because it writes the owner at creation). The grep test lists every `customerId` occurrence in `apps/api/src/modules/orders` with a justification comment and fails when the list grows, so a query filter like `cancel`'s cannot slip through unnoticed. `orders.guest-identity.integration.spec.ts` exercises cancel, rate, OTP read, tracking and the status-history actor with `customerId: null`.

**Abuse controls (WP-02b)**
- Counters live in Mongo (`abuse_counters { key, windowStart, count, expiresAt }`, TTL index), with Redis only as a cache, so flushing Redis resets nothing.
- Limits, one composition rule: the business cap is `maxActiveCodOrders` (admin setting, default 2, range 1–10), counted per identity (account when verified, session when limited) **and** per normalised contact phone with the same value, so two sessions on one phone cannot exceed it. Above it sit abuse ceilings, which are rate limits, never active caps: `POST /v1/orders` per phone 5 per 24 h, per IP 5/min, 20/hour and 50/day, per device key 10/day. `POST /v1/auth/guest` per IP 5/min and 20/hour, with a captcha (Turnstile/hCaptcha) after 3 attempts from one IP in 10 minutes. OTP request per phone 3/10 min and 10/day, per IP 10/hour.
- `ORDERING_PAUSED` kill switch, a phone/IP blocklist with an audited admin action, and an alert when one phone or IP repeatedly hits a cap. The client-supplied device id is explicitly not a boundary: rotating it only changes the `device:` counter.

**Money path**
- `order.totalPaisa` is computed once on the server and never trusted from the client.
- Rider ledger entries are append-only `{riderId, orderId, type, amountPaisa, reason?, createdAt}` with a unique `orderId+type` key so a retry cannot double-post. `amountPaisa` for a delivery entry is the cash actually collected; a `rider_debit` entry is created only by an explicit admin decision with a reason.
- Settlement uses a conditional `$gte` update on outstanding cash and writes a settlement document plus ledger reversal. Outstanding cash is the sum of collected cash minus settlements, so the `$gte` check always balances.
- Delivery finalisation runs in a Mongo session transaction (Atlas is a replica set): order update + ledger insert + loyalty update + outbox insert. If the deployment ever cannot use transactions, the same writes go through an idempotent outbox processed by a worker. A nightly job compares `DELIVERED` orders' collected cash to ledger sums, loyalty credits to delivered orders, unsettled balances to settlements, and open receivables to authorised partials, then emails/Slacks a report of differences.
- Inventory release on cancel uses an `autoSoldOut` marker so a staff-disabled item is never re-enabled (`CQ-08`).

**Dispatch worker (`jobs.module.ts`) and the offer sweeper**
- On `READY`, offer to the next online idle rider and persist the lease on the order (`dispatch: { offeredToRiderId, offeredAt, offerExpiresAt, round }`), then enqueue a BullMQ delayed job at the same TTL as an accelerator. On timeout, cancel the offer, record a decline/timeout, and offer to the next rider. After N rounds, raise `order:no-rider` to the admin room and show the order in the Exceptions column.
- A **sweeper** (a boot-time run plus every 15 s) queries MongoDB for `READY` orders whose `dispatch.offerExpiresAt` is in the past, or that have no current offer, and re-offers them or raises `order:no-rider`. It is the source of truth, so a Redis restart loses only the accelerator, never the offer: the sweeper rebuilds it from the order documents.
- The **outbox** documents live in Mongo (`order_events` with `status`, `attempts`, `nextAt`). A dispatcher re-enqueues every pending outbox document on boot and every 60 s with `jobId = outbox _id`, so a Redis wipe cannot lose a push or a ledger retry.

**Realtime rooms and events**

| Room | Who joins | Events |
|---|---|---|
| `session:<sid>` | every customer socket | `order:status` for orders placed by that session, `delivery:unassigned` for its order, account notices relevant to its level |
| `user:<id>` | **verified** customer sockets only | account notices; `order:status` for orders owned by the account |
| `order:<id>` | the placing session's customer socket, assigned rider, staff/admin | `order:status`, `rider:location:update` |
| `restaurant:main` | staff/admin | `order:new`, `order:no-rider`, `rider:locations:update`, `store:config:updated` |
| `riders:available` | online riders | `delivery:request`, `delivery:request:cancelled` |
| `customers` (new) | customer sockets | `store:config:updated` |

Rules: the Socket.IO handshake reads `sid` and `sl` from the access token and applies the same session level as HTTP: a limited socket joins only `session:<sid>`, never `user:<id>`; `join:order` for a customer requires `order.placedBySessionId === sid`, or `order.customerId === userId` when the session is verified. `emitToCustomer` is replaced by `emitOrderEvent(order, …)`, which resolves the session room from the order. Polling fallback enabled (`IN-11`), `join:order` throttled and left on unmount (`PF-16`), fleet updates batched to the admin every 1–2 s, and a socket load test with N riders × M staff tabs.

**Caching and shared state**
- App config: Redis-backed with explicit invalidation on write (`PF-08`).
- Menu: Redis 30–60 s + ETag (`PF-05`).
- Rate limits: Redis storage (`PF-09`).
- Rider locations: Redis TTL 60 s with pruning on write (`PF-10`).
- Checkout lease: Mongo `checkout_locks` per identity (`_id`, `token`, `orderId?`, `expiresAt`), released by token; the Redis `SET NX PX` entry is an optional fast path and never the correctness layer.

**Auth**
- Access JWT 15 min, opaque refresh 7 days, hashed at rest, single-use rotation, token family with reuse detection and family revocation (`SEC-06`), password reset/change (`SEC-02`), separate settlement secret (`SEC-07`), OTP hashed with an HMAC pepper (`SEC-13`), identifier backoff (`SEC-15`).
- Device trust is a separate record (§3.0, Stage 5): `device_trust { userId, deviceId, tokenHash, trustedUntil, lastSeenAt, createdAt, revokedAt?, revokedReason? }`, unique on `(userId, deviceId)`. It survives refresh-family expiry and reuse revocation; it is cleared by "log out everywhere", a password reset, or an admin revoke. The device id is client-supplied: it identifies a device for trust, never an abuse boundary (WP-02b).
- `guestSignIn` never throws because OTP is configured. `isOtpRequired()` becomes `isAccountOtpRequired()`, fed by the store setting with `REQUIRE_CUSTOMER_OTP` as default; `CUSTOMER_OTP_MODE` decides the prompt scope.

**Observability**
- Request ID middleware, pino JSON logs, Sentry with PII scrubbing, `/v1/health` checking Mongo (and Redis as "degraded" not "down"), latency histograms per route, and queue-depth gauges.

---

## 5. Work packages

Format: **ID · title** then Apps, Findings closed, Files/modules, Approach, Acceptance criteria, Tests, Effort, Dependencies, Risk, Rollback. Effort uses the review's scale (S ≤ ½ day, M = 1–3 days, L > 3 days).

### Phase 0 — Emergency (weeks 1–3)

---

#### WP-01 · Secret incident response and repository purge
- **Apps:** all (repository, CI, deployment).
- **Findings closed:** `SEC-19`, `CQ-22`, `ST-08`; the secret-scanning half of `SEC-10`.
- **Files/modules:** git history, `.gitignore`, `.dockerignore`, `.github/workflows/ci.yml`, `render.yaml` (env references only), `docs/OPERATIONS.md`.
- **Approach:**
  1. Treat every value in the archive as live. Do not open it. Inventory the keys by name from the review (Mongo URI, JWT secret, refresh secret, Cloudinary key/secret, Redis URL) and assume any other key in it is also compromised.
  2. Rotate in dependency order: create a new Mongo Atlas user and migrate the connection string, rotate Redis credentials/instance, rotate Cloudinary key/secret, generate new `JWT_SECRET`/`JWT_REFRESH_SECRET` (this logs everyone out and invalidates settlement QRs — announce a maintenance window), rotate the FCM service account if the archive contains one, and confirm no frontend `.env` contains anything non-public.
  3. Verify the old values are dead: old Mongo user cannot connect, old JWTs get 401, old settlement QR fails the HMAC check.
  4. Purge the archive from history (`git filter-repo --path fast-food-management-system.zip --invert-paths`), force-push, have every clone re-clone, delete stale branches and forks, and ask GitHub support to purge cached views. Keep a mirror clone in a vault before rewriting.
  5. Add the archive pattern and `dist/` to `.dockerignore`; `git rm -r --cached` the committed `dist` trees and the archive.
  6. Add gitleaks/trufflehog to pre-commit and CI over the full history, and enable GitHub push protection.
  7. Rebuild and redeploy the API image; confirm the archive is not in the build context or the image.
- **Acceptance criteria:** `git log --all -- fast-food-management-system.zip` and `git grep` over all refs return nothing; a full-history gitleaks scan is clean; old credentials are rejected; a fresh clone contains no `dist` and no archive; the Docker build context excludes them.
- **Tests/evidence:** the CI gitleaks job; a written rotation record with dates and owners; an auth test that an old-format token is rejected.
- **Effort:** M. **Dependencies:** owner must own the provider accounts. **Risk:** high — history rewrite disrupts clones, rotation logs users out and breaks open settlement QRs. **Rollback:** the mirror clone restores the repository; rotation is deliberately not reversible.

---

#### WP-02 · Verified customer identity, scoped sessions and one phone normaliser
- **Apps:** API, customer.
- **Findings closed:** `SEC-01`, `CQ-15`; customer problems `#4`, `#14`.
- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `refresh-token.schema.ts`, `phone-otp.schema.ts`, `apps/api/src/modules/auth/strategies/jwt.strategy.ts`, new `apps/api/src/modules/auth/types/authenticated-user.ts` (the `JwtClaims` payload type and the `AuthenticatedUser` request principal), new `apps/api/src/modules/auth/device-trust.schema.ts` and `device-trust.service.ts`, new `apps/api/src/common/guards/session-scope.guard.ts`, `apps/api/src/app.module.ts`, `users.controller.ts`, `users.service.ts`, `orders.controller.ts`, `orders.service.ts`, `order.schema.ts`, new `apps/api/src/modules/orders/order-owner.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`, `GuestSignInModal`, new `apps/customer/src/lib/session.ts`, `packages/utils/src/phone.ts`, `apps/api/src/realtime/realtime.gateway.ts`, new `apps/api/src/realtime/socket-session.ts`.
- **Approach:**
  - Keep guest checkout fast for a **first order**, but make every account capability conditional on proof of phone ownership. `POST /v1/auth/guest` always returns a session: `sessionLevel: 'limited'` for an existing account on an untrusted device (and for a first-time customer), `'verified'` when the device trust record is valid. The access token carries `sid`, `deviceId` and `sl` claims. `JwtStrategy.validate()` must carry them into `req.user`: today it returns only `{ sub, role }` (`apps/api/src/modules/auth/strategies/jwt.strategy.ts:44`), and Passport puts exactly that object on `req.user`, so a guard written after `JwtAuthGuard` would read `sl === undefined`. It is changed to parse the payload as `JwtClaims`, reject an unknown `sl`, treat a **missing** `sl` as `limited` (fail closed for tokens minted before this change), and return `AuthenticatedUser { userId, role, sessionId, deviceId, sessionLevel }`; the guard reads only `req.user.sessionLevel`, never the raw token. A global `SessionScopeGuard` (registered in `app.module.ts` after `JwtAuthGuard`) denies every route to a limited session unless it is explicitly annotated, so `users.controller.ts` (FCM, profile, addresses) and `orders.controller.ts` (tracking, OTP, cancel, rate, my-orders) are closed without having to remember each one. Order reads for a limited session are scoped by `placedBySessionId`; `GET /v1/orders/my` is filtered rather than denied so the customer can always return to their own order; `POST /v1/orders` refuses loyalty redemption; FCM tokens are per device and a limited session can only manage its own; `GET /v1/users/me` is redacted. The guard is never in the UI only.
  - **The same scope applies to Socket.IO.** The handshake already verifies the JWT (`realtime.gateway.ts:92-134`); it must also read `sid`/`sl` and join a customer to `session:<sid>`, never `user:<userId>` (today line 124 joins every customer to `user:<userId>`). `handleJoinOrder` (lines 141-169) must check `placedBySessionId` for a limited session (today lines 159-161 check only `customerId === userId`), and order events must be emitted to the order's session room, not broadcast to the account room (`emitToCustomer`, lines 264-265). Add `realtime.gateway.ts` to this package.
  - **A pre-verification order is owned by the session, not the account.** `POST /v1/orders` from a limited session writes `placedBySessionId`, `contactName`, `contactPhone` and `customerId: null`; the active-order cap, history and push targets use the session identity, so typing a victim's phone number cannot exhaust the victim's slots, pollute their history or push to their devices. **Because `customerId` becomes nullable, this package audits every use, not only the dereferences:** a new `order-owner.ts` helper (`resolveOrderOwner`, `assertCustomerAccess`, `ownerFilter`, `emitOrderEvent`) replaces the direct `customerId.toString()` calls and the owner-scoped query filters (including `cancel`'s atomic update) in `getById`, `assignRider`, `riderAccept`, `rateOrder`, `cancel`, `getOtpForCustomer`, `listForCustomer`, `finalizeDeliverySideEffects` and the notification helpers, with a lint/grep test that fails on a new direct read; loyalty is skipped for session-owned orders; `enrichOrders` falls back to `contactName`/`contactPhone` so the admin drawer, kitchen ticket and rider Call button still show them. On successful OTP/PIN verification the session is upgraded and **every unclaimed order whose normalised `contactPhone` equals the verified number** is claimed into the account (idempotent, with `claimedAt`/`claimedBySessionId`). `POST /v1/orders/recover/request` + `/recover/verify` (order number + OTP to the order's contact phone) return a tracking-only session when the stored number is correct; when it was mistyped, the flow shows the restaurant phone and the audited staff correction path (Stage 5), because an OTP to the wrong number cannot prove ownership.
  - **Remove the OTP gate from guest sign-in.** `guestSignIn` no longer calls `isOtpRequired()`. The store setting `otpVerificationRequired` (WP-04) and `CUSTOMER_OTP_MODE` (`off | returning_only | always`, default `returning_only`) only decide when the "verify your number" prompt is shown for **account data**; `POST /v1/orders` remains open to a limited session. A first order is always placeable.
  - Use the existing OTP endpoints (`/v1/auth/otp/request`, `/v1/auth/otp/verify`) for returning customers on a new device. On success, issue a **device trust** record and a device token that the Android app stores in Keystore-backed secure storage (`capacitor-secure-storage-plugin`: EncryptedSharedPreferences/Android Keystore; iOS Keychain) - never Capacitor Preferences, which is plain `SharedPreferences`/`localStorage`, and never `localStorage` on web. Web sessions get no device trust (XSS can read any browser storage) and verify by OTP or PIN. `device_trust` is keyed by `(userId, deviceId)`, holds only the token hash, has a sliding 90-day `trustedUntil`, and is revoked explicitly ("log out everywhere", password reset, admin revoke). It is independent of the refresh-token family, so a 7-day refresh expiry (or a family revocation) does not force an OTP. Offer an optional 4–6 digit PIN (argon2) as an alternative; five wrong PINs fall back to OTP. The refresh-token schema gains `familyId`, `deviceId` and `sessionId` in this package; WP-06 later adds `jti`/`usedAt`/`replacedBy` and reuse detection on top.
  - Responses are enumeration-safe (same shape whether the phone exists or not). OTP request/verify are rate-limited per phone and per IP.
  - One normaliser: `normalizePakistaniPhone` accepts `03…`, `3…`, `923…`, `00923…`, `+92 …`, spaces, dashes and parentheses and returns `+923XXXXXXXXX`. Checkout, the guest modal, profile phone switch and the API DTO all use it; the checkout regex is deleted.
- **Acceptance criteria:** an attacker who knows a phone number cannot read history, addresses or loyalty without OTP, PIN or device trust (integration test); a limited token gets 403 on every route that is not annotated, proven by a test that enumerates the Nest route table (a new endpoint fails closed); a limited session can track/cancel/rate only its own order, cannot read a second order of the same account, cannot redeem loyalty, and cannot overwrite another device's FCM token; all five phone spellings sign in and pass checkout; **with the OTP setting on, a first order still returns 201** and account history still requires verification; with `CUSTOMER_OTP_MODE=returning_only` (the default) a first order needs no OTP; a trusted device whose refresh family expired can re-login without an OTP; **the device token is read and written only through the secure-storage plugin (unit test with a mocked storage layer, plus a manual `adb` check that it is absent from `SharedPreferences` and `localStorage`)**; staff/rider/suspended/blocked numbers are still refused; a limited socket cannot join another account's order room or receive its `order:status`/`rider:location:update` (socket-scope test); an order placed from a limited session does not appear in the victim's history, does not count against the victim's active cap and does not push to the victim's device; **a guest order can be accepted by a rider, picked up, delivered, rated and cancelled by its session, its OTP read, and shown in the admin drawer, kitchen ticket and rider app with no 500 and no loyalty error (integration test through every route)**; **after clearing storage and starting a new session, verifying the same phone finds the old active order in the found-orders banner and one tap takes ownership of it, and a mistyped contact number is recovered through the audited staff correction path (not an OTP to the wrong number)**; after verification the linked orders appear in the account without consuming its active cap or push targets until taken; **a token with no `sl` claim is treated as `limited` and `req.user.sessionLevel` reaches the guard (strategy unit test + one e2e request)**, and a token with an unknown `sl` value is rejected.
- **Tests:** `jwt-strategy.spec.ts` (claims are mapped into `req.user`, a missing `sl` becomes `limited`, an unknown `sl` is rejected), `auth.identity.integration.spec.ts` (real Mongo), `session-scope.matrix.spec.ts` (route enumeration), `device-trust.spec.ts` (family expiry does not clear trust; logout-everywhere does), `otp-setting.integration.spec.ts` (toggle the setting, place a first order), `phone.spec.ts`, `realtime.session-scope.spec.ts`, `guest-identity.integration.spec.ts`, `orders.guest-identity.integration.spec.ts` (the full lifecycle with `customerId: null`, including cancel and the status-history actor), `order-owner.spec.ts` (the helper plus the lint/grep guard), `customer-recovery.integration.spec.ts` (clear data → verify → claim; staff correction of a mistyped number), a `GuestSignInModal` component test, a checkout validation test.
- **Effort:** L (about 5–6 days with the guard matrix and the identity audit). **Dependencies:** owner decision D-1 and SMS/WhatsApp provider credentials (owner); nothing from WP-01 except keeping secrets out of the repo. WP-02b and WP-06 depend on this package.
- **Risk:** conversion drop if OTP delivery is unreliable; mitigate with device trust + PIN + a clear fallback. **Rollback:** a config flag restores guest-only access (documented as a security trade-off); the per-device FCM, device-trust and order-session fields are additive and can stay.

### Phase 1 — Launch blockers (weeks 4–9)

---

#### WP-02b · Checkout abuse limits
- **Apps:** API.
- **Findings closed:** none by ID (it hardens `SEC-01`); it keeps the COD flooding guard that the identity change would otherwise weaken.
- **Files/modules:** `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`, `apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts`, new `apps/api/src/common/abuse/abuse.service.ts`, new `abuse.schema.ts`, `app.module.ts`, `docs/OPERATIONS.md`.
- **Approach:**
  - Counters live in Mongo (`abuse_counters { key, windowStart, count, expiresAt }`, TTL index) and are incremented atomically; Redis is only a cache, so flushing it resets nothing.
  - Limits, one composition rule: the **business cap** is `maxActiveCodOrders` (admin setting, default 2, range 1–10), counted per identity (account when verified, session when limited); the normalised contact phone carries the same value as an abuse ceiling for limited sessions only, with the verify-to-bypass of WP-02, so two limited sessions on one phone cannot hold more active COD orders than one, but a verified customer is never blocked by someone else's orders on their number. Above it sit **abuse ceilings**, which are rate limits, never active caps: `POST /v1/orders` per normalised contact phone 5 per 24 h (same verified exemption); per IP 5/min, 20/hour and 50/day; per device key 10/day. `POST /v1/auth/guest` per IP 5/min and 20/hour, with a captcha (Turnstile/hCaptcha) after 3 attempts from one IP in 10 minutes. OTP request per phone 3/10 min and 10/day, per IP 10/hour.
  - The device id is client-supplied and rotatable, so it is never the boundary; the phone and IP keys are. A blocklist by phone/IP (audited admin action), an `ORDERING_PAUSED` kill switch, and an alert when one key repeatedly hits a cap.
- **Acceptance criteria:** a script that rotates `deviceId` and clears storage still gets 429/403 once the phone or IP ceiling is reached; **with `maxActiveCodOrders` at 2, two attacker sessions can fill a victim's phone bucket, but the victim's limited session gets 409 `PHONE_BUSY` with `canVerify`, verifies by OTP and places the next order (201), and a verified session on that phone is never refused; with it at 5, five are allowed and the sixth is refused for a limited session; with it at 1, the second is refused - the caps follow the setting, never a hard-coded 3**; a normal customer with one active order is unaffected; flushing Redis does not reset a counter; a blocklisted phone cannot place an order or request an OTP; `ORDERING_PAUSED` refuses new orders with a clear message while tracking and delivery keep working; concurrent requests cannot exceed a cap.
- **Tests:** `abuse.integration.spec.ts` (concurrent increments, device rotation, Redis flush, blocklist, kill switch) and a controller test for the 429 payload.
- **Effort:** M. **Dependencies:** WP-02. **Risk:** false positives on shared phones or a NAT; keep the limits generous, log every block, and let the admin allowlist a phone. **Rollback:** each limit is a config value and each check has its own flag.

---

#### WP-03 · Atomic money paths, outbox and reconciliation
- **Apps:** API, admin, rider, customer.
- **Findings closed:** `CQ-11`, `CQ-09`, `CQ-10`.
- **Files/modules:** `orders.service.ts` (`deliverOrder`, `finalizeDeliverySideEffects`, `create`, cancel/reject), `order.schema.ts`, new `order-idempotency.schema.ts`, new `checkout-lock.schema.ts`, `riders.module.ts` (ledger/settlement), new `receivables.schema.ts`, `promos.module.ts`, `jobs.module.ts`, new `apps/api/src/common/mongo-transaction.ts`, new `apps/api/src/modules/reconciliation/`, `apps/rider/src/screens/OrderAssignedScreen.tsx`, new `apps/rider/src/components/CashExceptionSheet.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`, `apps/admin/src/components/OrderDrawer.tsx`.
- **Approach:**
  - Add a `withTransaction` helper; run the `PICKED_UP → DELIVERED` conditional update, the rider ledger insert and the loyalty credit in one Mongo session, with deterministic idempotency keys (`orderId:delivered`, `orderId:ledger`, `orderId:loyalty`).
  - Make the door amount exact: `verifyOtpAndDeliver` compares `cashCollectedPaisa` with the stored `totalPaisa` and rejects a difference with 409 `CASH_MISMATCH`, leaving the order `PICKED_UP`. A new rider route `POST /v1/orders/:id/cash-exception` records `{ offeredPaisa, reason }` and raises an admin exception; only `adminDeliverOverride` (reason + audit) completes an order with a difference. On completion the ledger and `unsettledCashPaisa` grow by the **collected** amount (`riders.module.ts` `addUnsettledCash` is called with `cashCollectedPaisa`, fixing the current `saved.totalPaisa` call). A shortfall is posted to `receivables` (the customer owes it; it can be collected later or written off with a reason) and a separate `rider_debits` entry is created only when the admin explicitly rules the rider responsible. The rider never inherits the shortfall silently, and the settlement `$gte` check balances against what the rider actually holds.
  - The exception has a screen for each role: `CashExceptionSheet.tsx` (rider: expected total read-only, offered amount, required reason, deliver disabled while open), the `TrackOrderScreen.tsx` panel (customer: offered vs expected + call restaurant), and the `OrderDrawer.tsx` resolution actions (admin: wait / partial / rider responsible / return, each with a reason and audit). Each has a component test; the API test covers the four resolutions.
  - Replace the forever-unique order idempotency index with the two-phase, fenced `order_idempotency` claim described in §3.0: `{ _id: sha256(identityId+':'+key), state, leaseId, leaseUntil, orderId, createdAt, expiresAt }`, TTL on `expiresAt`, a 202 for a live pending claim, a conditional takeover that writes a new `leaseId` for an expired one, and the order insert plus claim completion (conditional on `leaseId`) in one transaction, so a stale holder's transaction aborts. The order also carries `checkoutClaimId` with a unique partial index as a second guard. An expired claim is conditionally deleted before a new insert. A repeat order after the window creates a new order instead of returning a delivered one.
  - Add the checkout lease around creation (`checkout_locks { _id: identityId, token, orderId?, expiresAt }` in Mongo, conditional upsert with a token compare on release, Redis as a fast path) so two tabs or devices with different keys cannot create two orders. The order-creation transaction writes `orderId` on the lease in the same commit as the insert (conditional on `token`), and the loser gets `409 CHECKOUT_IN_PROGRESS { retryAfterMs, orderId? }`: it links to the order when the lease has one, otherwise it waits and polls the same key or the active-order list (a 409 can arrive before any order exists, so it never promises an ID it cannot know). Because the lease is a Mongo document, a Redis outage does not open the duplicate window.
  - Keep notification/push work in an outbox collection processed by a BullMQ worker (`order_events` with `status`, `attempts`, `nextAt`).
  - Set `deliveredAt` in the same update (also feeds `CQ-24`).
  - Promo consumption moves inside the order transaction using a conditional update that enforces both the global and per-user limit. The per-user key is explicit: `u:<userId>` for a verified session and `p:<normalised contact phone>` for a limited one (`usedBy` is a string-keyed map, `promo.schema.ts:34`; today `promos.module.ts:129,175` keys it by the raw user id, which is `null` for a guest and shares one bucket). On session upgrade the phone count merges into the account key with `max`, so neither bucket is reset or double-counted; the trade-off (two people on one number share the limit) is documented. Cancel/reject refunds once, guarded by a `promoConsumed` marker.
  - Nightly reconciliation compares delivered orders vs ledger entries, delivered orders vs loyalty credits, ledger vs settlements, promo uses vs orders, and open receivables vs authorised partials. Differences are written to a report and shown on a new admin "Reconciliation" page with the exact expected/actual numbers.
  - The admin drawer reads `order.cashDiscrepancyPaisa` and shows expected vs collected.
- **Acceptance criteria:** a fault injected between the order update and the ledger leaves no `DELIVERED` order without cash; a retry completes exactly once; two concurrent deliver calls create one ledger entry and one loyalty credit; a rider delivering an 85,000-paisa order with 80,000 is rejected with 409 and the order stays `PICKED_UP`; after the audited admin partial the rider's unsettled balance grows by 80,000 (not 85,000) and a 5,000 receivable is open; settling 80,000 leaves the rider at zero; marking the rider responsible adds a 5,000 debit with an audit entry; the reconciliation page lists the open receivable; a promo at its limit rejects the next order and a cancelled order restores it; **a `perUserLimit: 1` promo is usable by two guests with different phones, refused for the same phone in a new session, and not reset after that session verifies**; the reconciliation report is zero on clean data and names the exact difference on tampered data; the drawer shows expected vs collected; **the rider exception sheet leaves the order `PICKED_UP` and the customer panel shows offered vs expected with the call link**; each of the four admin resolutions produces the documented ledger/receivable result; **with Redis stopped, two different-key submissions still produce one order and one 409 (the Mongo lease)**.
- **Idempotency acceptance:** a retry with the same key within 24 h returns the same order; the same cart after the window creates a new one; **the API process is killed after the claim insert and before the order insert (fault injection), a retry after the 30 s lease creates exactly one order**, and a second concurrent retry gets 202, not a second order; an expired claim is reused, not blocked by the TTL monitor's delay; two tabs with two different keys produce one order and one 409; **a request stalled past its lease is resumed after another request has completed the claim (fault injection with two workers): the resumed request aborts its transaction and exactly one order exists**.
- **Tests:** `orders.delivery.integration.spec.ts` (real Mongo replica set), `orders.idempotency.spec.ts` (including the kill-and-retry and the stall-then-resume cases), `checkout.lock.spec.ts` (including a run with Redis stopped), `riders.ledger.spec.ts`, `promos.integration.spec.ts`, `reconciliation.spec.ts`, component tests for `CashExceptionSheet`, the tracking panel and the drawer resolutions, and the lifecycle e2e from WP-12.
- **Effort:** L. **Dependencies:** WP-12 (integration harness), WP-05 (Atlas replica set in staging). **Risk:** transaction retry semantics (`TransientTransactionError`) and test Mongo must be a replica set. **Rollback:** keep the old non-transactional path behind `MONEY_PATH_V2=false`; the outbox can be drained manually.

---

#### WP-04 · Admin contract fixes, the OTP setting and the pinned delivery radius
- **Apps:** API, admin, customer.
- **Findings closed:** `CQ-01`, `CQ-02`, `CQ-03`, `SEC-08`, `ST-11`; customer problem `#2`; the promo-naming part of `CQ-28`.
- **Files/modules:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/app-config/app-config.module.ts`, `store-settings.schema.ts`, `promos.module.ts`, `promo.schema.ts`, `orders.controller.ts`, `orders.service.ts`, `apps/api/src/main.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`, new `apps/api/migrations/YYYYMMDD-clamp-store-settings.ts`.
- **Approach:**
  - `CQ-01`: add `otpVerificationRequired` to `StoreSettings` and `UpdateStoreSettingsDto`, but **do not feed it into guest sign-in**. Rename `isOtpRequired()` to `isAccountOtpRequired()`: the setting is the runtime switch, `REQUIRE_CUSTOMER_OTP` is the default, and `CUSTOMER_OTP_MODE` (`off | returning_only | always`) decides the prompt scope. `guestSignIn` (=`auth.service.ts:71-74`) stops throwing; the verification prompt is a client decision backed by the server's session level. Add a help text in the admin form: "Never blocks placing an order."
  - `CQ-02`: rename form state, payload and table to `usageLimit`; show `usedCount / usageLimit`.
  - `CQ-03`: send a numeric `redeemPoints` (default `min(available, requested)`); remove `enableImplicitConversion` and add explicit `@Type(() => Number)` to numeric DTOs (`SEC-08`); return the server-computed breakdown so the preview matches.
  - `ST-11`: make the constants authoritative everywhere, not just in the DTO.
    - `UpdateStoreSettingsDto`: `@Max(15)` on `maxDeliveryRadiusKm` (keep `@Min(1)`), and remove `restaurantLat`/`restaurantLng` from the DTO and `ADMIN_ONLY_FIELDS`, so a PATCH containing coordinates is rejected by `forbidNonWhitelisted`.
    - `store-settings.schema.ts`: `max: 15` on the radius (today `max: 100`).
    - `orders.service.ts` `create()` (lines ~153–155): stop preferring stored values. Use `RESTAURANT_LAT`, `RESTAURANT_LNG` and `MAX_DELIVERY_RADIUS_KM` from `packages/utils/src/restaurant.ts`, or at minimum `Math.min(storeCfg?.maxDeliveryRadiusKm ?? MAX, MAX)` for the radius; the coordinates always come from the constants.
    - `app-config.module.ts` `getPublicConfig()` (lines ~186–190): return the constants for the centre and radius (the map pin and the distance readout then agree with the server), while the stored values remain for display only.
    - A migration `clamp-store-settings` sets `maxDeliveryRadiusKm = min(current, 15)` and the coordinates to Chiniot in every existing settings document; a boot-time assertion refuses to start if the effective values are outside the Chiniot box / above 15 km.
    - `StoreAndPromosPage.tsx` stops putting coordinates in the PATCH payload and renders them as **disabled** inputs (a read-only input is still submitted), labelled "Fixed by deployment (Chiniot)".
- **Acceptance criteria:** the exact admin form payload passes the real `ValidationPipe` (201), and a UI unit test asserts that payload has no `restaurantLat`/`restaurantLng` keys while the inputs are disabled; a capped promo is created and displayed; 50 available points reduce the server total by Rs. 50 and match the preview; a 16 km radius payload is rejected; a payload with `restaurantLat: 31.55` (Lahore) is rejected with 400; **with a seeded settings document of 100 km and Lahore coordinates in Mongo, `POST /orders` for a pin 20 km from Chiniot is rejected and `GET /app-config` returns 15 km/Chiniot**; the API refuses to boot when the effective values are outside the Chiniot box; `redeemPoints: true` is rejected; numeric strings still work where intended; **toggling the OTP setting and placing a first order succeeds**.
- **Tests:** controller tests for app-config, promos and orders DTOs; `store-settings.integration.spec.ts` (seed 100 km/Lahore, assert the read path); the OTP toggle test in WP-02; frontend unit tests for the payload builders.
- **Effort:** M. **Dependencies:** none (the migration uses the WP-19 ledger if it lands first; otherwise a one-off script converted later). **Risk:** removing implicit conversion can break other DTOs at runtime even though TypeScript is happy; the contract e2e suite must run. **Rollback:** re-enable conversion (not recommended) or revert per-controller; the migration is forward-only but harmless (it only narrows).

---

#### WP-05 · Production platform: always-on, one region, Redis, backups, monitoring, staging
- **Apps:** API, admin, customer, rider (observability), infrastructure.
- **Findings closed:** `PF-01`, `PF-11`, `SEC-03`, `SEC-04`, `ST-02`; the region half of `PF-15`; customer problem `#12`.
- **Files/modules:** `render.yaml`, new `render.staging.yaml` (or env groups), `Dockerfile`, new `docs/OPERATIONS.md`, `apps/api/src/modules/health/health.module.ts`, frontends' Sentry init, `.github/workflows`.
- **Approach:**
  - Move the API to an always-on paid instance (Render Starter or a host with the chosen region). Set `plan: starter`; keep the health check.
  - Choose one region for API, Mongo and Redis. If staying on Render, use Singapore for all three; if moving, prefer a Mumbai region for all three (see D-2). Document the choice and the measured RTT from Chiniot.
  - Paid Redis tier; Atlas M10+ with continuous backups (or a scheduled `mongodump` to object storage) and a documented restore runbook.
  - Sentry for API and the three frontends (PII scrubbing), pino with request IDs, uptime monitor on `/v1/health` with an alert to the owner's phone/email, and basic dashboards (latency, 5xx, queue depth).
  - Staging: a second API service, staging static sites and separate Atlas database/Redis, seeded from an anonymised fixture, with the same env schema.
- **Acceptance criteria:** a request after 30 idle minutes responds in < 1 s; the region is documented; a restore from backup has been done and recorded with row counts; an intentional `/v1/health` outage pages the owner; the staging URL serves the full app; the monitoring dashboard shows the API.
- **Tests/evidence:** a dated `docs/BACKUP_RESTORE_DRILL.md` record; an alert screenshot; a cold-start timing; the staging smoke test in CI.
- **Effort:** L. **Dependencies:** WP-01. **Risk:** cost; database move downtime. **Rollback:** keep the old services until the new ones pass, then switch DNS/URLs.

---

#### WP-05b · Production map tiles before launch
- **Apps:** customer, rider (web + Android), infrastructure.
- **Findings closed:** none by ID (it removes a launch risk the review notes under Maps/tiles in section 4; it hardens the fixed Leaflet + OSM rule).
- **Files/modules:** the Leaflet map components in `apps/customer` and `apps/rider`, `packages/ui` map wrapper if present, `apps/*/src/lib/env.ts`, env examples, `docs/OPERATIONS.md`, go-live checklist.
- **Approach:**
  - Open a MapTiler or Stadia account (D-3), put the tile URL and key in `VITE_MAP_TILE_URL`/`VITE_MAP_TILE_KEY` per app, keep Leaflet, and add the provider's required attribution.
  - Add a visible fallback when tiles fail (a grey map with a "Map unavailable — open in Maps" link plus the status text), and a Sentry breadcrumb on tile errors.
  - Document the free tier and the per-1,000-tile price; set a billing alert.
  - Offline tile caching for riders stays in WP-24.
- **Acceptance criteria:** a production build makes no request to `tile.openstreetmap.org`; attribution is visible; blocking the tile host shows the fallback, not a blank map; the tile cost estimate is recorded.
- **Tests:** a Playwright network assertion on the production build and a manual provider-quota check.
- **Effort:** S (~2 h plus account setup). **Dependencies:** D-3 decided, owner account. **Risk:** low; offline-caching terms are checked in WP-24. **Rollback:** the tile URL is an env value; revert to the previous provider.

---

#### WP-06 · Auth lifecycle hardening
- **Apps:** API, admin, rider.
- **Findings closed:** `SEC-02`, `SEC-05`, `SEC-06`, `SEC-07`.
- **Files/modules:** `auth.service.ts`, `auth.controller.ts`, `refresh-token.schema.ts`, `users.service.ts`, `users.controller.ts`, `riders.module.ts`, admin `LoginPage`/settings, rider `LoginScreen`, `device-trust.service.ts`.
- **Approach:**
  - Change-password (authenticated), forgot-password (rate-limited, always the same response, single-use hashed token by SMS/email, 15 min), reset-password (revokes all refresh tokens and all device trust), and an admin-triggered reset for staff/riders.
  - `suspendUser` rejects self-suspension and any suspension that would leave zero active admins.
  - Refresh tokens (carrying `familyId`, `deviceId` and `sessionId` from WP-02) gain `jti`, `usedAt` and `replacedBy`; reuse of a rotated token revokes the whole family, logs an alert and requires re-login. A short server grace window returns the same rotated token to a second tab (also helps `CQ-13`). Family revocation does **not** clear device trust; "log out everywhere" and password reset do.
  - Settlement QR signs with `SETTLEMENT_QR_SECRET` (and a `_PREVIOUS` for rotation), not `JWT_SECRET`.
- **Acceptance criteria:** a rider/admin can recover a forgotten password; an admin cannot suspend themselves or the last admin; reusing an old refresh token kills the family but a re-login on the same device needs no OTP; "log out everywhere" does require an OTP next time; rotating `JWT_SECRET` does not invalidate settlement QRs and rotating the settlement secret does.
- **Tests:** auth unit + integration tests, a refresh-reuse test, a device-trust revocation test, a settlement QR test.
- **Effort:** M. **Dependencies:** WP-02 (token-family fields), WP-05 (SMS/email provider, staging). **Risk:** lockout if reset delivery fails; keep an admin override. **Rollback:** feature flags per endpoint.

---

#### WP-07 · Android push and background GPS
- **Apps:** customer, rider (Capacitor Android), API (FCM).
- **Findings closed:** `ST-04`, `IN-02`, `IN-13`.
- **Files/modules:** `apps/{customer,rider}/android/app/build.gradle`, `AndroidManifest.xml`, `lib/push.ts`, `lib/location.ts`, `.github/workflows/android.yml`, Firebase project config (secret).
- **Approach:**
  - The owner creates/uses one Firebase project; `google-services.json` is stored as a CI secret (base64), decoded into both Android app folders at build time, never committed.
  - The Gradle script fails the build when push is enabled and the file is missing (instead of silently skipping the plugin).
  - Notification tap deep links: customer → `/orders/:id/track`; rider → the offer or active order.
  - Background location: foreground service with notification, permissions flow (including Android 13 notification permission and background location), battery-optimisation guidance, and a screen-off test.
  - CI builds a debug APK on PR and a signed AAB on tag (keystore in secrets); Play Store steps documented.
- **Acceptance criteria:** a rider receives an offer while the app is killed; GPS streams for 30 minutes with the screen off; the customer receives a status push; tapping it opens tracking; CI produces installable artifacts.
- **Tests:** a real-device test record (device, Android version, result) in `docs/DEVICE_TESTS.md`; a CI assertion that the plugin applied.
- **Effort:** M. **Dependencies:** owner Firebase account and signing key; WP-05 for secrets. **Risk:** OEM battery managers kill the service. **Rollback:** a `PUSH_ENABLED` flag and the previous APK.

---

#### WP-08 · Dispatch, presence and socket resilience
- **Apps:** API, rider, admin.
- **Findings closed:** `IN-03`, `IN-06`, `IN-10`, `IN-11`, `CQ-12`.
- **Files/modules:** `orders.service.ts` (offer creation, re-dispatch), `realtime.gateway.ts`, `riders.module.ts`, `jobs.module.ts`, new `apps/api/src/modules/jobs/dispatch.sweeper.ts`, `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/admin/src/pages/DashboardPage.tsx`.
- **Approach:**
  - One TTL constant (say 45 s), sent to the rider as `expiresAt` **and persisted on the order** (`dispatch.offerExpiresAt`); the sheet counts down from it; the BullMQ timeout uses it; the admin sees the same expiry.
  - A sweeper (boot + every 15 s) re-offers `READY` orders whose offer lease expired or is missing, and raises `order:no-rider` after N rounds, so a Redis restart cannot strand a READY order.
  - Heartbeat: `lastSeenAt` on socket connect and every ≤ 60 s GPS ping; a repeatable job marks riders offline after 5 minutes without either; `rider:status:changed` updates the admin board.
  - Re-dispatch/unassign resets `deliveryOtpAttempts` and rotates the OTP.
  - Remove `transports: ['websocket']` from the server so polling fallback works.
  - Replace the `CANCELLED` event to the old rider with `delivery:unassigned` and a friendly message.
- **Acceptance criteria:** offer sheet and server expire together; **killing Redis during an active offer re-offers the order or raises no-rider within 15 s (sweeper test)**; a killed rider app goes offline within 5 min; a re-dispatched order can be delivered by the new rider with a fresh OTP counter; a client forced to polling stays connected; an unassigned rider sees "order reassigned", not "cancelled".
- **Tests:** unit tests for the TTL and sweep; a sweeper test with an emptied Redis; an integration test for the OTP reset; a socket test with `transports: ['polling']`.
- **Effort:** M. **Dependencies:** WP-12 harness for integration. **Risk:** low. **Rollback:** config flag for the TTL.

---

#### WP-09 · Customer order-loop correctness
- **Apps:** customer, API.
- **Findings closed:** `CQ-04`, `CQ-05`, `CQ-06`, `CQ-07`, `CQ-08`, `IN-04`, `IN-05`; customer problems `#1`, `#5`, `#8`, `#9`, `#10`, `#11`.
- **Files/modules:** `OrderDetailScreen.tsx`, `OrdersScreen.tsx`, `ProductDetailScreen.tsx`, `ItemDetailContent.tsx`, `MenuRow.tsx`, `FocusMode.tsx`, `AddButton.tsx`, `HomeScreen.tsx`, `SearchScreen.tsx`, `CartPanel.tsx`, `CheckoutScreen.tsx`, `ProfileScreen.tsx`, `BottomNav.tsx`, new `apps/customer/src/lib/pending-ratings.ts`, `menu.service.ts`, `menu.schema.ts`, `users.service.ts`, `users.controller.ts`, `users.dto.ts`, `orders.controller.ts`, `orders.service.ts`, `order.schema.ts`, `packages/shared-types/src/enums.ts` (active statuses), `packages/shared-types/src/orders.ts`.
- **Approach:**
  - `CQ-04`: read `order.rating.*`, disable the form after submit, treat 409 as "already rated". A failed submit is queued in `ff:ratingDraft:<orderId>` and flushed exactly once on reconnect (a per-order `sentAt` marker), so an offline rating is neither lost nor sent twice.
  - `CQ-05`: real `page` cursor or infinite query at 50/page; fix cache keys so the Orders dot works. `BottomNav.useHasActiveOrders` reads the same per-page cache key the orders list writes (or a dedicated `useActiveOrders` query on `QK.myActiveOrders`), not the old flat `QK.myOrders`, so the dot survives the per-page cache-key change and lights for `DELIVERY_FAILED` through the shared active set. Add a dedicated `MyOrdersQueryDto` with an optional `status` (`active` expands through the shared `ACTIVE_ORDER_STATUSES`, which includes `DELIVERY_FAILED`) so `GET /v1/orders/my?status=active` is a valid request instead of a 400 from `forbidNonWhitelisted`; the Home active-order banner and tracking use it, backed by the index `{ customerId: 1, status: 1, createdAt: -1 }`. Use the same constant in the active-COD count (today six statuses, `orders.service.ts:177-189`).
  - `CQ-06`: single navigation callback.
  - `CQ-07`: shared `isSoldOut` helper used by every menu surface; search shows sold-out items with a chip (or remove the dead branch).
  - `CQ-08`: `autoSoldOut` marker so stock release never re-enables a staff-disabled item.
  - `IN-04`: for a verified session, `PATCH /v1/users/me` before placing the order when the name changed and invalidate the profile query; for a limited session the typed name travels in the order payload only (the profile write is refused by the scope guard).
  - `IN-05`: `GuestSignInModal` returns the authenticated user and the payload is rebuilt from it.
  - `CE#10`: CartPanel gets the same store-closed guard and drift check as CartScreen; address save de-duplicates; ProfileScreen gets add and edit for addresses, backed by a new `PATCH /v1/users/me/address/:addressId` (today only POST and DELETE exist); Clear Saved Data offers to clear cart and recent searches too.
  - `CE#11`: terminal `REJECTED` banner, remove the phantom `vehicleInfo` or add it to the rider schema/projection, restaurant phone link on tracking after acceptance, and a non-terminal `DELIVERY_FAILED` warning banner (not a terminal state) that keeps polling.
- **Acceptance criteria:** every item has a regression test; a rated order shows stars and no second submit; **an offline rating is queued, sent exactly once on reconnect and never duplicated**; 120 past orders are all reachable; `GET /v1/orders/my?status=active` returns 200 and includes an order in `DELIVERY_FAILED` (and a bogus status returns 400); the Home banner shows a needs-attention style for it; **the Orders dot lights for a `DELIVERY_FAILED` order and still works after paging (BottomNav test)**; adding from product detail goes back one screen; a `stockCount: 0` item is sold out everywhere and tapping + never silently fails; a cancelled order does not re-enable an 86'd item; an edited name survives reload; the guest modal identity matches the order; duplicate addresses are not created; an address can be added and edited from Profile.
- **Tests:** component tests for OrderDetail, Orders, CartPanel, MenuRow, Home banner; a rating-queue test (offline → reconnect → one request); an API test for `autoSoldOut` and the active filter; a checkout identity test.
- **Effort:** L. **Dependencies:** WP-12 for the tests, WP-02 for identity. **Risk:** low. **Rollback:** per-commit.

---

#### WP-10 · Live board exceptions and store-config push
- **Apps:** API, admin, customer.
- **Findings closed:** `IN-01`, `IN-07`, `IN-08`; customer problem `#7`.
- **Files/modules:** `app-config.module.ts`, `realtime.gateway.ts`, `orders.service.ts`, `orders.controller.ts`, `apps/admin/src/pages/DashboardPage.tsx`, `apps/customer/src/App.tsx`.
- **Approach:**
  - Customer sockets join a `customers` room; settings updates emit to both `restaurant:main` and `customers` (the customer listener already exists).
  - The board gets an **Exceptions** column for `DELIVERY_FAILED`, `REJECTED`, stale unassigned and stuck orders, each with an action.
  - Replace `GET /orders?limit=100` grouping with an active-only endpoint (per-status queries with limits, or one `GET /orders/active` returning a light DTO). The board no longer depends on history size.
  - Route-aware gates in `apps/customer/src/App.tsx`: replace the early returns at lines 173–221 with a wrapper that renders the maintenance/force-update screen only on routes that are not needed by an active order. `/orders/:id/track`, the order read calls and a call-restaurant link stay reachable with a banner; everything else is still gated.
- **Acceptance criteria:** an open customer session flips to closed within 1 s of an admin change; a failed delivery appears in Exceptions; with 150 active orders the board shows all of them; **with maintenance mode on and an active order, tracking and the call link load with a banner (Playwright), and with no active order the full-screen gate still blocks**; the same for a force-update below `minVersion`.
- **Tests:** a socket test for the customer room; an API test for the active endpoint; a board component test; a gate component/Playwright test for both modes with and without an active order.
- **Effort:** M. **Dependencies:** none. **Risk:** low. **Rollback:** keep the old query behind a flag.

---

#### WP-11 · Checkout trust: idempotency, promo preview, radius feedback
- **Apps:** customer, API.
- **Findings closed:** customer problems `#3`, `#6`, `#13`.
- **Files/modules:** `CheckoutScreen.tsx`, `HomeScreen.tsx`, new `RecoverOrderModal.tsx`, `lib/api.ts`, new `lib/checkout-draft.ts`, `orders.controller.ts`, `orders.service.ts`, `promos.module.ts`, new `POST /v1/orders/quote`.
- **Approach:**
  - Promo preview before sign-in: a public, rate-limited `POST /v1/promos/validate` with `{ code, subtotalPaisa }` that returns the discount only (no user data); per-user limits stay in order creation. Alternatively prompt sign-in before Apply while preserving the code.
  - Pin feedback uses the same distance/radius check as submit: green inside, amber/red outside, submit disabled outside; one rounding function so the toast and check agree.
  - Checkout draft in `localStorage`/IndexedDB (`ff:checkoutDraft:<deviceId>`), shared across tabs, with a Web Lock (localStorage lease fallback) for submission; the key is `sha256(canonicalPayloadHash + ':' + draftId)`, which the server prefixes with its identity id. The draft lifecycle is the one rule in §3.0: retry the same `draftId` on timeout, persist `completedOrderId` when the response arrives, and rotate only on the next checkout entry or cart change (or after the 24 h window). On a 202 in-progress response, retry the same key; on a 409 checkout-in-progress, link to the in-flight order when the response carries its ID, otherwise show the wait state and poll. A `POST /v1/orders/quote` runs the same pricing without writes so the customer sees the server total before confirming.
  - If an order is already in flight for this customer, show it before allowing a second one.
  - "Find my order" (`RecoverOrderModal.tsx`, opened from Home and Orders on a limited session with no active order): verify the contact phone to claim the order, or enter the order number and the OTP sent to the order's contact phone; the second path returns a tracking-only session. It uses the WP-02 endpoints and never exposes account history.
- **Acceptance criteria:** a first-time guest can preview a promo; an outside-radius pin is visibly rejected before submit; a reload + retry of the same draft returns the same order; **two real tabs submitting the same draft create exactly one order** (Playwright, same browser context); a tab submitting while another is in flight sees the in-progress message, not a new order; **a 409 that arrives before the order exists shows the wait state and then resolves to the same single order**; **the same cart ordered again right after success creates a new order (the draft was rotated), while a kill between submit and response and a reopen returns the first order (the draft was not rotated)**; a draft older than 24 h starts a new order; an edited payload warns about the in-flight order; the quote total equals the created order total; **after clearing site data, "Find my order" with the same phone recovers the active order, and a mistyped number leads to the staff-assisted path (the restaurant phone is shown, staff correct the number with an audit entry, and the customer then verifies)**.
- **Tests:** checkout component tests, an API idempotency-expiry test, a two-tab Playwright test, a draft-rotation test (success vs lost response), a recovery component/integration test, a quote-vs-create test.
- **Effort:** M. **Dependencies:** WP-04 (numeric loyalty), WP-03 (claim and lease), WP-02 (recovery endpoints). **Risk:** quote/create divergence; share one pricing function. **Rollback:** remove the quote call; orders still work.

---

#### WP-12 · Test safety net
- **Apps:** API, customer, admin, rider, CI.
- **Findings closed:** `CQ-25`, `CQ-26`, `CQ-27`.
- **Files/modules:** `apps/api/test/`, `apps/api/src/**/*.spec.ts`, `apps/customer/src/**/*.spec.tsx`, `apps/{admin,rider}/src/**/*.spec.ts`, `apps/api/package.json` (jest config), `.github/workflows/ci.yml`, new `apps/e2e/` (Playwright).
- **Approach:**
  - Add `mongodb-memory-server` pinned to one Mongo version, started as a replica set (needed for transactions), plus factories and a `TestDb` helper.
  - Four integration specs: concurrent rider claim (two accepts, one wins), OTP attempt cap and lockout, settlement over-payment (`$gte`), delivery finalisation with an injected failure.
  - One lifecycle e2e: create → accept → prepare → ready → dispatch → accept → pickup → deliver → assert ledger, loyalty, promo, socket events. Use ephemeral Mongo and Redis (or an in-memory Redis substitute) with the real services.
  - Idempotency crash test: a test hook that throws after the claim insert and before the order insert, then a retry; plus a two-request concurrency test.
  - Frontend component tests for Checkout totals/phone, TrackOrder states (including `DELIVERY_FAILED`), OrderDetail rating, CartPanel parity.
  - A stage-state test matrix: every row of §3.2 has a named test for loading, empty, offline and error, for the 10 screens (Home, Menu, Search, Cart, Checkout, Orders, Order detail, Track, Product, Profile) **and for the 10 journey stages**, with the rider app included: Identity (OTP provider down → PIN or guest, wrong code, expired code), Place order (202 retry, 409 with and without `orderId`, 5xx retry with the same key), Handover (rider offline deliver stays `PICKED_UP` and records no cash, OTP lockout, cash exception open/resolved), and Rating/reorder (offline rating queued once, 409 already rated, reorder diff). This adds the missing Search failure tests, the product-detail double-back regression test (`CQ-06`) and the offline/empty states of Home, Cart and Profile. `docs/TESTING.md` lists stage × state → test name, and CI fails if a listed test is removed.
  - Socket session scope: a limited session's socket cannot join another account's order room or receive its `order:status`/`rider:location:update`.
  - Playwright: two tabs, one order.
  - Coverage gates in CI: API lines ≥ 70 %, branches ≥ 60 %, money/auth modules ≥ 90 %; frontends lines ≥ 60 %.
- **Acceptance criteria:** all new tests run in CI, are deterministic (no sleeps, fixed clock), and fail if the corresponding finding is reintroduced. Every §3.2 row has its four state tests listed in `docs/TESTING.md`. The coverage gate fails a deliberately uncovered line.
- **Tests:** they are the deliverable; document patterns in `docs/TESTING.md`.
- **Effort:** L. **Dependencies:** none to build the harness (week 4); the finalisation spec lands with WP-03. **Risk:** e2e flakiness and Mongo version drift. **Rollback:** keep unit tests; mark e2e as required only after two green weeks.

---

#### WP-13 · API contract generation
- **Apps:** API, admin, customer, rider, shared packages.
- **Findings closed:** `ST-03`, `CQ-18`.
- **Files/modules:** `apps/api/src/**/*.dto.ts`, `orders.controller.ts`, `packages/shared-types/src/schemas.ts`, new `packages/api-client/`, `apps/*/src/lib/api.ts`.
- **Approach:**
  - Choose one source of truth. Recommended: adopt the existing Zod schemas for the public request/response contract, serve them through `nestjs-zod` (or generate OpenAPI from `@nestjs/swagger` if the team prefers decorators), emit `openapi.json`, and generate a typed client into `packages/api-client`.
  - Migrate admin first (it contains `CQ-01`/`CQ-02`), then customer, then rider.
  - CI regenerates and fails on drift. Delete the unused Zod module if the Swagger route is chosen (`CQ-18`).
- **Acceptance criteria:** `pnpm generate:contract` leaves no diff; no frontend redeclares menu/app-config/order shapes; the contract e2e suite still passes; the four contract bugs would be compile errors.
- **Tests:** a CI drift check and a type-level test for a deliberately wrong field.
- **Effort:** L. **Dependencies:** WP-04. **Risk:** churn across three frontends; mitigate by adopting app by app. **Rollback:** keep the generated client optional while migrating.

### Phase 2 — Public launch (weeks 10–16)

---

#### WP-14 · Frontend speed and startup
- **Apps:** customer, rider, admin.
- **Findings closed:** `PF-02`, `PF-03`, `PF-12`.
- **Files/modules:** `apps/{customer,rider}/src/App.tsx`, `vite.config.ts`, `TrackOrderScreen.tsx`, `capacitor.config.ts`, `index.html`, local font assets.
- **Approach:** `React.lazy` for map and heavy routes with a real fallback; measure with the Vite visualizer. Fit map bounds once; afterward update the rider marker and pan only when out of view. Bundle Inter locally, preload the critical font, hide the splash when the app is ready. Enforce `size-limit` budgets in CI.
- **Acceptance criteria:** customer initial JS ≤ 180 KB gzip, rider entry ≤ 180 KB gzip; no maps chunk in the initial preload; the tracking map does not jump on rider updates; offline start keeps the font.
- **Tests:** a size-limit CI job and a Playwright/Lighthouse budget run.
- **Effort:** M. **Dependencies:** none. **Risk:** low. **Rollback:** per-route.

---

#### WP-15 · Backend throughput and latency
- **Apps:** API, admin.
- **Findings closed:** `PF-04`, `PF-05`, `PF-06`, `PF-07`, `PF-08`, `PF-09`, `PF-10`, `PF-14`, `PF-16`; the round-trip half of `PF-15`.
- **Files/modules:** `menu.service.ts`, `menu.schema.ts`, `orders.service.ts`, `order.schema.ts`, `app.module.ts`, `redis.service.ts`, `app-config.module.ts`, `realtime.gateway.ts`, `main.ts`, `jobs.module.ts`.
- **Approach:**
  - Search: Atlas Search with autocomplete/ngram for menu and order fields (keep substring semantics), denormalise customer name/phone onto orders, drop the unused text index, keep the `status + createdAt` compound index.
  - Menu Redis cache 30–60 s with invalidation on admin writes + ETag.
  - List endpoints use `.select()` and a light board DTO; the board gets `refetchInterval: 10_000` (it has only a 10 s `staleTime` today, `DashboardPage.tsx:44`, so nothing polls without this change) plus a component test that asserts the interval.
  - `reserveStock` becomes one `bulkWrite` with conditional filters plus one compensating release.
  - App-config cache invalidation over a Redis channel; throttler uses Redis storage; `memoryLocations` pruned on write.
  - Remove the secondary HTTP port.
  - Order create: aggregate the read-only pre-checks, use a kitchen counter instead of `countDocuments`, cache the menu pricing read, consume the promo in the order transaction. Instrument round trips per order create and assert ≤ 10.
  - Socket fan-out: batch fleet updates every 1–2 s, add a `leave:order` handler, throttle `join:order`, and add a socket load test.
- **Acceptance criteria:** the section 2.3 budgets pass in the load test; round trips ≤ 10 for a 3-item cart; the cache hit ratio is visible; the socket test with 25 riders × 5 staff tabs stays within CPU/memory targets.
- **Tests:** the k6 scenario from WP-20a, socket load test, cache invalidation test.
- **Effort:** L. **Dependencies:** WP-05 (region), WP-20a (harness). **Risk:** search semantics regressions; keep contract tests. **Rollback:** per-change feature flags; the regex path stays until Atlas Search passes the same tests.

---

#### WP-16 · One socket, web push and the app shell
- **Apps:** customer.
- **Findings closed:** `IN-09`, `IN-12`.
- **Files/modules:** `apps/customer/src/App.tsx`, `TrackOrderScreen.tsx`, new `lib/socket-context.tsx`, `vite.config.ts`, new service worker.
- **Approach:** one app-level socket shared through context (the rider app already does this); `vite-plugin-pwa` with an app-shell cache and a web-push subscription (VAPID or FCM web) registered like the native token; offline page.
- **Acceptance criteria:** one socket connection for the whole app; a web push arrives with the tab closed on desktop/Android Chrome; the app shell loads offline; clicking the notification opens the order.
- **Tests:** a component test for the context; a manual browser matrix record.
- **Effort:** M. **Dependencies:** WP-07 (FCM project). **Risk:** push permission friction. **Rollback:** feature flag.

---

#### WP-17 · Code-quality debt burn-down
- **Apps:** all.
- **Findings closed:** `CQ-13`, `CQ-14`, `CQ-16`, `CQ-17`, `CQ-19`, `CQ-20`, `CQ-21`, `CQ-23`, `CQ-24`, `CQ-28`.
- **Files/modules:** `apps/*/src/lib/api.ts`, `orders.service.ts`, `orders.controller.ts`, `riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `menu.controller.ts`, `TrackOrderScreen.tsx`, `EarningsScreen.tsx`, `DashboardPage.tsx` analytics, `MenuPage.tsx`, `CheckoutScreen.tsx`, `RidersPage.tsx`, `OrderDrawer.tsx`, `OrderAssignedScreen.tsx`, `AdminLayout.tsx`, `OrderDetailScreen.tsx`, `HomeScreen.tsx`, `CartScreen.tsx`, `ProfileScreen.tsx`, `CustomersPage.tsx`, `ScanSettlementDialog.tsx`, `DeliveryRequestSheet.tsx`, `StoreAndPromosPage.tsx`, `AnalyticsPage.tsx`, `DashboardScreen.tsx` (rider), `packages/shared-types/src/enums.ts`, ESLint config.
- **Approach:**
  - `CQ-13`: cross-tab refresh lock via `BroadcastChannel`/localStorage, plus the server grace window from WP-06.
  - `CQ-14`: remove the dead phone branch or implement the phone `$or`; paginate customer matches or denormalise.
  - `CQ-16`: simplify the order counter to one idempotent `ensureCounter()`.
  - `CQ-17`: split `orders.service.ts` (1,187 lines) into `orders.create.service.ts`, `orders.lifecycle.service.ts`, `orders.delivery.service.ts` and `orders.query.service.ts` behind a thin `orders.service.ts` facade; move order DTOs to `order.dto.ts`; split `riders/app-config/promos.module.ts` by Nest convention; split the 19 hand-written files over 400 lines (the frontend giants `MenuPage.tsx` 1,096, `CheckoutScreen.tsx` 1,008, `RidersPage.tsx` 855, `DashboardPage.tsx` 793, `OrderAssignedScreen.tsx` 711, `OrderDrawer.tsx` 705, `TrackOrderScreen.tsx` 691, `AdminLayout.tsx` 655, `OrderDetailScreen.tsx` 531, `ScanSettlementDialog.tsx` 478, `CustomersPage.tsx` 476, `HomeScreen.tsx` 475, `ProfileScreen.tsx` 474, `CartScreen.tsx` 444, `StoreAndPromosPage.tsx` 417, `AnalyticsPage.tsx` 402, rider `DashboardScreen.tsx` 509, and API `riders.module.ts` 434) into page shells plus hooks and section components. Add ESLint `max-lines` (warn 250, error 400), `max-lines-per-function` 80 and `complexity` 15, with a checked-in allowlist that may only shrink; the split runs in two waves (weeks 11–12 and week 14).
  - `CQ-19`: extract `packages/api-client` (axios factory + refresh single-flight + socket factory) and thin per-app stores.
  - `CQ-20`: remove or wire pino, remove unused `@hookform/resolvers`, gate customer screens on `bootStatus` or remove the field.
  - `CQ-21`: type socket payloads and API responses; `no-explicit-any` warning with a per-directory budget.
  - `CQ-23`: add `vehicleInfo` to the user schema/projection or remove the UI line; delete the duplicate menu route.
  - `CQ-24`: the analytics spec in §4.2 in full (endpoint and DTO, Asia/Karachi day boundaries, aggregation pipeline, `{ status: 1, deliveredAt: 1 }` index, continuous buckets, matching week label, CSV export, admin guard and the cross-midnight integration test).
  - `CQ-28`: the naming sweep (`usageLimit` and the rider-location events). The real event names are `rider:location` (client→server, `RIDER_LOCATION_EMIT`), `rider:location:update` (server→order room, singular) and `rider:locations:update` (server→admin fleet, plural), all in `packages/shared-types/src/enums.ts:65,68,71`; there is no `fleet:locations:update`. The sweep documents all three in one comment block, replaces any string literal that bypasses the enum with the enum, and renames nothing unless the audit finds a real bypass. Acceptance: `rg "fleet:locations"` returns nothing and the admin fleet map still receives `rider:locations:update`.
- **Acceptance criteria:** `pnpm lint:size` passes with an empty allowlist; no hand-written source file is over 400 lines (the 19 files over 400 today are split); every extracted service or hook keeps its existing tests passing and gains at least one test; lint budget passes; no regression in tests; each sub-item is its own commit with its finding ID.
- **Tests:** existing suite plus new unit tests for the counter and search.
- **Effort:** L. **Dependencies:** WP-13 for the api-client extraction. **Risk:** broad surface; do one ID per PR. **Rollback:** per-commit.

---

#### WP-18 · Security hardening and supply chain
- **Apps:** API, frontends, CI, Docker.
- **Findings closed:** `SEC-09`, `SEC-11`, `SEC-12`, `SEC-13`, `SEC-14`, `SEC-15`, `SEC-16`, `SEC-17`; the dependency/container half of `SEC-10`.
- **Files/modules:** new `apps/api/src/modules/audit/`, `uploads.module.ts`, `riders.module.ts`, `auth.service.ts`, `auth.controller.ts`, `apps/api/src/main.ts`, `.github/workflows/ci.yml`, `Dockerfile`, `package.json` engines, static host headers.
- **Approach:**
  - `AuditLog` collection + service + admin view; write from salary, staff, suspension, settlement, settings and override actions.
  - CI: `pnpm audit --prod`, Dependabot, CodeQL, gitleaks, Docker build/push.
  - Node 24 LTS in Docker, CI, engines and `.nvmrc`; rebuild the `argon2` native addon.
  - Static security headers (CSP tuned for Vite + the tile/font origins, HSTS, X-Frame-Options).
  - OTP hashed with HMAC + server pepper; settlement QR nonce and single use; identifier-based login backoff; upload magic-byte check; production-only image via `pnpm deploy --prod`.
- **Acceptance criteria:** an audit entry exists for each privileged action; CI runs all scanners; the Node 24 image builds; `securityheaders.com` grade A (or equivalent response header check); a reused settlement QR fails; a fake image is rejected; the runtime image contains no dev dependencies.
- **Tests:** audit service test, QR reuse test, upload signature test, a header assertion in the static deploy check.
- **Effort:** L. **Dependencies:** WP-01. **Risk:** Node 24 native addon compatibility. **Rollback:** Node 22 if 24 lags (still supported).

---

#### WP-19 · Docs, tooling and repository hygiene
- **Apps:** all.
- **Findings closed:** `ST-01`, `ST-05`, `ST-06`, `ST-07`, `ST-09`, `ST-10`, `SEC-18`.
- **Files/modules:** `PROJECT.md`, `AUDIT_AND_ROADMAP.md`, `apps/api/.env.example`, `scripts/setup-env.mjs`, new `README.md`, `LICENSE`, `.prettierrc`, `.nvmrc`, `packages/ui/src/index.ts`, `apps/*/public/`, `apps/api/migrations/`.
- **Approach:**
  - Regenerate the docs from the current commit and mark the audit as historical.
  - One env schema per app (Joi/Zod) with generated examples; remove Lahore coordinates and SMS questions; explicit `envFilePath`.
  - README with what/how/who; LICENSE.
  - Prettier config, Node pin, per-package vitest.
  - Format the `packages/ui` barrel; add favicon, manifest and robots.txt to the web apps.
  - Adopt `migrate-mongo` with a `migrations` ledger and run it in the deploy step; convert the existing one-off scripts (including `clamp-store-settings` from WP-04).
  - `NODE_ENV=development` in examples.
- **Acceptance criteria:** a new developer can clone, copy env, run, and reach all four apps following only the README; `pnpm env:check` passes; the docs contain no claim contradicted by the code (spot-checked list); migrations run forward on staging.
- **Tests:** an env validation test and a `migrations:status` CI step.
- **Effort:** M. **Dependencies:** WP-05 staging. **Risk:** low. **Rollback:** docs are revertible; migrations are forward-only, so keep them additive.

---

#### WP-20a · Load-test harness and baseline
- **Apps:** API, CI.
- **Findings closed:** none on its own (it produces the baseline for `PF-13`).
- **Files/modules:** new `tests/load/` (k6 scripts), `.github/workflows/load.yml`, `docs/PERFORMANCE.md`.
- **Approach:** seed staging with a realistic menu, 200 customers and 25 riders; scenarios: browse/search (60 %), order create (20 %), tracking + rider GPS (15 %), kitchen → rider → deliver (5 %); record per-endpoint p95 and error rate as the baseline. Thresholds are recorded but not blocking yet.
- **Acceptance criteria:** the harness runs against staging with one command and stores a report with per-endpoint p95 and error rate; the baseline is written in `docs/PERFORMANCE.md`.
- **Tests:** the k6 scripts themselves plus Lighthouse CI for the frontends.
- **Effort:** M. **Dependencies:** WP-05 staging only. **Risk:** noisy shared CI; run against staging, not prod. **Rollback:** none needed; it is read-mostly.
- **Why it comes first:** `WP-15` needs a load harness to measure its own work, so the harness cannot depend on `WP-15`. This is the only direction of the dependency.

#### WP-20b · Performance budget enforcement
- **Apps:** API, frontends, CI.
- **Findings closed:** `PF-13`.
- **Files/modules:** `tests/load/` thresholds, `size-limit` configs, `.github/workflows/load.yml`, `docs/PERFORMANCE.md`.
- **Approach:** turn the section 2.3 budgets into k6 thresholds and size-limit budgets; run nightly and before every release; fail the release candidate on a regression; link each report.
- **Acceptance criteria:** the test passes at 500 orders/hour with < 1 % errors and all p95 budgets; a deliberately slowed endpoint fails the job; the report is linked from `docs/PERFORMANCE.md`.
- **Tests:** the load test plus Lighthouse CI.
- **Effort:** S. **Dependencies:** WP-15, WP-20a. **Risk:** flaky thresholds on a shared runner; use a dedicated staging window and two-run confirmation before blocking. **Rollback:** advisory-only mode for two weeks, then blocking.

### Phase 3 — Market-leading (months 5–7)

---

#### WP-21 · Observability SLOs and error budgets
- **Apps:** API, all frontends, operations.
- **Findings closed:** none (new capability; it builds on `SEC-04`, which WP-05 closes).
- **Files/modules:** `docs/SLO.md`, dashboard and alert rules in the monitoring tool, `apps/api/src/common/metrics`.
- **Approach:** define SLIs and SLOs (order-create success 99.9 %, delivery completion 99.9 %, tracking freshness 99.5 %, API availability 99.9 %), burn-rate alerts, a monthly review and an error-budget policy (feature work pauses when a month's budget is spent).
- **Acceptance criteria:** an SLO dashboard exists, a burn-rate alert fires in a drill, and one monthly review is recorded.
- **Tests:** an alert drill and a unit test of the SLO calculation from synthetic events.
- **Effort:** M. **Dependencies:** WP-05, WP-15. **Risk:** alert noise; start in advisory mode. **Rollback:** delete the alerts, keep the metrics.

#### WP-22 · Smart dispatch and rider shifts
- **Apps:** API, admin, rider.
- **Findings closed:** none (extends the dispatch/presence work of WP-08 and the fan-out work of WP-15).
- **Files/modules:** `jobs.module.ts`, `orders.service.ts` (dispatch), `riders.module.ts`, `DashboardPage.tsx`, `RidersPage.tsx`, rider `dispatch.store.ts`.
- **Approach:** score riders by distance, current load and fairness instead of a flat list; keep a per-rider offer queue; add shifts and a planning report from the capacity model (the fleet, not the API, limits 500 orders/hour: ~125 riders at a 15-minute round trip); fleet ETA on the admin map.
- **Acceptance criteria:** a simulation of 20 riders × 100 orders dispatches each order within 10 s and no order starves; the shift report matches the capacity model; the admin sees a fleet ETA.
- **Tests:** a dispatch simulation unit test and an integration test with two riders racing.
- **Effort:** L. **Dependencies:** WP-08, WP-10. **Risk:** an unfair scoring function; measure per-rider offer counts. **Rollback:** a toggle back to the flat-list dispatch.

#### WP-23 · Online payments behind a provider abstraction
- **Apps:** API, customer, admin.
- **Findings closed:** none (the COD rule stays; this is a later, optional item per the brief).
- **Files/modules:** new `apps/api/src/modules/payments/` (`payment-provider.interface.ts`, `cod.provider.ts`, `easypaisa.provider.ts`, `jazzcash.provider.ts`), `order.schema.ts` (payment method stays `cod` by default), customer `CheckoutScreen.tsx`, admin settlement pages.
- **Approach:** `PaymentProvider` interface (`createIntent`, `confirm`, `refund`, `handleWebhook`, `reconcile`); COD implements it unchanged; add Easypaisa/JazzCash adapters (card later) with signature verification, idempotent webhooks, refunds and daily reconciliation; feature-flag per method.
- **Acceptance criteria:** a sandbox digital payment completes and refunds; a duplicate webhook is idempotent; a COD order is completely unaffected; the daily payment reconciliation matches.
- **Tests:** a provider contract test against a fake, a webhook-signature test and a refund integration test.
- **Effort:** L. **Dependencies:** owner decision D-4 and WP-03. **Risk:** real money and webhook security. **Rollback:** the feature flag off; COD remains the default.

#### WP-24 · Offline map caching for riders
- **Apps:** customer, rider.
- **Findings closed:** none (it hardens the fixed Leaflet + OSM-style map rule; the provider swap is WP-05b and is already done before launch).
- **Files/modules:** rider map components, service worker, offline cache, `docs/OPERATIONS.md` tile cost section.
- **Approach:** cache tiles for the rider's active order (bounded, LRU, respecting the provider's terms), a clear "map offline" state, and a per-1,000-tile cost review at fleet scale; optional self-hosting if volume makes it cheaper.
- **Acceptance criteria:** the rider map works offline for an active order; the cache is bounded; the tile bill is documented.
- **Tests:** an offline tile-cache test and a manual provider-quota check.
- **Effort:** M. **Dependencies:** WP-05b, WP-16. **Risk:** offline-caching terms and per-tile cost. **Rollback:** disable the cache; the online map still works.

#### WP-25 · Kitchen printing bridge and KOT pipeline
- **Apps:** admin, API, a local print agent.
- **Findings closed:** none.
- **Files/modules:** new `tools/print-agent/`, admin `DashboardPage.tsx`/`OrderDrawer.tsx` print actions, `docs/PRINTING.md`.
- **Approach:** a local ESC/POS agent over the kitchen network with a retry queue; KOT on acceptance, receipt on delivery, reprint; on-screen fallback when the printer fails.
- **Acceptance criteria:** a ticket prints within 2 s; a reprint works after the printer is unplugged and replugged; a printer failure is visible on the board.
- **Tests:** an agent unit test with a fake printer socket and a manual hardware matrix.
- **Effort:** M-L. **Dependencies:** the owner's printer hardware. **Risk:** hardware and kitchen-network reliability. **Rollback:** the existing browser print.

#### WP-26 · Customer accounts and loyalty maturity
- **Apps:** customer, API, admin.
- **Findings closed:** none (it extends WP-02 and WP-16).
- **Files/modules:** `users.service.ts`, `loyalty` logic in `orders.service.ts`, `ProfileScreen.tsx`, admin `CustomersPage.tsx`.
- **Approach:** verified accounts that follow the customer across devices, an address book with add/edit, rating history, loyalty tiers/referrals, and a "favourite order" shortcut. Still COD.
- **Acceptance criteria:** a customer keeps one verified account across devices and sees loyalty history; a referral credits exactly once; an address can be edited instead of duplicated.
- **Tests:** an integration test for referral idempotency and component tests for the profile.
- **Effort:** L. **Dependencies:** WP-02, WP-16. **Risk:** scope creep; ship one feature at a time. **Rollback:** per-feature flags.

#### WP-27 · Multi-branch (deliberately deferred)
- **Apps:** API and all clients, only if the rule changes.
- **Findings closed:** none. **Status: won't fix while the pinned single-restaurant rule holds** (`ST-11` keeps the radius capped at 15 km).
- **Files/modules if it ever proceeds:** a `Branch` collection, branch-scoped menus/hours/zones, `order.branchId`, per-branch store settings and dispatch.
- **Approach:** no work is scheduled in this plan. The business rule is one restaurant in Chiniot with a 15 km radius; multi-branch only starts if the owner explicitly changes that rule.
- **Acceptance criteria:** not applicable while deferred.
- **Tests:** not applicable.
- **Effort:** L (if started). **Dependencies:** an explicit owner decision that changes the fixed rule. **Risk:** high (it touches every module). **Rollback:** not applicable while not started.

---

## 6. Traceability matrix

Every finding ID from `REVIEW_REPORT.md` (87) and every customer problem from `CUSTOMER_EXPERIENCE.md` section 8 (14) appears exactly once below with its primary closing package. Status legend: **Open** = confirmed still present at HEAD; **Partially mitigated** = some code already reduces it but the finding is not closed. None of the 87 was found fully fixed in the current tree.

### 6.1 Code quality (28)

| ID | Sev | Status | Closed by | Note |
|---|---|---|---|---|
| CQ-01 | High | Open | WP-04 | Add the field to the DTO or remove it from the form; the setting must not gate guest checkout; controller test with the real pipe. |
| CQ-02 | High | Open | WP-04 | `maxUses` → `usageLimit` in form, payload and table. |
| CQ-03 | High | Open | WP-04 | Numeric `redeemPoints`, no implicit conversion, server breakdown. |
| CQ-04 | Medium | Open | WP-09 | Read `order.rating.*`, disable after submit. |
| CQ-05 | Medium | Open | WP-09 | Real page cursor at the server's 50/page; `active` includes `DELIVERY_FAILED`. |
| CQ-06 | Medium | Open | WP-09 | One navigation callback on product detail. |
| CQ-07 | Medium | Open | WP-09 | Shared `isSoldOut` across all menu surfaces. |
| CQ-08 | Medium | Open | WP-09 | `autoSoldOut` marker in stock release. |
| CQ-09 | Medium | Open | WP-03 | Drawer reads `cashDiscrepancyPaisa` and shows expected vs collected. |
| CQ-10 | Medium | Open | WP-03 | Promo consume in transaction, per-user key (`u:<userId>` / `p:<phone>`), refund on cancel. |
| CQ-11 | Critical | Open | WP-03 | Transaction/outbox for order + ledger + loyalty. |
| CQ-12 | Medium | Open | WP-08 | Reset attempts and rotate OTP on re-dispatch. |
| CQ-13 | Medium | Open | WP-17 | Cross-tab refresh lock + server grace window (WP-06). |
| CQ-14 | Low | Open | WP-17 | Dead phone branch removed or implemented; paginate customer matches. |
| CQ-15 | Medium | Open | WP-02 | One normaliser in checkout, modal and API. |
| CQ-16 | Low | Open | WP-17 | One idempotent `ensureCounter()`. |
| CQ-17 | Low | Open | WP-17 | Split modules; move order DTOs to `order.dto.ts`. |
| CQ-18 | Low | Open | WP-13 | Adopt the shared Zod schemas or delete them. |
| CQ-19 | Low | Open | WP-17 | Extract `packages/api-client`; thin per-app stores. |
| CQ-20 | Low | Open | WP-17 | Remove or wire pino; remove dead deps/state. |
| CQ-21 | Low | Open | WP-17 | Typed payloads + `any` budget ratchet. |
| CQ-22 | Low | Open | WP-01 | Remove committed `dist` and the archive from git. |
| CQ-23 | Low | Open | WP-17 | `vehicleInfo` real or removed; duplicate menu route deleted. |
| CQ-24 | Low | Open | WP-17 | Group revenue by `deliveredAt` in Asia/Karachi with the correct week label; full spec in §4.2. |
| CQ-25 | Medium | Open | WP-12 | Real-Mongo integration specs for claim/OTP/settlement/finalisation. |
| CQ-26 | Medium | Open | WP-12 | One lifecycle e2e. |
| CQ-27 | Low | Open | WP-12 | Frontend component tests + coverage gate. |
| CQ-28 | Low | Open | WP-17 | Naming sweep; the promo part is closed with WP-04. |

### 6.2 Structure (11)

| ID | Sev | Status | Closed by | Note |
|---|---|---|---|---|
| ST-01 | Medium | Open | WP-19 | Regenerate `PROJECT.md` and mark the audit historical. |
| ST-02 | Medium | Open | WP-05 | Staging API + static sites + separate DB/Redis. |
| ST-03 | Medium | Open | WP-13 | One contract source, generated client, CI drift check. |
| ST-04 | High | Open | WP-07 | Inject `google-services.json` from CI; fail the build if missing. |
| ST-05 | Medium | Open | WP-19 | One env schema per app; remove Lahore values and SMS leftovers. |
| ST-06 | Low | Open | WP-19 | README + LICENSE. |
| ST-07 | Low | Open | WP-19 | `.prettierrc`, `.nvmrc`, per-package test deps. |
| ST-08 | Low | Open | WP-01 | Archive and `dist` removed from version control. |
| ST-09 | Low | Open | WP-19 | Format the barrel; add favicon/manifest/robots. |
| ST-10 | Low | Open | WP-19 | `migrate-mongo` ledger and deploy step. |
| ST-11 | High | Open | WP-04 | DTO, schema and read-path clamp to 15 km; Chiniot coordinates authoritative; stored-value migration; 16 km and seeded-100 km tests. |

### 6.3 Integration (13)

| ID | Sev | Status | Closed by | Note |
|---|---|---|---|---|
| IN-01 | Medium | Open | WP-10 | Emit store config to the `customers` room too. |
| IN-02 | High | Open | WP-07 | FCM file in CI + real-device test. |
| IN-03 | Medium | Open | WP-08 | One server-sent offer TTL. |
| IN-04 | Medium | Open | WP-09 | `PATCH /users/me` before the order; invalidate profile. |
| IN-05 | Medium | Open | WP-09 | Rebuild the payload from the authenticated user. |
| IN-06 | Low | Open | WP-08 | `delivery:unassigned` instead of `CANCELLED`. |
| IN-07 | Medium | Open | WP-10 | Exceptions column with actions. |
| IN-08 | Medium | Open | WP-10 | Active-only query, not the newest 100. |
| IN-09 | Low | Open | WP-16 | One app-level customer socket. |
| IN-10 | Medium | Open | WP-08 | Heartbeat + auto-offline sweep. |
| IN-11 | Medium | Open | WP-08 | Remove the server WebSocket-only restriction. |
| IN-12 | Low | Open | WP-16 | Service worker + web push + app shell. |
| IN-13 | Low | Open | WP-07 | Notification opens the tracking screen. |

### 6.4 Performance (16)

| ID | Sev | Status | Closed by | Note |
|---|---|---|---|---|
| PF-01 | High | Open | WP-05 | Always-on paid instance. |
| PF-02 | Medium | Open | WP-14 | Lazy map/heavy routes. |
| PF-03 | Medium | Open | WP-14 | Fit bounds once; update the marker after. |
| PF-04 | Medium | Open | WP-15 | Atlas Search / denormalised fields; drop the unused text index. |
| PF-05 | Medium | Open | WP-15 | Redis menu cache + ETag. |
| PF-06 | Medium | Open | WP-15 | Projections + light board DTO. |
| PF-07 | Low | Open | WP-15 | One `bulkWrite` for stock reserve. |
| PF-08 | Low | Open | WP-15 | Redis invalidation for app config. |
| PF-09 | Low | Open | WP-15 | Redis throttler storage. |
| PF-10 | Low | Open | WP-15 | Prune `memoryLocations` on write. |
| PF-11 | Medium | Open | WP-05 | Paid Redis tier. |
| PF-12 | Medium | Open | WP-14 | Local fonts, splash on ready, lazy maps. |
| PF-13 | Medium | Open | WP-20b | k6 load test + CI budgets (harness in WP-20a). |
| PF-14 | Low | Open | WP-15 | Remove the secondary HTTP listener. |
| PF-15 | Medium | Open | WP-05 + WP-15 | WP-05 fixes region co-location; WP-15 cuts round trips and adds histograms/budgets. |
| PF-16 | Low | Open | WP-15 | Batched fleet updates, leave room, throttle join, socket load test. |

### 6.5 Security (19)

| ID | Sev | Status | Closed by | Note |
|---|---|---|---|---|
| SEC-01 | Critical | Open | WP-02 | Verified identity for account data; fast first order kept; independent device trust; HTTP and socket scope; guest orders owned by the session. |
| SEC-02 | High | Open | WP-06 | Change/forgot/reset password + admin reset. |
| SEC-03 | High | Open | WP-05 | Atlas backups + restore runbook/drill. |
| SEC-04 | High | Open | WP-05 | Sentry, pino/request IDs, uptime, metrics. |
| SEC-05 | Medium | Open | WP-06 | Self-suspension and last-admin guards. |
| SEC-06 | Medium | Open | WP-06 | Token family + reuse revocation/alert. |
| SEC-07 | Medium | Open | WP-06 | Separate `SETTLEMENT_QR_SECRET` with rotation. |
| SEC-08 | Medium | Open | WP-04 | Remove implicit conversion; explicit `@Type`. |
| SEC-09 | Medium | Open | WP-18 | Append-only `AuditLog` + admin view. |
| SEC-10 | Medium | Open | WP-01 + WP-18 | Secret scanning in WP-01; audit/Dependabot/CodeQL/Docker in WP-18. |
| SEC-11 | Medium | Open | WP-18 | Node 24 LTS in Docker, CI and engines. |
| SEC-12 | Medium | Open | WP-18 | CSP/HSTS/X-Frame-Options on static hosts. |
| SEC-13 | Low | Open | WP-18 | HMAC + pepper for OTP hashes. |
| SEC-14 | Low | Open | WP-18 | Settlement QR nonce/single use, bound to amount. |
| SEC-15 | Low | Open | WP-18 | Identifier-based login backoff. |
| SEC-16 | Low | Open | WP-18 | Magic-byte upload validation. |
| SEC-17 | Low | Open | WP-18 | Pruned production Docker image. |
| SEC-18 | Low | Open | WP-19 | `NODE_ENV=development` in examples; document prod overrides. |
| SEC-19 | Critical | Open | WP-01 | Rotate all keys, purge the archive from history, scan in CI. |

### 6.6 Customer-experience problems (14)

| # | Problem | Status | Closed by | Related finding |
|---|---|---|---|---|
| #1 | Submitted ratings never appear | Open | WP-09 | CQ-04 |
| #2 | Loyalty checkbox sends `true`, door total differs | Open | WP-04 | CQ-03 |
| #3 | Promo validate returns 401 for a first-time guest | Open | WP-11 | — |
| #4 | Anyone with a phone number can read another's orders | Open | WP-02 | SEC-01 |
| #5 | Checkout name edits and guest-modal edits are not persisted | Open | WP-09 | IN-04, IN-05 |
| #6 | Green "Pin set" even outside the radius | Open | WP-11 | — |
| #7 | Store setting changes never reach customer sockets | Open | WP-10 | IN-01 |
| #8 | Sold-out visibility mismatches | Open | WP-09 | CQ-07 |
| #9 | Product-detail double back and missing error state | Open | WP-09 | CQ-06 |
| #10 | CartPanel guard, duplicate addresses, profile has no add/edit, Clear Saved Data leaves data | Open | WP-09 | — |
| #11 | Tracking/order-history edge cases | Open | WP-09 | CQ-05, IN-06 (WP-08), IN-13 (WP-07) |
| #12 | Free-tier Render hosting and optional Redis | Open | WP-05 | PF-01, PF-11 |
| #13 | Idempotency protects same-session retries only | Partially mitigated (payload-signature key) | WP-11 | — |
| #14 | Checkout phone field rejects formats accepted elsewhere | Open | WP-02 | CQ-15 |

**Count check:** 28 + 11 + 13 + 16 + 19 = 87 findings, and 14 customer problems; all 101 rows are mapped.

---

## 7. Architecture and technology

### 7.1 Target architecture

The shape stays a modular monolith plus three React clients and two Capacitor shells. What changes is the operational shell around it: one always-on region, shared Redis state, transactions + outbox on money writes, a reconciler, and observability.

```mermaid
flowchart LR
  subgraph Clients
    CW["Customer web<br/>React + Vite + service worker"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS"]
  end

  subgraph Edge["Edge (always-on, one region)"]
    CDN["Static hosting / CDN"]
    API["NestJS API /v1 + Socket.IO<br/>polling fallback"]
  end

  subgraph Data
    MDB[("MongoDB Atlas replica set<br/>transactions · continuous backup<br/>Atlas Search · checkout lease")]
    RDS[("Redis (paid)<br/>cache · BullMQ · socket adapter<br/>rate limits")]
  end

  subgraph Workers
    DIS["Dispatch worker<br/>offer TTL + re-offer"]
    OUT["Outbox worker<br/>push · ledger retries"]
    REC["Nightly reconciliation<br/>orders ↔ ledger ↔ loyalty ↔ settlements"]
    SWP["Presence sweep<br/>auto-offline"]
  end

  subgraph External
    FCM["FCM / web push"]
    CLD["Cloudinary"]
    OBS["Sentry · uptime monitor · pino logs"]
    SEC["Secret store + gitleaks/CodeQL"]
    TILES["Map tiles<br/>MapTiler/Stadia/self-hosted OSM"]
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
  RDS --> DIS
  RDS --> OUT
  MDB --> REC
  REC --> MDB
  RDS --> SWP
  SWP --> MDB
  API --> OBS
  CW --> OBS
  AW --> OBS
  RA --> OBS
  SEC --> API
```

A separate staging copy of the API, static sites, Atlas database and Redis runs the same blueprint with different secrets; it is not drawn to keep the picture readable.

### 7.2 Keep or replace, layer by layer

Every "replace" row states the measurable benefit, the migration effort and the risk. No full rewrite is planned.

| Layer | Current | Decision | Target | Measurable benefit | Effort | Risk |
|---|---|---|---|---|---|---|
| Backend framework | NestJS 10 on Express | **Keep** | NestJS 10 → 11 with the Node upgrade | No rewrite: guards, DI and module boundaries already carry the domain. | S for the major upgrade | Low: do it in the same PR as Node 24. |
| Runtime | Node 20 (EOL April 2026) | **Replace/upgrade** | Node 24 LTS (22 if a dependency lags) | Security patches resume; no speed claim. | S (~0.5–1 day): Dockerfile, CI, engines, `.nvmrc`, rebuild `argon2` | Low–Medium: native addon must have a Node 24 build. |
| Language | TypeScript 5.6 strict | **Keep** | TS 5.9+, strict + `any` budget | Already strict; tightening is incremental. | S | Low. |
| Database/ORM | MongoDB Atlas + Mongoose 8 | **Keep, harden** | Same + transactions/outbox + M10 backups + Atlas Search + reviewed indexes | Removes the lost-cash window (`CQ-11`) and the unbounded search scans (`PF-04`). Document model fits orders/menu. | S backups, M transactions, M search | Medium: transactions need a replica set (Atlas has one) and retry handling. |
| Cache/queue | Redis + BullMQ (dispatch only) | **Keep, expand, never authoritative** | Paid Redis with AOF; BullMQ for dispatch accelerators, outbox, reconciliation, presence sweep; the offer lease and the outbox live in Mongo and are rebuilt by the sweeper | Closes the offer-expiry, presence and outbox gaps with the tool already in use; a Redis wipe costs seconds, not orders. | S–M | Low: monitor queue depth. |
| Real-time | Socket.IO + Redis adapter | **Keep** | Polling fallback, batched admin fleet, room leave, throttled join | Works on networks that block WebSockets; bounded fan-out. | S | Low. |
| API contract | Hand-written DTOs + hand-written frontend types | **Replace** | Shared Zod schemas + `nestjs-zod` (or Swagger) → generated `packages/api-client` | The 4 confirmed contract bugs become compile-time errors; 42 DTOs become one documented contract; removes 4+ redeclared type sites. | M–L (~5–8 days) | Medium: churn across 3 frontends; adopt admin first. |
| Customer frontend | React 18 + Vite 5 + TanStack Query + Zustand | **Keep** | Same + lazy routes, local fonts, service worker, web push | Startup cost drops; offline shell. | S–M | Low. |
| Rider frontend | React 18 + Vite 5 + Capacitor 8 | **Keep** | Same + verified push/background GPS | Native plugins already chosen; finish the configuration. | S | Medium: Android background restrictions need device tests. |
| Admin frontend | React 18 + Vite 5 + Recharts | **Keep** | Same + exceptions column and light board | Already code-split. | S | Low. |
| State | TanStack Query 5 + Zustand 5 | **Keep** | Shared defaults, key factories, one `api-client` | No measured win from replacing; removes duplicated plumbing. | S | Low. |
| Mobile packaging | Capacitor 8 | **Keep** | CI-built APK/AAB | A React Native rewrite would cost months for a map + forms app. | S | Low. |
| Maps/tiles | Leaflet + public OSM tiles | **Keep Leaflet, replace tiles in Phase 1** | MapTiler/Stadia or self-hosted OSM-compatible tiles (WP-05b) | Removes public-tile throttling that would blank live tracking; $0 → metered (free tier covers testing). | S (~2 h) | Low–Medium: cost at fleet scale; check offline-caching terms. |
| Push | FCM native only | **Keep, complete** | FCM + `google-services.json` in CI + web push | Push actually works in the APK and on web. | S | Low: device matrix. |
| Auth | Custom JWT + rotating refresh | **Keep, harden** | Same + verified customer identity, independent device trust, session-scoped HTTP and socket access, phone/IP abuse limits, password reset, token families, separate settlement secret | Closes account takeover and lockout; a managed provider would lose custom roles. | M | Medium: OTP may lower conversion; measure and keep device trust. |
| Secrets & config | Env files + dashboard; a populated `.env` inside a tracked archive | **Replace practice** | Render env groups + GitHub Actions secrets + gitleaks/trufflehog + push protection | Today DB/JWT/Cloudinary/Redis keys are recoverable from any clone; after rotation and purge a secret cannot be committed again without CI failing. | S–M (~1–2 days) | Medium: history rewrite and rotation disrupt everyone; coordinate a window. |
| API hosting | Render free, Singapore | **Replace** | Always-on paid instance, region co-located with Atlas/Redis | Removes idle-sleep failures entirely; client RTT ~40–80 ms (Mumbai) vs ~120–180 ms (Singapore). $0 → ~$7/month. | S (~1 h) + region move | Low: one maintenance window if the DB moves. |
| Static hosting | Render static sites | **Keep** | Render (Cloudflare optional) | Works; Cloudflare is an optional edge improvement. | S | Low. |
| CI/CD | GitHub Actions lint/test/build | **Keep, extend** | + gitleaks, audit, CodeQL, Docker build, migrations, coverage, staging deploy, load test | Turns the pipeline into a release gate. | S–M | Low: more CI minutes; keep jobs parallel. |
| Payments | COD only | **Keep** (business rule) | COD now; provider abstraction in Phase 3 | Do not break COD; online payments are growth, not a fix. | L when added | Medium when added: reconciliation, refunds, webhook security. |
| Observability | Console logs + health endpoint | **Replace/Add** | Sentry (API + 3 apps), pino + request IDs, uptime, latency/queue metrics | From 0 error tracking and 0 alerts to every 5xx captured with a request ID and an alert within minutes. | M (~2–3 days) | Medium: order payloads carry PII; scrub in `beforeSend` and sample. |
| Testing | Jest + Vitest, mocked persistence | **Keep, extend** | + real-Mongo integration specs, lifecycle e2e, two-tab Playwright, fault injection, coverage gate | Today no API test touches real Mongo semantics; the money paths are exactly where mocks diverge. | M (~3–5 days) | Medium: e2e flakiness; pin the Mongo version. |
| Admin charts/printing | Recharts, browser 80 mm print | **Keep** | Same; printer bridge in Phase 3 | Adequate for one kitchen. | S | Low. |

**Explicit non-goals:** no NestJS rewrite, no MongoDB → Postgres move, no Capacitor → React Native move, no multi-branch model, no online payments before the COD loop is 10/10.

---

## 8. Quality strategy

### 8.1 Test levels and gates

| Level | Where | Tool | What it proves | Gate |
|---|---|---|---|---|
| Unit (API) | `apps/api/src/**/*.spec.ts` | Jest | Pure logic, guards, pricing, state machine | Every PR |
| Integration (API) | `apps/api/test/integration/*.spec.ts` | Jest + `mongodb-memory-server` (pinned, replica set) | Atomic claim, OTP cap, settlement `$gte`, delivery finalisation, promo consume/refund | Every PR |
| Contract (API) | `apps/api/test/contract.e2e-spec.ts` | Jest + Supertest | Routing, RBAC, DTO validation | Every PR |
| Lifecycle e2e | `apps/api/test/lifecycle.e2e-spec.ts` | Jest + ephemeral Mongo/Redis | Create → kitchen → rider → OTP → ledger → loyalty → socket events | Every PR (nightly until stable for 2 weeks) |
| Session scope matrix | `apps/api/test/session-scope.matrix.spec.ts` | Jest route enumeration | Every route is denied to a limited session unless annotated | Every PR |
| Socket session scope | `apps/api/test/realtime.session-scope.spec.ts` | Jest + `socket.io-client` | A limited socket joins only its session room and cannot subscribe to another account's order | Every PR |
| Stage-state matrix | `apps/*/src/**/*.spec.tsx` | Vitest + Testing Library | Every §3.2 row has loading/empty/offline/error tests | Every PR |
| Idempotency expiry | `apps/api/test/integration/orders.idempotency.spec.ts` | Jest + real Mongo | A retry inside 24 h returns the same order; a repeat after expiry creates a new one | Every PR |
| Idempotency crash | `apps/api/test/integration/orders.idempotency-crash.spec.ts` | Jest + fault injection | A crash between claim and order insert is recovered by lease takeover with exactly one order | Every PR |
| Guest order identity | `apps/api/test/integration/orders.guest-identity.spec.ts` | Jest + real Mongo | A `customerId: null` order survives rider accept, pickup, deliver, rate, cancel, OTP read and enrich with no 500 | Every PR |
| Abuse limits | `apps/api/test/integration/abuse.spec.ts` | Jest + real Mongo | Rotating the device key does not bypass the phone/IP caps; a Redis flush keeps the counters | Every PR |
| Draft rotation | `apps/e2e/checkout-draft.spec.ts` | Playwright | Success rotates the draft; a lost response retries the same order | Every PR |
| Two-tab checkout | `apps/e2e/checkout-two-tabs.spec.ts` | Playwright | Two tabs, one order; the second tab sees in-progress | Every PR |
| Cash reconciliation | `apps/api/test/integration/riders.ledger.spec.ts` | Jest + real Mongo | A shortfall credits collected cash and opens a receivable; rider-responsible adds a debit; settlement reaches zero | Every PR |
| Frontend component | `apps/*/src/**/*.spec.tsx` | Vitest + Testing Library | Checkout totals/phone, tracking states (incl. `DELIVERY_FAILED`), rating, cart parity, menu sold-out, OTP toggle | Every PR |
| Contract drift | `packages/api-client` | Generation + `git diff --exit-code` | No hand-written type drift | Every PR |
| Security | repo + CI | gitleaks, `pnpm audit`, CodeQL, Dependabot | No secret, no known high CVE, no new code pattern | Every PR / weekly |
| Load | `tests/load/` | k6 | 500 orders/hour, p95 budgets, < 1 % errors | Nightly + release |
| Device | Android 10/13/14 real devices | Manual matrix | Push received/tapped, background GPS 30 min screen-off, OTP delivery, offline reconnect | Every release |
| Restore drill | Atlas/storage | Manual, recorded | Backup restores within RTO/RPO | Quarterly |

### 8.2 Coverage gates

- API: lines ≥ 70 %, branches ≥ 60 % overall; the money/auth modules (`orders`, `auth`, `riders`, `promos`) ≥ 90 % lines and ≥ 85 % branches.
- Frontends: lines ≥ 60 % each, with the checkout and tracking screens required to have tests before their fixes merge.
- A PR that lowers the percentage fails CI (`coverageThreshold` in the Jest config and Vitest coverage config).

### 8.3 Performance budgets (enforced)

| Budget | Target | Enforced by |
|---|---|---|
| Order create, server p95 | ≤ 250 ms in-region | k6 threshold + latency histogram alert |
| Order create, on-device p95 | ≤ 500 ms | k6 + real-device measurement record |
| Menu list p95 | ≤ 80 ms (cached) | k6 threshold |
| Admin board p95 | ≤ 150 ms | k6 threshold |
| Rider location end-to-end | ≤ 500 ms | Socket load test |
| Customer initial JS | ≤ 180 KB gzip | `size-limit` in CI |
| Rider entry JS | ≤ 180 KB gzip | `size-limit` in CI |
| Time to first screen (mid-range Android, 4G) | ≤ 2 s | Lighthouse CI (budget) |
| API error rate at 500 orders/hour | < 1 % | k6 threshold |

### 8.4 CI pipeline (order matters)

1. Install (frozen lockfile), build shared packages.
2. Gitleaks (full history on PRs to main; fast scan otherwise).
3. Lint, typecheck, design-token check.
4. Unit + contract + integration + lifecycle tests with coverage gates.
5. Frontend tests; Playwright two-tab test.
6. Contract generation drift check.
7. Build all workspaces; `size-limit`.
8. `pnpm audit --prod` + CodeQL (parallel).
9. Docker build (no push on PR).
10. On main: deploy to staging, run migrations, smoke test, then manual approval to production.
11. Nightly: k6 load test, Lighthouse, Dependabot.

### 8.5 Definition of done for every work package

A package is done only when all of these exist: code merged; the regression tests from its "Tests" line pass; the acceptance evidence is recorded in the package issue (a test name, a CI link, a drill record or a screenshot); docs updated where behaviour changed; telemetry added where it is a production concern; and the rollback described in the package verified once in staging.

Test discipline: no `sleep` in tests, a fixed clock for time-based logic, one factory per model, each integration test cleans its own database, and a flaky test is quarantined within 24 hours and fixed or deleted, never retried forever.

---

## 9. Production operations

### 9.1 Environments

| Environment | Purpose | Data | Who deploys | Access |
|---|---|---|---|---|
| **dev** | Local development | Local Mongo/Redis or a shared dev DB, seeded fixtures | Developer | No production secrets |
| **staging** | Release candidate, load tests, restore drills | Separate Atlas database + Redis, anonymised seed | CI on main (auto) | Team |
| **prod** | Real customers | Atlas M10+ with backups, paid Redis | Manual approval after staging smoke | Owner + on-call |

The same env schema (WP-19) describes all three; only values differ. No `.env` is committed. Frontend builds get `VITE_API_URL`/`VITE_SOCKET_URL` and the map tile settings from the environment, not a committed `.env.production`.

### 9.2 Release process

1. PR → CI green → review.
2. Merge to main → staging deploy + migrations + smoke test (place a test order in staging with a sandbox customer).
3. Release candidate tag → load test result attached → manual approval.
4. Production deploy: migrations first (forward-only, additive), then API, then static sites.
5. Post-deploy smoke: `/v1/health`, one login, one order read, socket connect.
6. Watch Sentry and the dashboards for 30 minutes; rollback if the 5xx rate or p95 crosses the alert threshold.

### 9.3 Secrets management

- Source of truth: the Render environment group (or the chosen host) and GitHub Actions secrets. A sealed password-manager entry holds the break-glass copy.
- Never in the repo, in a Docker image, or in a frontend bundle (anything `VITE_*` is public by definition).
- Rotation calendar: JWT secrets every 90 days (or on incident), settlement secret every 90 days with the `_PREVIOUS` key, Mongo/Redis/Cloudinary on incident, FCM service account annually, map tile key on incident.
- `gitleaks protect --staged` in pre-commit and full-history scan in CI; GitHub push protection on.
- Access: owner + one developer, 2FA on every provider.

### 9.4 Backups and restore

- **What:** Atlas continuous backups (M10+) plus a weekly `mongodump` to object storage (different account/region). Redis runs with AOF (`appendonly yes`, everysec) plus RDB snapshots on the paid tier, but it is treated as **rebuildable, not authoritative**: sessions re-login, caches repopulate, and the durable work is rebuilt from Mongo by the dispatch sweeper (READY orders with an expired or missing offer lease) and the outbox re-enqueuer (`order_events` with `status: pending`, `jobId = _id`). The exact rebuild queries are documented in `docs/OPERATIONS.md`, and a Redis wipe drill is part of the restore drill.
- **Targets:** RPO ≤ 15 minutes, RTO ≤ 4 hours.
- **Retention:** 7 daily, 4 weekly, 6 monthly.
- **Drill (quarterly, recorded in `docs/BACKUP_RESTORE_DRILL.md`):** restore yesterday's snapshot to a scratch Atlas cluster, run the API against it in read-only mode, count orders/users/ledger rows against the production counts, and record the date, durations and differences. The same drill wipes the staging Redis queues and confirms the sweeper re-offers READY orders and the outbox drains. A drill that has not been done in the last quarter fails the go-live checklist.

### 9.5 Monitoring, alerts and SLOs

| Signal | Threshold | Alert to | First action |
|---|---|---|---|
| `/v1/health` down | 2 consecutive failures | Owner phone/email | Check Render status, Mongo, Redis; see the incident runbook. |
| 5xx rate | > 2 % over 5 min | Sentry + owner | Inspect Sentry; rollback if a deploy caused it. |
| Order create p95 | > 250 ms (in-region) or > 500 ms (device) for 10 min | Owner | Check Mongo latency, queue depth, round-trip count; scale if needed. |
| Order create failure rate | > 1 % over 10 min | Owner | Check idempotency/validation errors; customers must see retry. |
| Idempotency claim stuck | Pending claims older than the lease for > 5 min | Owner | Check the sweeper and API restarts. |
| Queue depth (dispatch/outbox) | > 100 jobs or oldest > 2 min | Owner | Check worker health; offers may be late. |
| Riders online | 0 while orders are READY | Owner | Dispatch alert; call riders. |
| Rider GPS stale | Active order, no location > 2 min | Admin board banner | Call the rider; re-dispatch. |
| OTP failure spike | > 10 failed attempts in 10 min | Admin board | Check for an OTP display bug or a wrong-order handover. |
| Abuse cap hits | > 50 rejected order attempts per hour from one phone or IP | Owner | Inspect the pattern, blocklist the key, keep the kill switch ready. |
| Settlement discrepancy | Any reconciliation difference | Owner + admin | Freeze settlement, inspect the report. |
| Map tile errors | > 5 % of tile requests over 10 min | Owner | Check provider status/quota; the fallback is visible. |
| Backup age | > 26 h | Owner | Check the Atlas/`mongodump` job. |
| TLS/cert expiry | < 14 days | Owner | Renew. |

SLOs: order-create success ≥ 99.9 %, delivery completion success ≥ 99.9 %, tracking freshness (socket or poll) ≥ 99.5 %, API availability ≥ 99.9 % monthly. Error-budget policy: when a month's budget is exhausted, feature work pauses until the cause is fixed.

### 9.6 Incident runbook

| Incident | First checks | Mitigation | Rollback |
|---|---|---|---|
| API down / sleeping | Uptime, host status, deploy log | Restart service, check Mongo/Redis | Redeploy the previous image |
| Database down | Atlas status, connection limit | Failover, raise connections | Read-only degraded mode only if implemented |
| Redis down / wiped | Host status, memory, AOF | API keeps working without adapter/cache (already handles READY without Redis); dispatch falls to the sweeper; the outbox re-enqueuer replays pending events on boot. The checkout identity lease is a Mongo document, so two different-key submissions are still serialised (the Redis lock is only a fast path); the fenced claim prevents same-key duplicates. Abuse counters are in Mongo and keep counting. | Restart Redis; the sweeper resumes dispatch from Mongo |
| Bad deploy | Sentry errors after deploy timestamp | Immediate previous-image rollback | One command documented in `docs/RUNBOOK.md` |
| Leaked secret | Rotation record | Rotate the affected key, purge if committed, announce logout | No rollback; rotation is final |
| Rider app can't deliver | OTP attempts, GPS, network | Admin override with reason; call customer | Order returns to READY if failed |
| Stuck order | Status + timestamps | Admin override / re-dispatch / cancel with reason, audited | State machine guards prevent illegal jumps |
| Cash discrepancy | Order, ledger, settlement | Freeze the rider's settlement, inspect the reconciliation page | Manual ledger adjustment with reason + audit |
| Wrong total at door | Order total vs the amount offered | Rider cannot deliver for a different amount; admin resolves the exception (remainder, audited partial, or return) | Customer service decision by the owner, recorded on the order |
| Duplicate order reported | Idempotency claim, checkout lease, two-tab logs | Cancel the duplicate with reason and refund; inspect why the lease or claim was bypassed | No data rollback; the audit log records the cancellation |
| Blank tracking map | Tile provider status/quota | The fallback is visible; switch the tile URL | Env swap |

### 9.7 Data migrations

`migrate-mongo` with `apps/api/migrations/YYYYMMDD-name.ts` and a `migrations` collection. Rules: forward-only; every migration is idempotent or has a documented guard; run on staging first against a production-shaped copy; the deploy runs `migrate-mongo up` before the API starts; a destructive step (drop field/collection) waits one release after the code stops reading it. The first migrations are `clamp-store-settings` (WP-04), the idempotency claim/index swap (WP-03) and the order identity backfill (`placedBySessionId`, `contactName`, `contactPhone`, nullable `customerId`) (WP-02).

### 9.8 Play Store release

1. Bump `versionCode`/`versionName`; update the changelog.
2. Build a signed AAB in CI (keystore in secrets, never in the repo).
3. Internal testing track → install on the device matrix → run the release checklist (push, GPS, OTP, offline, map).
4. Closed testing with riders (rider app) / staff (customer app) for one week.
5. Staged rollout 10 % → 50 % → 100 % with crash-rate monitoring.
6. Store listing: privacy policy URL, data-safety form, screenshots, permission justifications (background location is the sensitive one: "delivery tracking while on a run").

---

## 10. Go-live checklist (all must be PASS)

Each line is checked with evidence, not memory. One FAIL blocks public launch.

### Security
- [ ] Old archive credentials rotated and verified dead; full-history secret scan clean.
- [ ] Customer account data requires OTP/PIN/device trust; phone normaliser shared; device trust survives refresh-family expiry.
- [ ] Delivery finalisation atomic; reconciliation report zero for 7 consecutive days.
- [ ] Password reset works for admin/rider/staff; last-admin guard tested.
- [ ] Refresh-token reuse revokes the family; settlement QR uses its own secret.
- [ ] Backups enabled; a restore drill done in the last quarter and recorded.
- [ ] Sentry + uptime + alerts firing to the owner; an intentional outage paged.
- [ ] Static sites send CSP/HSTS/X-Frame-Options.
- [ ] `pnpm audit --prod` has no High/Critical; no secrets in the Docker image.

### Customer loop
- [ ] Order placed → kitchen → rider → OTP → delivered in staging and in production with a real test order.
- [ ] Double submit creates one order; reload + retry with the same draft returns the same order; **two tabs create one order**; an API crash between claim and order insert is recovered; the same cart ordered the next day creates a new order; **a kill between submit and response, then a reopen, returns the first order**.
- [ ] A guest order goes through the whole loop with `customerId: null`: rider accept, pickup, deliver, rate, cancel, OTP read, and the admin drawer, kitchen ticket and rider call button show the contact name and phone, with no 500.
- [ ] Clearing site data loses no active order: verifying the same phone recovers it; a mistyped number is recovered through the staff-assisted path (order number + address/name check, audited contact-phone correction), not an OTP to the wrong number.
- [ ] Rotating the device id in a script does not exceed the phone or IP order limits; a Redis flush keeps the counters; a verified customer is never blocked by another session's orders on their phone (the 409 `PHONE_BUSY` clears after OTP); the blocklist and the ordering kill switch work.
- [ ] An offline rating is queued and sent exactly once on reconnect.
- [ ] A limited session cannot reach any account endpoint (route matrix green), cannot read another order's tracking/OTP over HTTP or Socket.IO, cannot redeem loyalty, cannot replace another device's push token, and an order it places does not appear in the account's history, cap or push targets.
- [ ] **Toggling the OTP setting on does not block a first order.**
- [ ] The total shown at checkout equals the order total equals the cash collected; a rider cannot mark an order delivered for a different amount.
- [ ] Pin outside 15 km is visibly rejected before submit; phone formats accepted everywhere.
- [ ] Promo preview works before sign-in; loyalty redemption reduces by the full points value.
- [ ] Tracking survives airplane mode 30 s, app background/kill, an API restart (state recovers), and maintenance mode or a force-update gate turned on mid-order (tracking and the call link stay reachable).
- [ ] **An order in `DELIVERY_FAILED` is still visible to the customer (Home banner + tracking warning) until delivered or cancelled.**
- [ ] Push notification received and tapped on a real Android device; deep link opens tracking.
- [ ] Every screen in the state matrix has loading/empty/offline/error.
- [ ] Production map tiles are commercial/self-hosted with attribution; blocking the tile host shows the fallback, not a blank map.

### Rider
- [ ] Offer TTL matches server; accept race shows "another rider took it".
- [ ] Killed app goes offline within 5 minutes; re-dispatch delivers with a fresh OTP counter.
- [ ] Background GPS streams 30 minutes screen-off; battery/permission states explained.
- [ ] Cash is exact: a shortfall cannot mark an order delivered; the exception flow and the audited admin override are tested; a partial collection credits the rider only what was collected and the shortfall is a receivable (or an explicit rider debit with a reason); the ledger matches delivered orders; settlement reaches zero; settlement QR single-use.
- [ ] The rider "Amount differs" sheet leaves the order `PICKED_UP`, the customer sees offered vs expected, and the admin resolves it four ways with an audit entry.

### Admin
- [ ] Every settings field saves; radius cannot exceed 15 km; **a seeded 100 km/Lahore settings row still enforces 15 km/Chiniot**; promo creation with a cap works.
- [ ] The board shows all active orders and an Exceptions column with actions; the board polls every 10 s (`refetchInterval` present) as well as reacting to sockets.
- [ ] Store config changes reach an open customer session.
- [ ] Menu edit does not multiply prices; image upload rejects a fake image.
- [ ] Analytics groups by delivery date with Pakistan-local day boundaries (a 23:30 order counts on its local day), the week label matches the data, the CSV export matches the chart, staff get 403; kitchen ticket prints and reprints.

### Operations
- [ ] API always-on (no sleep after idle); region documented and DB/Redis co-located.
- [ ] Staging exists and the promotion path is documented.
- [ ] Rollback rehearsed once (previous image restored in staging); a Redis wipe drill done (sweeper re-offers, outbox drains); with Redis stopped, two different-key submissions still create one order and one 409.
- [ ] Incident runbook exists and one drill was run.
- [ ] Migrations ledger in use; the deploy runs migrations.
- [ ] `pnpm lint:size` passes with an empty allowlist; no hand-written source file over 400 lines.
- [ ] Load test passes at 500 orders/hour with budgets.
- [ ] Docs current: README, PROJECT.md, OPERATIONS.md, TESTING.md.
- [ ] Owner decisions D-1..D-8 recorded.

### Legal / store
- [ ] Privacy policy and terms published (customer data, location, cash orders).
- [ ] Play Store listing, data-safety form and background-location justification approved.
- [ ] Restaurant contact and delivery-area copy correct in the app.

---

## 11. Decisions for the owner

Each decision gives options, a recommendation and the cost. "Cost" is monthly unless stated, in USD, planning estimates.

### D-1 · Customer identity: how much friction?
| Option | How it feels | Security | Cost |
|---|---|---|---|
| A. Status quo (phone only) | Zero friction | Anyone with a number can read account data | $0 |
| B. OTP on a new device + independent device trust + optional PIN (recommended) | First order unchanged; a new device gets one code, then 90 days of trust that survives weekly inactivity; before verification the order belongs to the session, not the account | Closes takeover; SMS can fail | SMS ~$0.01–0.03 per message (local aggregators in PKR: ~Rs. 1.5–4); WhatsApp ~$0.03–0.08 per conversation; device trust/PIN free. Messages are sent per **new or untrusted device**, not per order: at 500 orders/day with ~10 % new devices ≈ 50 messages/day ≈ $0.5–4/day. Confirm with the provider. |
| C. PIN for every returning customer | One extra field each time | Strong, no SMS dependency | $0, but more support ("forgot PIN") |
| D. OTP every time | Highest friction | Strongest | Highest SMS cost |

**Recommendation: B.** It removes the takeover risk (the review's `SEC-01`) without touching the first-order experience, and the PIN is the free fallback when SMS fails. Keep OTP off for the very first order; a limited session can still place and follow its own order (owned by the session, not the account) but can do nothing else (the capability table in Stage 5). COD flooding is bounded separately by the phone/IP counters in WP-02b, because a client-generated device id can always be rotated.

### D-2 · Hosting region and monthly cost
| Option | RTT to users (est.) | Monthly cost (est.) | Notes |
|---|---|---|---|
| A. Render Singapore (current) + Atlas/Redis Singapore | 120–180 ms | API $7 + Atlas M10 ~$57 + Redis ~$10–30 = ~$75–95 | Cheapest path; same-region is what matters most. |
| B. Mumbai for API + Atlas + Redis (host with an India region) | 40–80 ms | API $5–15 + Atlas ~$57 + Redis ~$10–30 = ~$75–100 | Best perceived latency; a provider move and a migration window. |
| C. Kubernetes/self-managed | depends | $50+ plus ops time | Not justified for one team of 1–2. |

Other fixed costs: domain ~$12/year, Sentry free tier, FCM free, Cloudinary free tier, map tiles $0–25, Play Store $25 once.
**Recommendation: B if a provider with a Mumbai region is acceptable; otherwise A with everything in Singapore.** The decision that matters is co-location, and the region change is the cheapest latency lever in the whole plan (section 2.3).

### D-3 · Map tiles
| Option | Cost | Risk |
|---|---|---|
| Public OSM tiles (current) | $0 | Throttling/blocking can blank live tracking; not intended for commercial traffic |
| MapTiler/Stadia | Free tier, then ~$5–25 | Low; URL swap |
| Self-hosted OSM | VPS ~$20 + disk + ops | Highest control, most work |

**Recommendation: a commercial OSM-compatible provider now (WP-05b, Phase 1), self-host only if volume makes it cheaper.** Keep Leaflet. Decide before week 3 so the swap is not on the launch critical path.

### D-4 · Online payments
Keep COD as the only method until the COD loop is 10/10. Then add Easypaisa/JazzCash (merchant fee typically ~1.5–2.5 %) and cards later behind the provider abstraction. No customer-facing change now. **Cost of doing nothing: none. Cost of doing it early: reconciliation, refunds and webhook security work before the basics are stable.**

### D-5 · Rider settlement cadence
| Option | Pros | Cons |
|---|---|---|
| On demand (rider shows QR) | Flexible | Cash sits with riders longer |
| End of shift (recommended) | Bounded exposure, simple reconciliation | Admin work at shift end |
| Daily | Simplest books | Riders carry a day of cash |

**Recommendation: settlement at the end of every shift, plus on-demand for safety**, with the single-use QR and the reconciliation report. Cost is admin time, not money.

### D-6 · Web push
Enable it in Phase 2 (`IN-12`). Cost: $0 (FCM web/VAPID), one permission prompt. Benefit: the web customer (a first-class app) gets status notifications when the tab is closed.

### D-7 · Force-update policy
| Option | Behaviour |
|---|---|
| Soft prompt | "Update available" banner, app keeps working |
| Hard block below `minVersion` (recommended) | Old clients are blocked only when the API contract breaks |
| Hard block always | Users on slow stores are locked out for no reason |

**Recommendation: hard block only below a server-set `minVersion`, soft prompt otherwise.** Never let an old client send orders the server cannot interpret; never block for a cosmetic release.

### D-8 · Pilot vs public launch
A supervised pilot can start after Phase 1 (the exit review at the end of week 10) with a small rider fleet. Public launch waits for the go-live checklist (about week 16). **Recommendation: pilot early with staff orders, launch when the checklist is green.**

---

## 12. Timeline

Two developers (A: backend, security, ops; B: frontends, mobile) plus the owner for provider decisions. A week is five working days. **A package starts only when its dependencies are merged.** Capacity rule, applied to every row below: **no developer has more than one L in flight in a week (a multi-week L counts until it finishes), an L is never paired with an M, two M's may share a week, and S tasks fill the gaps**; the remaining days are review, testing and support budget. If a week slips, everything after it slips; nothing is pulled forward past a dependency.

### Dependency order (what the schedule below follows)

- Track 1 (backend core): `WP-01 → WP-05 → WP-12 → WP-03`
- Track 2 (identity and customer): `WP-04 → WP-02 → WP-11`; `WP-02 → WP-02b`; `WP-02 → WP-09`
- Track 3 (contract and quality): `WP-04 → WP-13 → WP-17`
- Track 4 (auth, dispatch and mobile): `WP-02 → WP-06`; `WP-12 → WP-08`; `WP-07 → WP-16`
- Track 5 (performance and ops): `WP-05 → WP-05b`; `WP-05 → WP-20a → WP-15 → WP-20b`; `WP-01 → WP-18`; `WP-05 → WP-19`

### Weeks 1–9: emergency, money and launch blockers

| Week | Developer A | Developer B | Owner |
|---|---|---|---|
| 1 | WP-01 (M) | WP-04 (M); WP-02 phone normaliser (S) | Confirm providers, start Firebase project, buy SMS/WhatsApp credits |
| 2 | WP-05 (L) part 1: always-on, region, Redis, backups | WP-02 guard part 1 (after D-1) (M); WP-05b map tiles (S) | Approve D-1, D-2, D-3; create Atlas M10; open the tile account |
| 3 | WP-05 part 2: monitoring, staging | WP-02 part 2 (M share): scope matrix, identity audit, modal, tests | Decide hosting region |
| 4 | WP-12 (L) harness + integration specs | WP-13 (L) part 1 | Sign keystore, Play Console setup |
| 5 | WP-03 (L) part 1: transaction helper, delivery path | WP-13 (L) finish | Real-device testing with riders |
| 6 | WP-03 (L) part 2: outbox, reconciliation, idempotency claim | WP-09 (L) part 1 | Pilot preparation |
| 7 | WP-06 (M); WP-11 (M) | WP-09 (L) finish | Staff-order pilot starts |
| 8 | WP-08 (M); WP-20a (M) | WP-07 (M); WP-10 (M) | Pilot feedback |
| 9 | WP-18 (L) part 1 | WP-02b (M); WP-19 (M) | Pilot go/no-go |

**Milestones:** M0 secrets rotated + identity guard + staging (end week 3) · M1 money exact + reconciliation green (end week 6) · M2 customer loop green (end week 8) · M3 Phase 1 exit (end week 10) → supervised pilot allowed (the staff-order pilot already runs from week 7).

### Weeks 10–16: public launch

| Week | Developer A | Developer B | Owner |
|---|---|---|---|
| 10 | WP-18 finish (L); Phase 1 exit review (S) | WP-14 (M); WP-16 (M) | Capacity decision (riders) |
| 11 | WP-15 (L) part 1 | WP-17 (L) part 1 | Pilot feedback |
| 12 | WP-15 finish (L); WP-20b (S) | WP-17 (L) part 2 | Review docs |
| 13 | Go-live dry run part 1; restore drill | WP-17 (L) finish | Restore drill witness |
| 14 | Dry run part 2 + fixes | Frontend splits tail; device matrix re-run | Map tile quota review |
| 15 | Buffer: re-run failed checklist items | Buffer | Launch decision prep |
| 16 | **Public launch** if the checklist is fully green | Post-launch monitoring | Launch decision |

**Milestones:** M4 performance budgets enforced (end week 12) · M5 go-live checklist green (end week 14) · M6 public launch (week 16).

**Why this order and not the tempting one:** the test harness (WP-12) comes before the money work (WP-03) because the money paths are exactly where mocked tests hide bugs; staging (WP-05) comes before the harness because the lifecycle e2e needs a deployed environment; the load harness (WP-20a) comes before the performance work (WP-15) because WP-15 must measure itself against something; the contract (WP-13) finishes before the code-quality burn-down (WP-17) because the burn-down moves the files the contract touches; and the map tile swap (WP-05b) is a 2-hour Phase 1 task, not a post-launch one, because blank tracking on launch day would fail the most important goal.

### Weeks 17–18: the 10/10 re-review

- Fresh read of the whole codebase against all 87 findings and 14 customer problems; the matrix in section 6 is the checklist.
- Anything that fails goes back into the next sprint; target: every row closed and every evidence item in section 2 present.

### Months 5–7: market-leading

- WP-21 SLOs (month 5).
- WP-22 smart dispatch and shifts (month 5) as the fleet grows.
- WP-24 offline map caching (month 5).
- WP-23 online payments behind the provider abstraction (month 6, only if the owner wants it).
- WP-25 kitchen printing bridge (month 6).
- WP-26 customer accounts/loyalty maturity (month 6–7).
- WP-27 multi-branch: **not scheduled** while the one-restaurant rule holds.

### Critical path

`WP-01 → WP-05 → WP-12 → WP-03 → WP-20a → WP-15 → WP-20b → go-live checklist → public launch`

`WP-04 → WP-02 → WP-09/WP-11` is the parallel customer path; `WP-13 → WP-17` is the parallel contract-and-quality path; `WP-05b` runs beside WP-05 in week 2 and blocks nothing; `WP-07 → WP-16` waits only on the owner's Firebase and signing key; `WP-18` runs in weeks 9–10 because it hardens rather than blocks, but its High-severity items must still be closed before launch.
