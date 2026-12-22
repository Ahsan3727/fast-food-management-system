
## Phase 2 — Public launch and the 10/10 work (weeks 6–11)

### P2-01 · Live board exceptions and independent queries
- **Apps:** admin, API.
- **Files/modules:** `apps/admin/src/pages/DashboardPage.tsx`, `apps/api/src/modules/orders/{orders.controller.ts,orders.service.ts}`.
- **Findings closed:** `IN-07`, `IN-08`.
- **Approach:** add an Exceptions column for `DELIVERY_FAILED`, `REJECTED`, OTP-locked and stale unassigned orders; query each active status separately (or add `GET /v1/orders/active`) with its own limit so history size cannot hide an active order; add age timers and an unaccepted-order escalation chime.
- **Acceptance criteria:** a failed delivery appears in Exceptions with its reason and action buttons; with 500 orders in the DB, every active order is on the board; no board query fetches full documents.
- **Tests:** `DashboardPage.spec.tsx` with mocked queries; a service test for the active filter.
- **Effort:** M · **Depends on:** P2-02 · **Risk:** more queries per refresh; batch them in one endpoint. · **Rollback:** UI column removal is safe.

### P2-02 · List projections and a light board DTO
- **Apps:** API, admin.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts`, `orders.controller.ts`, `order.schema.ts`.
- **Findings closed:** `PF-06`.
- **Approach:** explicit `.select()` per endpoint and a board DTO `{_id, orderNumber, status, totalPaisa, customerName, riderName, createdAt, ageMinutes}`; keep the full order only on the detail endpoint. Add `status + createdAt` compound indexes as needed.
- **Acceptance criteria:** the board payload per order is under ~500 bytes; the admin board p95 ≤ 150 ms with 10,000 seeded orders; detail still returns everything.
- **Tests:** a projection test asserting no `items`/`deliveryAddress` on the board; a seed script for 10k orders.
- **Effort:** S · **Depends on:** none · **Risk:** some admin screen may rely on a field that is removed; typecheck plus a screen test catches it. · **Rollback:** revert the projection.

### P2-03 · Menu and cart consistency
- **Apps:** customer, API.
- **Files/modules:** `apps/customer/src/screens/menu/{MenuRow.tsx,FocusMode.tsx,AddButton.tsx}`, `apps/customer/src/screens/{ProductDetailScreen.tsx,ItemDetailContent.tsx,CartScreen.tsx}`, `apps/customer/src/components/CartPanel.tsx`, `apps/customer/src/screens/ProfileScreen.tsx`, `packages/utils` or `packages/shared-types` (shared `isSoldOut`), `apps/api/src/modules/menu/menu.service.ts`, `apps/api/src/modules/users/users.service.ts`.
- **Findings closed:** `CQ-06`, `CQ-07`, `CQ-08`. **Customer problems:** `CX-8`, `CX-9`, `CX-10`.
- **Approach:** one shared `isSoldOut(item) = !isAvailable || stockCount === 0` used by every menu component, with a toast when a tap is refused; do not flip `isAvailable` in `releaseStock` unless stock itself auto-sold it (add `autoSoldOut`); pass only one navigation callback from the product page; the laptop cart panel gets the same drift check and store-closed guard as the cart page; upsert saved addresses; "Clear Saved Data" clears `fastfood-auth` only (document it) or all three keys with an explicit choice (recommended: keep cart and searches, say so in the UI).
- **Acceptance criteria:** a `stockCount: 0` item shows "Sold out" everywhere and cannot be added silently; adding from the product page goes back exactly one screen; cancelling an order does not re-enable an item staff disabled; a duplicate address is not created on a repeat order; the cart panel checkout is disabled when the store is closed.
- **Tests:** `menu.utils.spec.ts` extended, `ItemDetailSheet.spec.tsx`, `CartPanel.spec.tsx`, a menu service stock-release test.
- **Effort:** M · **Depends on:** none · **Risk:** low · **Rollback:** UI-only.

### P2-04 · Store config realtime to customers
- **Apps:** API, customer.
- **Files/modules:** `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/realtime/realtime.gateway.ts`, `apps/customer/src/App.tsx`.
- **Findings closed:** `IN-01`. **Customer problem:** `CX-7`.
- **Approach:** emit `store:config:updated` to a `customers` room (customers join it on connect) as well as `restaurant:main`; the customer already listens, so no UI change; keep the 5-minute stale time as a fallback.
- **Acceptance criteria:** toggling store open/closed in admin updates an open customer session within 2 seconds; a maintenance toggle shows the maintenance screen without a reload.
- **Tests:** a gateway emit test; a manual two-browser check.
- **Effort:** S · **Depends on:** none · **Risk:** low · **Rollback:** remove the extra emit.

### P2-05 · Frontend performance: lazy routes, local fonts, splash
- **Apps:** customer, rider, admin.
- **Files/modules:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, `apps/admin/src/App.tsx`, `apps/*/vite.config.ts`, `apps/*/index.html`, `apps/*/capacitor.config.ts`.
- **Findings closed:** `PF-02`, `PF-12`.
- **Approach:** `React.lazy` + `Suspense` for map-heavy screens (checkout, tracking, rider assignment) and other heavy routes; bundle Inter locally instead of the Google Fonts CDN; hide the splash when the app signals ready instead of a fixed 2 s; keep the existing manual chunks.
- **Acceptance numbers:** customer initial JS ≤ 160 KB gzip (from ~202 KB preloaded), rider initial ≤ 160 KB gzip (from 205.7 KB), admin initial ≤ 220 KB (recharts lazy). LCP ≤ 2.5 s on a throttled mid-range Android profile.
- **Acceptance criteria:** the map chunk is not requested until a map screen opens; the app starts offline with the correct font; the splash disappears in under 1 s on a warm start.
- **Tests:** Lighthouse CI budget assertions; a bundle-size check (`size-limit` or `rollup-plugin-visualizer` budget).
- **Effort:** M · **Depends on:** none · **Risk:** lazy boundaries can flash; use a stable skeleton. · **Rollback:** revert one route at a time.

### P2-06 · API hot path: menu cache, stock bulkWrite, round-trip cuts
- **Apps:** API.
- **Files/modules:** `apps/api/src/modules/menu/{menu.service.ts,menu.schema.ts,menu.controller.ts}`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/redis/redis.service.ts`.
- **Findings closed:** `PF-05`, `PF-07`, `PF-15` (round-trip part).
- **Approach:** cache menu/categories in Redis for 30–60 s with invalidation on admin writes and an `ETag`; replace per-item `findById` + `findOneAndUpdate` + availability clear with one `bulkWrite` of conditional updates and one compensating release; collapse read-only pre-checks into one aggregation; replace the kitchen `countDocuments` with a cached counter; consume the promo in the order transaction (P1-03).
- **Acceptance numbers:** order-create server p95 ≤ 250 ms in-region; menu p95 ≤ 80 ms; at most ~8 Mongo round trips for a 3-item cart with promo and points (from 15–21).
- **Acceptance criteria:** a menu edit is visible within 2 s; overselling is impossible under two concurrent orders for the last item; the k6 smoke shows the budget.
- **Tests:** `menu.service.spec.ts` concurrency, an integration test for the last-item race, a micro-benchmark script.
- **Effort:** M · **Depends on:** P1-05 (region), P1-13 · **Risk:** cache invalidation is subtle; prefer short TTL plus explicit bust. · **Rollback:** disable the cache with an env flag.

### P2-07 · Socket scale and room hygiene
- **Apps:** API, admin, customer.
- **Files/modules:** `apps/api/src/realtime/realtime.gateway.ts`, `apps/admin/src/pages/DashboardPage.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`.
- **Findings closed:** `PF-16`.
- **Approach:** batch the admin fleet feed into one snapshot per second; add `leave:order` and call it on unmount; throttle `join:order` per socket; keep the Redis adapter; add a socket load test (N riders × M staff tabs).
- **Acceptance criteria:** 50 simulated riders produce at most one fleet emit per second per admin tab; leaving the tracking screen removes the room membership; `join:order` spam is rate-limited; memory does not grow without bound.
- **Tests:** `realtime.gateway.spec.ts` extended; a socket.io load script.
- **Effort:** M · **Depends on:** P1-12 · **Risk:** batching adds up to 1 s of map latency, acceptable for a fleet view. · **Rollback:** keep per-rider emits behind a flag.

### P2-08 · Load tests and performance budgets
- **Apps:** API, customer, admin, rider, CI.
- **Files/modules:** `load/k6/{order-flow.js,tracking.js,menu.js}`, `.github/workflows/performance.yml`, `apps/*/lighthouse-budget.json`.
- **Findings closed:** `PF-13`.
- **Approach:** a k6 scenario browse → order → READY → accept → deliver with seeded data and a separate tracking scenario; Lighthouse CI for the three frontends; record baselines and fail on regression beyond 10%.
- **Acceptance criteria:** 500 orders/hour sustained for 30 minutes with error rate < 0.5%, p95 within budget, no growing BullMQ backlog; Lighthouse budgets enforced on PRs touching frontends.
- **Tests:** the load scripts themselves plus a nightly run.
- **Effort:** M · **Depends on:** P1-05, P2-05, P2-06 · **Risk:** load tests need a staging DB and can be noisy; use a dedicated staging environment. · **Rollback:** keep the nightly report non-blocking for the first two weeks.

### P2-09 · Search correctness and indexing
- **Apps:** API, admin, customer.
- **Files/modules:** `apps/api/src/modules/{orders/orders.service.ts,menu/menu.service.ts,menu/menu.schema.ts}`, `apps/admin/src/pages/OrdersPage.tsx`.
- **Findings closed:** `PF-04`, `CQ-14`.
- **Approach:** decide the semantics explicitly. Recommendation: keep substring search and use Atlas Search (autocomplete/ngram) for menu name/description/category and order `orderNumber`; denormalise customer name/phone onto the order and use an anchored prefix index there. Remove the dead `phoneCandidates` branch and the 50-customer cap (or paginate it). Drop the unused `$text` index if Atlas Search is adopted.
- **Acceptance criteria:** "chick" finds Chicken Burger, "drinks" finds items by category name, "1042" finds FD-1042; searching at 50k orders stays under 100 ms; no dead code.
- **Tests:** a search matrix test (substring, case, category, order number, no results); an index-explain assertion (no COLLSCAN).
- **Effort:** M · **Depends on:** none · **Risk:** Atlas Search has a per-cluster cost and index build time; the alternative `$text` changes semantics. · **Rollback:** keep the regex path behind a flag until Atlas Search matches it.

### P2-10 · OpenAPI contract and generated client
- **Apps:** API, all frontends, shared packages.
- **Files/modules:** `apps/api` DTOs/controllers (42 DTO classes), new `packages/api-client`, `apps/{customer,admin,rider}/src/lib/api.ts`, CI workflow.
- **Findings closed:** `ST-03`, `CQ-18`.
- **Approach:** adopt `@nestjs/swagger` (or `nestjs-zod` reusing `packages/shared-types/src/schemas.ts`), generate `openapi.json`, generate a typed client into `packages/api-client`, migrate the admin app first (it held two of the four contract bugs), then customer and rider. CI fails if the checked-in spec differs from the generated one. Delete the unused Zod module if the Swagger route is chosen.
- **Acceptance criteria:** the four contract bugs (`CQ-01/02/03/15`) would be compile errors under the generated client; no hand-redeclared response types remain in admin; `pnpm contract:check` is green.
- **Tests:** `openapi-diff` against the previous spec; typecheck of the generated client.
- **Effort:** M–L (5–8 days) · **Depends on:** P1-04, P1-02 · **Risk:** churn across three apps and decorator drift; migrate admin first and keep the contract e2e. · **Rollback:** per-app, keep the hand-written client until the generated one is proven.

### P2-11 · Naming and API cleanup
- **Apps:** API, admin, shared types.
- **Files/modules:** `apps/api/src/modules/menu/menu.controller.ts`, `apps/api/src/modules/users/users.service.ts`, `packages/shared-types/src/enums.ts`, `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`, `docs/naming.md` (new).
- **Findings closed:** `CQ-23`, `CQ-28`.
- **Approach:** one canonical term per concept (`usageLimit`; `rider:location:update` for one rider vs `fleet:locations:update` for the fleet); delete the duplicate `POST /menu/items` route; either add `vehicleInfo` to the rider projection/model or remove the UI line; document the glossary and add it to the review checklist.
- **Acceptance criteria:** `rg` finds one route per menu create; the glossary is in `docs/naming.md`; no UI reads a field the API never returns.
- **Tests:** a controller route test; a type test that the rider card payload includes the fields it renders.
- **Effort:** S · **Depends on:** P2-10 ideally · **Risk:** renaming socket events breaks deployed clients; ship server and clients together or keep an alias for one release. · **Rollback:** keep the old event alias for one release.

### P2-12 · Staging environment and one env schema
- **Apps:** infrastructure, all.
- **Files/modules:** `render.yaml` or `fly.toml` (staging services), `apps/*/env.schema.ts` (new), `apps/*/.env.example`, `docs/environments.md`, `scripts/setup-env.mjs`.
- **Findings closed:** `ST-02`, `ST-05`.
- **Approach:** a staging API + three staging static sites with separate Mongo (M0) and Redis; document the promotion path; one validated env schema per app generated into `.env.example`; remove the Lahore legacy coordinates and the obsolete SMS prompts from `setup-env.mjs`; make the API's `envFilePath` explicit so running from the repo root works.
- **Acceptance criteria:** a PR can be deployed to staging and smoke-tested before production; the API boots with a missing optional var but fails fast with a clear message on a missing required one; no Lahore values remain.
- **Tests:** an env schema unit test; a staging smoke script.
- **Effort:** M · **Depends on:** P1-05 · **Risk:** double the infra cost (Section 11). · **Rollback:** tear down staging if the budget is tight; keep the schema.

### P2-13 · Platform hardening: runtime, container, headers, caches, ports
- **Apps:** API, static hosts, CI.
- **Files/modules:** `Dockerfile`, `package.json` engines, `.github/workflows/ci.yml`, `.nvmrc`, `render.yaml` (headers), `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `apps/api/src/redis/redis.service.ts`.
- **Findings closed:** `SEC-11`, `SEC-12`, `SEC-17`, `SEC-18`, `PF-08`, `PF-09`, `PF-10`, `PF-14`.
- **Approach:** Node 24 LTS in Docker/CI/engines with `.nvmrc`; a pruned production install and copy only runtime artefacts; add CSP/HSTS/X-Frame-Options at the static host; default `.env.example` to development; remove the secondary HTTP port; publish app-config invalidation on Redis; use the Redis throttler storage; prune `RedisService.memoryLocations` on write.
- **Acceptance criteria:** `node --version` is 24 in the image; the image does not contain dev dependencies or source maps; `curl -I` shows the headers on all three static apps; only one port listens; a settings change is visible on a second API instance within 1 s; rate limits survive a restart; the location map does not grow with disappeared riders.
- **Tests:** an image-size check, a headers check script, a multi-instance config test, a throttler test, a memory-pruning unit test.
- **Effort:** M · **Depends on:** none · **Risk:** native `argon2` must rebuild on Node 24; fallback Node 22. · **Rollback:** pin back to Node 20 only if blocked (not acceptable for launch).

