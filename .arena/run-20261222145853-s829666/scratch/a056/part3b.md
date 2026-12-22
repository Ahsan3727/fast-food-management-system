#### WP-1.10 Socket resilience and fan-out
- **Apps:** API, customer, rider, admin.
- **Files/modules:** `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/redis/redis.service.ts`, `packages/shared-types/src/enums.ts`, `apps/customer/src/screens/TrackOrderScreen.tsx`, `apps/admin/src/layouts/AdminLayout.tsx`.
- **Closes:** IN-11, PF-16, PF-10.
- **Approach:** Remove `transports: ['websocket']` from the server gateway (keep WebSocket preferred on the client). Add a `leave:order` handler and emit it on tracking unmount. Throttle `join:order` per socket (10/min) and cache the ownership lookup for 5 s. Batch admin fleet locations into one `fleet:locations` snapshot per second instead of one emit per rider update. Prune `RedisService.memoryLocations` on write as well as read.
- **Acceptance:** A client on a WebSocket-blocking network connects with polling; leaving tracking removes the room membership; a flood of `join:order` is throttled; 100 riders produce ≤ 1 fleet emit/s; the memory map stays bounded after churn.
- **Tests:** Gateway unit tests for transport config, leave, throttle and batching; a socket load script with N riders × M staff tabs.
- **Effort:** M.
- **Depends on:** none.
- **Risk:** Polling increases server connections; monitor connection count and keep the Redis adapter.
- **Rollback:** Restore the transport restriction (not recommended) or disable batching with a flag.

#### WP-1.11 Push, background GPS and Android build
- **Apps:** customer (Android), rider (Android), API.
- **Files/modules:** `apps/customer/android/app/build.gradle`, `apps/rider/android/app/build.gradle`, `AndroidManifest.xml` (both), `apps/rider/src/lib/push.ts`, `apps/rider/src/lib/location.ts`, `apps/customer/src/lib/push.ts`, `apps/*/capacitor.config.ts`, `.github/workflows/ci.yml`, `apps/api/src/modules/users/users.service.ts` (FCM tokens).
- **Closes:** ST-04, IN-02.
- **Approach:** Supply `google-services.json` from a CI secret (or a local ignored file for development) and fail a release build when the plugin is skipped. Register the rider FCM token on login and delete it on logout; create the `fastfood_orders` notification channel; handle tap deep links. Rewrite background GPS with `registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation')` + `addWatcher`, a foreground-service notification, Android 14 `FOREGROUND_SERVICE_LOCATION`, and a battery-optimisation prompt. Keep location streaming only for RIDER_ASSIGNED/PICKED_UP orders. Hide the splash when the app is ready instead of a fixed 2 s.
- **Acceptance:** A rider with the app killed receives an offer notification and tapping it opens the order; with the screen off, location updates continue for a 10-minute test; the customer receives a status push; the build fails if `google-services.json` is missing in a release build.
- **Tests:** Real-device checklist on two Android versions; a CI build check; an FCM token registration unit test.
- **Effort:** M.
- **Depends on:** WP-1.9 (presence), WP-1.12 (FCM enabled in production).
- **Risk:** Android battery restrictions vary by vendor; document the exemption steps and test on at least one Xiaomi/Infinix-class device common in Pakistan.
- **Rollback:** Ship a new APK without background GPS; push and foreground tracking still work.

