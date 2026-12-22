
---

### Phase 2 — Public launch and durability (4–6 weeks)

#### WP-2.1 — Contract-first API

- **App(s):** API, all frontends.
- **Findings closed:** ST-03, CQ-18.
- **Files/modules:** `apps/api/src/main.ts`, every controller/DTO, new `apps/api/openapi.json`, new `packages/api-client/`, `packages/shared-types/src/schemas.ts`, the three frontends' `lib/api.ts` and hand-written types.
- **Approach.** Add `@nestjs/swagger`, decorate the 42 DTOs and controllers, emit `openapi.json` on build, generate a typed client (`openapi-typescript` + `openapi-fetch`) in `packages/api-client`, and migrate the frontends one at a time, admin first (it owns two of the four contract bugs). Fail CI when the committed contract differs from the generated one. Decide the Zod question: with Swagger as the contract, delete the unused `schemas.ts` module and its dependency chain (recommended), or adopt `nestjs-zod` instead of Swagger — not both.
- **Acceptance criteria:** every endpoint appears in the spec; the admin uses only generated types; `pnpm openapi:check` fails on a DTO change without regeneration; the contract e2e still passes.
- **Tests:** the CI drift check; a type-level test that a removed field breaks compilation.
- **Effort:** L (5–8 days).
- **Depends on:** WP-1.4, WP-1.5, WP-1.6 (contract fixes done first).
- **Risk:** generated-client churn; migrate incrementally.
- **Rollback:** the client package is additive; each app can revert to its hand-written calls.

#### WP-2.2 — Module split, naming and order numbers

- **App(s):** API.
- **Findings closed:** CQ-16, CQ-17, CQ-28.
- **Files/modules:** `apps/api/src/modules/riders/riders.module.ts`, `app-config/app-config.module.ts`, `promos/promos.module.ts`, `orders/orders.controller.ts`, `menu/menu.controller.ts`, `packages/shared-types/src/enums.ts`.
- **Approach.** Split each mixed file into `*.schema.ts`, `*.service.ts`, `*.controller.ts`, `*.dto.ts` and a thin `*.module.ts`; move the order DTOs into `orders.dto.ts`; delete the duplicate `POST /menu/items` route; rename the fleet event to one unambiguous name (`rider:locations:update` for the fleet, `rider:location:update` for one rider); simplify order-number bootstrap into one idempotent `ensureCounter()` with a documented invariant.
- **Acceptance criteria:** no module file exceeds 250 lines; imports and DI still work; all frontends and the contract test are updated; the counter survives an empty database and a restart.
- **Tests:** the existing order service spec for numbering plus a cold-start integration test; the contract e2e for the removed route.
- **Effort:** M.
- **Depends on:** WP-2.1 (do it after the contract is generated so the split is mechanical).
- **Risk:** large diff with no behaviour change; do it in one PR with no other changes.
- **Rollback:** pure revert.

#### WP-2.3 — Type safety and dead code

- **App(s):** API, all frontends.
- **Findings closed:** CQ-20, CQ-21, CQ-23.
- **Files/modules:** roughly 180 `any` sites across `apps/*/src`; `apps/api/package.json` (pino), `apps/customer/package.json` (`@hookform/resolvers`), `apps/customer/src/store/auth.store.ts` (`bootStatus`), `apps/customer/src/screens/TrackOrderScreen.tsx` (`vehicleInfo`).
- **Approach.** Type socket payloads from `shared-types`, define API response interfaces (or use WP-2.1), replace lean-result `any`s with Mongoose types, turn on `no-explicit-any` as a warning with a per-directory budget that only decreases. Remove unused dependencies and dead state, or wire pino (WP-1.9) and gate on `bootStatus` (section 3.1). Fix or remove the phantom `vehicleInfo` line.
- **Acceptance criteria:** the `any` count is under the agreed budget and CI prints it; `knip` is clean; no unused dependency; the customer boot gate is real.
- **Tests:** typecheck is the test; a boot-gate component test.
- **Effort:** M.
- **Depends on:** WP-2.1 (types exist to migrate to).
- **Risk:** typing Mongo lean results can surface real bugs; fix them, do not cast them away.
- **Rollback:** per-file revert; the budget config can be relaxed.

#### WP-2.4 — One frontend API client