### P2-14 · Migration framework and ledger
- **Apps:** API.
- **Files/modules:** `migrations/` (new), `apps/api/scripts/*` (moved), deploy command in `render.yaml`/`fly.toml`, CI.
- **Findings closed:** `ST-10`.
- **Approach:** adopt `migrate-mongo` (or an ordered scripts folder with a `migrations` collection), move the idempotency and rider-salary scripts in, add the new migrations from Section 4.4, run `status` in CI and `up` on deploy after a backup.
- **Acceptance criteria:** `migrate-mongo status` shows no pending migration in production after deploy; a re-run is a no-op; a failed migration stops the deploy.
- **Tests:** run the full migration chain on a restored backup in staging; assert the counts.
- **Effort:** M · **Depends on:** P0-02 · **Risk:** a bad migration on production data; always restore-test first. · **Rollback:** every migration ships with a documented down/repair script.

### P2-15 · Documentation and tooling
- **Apps:** repository.
- **Files/modules:** `README.md` (new), `LICENSE`, `PROJECT.md`, `AUDIT_AND_ROADMAP.md` (mark superseded), `.prettierrc`, `.nvmrc`, `packages/ui/src/index.ts`, `apps/*/public/` (favicon, manifest, robots), package files for `vitest` declarations.
- **Findings closed:** `ST-01`, `ST-06`, `ST-07`, `ST-09`.
- **Approach:** regenerate `PROJECT.md` from the current code; add a one-page README linking to it and to the review; add a license; mark the audit as superseded; add Prettier config, Node pin and per-package test deps; fix the barrel; add basic static assets and a web manifest.
- **Acceptance criteria:** every statement in `PROJECT.md` matches the code (spot-checked by a re-reviewer); `pnpm format:check` passes; each web app has a favicon and manifest.
- **Tests:** a docs link checker in CI; `pnpm format:check`.
- **Effort:** S–M · **Depends on:** the code changes it documents · **Risk:** low · **Rollback:** not needed.

