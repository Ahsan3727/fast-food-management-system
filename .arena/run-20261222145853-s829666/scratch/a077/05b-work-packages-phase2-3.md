---

### Phase 2 — Public launch (weeks 8–12)

#### P2-01 · Generated API contract, shared schemas and one name per concept
- **Apps:** api, customer, admin, rider, shared-types.
- **Files:** `apps/api/src/**/*.dto.ts` and controllers (Swagger decorators), new `packages/api-client/` (generated), `apps/*/src/lib/api.ts`, `packages/shared-types/src/schemas.ts`, `packages/shared-types/src/enums.ts`.
- **Closes:** ST-03, CQ-18, CQ-28.
- **Approach:** add `@nestjs/swagger`, decorate controllers and DTOs, emit `openapi.json` from a script (`pnpm openapi:generate`), generate a typed client with `openapi-typescript` + a thin `openapi-fetch` wrapper in `packages/api-client`, and migrate the **admin app first** (it owns 2 of the 4 contract bugs), then customer, then rider. Adopt the existing shared Zod schemas for frontend form validation at the boundary (do not duplicate OpenAPI). Naming: `usageLimit` everywhere, `RIDER_LOCATION_UPDATE` (single) vs `FLEET_LOCATIONS_UPDATE` (fleet) with a one-release alias, delete the duplicate `POST /menu` route.
- **Acceptance:** `pnpm openapi:check` fails if a DTO changes without regeneration; reverting one of CQ-01/02/03/15 now fails at compile time (demonstrated in the PR); no hand-redeclared response types in the migrated apps; the naming glossary in `docs/naming.md` lists each canonical term.
- **Tests:** the drift check in CI; the existing contract e2e suite keeps passing.
- **Effort:** L (6–8 days) · **Depends on:** P1-05, P1-07 · **Risk:** generated-client churn across three apps; mitigate by migrating one app at a time and keeping the e2e contract suite. · **Rollback:** each app keeps its old hand-written types behind a per-app flag until migrated.