- **App(s):** customer, admin, rider.
- **Findings closed:** CQ-13, CQ-19.
- **Files/modules:** `apps/*/src/lib/api.ts`, `apps/*/src/store/*auth*`, new `packages/api-client/src/{http.ts,refresh.ts,socket.ts}`.
- **Approach.** Extract the base-URL resolution, single-flight refresh, 401 retry, socket bootstrap and auth-store shape into one small package; each app keeps only its own storage key and UI store. For the multi-tab race, take a `BroadcastChannel`/localStorage lock around refresh (or a short server-side grace window that returns the rotated token to the losing tab) instead of logging the loser out.
- **Acceptance criteria:** two tabs open, both refresh, neither logs out; the three apps share one refresh implementation; the socket factory is one implementation; existing store tests still pass.
- **Tests:** a two-tab integration test with a mocked server; the existing store specs.
- **Effort:** M.
- **Depends on:** WP-2.1.
- **Risk:** auth is high-impact; cover with tests before refactoring.
- **Rollback:** each app can return to its local copy.

#### WP-2.5 — Order-create latency

- **App(s):** API, database.
- **Findings closed:** PF-05, PF-07; the round-trip half of PF-15.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (`create`), `apps/api/src/modules/menu/menu.service.ts` (`reserveStock`, menu reads), `apps/api/src/modules/app-config/app-config.module.ts`.
- **Approach.** Cache the menu in Redis (30–60 s, invalidated on admin writes, with ETag). Replace the per-item stock reads/writes with one `bulkWrite` using conditional filters (including the availability clear) and one compensating release on failure. Collapse the read-only pre-checks into one aggregation or parallel `Promise.all`. Keep the kitchen-queue count cheap with a counter. Instrument each step and add the p50/p95 budget.
- **Acceptance criteria:** a 3-item order with a promo and loyalty has at most ~8 round trips (from 15–21); menu p95 ≤ 80 ms cached; the k6 order-create p95 ≤ 250 ms in-region; oversell attempts still fail atomically.
- **Tests:** a menu service spec for bulk stock under two concurrent orders; an integration test for oversell; the load test of WP-2.12.
- **Effort:** M.
- **Depends on:** WP-1.3, WP-1.7, WP-2.12.
- **Risk:** bulk stock is concurrency-sensitive; keep the atomic conditional filter.
- **Rollback:** a flag between the old serial path and the bulk path.

#### WP-2.6 — Indexed search and lean queries