### P2-16 · Security hardening leftovers
- **Apps:** API, admin.
- **Files/modules:** `apps/api/src/modules/auth/{auth.service.ts,auth.controller.ts}`, `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/modules/uploads/uploads.module.ts`, new `apps/api/src/common/audit-log.{schema,service}.ts`, `apps/api/src/modules/users/users.service.ts`.
- **Findings closed:** `SEC-09`, `SEC-13`, `SEC-14`, `SEC-15`, `SEC-16`.
- **Approach:** an append-only `AuditLog` `{actorId, action, targetId, before, after, at, ip}` written by salary/staff/suspension/settlement/settings actions and shown in admin; OTP stored as HMAC with a server pepper; settlement QR gets a `jti` marked used (or is bound to the outstanding amount); per-identifier exponential lockout in addition to per-IP; upload magic-byte validation with `file-type` before Cloudinary.
- **Acceptance criteria:** a salary change appears in the audit log; a leaked OTP table cannot be brute-forced offline in seconds; a used QR cannot settle a second time; 20 wrong passwords on one admin account lock it; a text file renamed `.jpg` is rejected.
- **Tests:** unit tests per item; an upload e2e with a fake image.
- **Effort:** M · **Depends on:** P1-08 (refresh families) · **Risk:** audit writes must never block the main action; write them in the same transaction where it matters. · **Rollback:** per-feature flags for lockout thresholds.