#### P2-02 · Security hardening batch
- **Apps:** api, admin, infrastructure, CI.
- **Files:** `apps/api/src/modules/riders/riders.module.ts` (QR key, jti), `apps/api/src/modules/auth/auth.service.ts` (OTP HMAC, login lockout), new `apps/api/src/modules/audit/audit.module.ts` + `audit-log.schema.ts`, `apps/api/src/modules/uploads/uploads.module.ts` (magic bytes), new `apps/api/src/common/headers.ts`, `apps/admin/src/pages/AuditLogPage.tsx` (new), `Dockerfile`, `.github/workflows/ci.yml`, `render.yaml`, `.nvmrc`, `package.json`.
- **Closes:** SEC-07, SEC-09, SEC-10, SEC-11, SEC-12, SEC-13, SEC-14, SEC-15, SEC-16, SEC-17.
- **Approach:**
  - QR: `SETTLEMENT_QR_SECRET` (+ `_PREVIOUS` for a 30-min overlap), a `jti` nonce stored in Redis for 30 min and single-use, and the token bound to a hash of the outstanding amount.
  - OTP at rest: `HMAC-SHA256(code, OTP_PEPPER)` instead of plain SHA-256.
  - Login lockout per identifier: 5 failures → 1 min, 10 → 15 min (Redis), on top of IP limits.
  - Uploads: `file-type` magic-byte check (jpeg/png/webp only, ≤ 5 MB).
  - Node 24 LTS in `Dockerfile`, CI, `engines`, `.nvmrc`; rebuild `argon2`.
  - Static headers: CSP (`default-src 'self'; connect-src 'self' https://<api> wss://<api>; img-src 'self' data: https://res.cloudinary.com https://*.tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; font-src 'self'`), HSTS, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy: geolocation=(self)`.
  - Docker runtime: `pnpm deploy --prod` or a pruned production install; copy only runtime artefacts.
  - Audit log: append-only `AuditLog {actorId, action, targetId, before, after, at, ip, userAgent}` written by salary, staff create/suspend, settlement, settings, override, promo and auth-security actions; admin page with filters; 1-year retention.
  - CI: `pnpm audit --prod` (fail on High), Dependabot, CodeQL, gitleaks, Docker build.
- **Acceptance:** each item has a test; a replayed QR fails; the 6th wrong login on one identifier is locked even from a new IP; a `.txt` renamed `.jpg` is rejected; `securityheaders.com` grade A on the static apps; the Docker image no longer contains source or dev dependencies (size recorded before/after); `docker run node -v` shows 24; audit entries exist for every listed action.
- **Tests:** riders spec (QR replay), auth spec (lockout, OTP HMAC), uploads spec, a header test with supertest, an audit spec.
- **Effort:** L (6 days) · **Depends on:** P0-01 (secret), P1-13 (auth) · **Risk:** Node 24 upgrade and CSP can break the apps (inline styles are common); stage the CSP report-only first. · **Rollback:** per item; CSP in report-only mode for one release; the QR key supports the previous secret for 30 min.

#### P2-03 · Performance batch: cache, projections, bulk stock, shared state, socket fan-out
- **Apps:** api.
- **Files:** `apps/api/src/modules/menu/menu.service.ts`, `menu.schema.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/app.module.ts`, `apps/api/src/redis/redis.service.ts`, `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/atlas/*.json` (new search index definitions).
- **Closes:** PF-04, PF-05, PF-06, PF-07, PF-08, PF-09, PF-10, PF-16.
- **Approach:**
  - Menu cache in Redis (`menu:v1:*`, TTL 60 s, busted on every admin write) + `ETag`/`Cache-Control`.
  - Per-endpoint `.select()` projections and a board DTO; no full order documents in lists.
  - Stock: one `bulkWrite` with conditional `stockCount >= qty` filters and a compensating release on failure.
  - App-config cache invalidated over a Redis pub/sub channel.
  - Throttler Redis storage when Redis is present.
  - Prune `memoryLocations` on write (TTL + max size).
  - Search: Atlas Search indexes (autocomplete on menu name, text on description, autocomplete on order number and denormalised customer phone/name) with a regex fallback when `ATLAS_SEARCH=off`; drop the unused text index if regex stays.
  - Socket: batch admin fleet updates into one snapshot per 1–2 s, add `leave:order`, throttle `join:order`, and a socket load test with N riders × M staff tabs.
- **Acceptance:** menu p95 ≤ 80 ms with a ≥ 90% cache hit ratio; board payload ≤ 50 KB; order-create round trips ≤ 12; no unbounded map growth after a 24 h simulation; room membership returns to baseline after mount/unmount cycles; the socket load test report is committed.
- **Tests:** unit tests per service, a profiler count assertion, the socket load script.
- **Effort:** L (5 days) · **Depends on:** P1-08 (latency instrumentation) · **Risk:** cache invalidation bugs (stale menu). · **Rollback:** `MENU_CACHE_TTL=0` disables caching; each change is a separate PR.

#### P2-04 · Load tests and enforced performance budgets
- **Apps:** api, customer, rider, admin, CI.
- **Files:** new `tests/load/k6/browse.js`, `checkout.js`, `delivery.js`, `tests/load/README.md`, `lighthouserc.json`, `.github/workflows/performance.yml`, `docs/performance-budgets.md`.
- **Closes:** PF-13.
- **Approach:** a staging dataset of 50,000 orders and 500 menu items; k6 scenarios at 500 orders/hour (~8.3/min) with 200 VUs and a 30-min soak; thresholds from §2.3; Lighthouse CI bundle budgets for the three frontends; a nightly run that publishes the report as an artifact and fails on budget breach.
- **Acceptance:** a nightly green run report is committed; a deliberately slow query fails the budget; the README explains how to reproduce locally.
- **Tests:** the load scripts themselves.
- **Effort:** M (2 days) · **Depends on:** P1-11 (staging), P1-22, P2-03 · **Risk:** load tests cost staging time; run nightly, not per PR. · **Rollback:** scripts only.

#### P2-05 · Code quality batch A: module split, counter, search, phantom fields, analytics attribution
- **Apps:** api, admin, rider.
- **Files:** `apps/api/src/modules/riders/riders.module.ts` → `riders.schema.ts` + `riders.service.ts` + `riders.controller.ts` + `riders.dto.ts`; same for `app-config/` and `promos/`; `apps/api/src/modules/orders/orders.controller.ts` DTOs → `orders.dto.ts`; `orders.service.ts` → `order-pricing.service.ts`, `order-lifecycle.service.ts`, `order-query.service.ts`, `order-dispatch.service.ts` (the original becomes a thin facade); `apps/api/src/modules/menu/menu.controller.ts`; `apps/admin/src/pages/AnalyticsPage.tsx`, `apps/rider/src/screens/EarningsScreen.tsx`.
- **Closes:** CQ-14, CQ-16, CQ-17, CQ-23, CQ-24.
- **Approach:** mechanical file splits with no behaviour change (including the ~1,300-line `orders.service.ts`), plus: fix order search (remove the dead branch; denormalise `customerPhone`/`customerName` onto the order at creation and index them, or paginate the customer match), simplify the order-number recovery into one idempotent `ensureCounter()`, remove the duplicate `POST /menu` handler, remove the `vehicleInfo` line, add `deliveredAt` on delivery and use it for revenue grouping, fix the "Week: Mon–Sun" label.
- **Acceptance:** all existing tests stay green; the diff has no behaviour change except these five fixes; an order placed at 23:50 and delivered at 00:10 counts on the delivery day; searching a phone finds orders beyond the first 50 customers.
- **Tests:** analytics unit test with a fixed clock, search test with > 50 matching customers.
- **Effort:** L (4 days) · **Depends on:** P2-01 (to avoid rewriting DTOs twice; can be done before with care) · **Risk:** mechanical splits can hide mistakes; rely on tests and review each file. · **Rollback:** per-domain splits are independent PRs.

#### P2-06 · Code quality batch B: any budget, shared frontend client, dead deps, multi-tab refresh
- **Apps:** customer, rider, admin, packages.
- **Files:** new `packages/api-client/src/http.ts` and `socket.ts` (if P2-01 has not already created the package, extend it), `apps/*/src/lib/api.ts`, `apps/*/src/store/auth.store.ts`, remove `@hookform/resolvers` from customer, gate customer screens on `bootStatus`, `.eslintrc` (`no-explicit-any` warn + budget), `scripts/any-budget.mjs`.
- **Closes:** CQ-13, CQ-19, CQ-20, CQ-21.
- **Approach:** extract the axios factory, refresh single-flight and socket factory into the shared package; each app's `api.ts` becomes a thin configuration (< 80 lines); add a cross-tab refresh lock using `BroadcastChannel`/`navigator.locks` so only one tab refreshes and the others wait and read the new token from localStorage; remove dead deps/state; set the `any` budget to 180 and ratchet down 20 per release with a CI check.
- **Acceptance:** two tabs stay logged in after the token expires; the three `api.ts` files are < 80 lines with no duplicated refresh code; the `any` count is ≤ the budget and the check fails above it; no unused dependency (`depcheck` in CI).
- **Tests:** a two-tab integration test with Playwright (or a unit test of the lock), `depcheck`.
- **Effort:** M (3 days) · **Depends on:** P2-01 (client package) · **Risk:** the shared client must preserve each app's subtle differences (customer vs rider boot); cover with existing store tests. · **Rollback:** per app, keep the local client until the shared one is proven.

#### P2-07 · Frontend tests and a coverage gate
- **Apps:** customer, admin, rider, CI.
- **Files:** `apps/customer/src/screens/CheckoutScreen.spec.tsx`, `TrackOrderScreen.spec.tsx`, `apps/customer/src/components/CartPanel.spec.tsx`, `apps/admin/src/pages/DashboardPage.spec.tsx`, `StoreAndPromosPage.spec.tsx`, `apps/rider/src/components/DeliveryRequestSheet.spec.tsx`, `apps/*/vite.config.ts` (coverage), `ci.yml`.
- **Closes:** CQ-27.
- **Approach:** Testing Library + MSW for API mocks; cover checkout total/phone/pin states, tracking OTP/terminal states, the admin board exceptions, settings/promo forms, the rider sheet countdown. Thresholds: customer lines ≥ 50% with checkout/tracking ≥ 80%, admin ≥ 40%, rider ≥ 40%; CI runs with `--coverage` and uploads the report.
- **Acceptance:** CI fails under the thresholds; deleting a critical test drops coverage below the gate; the report is an artifact.
- **Tests:** these are the tests.
- **Effort:** M (3 days) · **Depends on:** P1-20, P1-15, P1-04, P1-05 · **Risk:** brittle tests; prefer roles/text over implementation details. · **Rollback:** tests only.

#### P2-08 · Documentation, tooling, static assets and migrations
- **Apps:** repo, all web apps.
- **Files:** `PROJECT.md`, `AUDIT_AND_ROADMAP.md`, new `README.md`, `LICENSE` (owner decision), `.prettierrc`, `.nvmrc`, `packages/ui/src/index.ts`, `apps/*/public/{favicon.svg,manifest.webmanifest,robots.txt}`, new `migrations/` + `migrate-mongo-config.js`, `package.json` scripts, `scripts/check-docs.mjs`.
- **Closes:** ST-01, ST-06, ST-07, ST-09, ST-10.
- **Approach:** regenerate the handbook and audit from HEAD (and delete the stale claims), add a one-page README, add the tooling files, format the UI barrel, add static assets and a web manifest, adopt `migrate-mongo` with a `migrations` ledger, port `migrate-idempotency-index` and `migrate-rider-fixed-salary` into it, and run migrations in the deploy pipeline (staging first).
- **Acceptance:** a link/doc check passes in CI; a fresh clone can start dev in < 10 minutes following the README; migrations are idempotent on staging; no stale "OTP removed" claim remains.
- **Tests:** `pnpm doc:check`, a migration run on staging twice (idempotent).
- **Effort:** M (3 days) · **Depends on:** P2-01 (contract docs) · **Risk:** low · **Rollback:** migrations are versioned; a down script per migration.

#### P2-09 · Customer web push and service worker
- **Apps:** customer, api.
- **Files:** new `apps/customer/public/sw.js`, `apps/customer/src/lib/push.ts`, `apps/customer/vite.config.ts`, `apps/api/src/modules/notifications/notifications.service.ts`, `apps/api/src/modules/users/users.controller.ts`.
- **Closes:** IN-12.
- **Approach:** Workbox service worker with an offline app shell (network-first for API, cache-first for static assets), web push with VAPID keys, a `web-push` subscription stored per device, and a subscribe prompt after the first delivered order. FCM stays for native.
- **Acceptance:** with the tab closed, a status change delivers a web push in Chrome and Firefox; the app shell loads offline; API responses are never served stale from the cache.
- **Tests:** a push subscription unit test, a manual browser matrix.
- **Effort:** M (2 days) · **Depends on:** P1-12 (push plumbing) · **Risk:** VAPID key management and browser permission UX. · **Rollback:** feature flag; the service worker can be unregistered by a kill-switch version.

---

### Phase 3 — Market-leading (weeks 13–16+, after launch)

#### P3-01 · Online payments behind a provider abstraction
- **Apps:** api, customer, admin.
- **Files:** new `apps/api/src/modules/payments/` (`payment-provider.interface.ts`, `cod.provider.ts`, `easypaisa.provider.ts`, `jazzcash.provider.ts`, `payments.controller.ts`, `payment-intent.schema.ts`), `orders.service.ts`, checkout UI.
- **Closes:** nothing in the review; this is the business "later" item and must not break COD.
- **Approach:** a `PaymentProvider` interface (`createIntent`, `confirm`, `refund`, `verifyWebhook`); COD is one implementation and the default; add a sandbox provider first, then a live one with signed webhooks, idempotent intents (`intentId` + order), reconciliation, and a refund path. The order state machine gains a `paymentStatus` dimension, not new order states.
- **Acceptance:** with the provider disabled, the COD flow is byte-for-byte unchanged (regression suite); a sandbox payment marks the order paid exactly once; a replayed webhook is idempotent; a failed payment leaves the order unpaid and retryable.
- **Tests:** provider contract test suite run against every implementation; webhook replay; refund.
- **Effort:** L (8–10 days) · **Depends on:** P1-03, P2-01 · **Risk:** money integration; sandbox first, reconcile before enabling. · **Rollback:** `PAYMENTS_ENABLED=false` keeps COD untouched; provider intents are additive documents.

#### P3-02 · Smarter dispatch, shifts and live fleet ETA
- **Apps:** api, admin, rider.
- **Files:** `apps/api/src/modules/riders/dispatch.service.ts` (new), `apps/admin/src/pages/DashboardPage.tsx`, `apps/rider/src/screens/DashboardScreen.tsx`.
- **Closes:** none; market-leading improvement on top of P1-14.
- **Approach:** nearest idle rider by Redis location and active-order count; per-rider offer queue; shift start/end and attendance; auto-offline (already), late-order ETA recalculation; admin fleet map with last seen.
- **Acceptance:** dispatch chooses the nearest eligible rider in a seeded scenario; a rider on shift gets at most one offer at a time; the ETA updates when a rider is assigned.
- **Tests:** deterministic dispatch unit tests with a fake clock and fixed coordinates.
- **Effort:** L (5 days) · **Depends on:** P1-14, P2-03 · **Risk:** algorithm changes are hard to observe; keep the manual assign as an override. · **Rollback:** `SMART_DISPATCH=false` restores the broadcast offer.

#### P3-03 · Kitchen printing bridge and KOT pipeline
- **Apps:** admin.
- **Files:** new `apps/admin/src/lib/printBridge.ts`, `apps/admin/src/components/OrderTicket.tsx`, `docs/ops/printer.md`.
- **Closes:** none; the review says "evaluate a thermal-printer bridge later".
- **Approach:** keep the browser 80 mm KOT print as the fallback; add a small local print agent (QZ Tray or a Node ESC/POS service) over WebSocket with a retry queue and a test print; one ticket per order, a reprint button, and a kitchen display duplicate.
- **Acceptance:** an order prints automatically within 2 s of ACCEPTED on the test printer; a printer offline queues and retries; reprint works; the browser fallback still works.
- **Tests:** a fake printer server in the test suite.
- **Effort:** M (3 days) · **Depends on:** hardware purchase · **Risk:** printer model differences; buy one supported model first. · **Rollback:** disable the bridge; the browser print fallback remains.

#### P3-04 · Map tile hardening and offline maps
- **Apps:** customer, rider.
- **Files:** `apps/customer/src/screens/CheckoutScreen.tsx`, `TrackOrderScreen.tsx`, `apps/rider/src/screens/OrderAssignedScreen.tsx`, env files, `apps/*/public/` attribution.
- **Closes:** none; the review's technology table recommends replacing the public tile source.
- **Approach:** switch from OSM's public tiles to a commercial or self-hosted OSM-compatible provider (MapTiler/Stadia/Thunderforest) with a key in env, correct attribution, and a cache policy that respects the provider's terms; cache the rider's last route tiles for offline use.
- **Acceptance:** no requests to `tile.openstreetmap.org` in production; the map renders in the offline rider test; the attribution is visible; monthly tile cost is documented.
- **Tests:** a network assertion in a Playwright run.
- **Effort:** S–M (1–2 days) · **Depends on:** provider account · **Risk:** provider terms for offline caching; read them first. · **Rollback:** the tile URL is one env value; revert to the previous provider.

#### P3-05 · SLOs, error budgets and multi-instance readiness
- **Apps:** infrastructure, api.
- **Files:** `docs/ops/slos.md` (new), alert rules, `render.yaml`, `apps/api/src/app.module.ts` (throttler/cache), `realtime.gateway.ts` (adapter).
- **Closes:** none; the final operational step.
- **Approach:** define SLOs (availability 99.9%/month, order-create success ≥ 99.5%, delivery completion ≥ 99%, p95 budgets, crash-free sessions ≥ 99.5%), an error budget policy (freeze features at 50% burn), and a chaos exercise: kill one of two API instances, verify sockets and requests recover through the Redis adapter and shared rate-limit/cache state.
- **Acceptance:** a two-instance staging run with one instance killed shows no lost orders and < 30 s reconnection; the SLO dashboard is live; the error-budget policy is signed by the owner.
- **Tests:** the chaos exercise recorded.
- **Effort:** M (3 days) · **Depends on:** P1-08, P1-10, P2-03 · **Risk:** cost of a second instance; only enable when traffic needs it. · **Rollback:** scale back to one instance; the Redis adapter and shared state are harmless with one.