#### WP-1.12 Hosting, region, Redis, backups and monitoring
- **Apps:** API, all frontends, operations.
- **Files/modules:** `render.yaml`, `docs/operations/regions.md` (new), `docs/operations/backups.md` (new), `apps/api/src/app.module.ts` (throttler storage), `apps/api/src/modules/app-config/app-config.module.ts` (Redis invalidation), `apps/api/src/modules/health/health.module.ts` (metrics), all frontends for Sentry, `.github/workflows/ci.yml`.
- **Closes:** PF-01, PF-11, SEC-03, SEC-04, PF-08, PF-09, IN-01.
- **Approach:** Set the API to Render Starter (always-on, no sleep, WebSockets survive) and move Redis to a paid tier. Confirm and document the Atlas, Redis and API regions; keep them identical (see decision D2). Add Sentry to the API and the three frontends with source maps, pino request ids with redaction, an uptime check on `/v1/health` every minute with an alert, and p50/p95 metrics per endpoint. Put MongoDB on Atlas M10+ with continuous backups **plus** a nightly `mongodump` to object storage (30-day retention). Use Redis storage for throttling. Broadcast `store:config:updated` to a `customers` room (or all sockets) and publish a Redis `config:invalidate` message so every instance busts its 15 s cache. Record a restore drill.
- **Acceptance:** The API is still up after 30 idle minutes; a socket survives an idle period; Redis down does not 500 the READY transition; an intentional outage alerts within 5 minutes; a restore from the nightly dump into a scratch database reproduces order/user counts; a settings change reaches an open customer screen in under 2 s across two API instances; rate limits are shared.
- **Tests:** Restore drill script (`scripts/restore-drill.ps1`), alert drill note, a multi-instance config-push manual test, a health check test.
- **Effort:** L.
- **Depends on:** WP-0.1 (new credentials).
- **Risk:** Monthly cost rises (decision D3) and a database region move needs a maintenance window. The restore drill is non-destructive in a scratch cluster.
- **Rollback:** Hosting plan changes are reversible in the dashboard; the Redis cache can be bypassed with `CACHE_DISABLED=true`; keep the old single-instance config path.

#### WP-1.13 Live board and reporting
- **Apps:** admin, API.
- **Files/modules:** `apps/admin/src/pages/DashboardPage.tsx`, `OrdersPage.tsx`, `AnalyticsPage.tsx`, `apps/admin/src/components/OrderDrawer.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`.
- **Closes:** IN-07, IN-08, PF-06, CQ-24.
- **Approach:** Add `GET /v1/orders/active` returning per-status groups with a light projection (no items, addresses or status history) and per-group limits. Add an Exceptions column for DELIVERY_FAILED, REJECTED and stale unassigned READY (>10 min). Use 15 s `refetchInterval` plus socket invalidation. Write `deliveredAt` on delivery and group revenue/analytics by it. Fix or remove the rider "Week: Mon–Sun" label.
- **Acceptance:** An active order older than the newest 100 is still on the board; an exception is visible and actionable; the board payload is < 10% of the full order size (measure); an order placed before midnight and delivered after is counted on the delivery day; no client-side PKT math for revenue.
- **Tests:** Service tests for the grouped query and deliveredAt aggregation; a board component test with 150 orders.
- **Effort:** M.
- **Depends on:** WP-1.1 (`deliveredAt`).
- **Risk:** Changing the board query may hide an order if a status is missed; add a test that every active status appears in exactly one group.
- **Rollback:** Keep the old `GET /v1/orders` call behind a query flag.

#### WP-1.14 Latency and database efficiency
- **Apps:** API.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (create, listAll), `apps/api/src/modules/menu/menu.service.ts` (getMenu, searchMenu, reserveStock), `apps/api/src/modules/menu/menu.schema.ts`, `apps/api/src/modules/orders/order.schema.ts`, `apps/api/src/redis/redis.service.ts`.
- **Closes:** PF-04, PF-05, PF-07, PF-15, CQ-14.
- **Approach:** Replace the 2–3 round trips per item in `reserveStock` with one `bulkWrite` of conditional updates (including the availability clear) and one compensating release. Cache the menu in Redis for 60 s with an ETag and invalidate on writes. Run independent pre-checks in `Promise.all` (customer, blocklist, COD count, kitchen count) and cache the store config per request. Add the missing compound indexes (`{ customerId: 1, createdAt: -1 }`, the admin active-status index) after `explain()` proof. Replace unanchored regex search with Atlas Search autocomplete on menu name/description/category and on order number plus denormalised customer name/phone; remove the dead `phoneCandidates` branch. Add per-endpoint p50/p95 histograms.
- **Acceptance:** Order create server p95 ≤ 250 ms with the DB in-region under the k6 profile; menu list p95 ≤ 80 ms cached; every hot query's `explain` shows IXSCAN; "chick" matches Chicken Burger; "1042" matches FD-1042; a 3-item order does one stock bulkWrite instead of 6–9 writes.
- **Tests:** `perf:explain` script committed with output, menu cache unit tests, stock bulkWrite integration tests, search tests for partial words, k6 threshold.
- **Effort:** L.
- **Depends on:** WP-1.12 (region), WP-1.17 (integration harness), WP-2.4 (load test).
- **Risk:** Atlas Search requires M10+ and index definitions; cache invalidation bugs can serve stale prices. Keep the DB as the source of truth for order pricing (the cache is read-only for browsing) and always re-price at checkout.
- **Rollback:** Disable the menu cache and Atlas Search with flags; the bulkWrite path keeps a `BULK_STOCK=false` fallback.