- **App(s):** API, admin.
- **Findings closed:** PF-04, CQ-14.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/menu/menu.service.ts`, `apps/api/src/modules/menu/menu.schema.ts`, `apps/api/src/modules/orders/order.schema.ts`.
- **Approach.** Decide the search semantics explicitly. Recommended: keep substring search and move it to Atlas Search with an ngram/autocomplete analyzer over menu name/description/category and order number, plus a denormalised customer phone/name on the order for the admin search. If Atlas Search is not available, keep anchored regex on indexed prefixes and document the limitation. Remove the dead `phoneCandidates` branch and stop capping the customer match at 50 (or paginate it). Add the compound index the admin list filter actually uses.
- **Acceptance criteria:** searching "chick" finds "Chicken Burger"; a category name match works; an order-number fragment works; the explain plan uses an index (no `COLLSCAN`) on the admin list; no dead code.
- **Tests:** search service specs with a seeded fixture; an explain-plan assertion.
- **Effort:** M.
- **Depends on:** WP-2.5 (same files).
- **Risk:** Atlas Search changes semantics and costs; the fallback is documented.
- **Rollback:** keep the old query behind a flag.

#### WP-2.7 — Realtime and multi-instance correctness

- **App(s):** API, customer, admin.
- **Findings closed:** PF-08, PF-09, PF-10, PF-14, PF-16, IN-01, IN-09. **Customer problem:** #7.
- **Files/modules:** `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/app.module.ts`, `apps/api/src/redis/redis.service.ts`, `apps/api/src/main.ts`, `apps/customer/src/App.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`.
- **Approach.** Emit `store:config:updated` to a `customers` room (or broadcast) and publish a Redis cache-bust. Keep one customer socket at app level and pass it through context (the rider app already does this); leave `order:<id>` rooms when the tracking screen unmounts; throttle `join:order`; batch the admin fleet map into a 1–2 s snapshot instead of per-rider events; prune `memoryLocations` on write; move throttler storage to Redis; delete the secondary HTTP port.
- **Acceptance criteria:** an open customer session sees a store closure without reloading; only one socket per customer tab; after 100 tracking visits the room membership count returns to baseline; two API instances share rate limits; the fleet map emits one batch per 2 s; the process exposes one port.
- **Tests:** a gateway spec for leave/throttle; a socket fan-out test (N riders × M tabs); a two-instance throttler test; a customer App test for the single socket.
- **Effort:** M.
- **Depends on:** WP-2.4 (customer socket plumbing).
- **Risk:** real-time regressions are user-visible; keep polling fallback.
- **Rollback:** each sub-change is independent.

#### WP-2.8 — Live board exceptions and scale

- **App(s):** admin, API.
- **Findings closed:** IN-07, IN-08, PF-06.
- **Files/modules:** `apps/admin/src/pages/DashboardPage.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`.
- **Approach.** Add `GET /orders/active` with a board DTO and server grouping; add the Exceptions column with next actions and aging; use projections instead of full documents; keep the drawer's full fetch on demand.
- **Acceptance criteria:** an active order older than the newest 100 is still on the board; a `DELIVERY_FAILED` order is visible with actions; the board payload is under an agreed size; a 500-order dataset renders quickly.
- **Tests:** an orders service spec for the active query; an admin component test with an old active order.
- **Effort:** M.
- **Depends on:** WP-1.3, WP-1.12.
- **Risk:** low.
- **Rollback:** the old board query stays behind a flag.

#### WP-2.9 — Frontend speed

- **App(s):** customer, rider, admin.
- **Findings closed:** PF-02, PF-03, PF-12.
- **Files/modules:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, `apps/customer/vite.config.ts`, `apps/customer/index.html`, `apps/*/capacitor.config.ts`, `apps/customer/src/screens/TrackOrderScreen.tsx`.
- **Approach.** `React.lazy` every map-heavy route with a Suspense fallback; bundle Inter locally; hide the splash when the app is ready instead of a fixed 2 s; fit the tracking map once on load and only pan when the rider leaves the viewport.
- **Acceptance criteria:** the map chunk is not preloaded on first paint; the bundle budgets of section 2.3 pass; the map does not jump on every GPS update; offline start still has the font.
- **Tests:** a size-limit CI check; a TrackOrderScreen test that the fit effect runs once.
- **Effort:** M.
- **Depends on:** WP-2.12 (budgets).
- **Risk:** lazy routes need a good fallback.
- **Rollback:** code revert.

#### WP-2.10 — Analytics that tell the truth

- **App(s):** API, admin, rider.
- **Findings closed:** CQ-24.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (`getTodaySummary`, `getAnalytics`), `order.schema.ts` (`deliveredAt`), `apps/admin/src/pages/{DashboardPage,AnalyticsPage}.tsx`, `apps/rider/src/screens/EarningsScreen.tsx`.
- **Approach.** Set `deliveredAt` on delivery, group revenue by it in Asia/Karachi, make the admin dashboard use the server summary, fix the earnings labels, and write a metrics dictionary.
- **Acceptance criteria:** an order placed at 23:50 and delivered at 00:10 counts on the delivery day; the dashboard total equals the server total; labels match the period.
- **Tests:** an analytics service spec with a midnight-crossing fixture.
- **Effort:** S.
- **Depends on:** WP-1.3 (`deliveredAt`).
- **Risk:** historical data has no `deliveredAt`; backfill from `statusHistory` where possible and document the cut-over.
- **Rollback:** keep the old grouping behind a flag.

#### WP-2.11 — Test harness for money and lifecycle

- **App(s):** API, frontends.
- **Findings closed:** CQ-25, CQ-26, CQ-27.
- **Files/modules:** `apps/api/test/`, `apps/api/package.json` (jest config), new `apps/api/test/integration/*.spec.ts`, `apps/api/test/lifecycle.e2e-spec.ts`, `.github/workflows/ci.yml`, frontend test setup.
- **Approach.** Add `mongodb-memory-server` (pinned Mongo version, replica set mode for transactions) and integration specs for the four money paths; add the lifecycle e2e against ephemeral Mongo + Redis; add Testing Library tests for `CheckoutScreen` and `TrackOrderScreen`; set coverage thresholds (API services 80% lines, frontends 60% lines) and run with `--coverage` in CI.
- **Acceptance criteria:** the four specs fail if the atomic filters are replaced with naive reads; the lifecycle test asserts ledger/loyalty/socket events; coverage thresholds are enforced by the test command itself.
- **Tests:** this package *is* the tests.
- **Effort:** M–L.
- **Depends on:** WP-1.3.
- **Risk:** flaky e2e; pin versions, use one Mongo per worker, clean collections between tests.
- **Rollback:** new tests are additive.

#### WP-2.12 — Load tests and performance budgets

- **App(s):** API, customer, CI.
- **Findings closed:** PF-13.
- **Files/modules:** new `tests/load/` (k6 or Artillery), `.github/workflows/load.yml`, `docs/performance/`.
- **Approach.** Script the browse → quote → order → kitchen → rider accept → pickup → deliver flow against staging with a seeded menu and test users. Ramp to 500 orders/hour (and a 2× headroom run), with thresholds: order-create p95 ≤ 250 ms, errors < 1%, no queue backlog growth. Add bundle-size budgets (size-limit) and Lighthouse CI budgets (LCP < 2.5 s on a mid-range mobile profile) for the customer app. Publish the JSON report.
- **Acceptance criteria:** the scenario passes on staging; a regression (for example a removed index) fails the threshold; the report is committed with the date and the region.
- **Tests:** the load script itself in CI nightly.
- **Effort:** M.
- **Depends on:** WP-2.5, WP-2.9, WP-2.13.
- **Risk:** load tests against a shared staging DB can pollute data; use a dedicated database.
- **Rollback:** remove the workflow.

#### WP-2.13 — Staging environment

- **App(s):** infrastructure, CI.
- **Findings closed:** ST-02.
- **Files/modules:** `render.yaml` (new staging services or a separate blueprint), frontend `.env.staging`, `docs/operations/environments.md`, `.github/workflows/deploy-staging.yml`.
- **Approach.** Add a staging API, Mongo and Redis with separate credentials and seeded data, plus staging static sites. Deploy every merge to `staging` automatically; production stays manual. Document promotion (staging → smoke → production) and data policy (no real customer data in staging).
- **Acceptance criteria:** a change can be tested end to end on staging before production; staging cannot reach production secrets or the production database; the doc lists URLs, regions and owners.
- **Tests:** a smoke script (`scripts/smoke.mjs`) that runs on staging after deploy: health, app-config, menu, a test order, rider deliver with a test OTP, settlement.
- **Effort:** M–L (infrastructure).
- **Depends on:** WP-1.7, WP-1.8.
- **Risk:** cost of extra services (small) and data sync discipline.
- **Rollback:** destroy the staging services.

#### WP-2.14 — Docs, env and tooling

- **App(s):** repository.
- **Findings closed:** ST-01, ST-05, ST-06, ST-07, ST-09.
- **Files/modules:** new `README.md`, `PROJECT.md`, `AUDIT_AND_ROADMAP.md` (mark superseded), `scripts/setup-env.mjs`, `apps/api/.env.example`, `.nvmrc`, `.prettierrc`, `packages/ui/src/index.ts`, app `public/` folders.
- **Approach.** Regenerate `PROJECT.md` from the code (OTP endpoints exist, `packages/ui` exists, the radius rule is settings + pinned cap); mark the old audit as historical and point to the review; one env schema per app with generated examples and explicit `envFilePath`; remove the Lahore coordinates and SMS prompts from the setup script; add the README, `.nvmrc`, `.prettierrc`, per-package test deps; format the barrel; add favicons and a web manifest.
- **Acceptance criteria:** a new developer can clone, run `pnpm install`, copy the example env, run the apps and tests using only the README; no doc contradicts the code; no legacy env key is required.
- **Tests:** a doc link check in CI (optional) and a fresh-checkout walkthrough recorded.
- **Effort:** M.
- **Depends on:** WP-1.4 (radius), WP-1.1 (OTP).
- **Risk:** docs rot again; add the check.
- **Rollback:** docs only.

#### WP-2.15 — Migration ledger

- **App(s):** API, CI/CD.
- **Findings closed:** ST-10.
- **Files/modules:** new `apps/api/migrations/`, `apps/api/migrate-mongo-config.js` or a small ordered runner, `apps/api/src/app.module.ts` (startup check), deploy script.
- **Approach.** Adopt `migrate-mongo` with a `migrations` collection; convert the two existing one-off scripts into migrations; run `migrate-mongo up` as a release step before the new API starts (or a guarded startup migration for single-instance deploys); document how to write a migration and how to roll one back.
- **Acceptance criteria:** a fresh and an existing database both reach the same schema state; a migration runs once; the ledger shows what ran and when; deploy order is documented.
- **Tests:** run migrations against an ephemeral Mongo in CI.
- **Effort:** M.
- **Depends on:** WP-2.13.
- **Risk:** migrations on live data need backups (WP-1.8).
- **Rollback:** each migration has a down step or is additive-only.

#### WP-2.16 — Security medium batch

- **App(s):** API, admin, frontends, Docker.
- **Findings closed:** SEC-09, SEC-12, SEC-14, SEC-16, SEC-17, SEC-18.
- **Files/modules:** new `apps/api/src/modules/audit/`, `render.yaml`/static host headers, `apps/api/src/modules/riders/riders.module.ts` (QR nonce), `apps/api/src/modules/uploads/uploads.module.ts`, `Dockerfile`, `apps/api/.env.example`.
- **Approach.** Add the `AuditLog` collection and admin page; add CSP/HSTS/X-Frame-Options/Referrer-Policy to the static sites; add a single-use `jti` to the settlement QR and bind it to the amount; check upload magic bytes with `file-type` and a size limit; use a pruned production install and copy only runtime artefacts in the Dockerfile; set `NODE_ENV=development` in the example env.
- **Acceptance criteria:** a salary change appears in the audit log; a replayed QR fails; a PHP file renamed `.jpg` is rejected; the runtime image has no dev dependencies; securityheaders.com grades A or the CSP is tested.
- **Tests:** audit service spec, QR replay test, upload e2e with a fake MIME, a Docker image size check.
- **Effort:** M.
- **Depends on:** WP-0.1, WP-1.3.
- **Risk:** a strict CSP can break Leaflet/Google Fonts; bundle fonts locally and allow only the needed sources.
- **Rollback:** headers can be relaxed; audit is additive.

---

### Phase 3 — Market-leading (optional, 2–6 months)

These packages add value but are not needed for 10/10. They must not change the pinned business rules.

#### WP-3.1 — Customer PWA and web push

- **App(s):** customer web.
- **Findings closed:** IN-12.
- **Approach.** Add a service worker (Vite PWA), cache the app shell and menu, request web push with VAPID/FCM, and reuse the same notification handler as Android.
- **Acceptance:** the customer web app opens offline with the last menu; a web push arrives for a status change; Lighthouse PWA installable.
- **Effort:** M. **Risk:** browser support varies. **Rollback:** remove the service worker registration.

#### WP-3.2 — Online payments behind a provider interface

- **App(s):** API, customer, admin.
- **Findings closed:** none (growth; business rule allows it only as a later item).
- **Approach.** Define `PaymentProvider { init, verifyWebhook, refund }`, implement COD as one provider and Easypaisa/JazzCash/card as later adapters. Never change the COD path or the server-authoritative total. Add webhook signature verification, reconciliation and refund handling.
- **Acceptance:** COD works exactly as today with the provider abstraction in place; a sandbox online payment can create and refund a test order.
- **Effort:** L. **Risk:** high (money, webhooks, refunds). **Rollback:** the feature flag keeps COD only.

#### WP-3.3 — Smarter dispatch and fleet operations

- **Approach.** Nearest idle rider using live fleet coordinates, shift management, per-rider offer queues, auto-offline already from WP-1.12, ETA from real fleet speed, and a live fleet map with stale markers.
- **Effort:** L. **Depends on:** WP-1.12, WP-2.7.

#### WP-3.4 — Kitchen display and printing pipeline

- **Approach.** A kitchen screen with tickets, bump/recall, prep timers, and a thermal printer bridge (or a browser print template that is tested on the actual printer). KOT and receipt templates.
- **Effort:** L.

#### WP-3.5 — Map tiles and offline maps

- **Approach.** Keep Leaflet, replace the public OSM tile source with a commercial or self-hosted OSM-compatible provider (MapTiler/Stadia), add attribution, and cache tiles offline for riders. Check the provider's terms for offline caching.
- **Effort:** S. **Risk:** low; a URL swap.

#### WP-3.6 — SLOs and error budgets

- **Approach.** Formalise the SLOs from WP-1.9: availability, order-create latency, tracking latency, delivery success. Add an error budget policy (freeze risky releases when exhausted) and a monthly review.
- **Effort:** S–M.

#### WP-3.7 — Multi-branch architecture (deferred by rule)

- **Status:** **not planned.** The business rule is one restaurant in Chiniot with a 15 km radius. Only if the owner explicitly changes that rule would this become a project: a `Branch` collection for coordinates, radius, menus and hours, delivery zones, and per-branch dispatch. It must not be started as a side effect of any other package.