### P2-17 · Dependency and container scanning
- **Apps:** CI.
- **Files/modules:** `.github/workflows/security.yml`, `.github/dependabot.yml`, Docker build job.
- **Findings closed:** `SEC-10`.
- **Approach:** `pnpm audit --prod` (fail on high/critical), Dependabot for npm and GitHub Actions, CodeQL for TypeScript, gitleaks, and a Docker build + Trivy scan in CI.
- **Acceptance criteria:** a deliberately vulnerable dev dependency fails the audit job; Dependabot opens PRs; CodeQL has a baseline; the Docker image builds in CI.
- **Tests:** the CI jobs themselves.
- **Effort:** S · **Depends on:** P0-01 · **Risk:** noisy advisories; allow a documented allowlist with expiry. · **Rollback:** mark a job non-blocking only with an expiry date.

### P2-18 · Multi-tab session safety
- **Apps:** customer, rider, admin.
- **Files/modules:** `apps/{customer,rider,admin}/src/lib/api.ts`, `store/*auth*.ts`.
- **Findings closed:** `CQ-13`.
- **Approach:** coordinate refresh across tabs with `BroadcastChannel` (or a `localStorage` lock with a short lease) so only one tab rotates; the other tab waits and reads the new token; on failure, clear once instead of overwriting the winner with null.
- **Acceptance criteria:** two tabs open, reload both while the access token is expired: both stay logged in; a stolen-token reuse still revokes the family.
- **Tests:** a Playwright/Vitest multi-context test with a mocked server; a manual two-tab script.
- **Effort:** M · **Depends on:** P1-08 · **Risk:** the lock can deadlock if a tab crashes; use a lease timeout. · **Rollback:** keep the single-flight per tab and handle null tokens defensively.