#### WP-1.15 Frontend performance
- **Apps:** customer, rider, admin.
- **Files/modules:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, `apps/customer/vite.config.ts`, `apps/rider/vite.config.ts`, `apps/*/index.html`, `apps/*/capacitor.config.ts`, `apps/*/package.json`.
- **Closes:** PF-02, PF-12.
- **Approach:** `React.lazy` every map-heavy or secondary screen with a Suspense skeleton; keep home/menu eager. Bundle Inter locally with `@fontsource/inter` and remove Google Fonts. Hide the splash when the app is ready. Add a size budget script (`size-limit` or a 20-line Node check) that fails CI: customer initial ≤ 160 KB gzip, rider ≤ 180 KB, admin initial route ≤ 130 KB, any lazy map chunk ≤ 50 KB.
- **Acceptance:** The customer `index.html` no longer module-preloads the maps chunk; the budgets pass; the first screen renders offline with the local font; Lighthouse mobile performance ≥ 90 on Home and Menu (throttled).
- **Tests:** CI size check; a Lighthouse CI run (optional manual); an offline reload check.
- **Effort:** M.
- **Depends on:** none.
- **Risk:** Lazy loading adds a brief fallback; keep route-level skeletons and prefetch the likely next screen on idle.
- **Rollback:** Remove the lazy wrappers per route; budgets stay as warnings for one week.

#### WP-1.16 API contract, module split and type safety
- **Apps:** API, customer, admin, rider, shared packages.
- **Files/modules:** `apps/api/src/main.ts`, all controllers/DTOs (42 classes, 10 in `orders.controller.ts`), `apps/api/src/modules/riders/riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `packages/shared-types/src/schemas.ts`, `packages/shared-types/src/enums.ts`, new `packages/api-client/`, `apps/*/src/lib/api.ts`.
- **Closes:** ST-03, CQ-17, CQ-18, CQ-21, CQ-28, CQ-23 (duplicate menu route).
- **Approach:** Add `@nestjs/swagger`, decorate the DTOs and controllers, publish `/v1/docs` (admin-only or basic-auth in production), and generate `packages/api-client` with `openapi-typescript` + `openapi-fetch`. Migrate admin first, then customer and rider. Split the three mixed modules into `*.schema.ts`, `*.service.ts`, `*.controller.ts`, `*.dto.ts`. Use the shared Zod schemas for **socket payloads** (where OpenAPI does not help) and delete unused REST schemas. Turn `no-explicit-any` into an error with per-directory overrides; drive the count from ~180 to ≤ 50. Delete the duplicate `POST /menu/items` route and canonicalise `usageLimit` and the two rider-location event names.
- **Acceptance:** `pnpm openapi:check` fails when a DTO changes without regenerating the client; all three apps import the generated types; the three module files are under 250 lines; lint reports zero explicit `any` in the migrated directories; only one menu-create route exists.
- **Tests:** Contract e2e still green; an OpenAPI snapshot test; a type-level test in the generated client.
- **Effort:** L.
- **Depends on:** WP-1.2, WP-1.4 (contracts stabilised first).
- **Risk:** Generated-client churn across three apps; migrate one app per PR and keep the old hand-written types until the app is migrated.
- **Rollback:** Per-app migration revert; the Swagger document can stay without enforcing the check.

#### WP-1.17 Test harness and coverage gates
- **Apps:** API, frontends, CI.
- **Files/modules:** new `apps/api/test/integration/`, `apps/api/test/lifecycle.e2e-spec.ts`, `apps/api/package.json` (jest configs), `apps/api/test/jest-integration.json`, `apps/customer/src/screens/*.spec.tsx`, `apps/admin/src/pages/StoreAndPromosPage.spec.tsx`, `apps/rider/src/components/DeliveryOtpInput.spec.tsx`, `.github/workflows/ci.yml`.
- **Closes:** CQ-25, CQ-26, CQ-27.
- **Approach:** Add `mongodb-memory-server` pinned to one Mongo version for integration specs: concurrent rider accept, OTP attempt cap and lockout, settlement over-payment, delivery finalisation with an injected failure. Add one lifecycle e2e against ephemeral Mongo + a Redis service container: create an order, kitchen transitions, rider accept, OTP delivery, and assert the ledger, loyalty and emitted events. Add Testing Library tests for checkout totals/phone, tracking states, rating display, cart sync, the admin settings form and the rider OTP input. Configure coverage thresholds in Jest/Vitest and run them in CI.
- **Acceptance:** The integration suite fails on the current non-atomic finalisation and passes after WP-1.1; the lifecycle e2e is deterministic across 10 runs; coverage thresholds are enforced; no test mocks persistence in the money paths.
- **Tests:** This package is the tests.
- **Effort:** L.
- **Depends on:** WP-1.1 (the money paths it proves) but the harness can be built first.
- **Risk:** `mongodb-memory-server` downloads a binary and can be flaky on Windows; pin the version and cache it in CI. Use a Redis service container rather than a mock.
- **Rollback:** Keep the new tests non-blocking for one week, then enforce; remove a flaky test only with a replacement.

#### WP-1.18 Multi-tab refresh race
- **Apps:** customer, admin, rider, API.
- **Files/modules:** `apps/*/src/lib/api.ts`, `apps/api/src/modules/auth/auth.service.ts`, `refresh-token.schema.ts`.
- **Closes:** CQ-13.
- **Approach:** Use a `BroadcastChannel('auth-refresh')` (or a `localStorage` lock with a short lease) so only one tab refreshes; other tabs wait and read the new token. Add a 10 s server grace window: a refresh token presented within 10 s of rotation returns the same new pair instead of failing (store `replacedByHash` + `replacementTokenCiphertext` or a short-lived rotation record). Clear queued promises on failure.
- **Acceptance:** Two tabs open, both reload or one hits 401: neither is logged out and the stored token is the winner's. Three tabs still work.
- **Tests:** Two-tab Playwright test (or a unit test of the lock); a server test for the grace window.
- **Effort:** S.
- **Depends on:** WP-0.3 (refresh schema).
- **Risk:** The grace window slightly widens the reuse window; keep it short (10 s) and still revoke a family on reuse after it.
- **Rollback:** Disable the grace window with an env flag; the BroadcastChannel lock alone fixes most cases.

### Phase 2 — Public launch, weeks 6–9

#### WP-2.1 Staging, migrations and release pipeline
- **Apps:** all, operations.
- **Files/modules:** `render.yaml` (staging services), new `apps/api/migrations/`, `migrate-mongo-config.js`, `.github/workflows/ci.yml`, `docs/operations/environments.md`, `docs/operations/deploy.md`.
- **Closes:** ST-02, ST-10.
- **Approach:** Create staging API + static sites with separate Atlas and Redis instances and separate secrets. Adopt `migrate-mongo`: a `migrations/` folder, up/down scripts, a `migrations` ledger collection, and a CI step that runs `migrate-mongo up` before the API deploy (with a production approval gate). Document the promotion path: PR → CI → staging auto-deploy → smoke → manual approval → production → smoke → rollback (redeploy the previous release). Add a Play internal-testing build step.
- **Acceptance:** A change is exercised on staging before production; a migration runs once and a second run is a no-op; down scripts restore the previous schema in a staging copy; two promotions and one rollback are rehearsed.
- **Tests:** Migration up/down on a copy of production data (scrubbed), a smoke script (`/v1/health`, `/v1/app-config`, login, place a test order with a test rider), and a rollback drill.
- **Effort:** M.
- **Depends on:** WP-1.12.
- **Risk:** Staging doubles infra cost; use a smaller Atlas tier and a shared free Redis if acceptable. Never point staging at production data.
- **Rollback:** Staging is additive; migrations have down scripts and a pre-migration backup.

#### WP-2.2 Documentation and repository hygiene
- **Apps:** repository-wide.
- **Files/modules:** `PROJECT.md`, `AUDIT_AND_ROADMAP.md` (mark historical), new `README.md`, `.nvmrc`, `.prettierrc`, `apps/*/package.json`, `packages/ui/src/index.ts`, `apps/*/public/`, `render.yaml`.
- **Closes:** ST-01, ST-05, ST-06, ST-07, ST-09.
- **Approach:** Regenerate PROJECT.md from the current commit (remove the stale OTP/removed-endpoints/packages-ui claims), add a one-page README, pin Node in `.nvmrc`, add Prettier config, declare `vitest` in admin/rider, format the UI barrel, add favicon/manifest/robots to the web apps, and remove legacy Lahore coordinates and SMS/Twilio prompts from `setup-env.mjs` (or delete the script if it is superseded). Add `LICENSE` only if the owner wants one (default: private, no license).
- **Acceptance:** No stale claim from ST-01 remains; `pnpm lint` passes with the new config; the web apps serve a favicon and manifest; setup-env writes Chiniot coordinates.
- **Tests:** A doc-link check script (optional) and a manual read.
- **Effort:** S.
- **Depends on:** WP-2.1.
- **Risk:** Low; docs only.
- **Rollback:** Revert the docs commit.

#### WP-2.3 Runtime and deployment hardening
- **Apps:** API, frontends, Docker.
- **Files/modules:** `Dockerfile`, `apps/api/src/main.ts`, `.github/workflows/ci.yml`, `package.json` engines, `apps/api/src/modules/uploads/uploads.module.ts`, `apps/api/.env.example`, `render.yaml`.
- **Closes:** SEC-11, SEC-12, SEC-16, SEC-17, SEC-18, PF-14.
- **Approach:** Move to Node 24 LTS in Docker, CI, engines and `.nvmrc`; rebuild `argon2`; keep Node 22 as fallback if a dependency lags. Add CSP, HSTS and X-Frame-Options for the static apps (Render headers file or Cloudflare). Validate uploaded file magic bytes with `file-type`. Use a pruned production install and copy only runtime artefacts in Docker. Default `.env.example` to development. Remove the secondary HTTP port and its listener. Keep `dumb-init` and the non-root user.
- **Acceptance:** `node -v` is 24 in the image; the image has no source or dev dependencies (size drops measurably); `curl -I` shows the headers on all three static sites; an uploaded exe disguised as an image is rejected; only one port is open.
- **Tests:** Docker build + `docker run` health check, upload magic-byte unit tests, header check script.
- **Effort:** M.
- **Depends on:** WP-2.1.
- **Risk:** The native `argon2` build and any Node-24 incompatibility; keep the Node 22 fallback branch.
- **Rollback:** Pin back to Node 22 in the Dockerfile and CI; headers can be removed at the host.

#### WP-2.4 Load tests, capacity and performance budgets
- **Apps:** API, operations.
- **Files/modules:** new `tests/load/` (browse, order, kitchen, rider, tracking), `docs/operations/capacity.md`, `.github/workflows/ci.yml` (nightly).
- **Closes:** PF-13.
- **Approach:** Write k6 scripts for the business peak (500 orders/hour = 8.3 orders/min) plus a 60-order burst, with thresholds from section 2.3. Run nightly against staging on the same hosting tier as production. Build a capacity model with measured round-trip and prep times: riders needed = orders/hour ÷ (60 ÷ round-trip minutes); kitchen slots = orders/hour × prep minutes ÷ 60. Record the real business peak with the owner.
- **Acceptance:** The load test passes the thresholds on staging; the report is committed; the capacity model states riders and kitchen slots for the real peak; the CI job alerts on a regression.
- **Tests:** k6 thresholds themselves; a smoke load of 10 virtual users in PR CI.
- **Effort:** M.
- **Depends on:** WP-1.14, WP-2.1.
- **Risk:** Load tests cost staging resources and can pollute staging data; use a dedicated test customer and clean up.
- **Rollback:** The nightly job can be disabled; the capacity doc stays.

#### WP-2.5 Customer web push and PWA
- **Apps:** customer web.
- **Files/modules:** `apps/customer/public/sw.js` (new), `manifest.webmanifest`, `apps/customer/src/lib/push.ts`, `apps/customer/vite.config.ts`, `apps/api/src/modules/notifications/notifications.service.ts`.
- **Closes:** IN-12.
- **Approach:** Register a service worker with an offline app shell and cache-first static assets; subscribe to web push (VAPID or FCM web) on user gesture; store the subscription alongside the FCM token; send status and offer pushes to both; keep the payload data-only and deep-link to tracking.
- **Acceptance:** The customer web app installs to the home screen, opens offline with the last shell, and receives a push with the app in the background; tapping it opens the order.
- **Tests:** Chromium push test with a fake endpoint; an offline reload check; a Lighthouse PWA check.
- **Effort:** M.
- **Depends on:** WP-1.11.
- **Risk:** iOS web push has extra constraints; scope to Android/desktop and document iOS as best effort.
- **Rollback:** Remove the service worker registration; the native app is unaffected.

#### WP-2.6 Audit log
- **Apps:** API, admin.
- **Files/modules:** new `apps/api/src/modules/audit/audit-log.schema.ts`, `audit.service.ts`, `audit.controller.ts`; hooks in `users.service.ts`, `riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `orders.service.ts`; new `apps/admin/src/pages/AuditPage.tsx`.
- **Closes:** SEC-09.
- **Approach:** Append-only collection with actor, action, target, before/after (redacted), timestamp and IP. Write from every privileged service, including the admin delivery override. Expose a paginated read-only admin endpoint with a date/actor filter. Never expose passwords, tokens or OTPs in `before/after`.
- **Acceptance:** Salary change, staff creation, suspension, settlement, settings update and override each produce exactly one audit row; the admin page filters them; no secret appears in the collection.
- **Tests:** Integration tests per action; a redaction test.
- **Effort:** M.
- **Depends on:** WP-1.1 (override path).
- **Risk:** Audit writes must not block the main action; use the same session for critical money actions and best-effort for the rest.
- **Rollback:** Keep the collection; disable the admin page.