### P2-19 · Code-quality refactors
- **Apps:** API, frontends, shared packages.
- **Files/modules:** `apps/api/src/modules/riders/riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `orders.controller.ts`, `orders.service.ts` (order number), `apps/*/src/lib/api.ts`, `store/*auth*`, `package.json` files, `packages/api-client` (from P2-10).
- **Findings closed:** `CQ-16`, `CQ-17`, `CQ-19`, `CQ-20`, `CQ-21`, `CQ-24`, `CQ-27`.
- **Approach:** split the three bundles into `*.schema.ts`, `*.service.ts`, `*.controller.ts`, `*.dto.ts`; simplify the order counter into one idempotent `ensureCounter()`; extract `packages/api-client` (axios factory, refresh single-flight, socket factory) and thin per-app auth stores; remove unused deps/state or wire pino and the customer `bootStatus`; type socket payloads from `shared-types` and shrink the `any` budget 180 → 0; add `deliveredAt` and group reporting by it, fix the "Week" label; add Testing Library coverage for checkout, tracking and the admin settings page with a coverage gate.
- **Acceptance criteria:** no non-DTO source file over 300 lines in the split modules; `knip` clean; `no-explicit-any` at error; analytics matches a manual PKT day-boundary calculation; coverage gate green.
- **Tests:** all existing specs plus the new UI tests; `pnpm lint`, `pnpm typecheck`, `pnpm test --coverage`.
- **Effort:** M–L · **Depends on:** P2-10 · **Risk:** refactors can break behaviour; do one module per PR with tests. · **Rollback:** per-PR revert.

### P2-20 · Web push and app shell
- **Apps:** customer web.
- **Files/modules:** `apps/customer/public/sw.js` (new), `apps/customer/src/lib/push.ts`, `apps/customer/vite.config.ts`, `apps/api/src/modules/users/users.controller.ts` (web subscription endpoint).
- **Findings closed:** `IN-12`.
- **Approach:** a service worker caching the app shell and menu, plus Web Push (VAPID) for browsers; store the subscription alongside the FCM token; route taps to tracking; keep native FCM unchanged.
- **Acceptance criteria:** the web app opens offline with the last menu; a browser push arrives when the tab is closed and opens tracking; unsubscribing stops it.
- **Tests:** a service-worker offline test in Playwright; a push subscription unit test.
- **Effort:** M · **Depends on:** P1-07 (push plumbing) · **Risk:** iOS Safari web push limits; document the supported browsers. · **Rollback:** feature flag.

### P2-21 · Remove committed build output
- **Apps:** repository.
- **Files/modules:** `apps/api/dist` (160 tracked files), `packages/*/dist`.
- **Findings closed:** `CQ-22`.
- **Approach:** `git rm -r --cached` the dist trees, keep `.gitignore`, confirm both production paths rebuild from source (`render.yaml` build command, `Dockerfile` multi-stage), and update any developer script that assumed committed dist.
- **Acceptance criteria:** `git ls-files` matches no `dist/`; a clean clone builds and runs; CI builds from source.
- **Tests:** a clean-clone build in CI.
- **Effort:** S · **Depends on:** P0-01 · **Risk:** a local workflow may rely on committed dist; fix the scripts. · **Rollback:** not needed (git history keeps them).

### P2-22 · Tracking terminal states and the rider card
- **Apps:** customer, API.
- **Files/modules:** `apps/customer/src/screens/TrackOrderScreen.tsx`, `apps/api/src/modules/users/users.service.ts`.
- **Findings closed:** `CQ-23` (vehicleInfo part, shared with P2-11). **Customer problem:** rest of `CX-11`.
- **Approach:** add REJECTED to terminal states; show a terminal banner with the reason and the right next action; show the restaurant phone after `PLACED`; hide `vehicleInfo` unless the API returns it (or add it to the rider model and projection once); hide the OTP until the server says it is available.
- **Acceptance criteria:** a rejected order shows the terminal banner, not an active step; no undefined rider label; the customer can call the restaurant after acceptance.
- **Tests:** `TrackOrderScreen.spec.tsx`.
- **Effort:** S · **Depends on:** P1-12 · **Risk:** low · **Rollback:** UI-only.

## Phase 3 — Market-leading (weeks 12–14+)

These are not required by any of the 87 findings. They are the review's "later" roadmap and should start only when the go-live checklist is green.

### P3-01 · SLOs, error budgets and the capacity model
- **Apps:** all, operations.
- **Why:** turns the monitoring baseline into a managed service.
- **Approach:** SLOs (API availability 99.9%, order-create success 99.5%, delivery completion 99.9%, p95 budgets), error-budget policy, a dashboard and monthly review; a capacity model with measured round-trip and kitchen prep times and rider shift planning.
- **Acceptance:** a month of SLO data exists; an alert fires when the error budget burns 2× too fast; the rider plan is derived from measured delivery minutes.
- **Effort:** M · **Depends on:** P1-06, P2-08.

### P3-02 · Smart dispatch and fleet operations
- **Approach:** nearest idle rider (distance + rating), per-rider offer queue, shift management, auto-offline (already in P1-09), live fleet ETA, per-rider accept/decline stats. Keep the atomic claim.
- **Acceptance:** dispatch picks the nearest online idle rider in a deterministic test; no order is offered to an offline rider; shift reports exist.
- **Effort:** L · **Depends on:** P1-09, P2-07.

### P3-03 · Payment provider abstraction (no provider yet)
- **Constraint:** COD must keep working unchanged; online payments are a later item behind an abstraction.
- **Approach:** a `PaymentProvider` interface (`createIntent`, `confirm`, `refund`, `webhookVerify`), a `CodProvider` implementation that reproduces today's behaviour, and no UI change until the owner chooses a provider (Easypaisa/JazzCash/card).
- **Acceptance:** all existing COD tests pass with the provider seam in place; no customer-visible change.
- **Effort:** M · **Depends on:** go-live.

### P3-04 · Kitchen printing and offline maps
- **Approach:** a thermal-printer bridge (or a cloud print queue) for KOT/receipts, and offline map tile caching for riders in a bounded area. Keep Leaflet.
- **Acceptance:** a ticket prints from a real 80 mm printer; a rider can view the map with no network for the last 10 km of a delivery.
- **Effort:** M–L · **Depends on:** go-live.