#### WP-2.7 Codebase consolidation
- **Apps:** API, customer, admin, rider.
- **Files/modules:** new `packages/api-client/`, `apps/*/src/lib/api.ts`, `apps/*/src/lib/socket.ts`, `apps/api/src/modules/orders/orders.service.ts` (order number), `apps/api/package.json`, `apps/customer/package.json`, `apps/customer/src/store/auth.store.ts`.
- **Closes:** CQ-16, CQ-19, CQ-20.
- **Approach:** Extract a `packages/api-client` with an axios factory, the single-flight refresh, the 401 retry and a socket factory; each app keeps a thin auth store. Simplify the order-number generator to one `ensureCounter()` invariant with a documented retry. Remove `pino-pretty` or wire pino, remove `@hookform/resolvers` if unused, and either gate customer screens on `bootStatus` or remove the field.
- **Acceptance:** The three apps share one refresh implementation; no dead dependency remains; the order-number tests (cold start, collision) still pass; customer boot is gated like rider.
- **Tests:** Existing store tests plus a new shared-client test; order-number concurrency test.
- **Effort:** M.
- **Depends on:** WP-1.16 (the generated client may replace part of this).
- **Risk:** A shared client can break one app in a way the others do not see; migrate one app per PR.
- **Rollback:** Each app reverts to its local copy.

#### WP-2.8 SLOs, on-call and incident drills
- **Apps:** operations.
- **Files/modules:** new `docs/operations/slo.md`, `docs/operations/incident-runbook.md`, Sentry alert rules, uptime monitor.
- **Closes:** no new ID; it completes the SEC-04 evidence to a 10/10 operational standard.
- **Approach:** Define SLOs: availability 99.5% (single always-on instance), order-create p95 ≤ 250 ms, delivery completion success ≥ 99.9%, socket connect success ≥ 99%, payment/ledger reconciliation zero drift. Error budgets and alert thresholds. On-call rotation for the small team, severity levels, and one tabletop drill (API down, database down, leaked token, wrong cash).
- **Acceptance:** A written SLO doc with measurement queries; alerts fire in a drill; the runbook handles four simulated incidents; a postmortem template exists.
- **Tests:** Drill notes with timestamps.
- **Effort:** S.
- **Depends on:** WP-1.12.
- **Risk:** Process overhead for a small team; keep it one page per incident.
- **Rollback:** Not needed; documentation.

#### WP-2.9 Map tile source hardening
- **Apps:** customer, rider, admin.
- **Files/modules:** `apps/*/src/**/map*`, `.env` examples, `render.yaml`.
- **Closes:** no finding ID; it closes a market-readiness risk (public OSM tiles are best-effort and can be blocked).
- **Approach:** Keep Leaflet and switch to a commercial OSM-compatible tile provider (MapTiler or Stadia) with a key in env, proper attribution, and a documented offline-cache policy for the rider. Check the terms for cached tiles.
- **Acceptance:** A load of 100 map opens shows no tile errors; attribution is visible; the key is not committed; the rider caches only what the provider allows.
- **Tests:** Manual tile error check, a Playwright map smoke test.
- **Effort:** S.
- **Depends on:** none.
- **Risk:** Cost per 1,000 tiles and provider lock-in (a URL change reverses it).
- **Rollback:** Point back at the public OSM URL.

### Phase 3 — Market-leading, weeks 10+

#### WP-3.1 Dispatch intelligence
- **Apps:** API, admin, rider.
- **Files/modules:** `apps/api/src/modules/riders/riders.module.ts`, `orders.service.ts`, `apps/api/src/jobs/`, `apps/admin/src/pages/RidersPage.tsx`, rider dashboard.
- **Closes:** no finding; it is the review's "Later" roadmap.
- **Approach:** Offer to the nearest idle rider first (using the Redis location), a per-rider offer queue, shift start/end and auto-offline, live fleet ETA on the admin map. All within the single-restaurant, 15 km rule.
- **Acceptance:** A test order is offered to the nearest qualified rider; a busy rider is skipped; a shift end removes the rider; the admin map shows the fleet with ≤ 1 s staleness.
- **Tests:** Dispatch ordering unit tests with fake locations; a fleet map component test.
- **Effort:** L.
- **Depends on:** WP-1.9, WP-1.10.
- **Risk:** Unfair distribution; keep a round-robin fallback and measure delivery times.
- **Rollback:** Feature flag back to broadcast offers.

#### WP-3.2 Online payments behind a provider abstraction
- **Apps:** API, customer, admin.
- **Files/modules:** new `apps/api/src/modules/payments/` (`payment-provider.interface.ts`, `cod.provider.ts`, future `easypaisa.provider.ts`, `jazzcash.provider.ts`, `card.provider.ts`), order schema payment fields, checkout.
- **Closes:** no finding; it is explicitly a later item and must not break COD.
- **Approach:** Keep COD as the default provider. Define create-intent, confirm-webhook, refund and reconciliation interfaces. Add a provider only after the COD flow is 10/10. Webhooks are idempotent and signed. The server still computes the total.
- **Acceptance:** With no online provider configured the checkout is exactly today's COD; a sandbox provider can authorise, capture and refund; the ledger reconciles; a duplicate webhook does not double-credit.
- **Tests:** Provider contract tests with a fake provider; webhook idempotency; checkout component tests.
- **Effort:** L.
- **Depends on:** WP-1.1, WP-2.6.
- **Risk:** Reconciliation and refunds are the hard part; do not launch until a sandbox end-to-end test and a daily reconciliation report exist.
- **Rollback:** Disable the provider flag; COD is untouched.

#### WP-3.3 Kitchen operations
- **Apps:** admin, API.
- **Files/modules:** `apps/admin/src/lib/printKot.ts`, `apps/admin/src/components/OrderTicket.tsx`, `apps/admin/src/pages/DashboardPage.tsx`, new kitchen endpoints.
- **Closes:** no finding; roadmap.
- **Approach:** A KOT/receipt pipeline with a kitchen display mode, prep timers per station, a thermal-printer bridge if the owner buys one, and an audible escalation for unaccepted orders that survives browser autoplay restrictions (a user gesture unlocks audio, plus a visual alarm).
- **Acceptance:** A new order prints a correct 80 mm ticket; an unaccepted order escalates visually and audibly after a gesture; the kitchen can mark items prepared.
- **Tests:** A print snapshot test; a kitchen board component test.
- **Effort:** L.
- **Depends on:** WP-1.13.
- **Risk:** Printer hardware differences; keep the browser print path as the fallback.
- **Rollback:** Hide the kitchen mode; the board remains.

#### WP-3.4 Retention and customer accounts
- **Apps:** customer, API.
- **Files/modules:** customer Profile, Orders, `apps/api/src/modules/users/`, loyalty.
- **Closes:** no finding; roadmap.
- **Approach:** Address editing, a real account upgrade path (verified phone), loyalty tiers and expiry, reorder improvements, favourite items, and rating rewards. Keep device trust and OTP; never re-open phone-only takeover.
- **Acceptance:** A customer can edit an address, see a loyalty tier, and reorder with live validation; a new device still needs verification.
- **Tests:** Component tests and an auth regression test.
- **Effort:** L.
- **Depends on:** WP-0.4, WP-1.7.
- **Risk:** Scope creep; treat each item as its own small release.
- **Rollback:** Per-feature flags.
