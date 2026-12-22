---

## 5. Work packages

Each package has an ID, the apps it touches, the findings it closes, the files or modules, the approach, testable acceptance criteria, the tests to add, effort (S/M/L), dependencies, risk and rollback. Phases: **0** emergency, **1** launch blockers, **2** public launch, **3** market-leading.

### Phase 0 — Emergency (week 1)

#### P0-1 · Secrets incident response and archive purge

**Apps:** all · **Effort:** M · **Depends on:** none
**Findings closed:** SEC-19, ST-08, CQ-22 (archive part)

- **Files/modules:** git history of `fast-food-management-system.zip`, `.dockerignore`, `Dockerfile`, `.github/workflows/ci.yml`, Render environment groups, Atlas/Cloudinary/Redis consoles.
- **Approach:**
  1. Freeze deploys; announce a maintenance window.
  2. Rotate every value that was in the archive: `MONGO_URI` (Atlas user + password), `JWT_SECRET`, `JWT_REFRESH_SECRET`, Cloudinary key/secret, Redis credentials. Treat them as live until rotated. Expect everyone to be logged out and settlement QRs to be invalidated.
  3. `git rm --cached fast-food-management-system.zip`, delete it, add it to `.dockerignore`, and purge history with `git filter-repo --path fast-food-management-system.zip --invert-paths`; force-push and have every developer re-clone.
  4. Delete old Docker images and CI caches that contain the file.
  5. Add gitleaks/trufflehog to CI and pre-commit, and turn on GitHub push protection.
  6. Update `render.yaml`/dashboard env groups with the new values; deploy and smoke test.
- **Acceptance criteria:** the archive is absent from the working tree, `.dockerignore` and the full git history; all six credential groups are new (verified by connecting with the new values and failing with the old); a gitleaks run over all history is clean; the production Docker image no longer contains the zip.
- **Tests:** CI `gitleaks detect --source . --log-opts="--all"`; a Docker build step that fails if the zip is present in the build context.
- **Risk / rollback:** history rewrite breaks existing clones and open PRs (coordinate: re-clone, re-open). Rotation logs users out (announce). There is no "unrotate" rollback; keep the old image running until the new deploy is verified, and keep the old env values only in an offline sealed record for 7 days.

#### P0-2 · Prove customer identity

**Apps:** API, customer · **Effort:** M · **Depends on:** none
**Findings closed:** SEC-01, SEC-13, SEC-15; customer problem #4 (shared phone normaliser with P1-4)

- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `common/` rate limiting, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/lib/push.ts`, `packages/utils/src/phone.ts`.
- **Approach:** Keep guest checkout frictionless for a first order, but require proof before exposing anything tied to a phone: order history, saved addresses, loyalty balance and redemption. Use the dormant `/v1/auth/otp/*` endpoints for a returning customer on an unrecognised device, and add device trust (a signed device token, 60–90 days) so a returning customer on the same device is not asked again. After one successful verification, offer an optional 4–6 digit PIN for later. The owner chooses the channel in section 11. Store OTPs as HMAC with a server pepper instead of plain SHA-256, and add per-identifier exponential backoff in addition to the per-IP throttle.
- **Acceptance criteria:** a fresh browser that enters someone else's phone sees no history, addresses or points until OTP/PIN succeeds; a verified device does not ask again for 60 days; 5 wrong OTPs lock the code; the 6th request within the backoff window is 429; an OTP hash in the database cannot be brute-forced without the pepper.
- **Tests:** API unit tests for `guestSignIn`/OTP verify/attempt cap; integration test with real Mongo; customer component tests for the modal states; a manual test matrix (new device, trusted device, wrong code, rate limit).
- **Risk / rollback:** extra friction can lower conversion (measure order completion before/after; the owner can keep guest ordering and only gate history). Rollback: a feature flag `REQUIRE_CUSTOMER_VERIFICATION_FOR_HISTORY` turns the gate off without a deploy.
- **Preserves:** no SMS code is required to place a first order; the existing OTP endpoints and `otpVerificationRequired` setting.

#### P0-3 · Make delivery finalisation atomic and the cash discrepancy visible

**Apps:** API, admin · **Effort:** M · **Depends on:** Atlas replica set confirmed
**Findings closed:** CQ-11, CQ-09

- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (`verifyOtpAndDeliver`, `adminDeliverOverride`, `finalizeDeliverySideEffects`), `apps/api/src/modules/riders/riders.module.ts` (`addUnsettledCash`), `apps/api/src/modules/users/users.service.ts` (`adjustLoyaltyPoints`), `order.schema.ts`, `apps/admin/src/components/OrderDrawer.tsx`.
- **Approach:** Run the order update, the rider ledger credit and the loyalty award in one Mongo session transaction. Keep the cash discrepancy as a field written in the same transaction. If a transaction is rejected (standalone Mongo in local dev), fall back to an outbox record written with the order update and processed idempotently; never to "log and continue". Fix `OrderDrawer` to read `order.cashDiscrepancyPaisa` and show expected (`totalPaisa`) versus collected prominently.
- **Acceptance criteria:** an injected Mongo error after the order update leaves the order not `DELIVERED` (transaction) or a pending outbox record that the worker completes within 1 minute; the rider ledger is credited exactly once per order; the loyalty points are awarded exactly once; the admin drawer shows a Rs. 20 shortfall for a 98,500 order collected as 98,480; no path logs a failure and continues.
- **Tests:** integration tests with `mongodb-memory-server` in replica-set mode: concurrent double-deliver, crash between steps (simulated), reconciliation of ledger vs order; a unit test for the discrepancy calculation.
- **Risk / rollback:** transactions add retry handling and need a replica set (Atlas has one). Rollback: the outbox path is a flag; the ledger is additive and can be reconciled, never silently lost.
- **Preserves:** the authoritative order total credited to the ledger; `payment.status: collected`; the 5-attempt OTP cap.

#### P0-4 · Fix the admin contract bugs and pin the 15 km rule

**Apps:** API, admin, customer · **Effort:** M · **Depends on:** none
**Findings closed:** CQ-01, CQ-02, CQ-03, SEC-08, ST-11; customer problem #2

- **Files/modules:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/app-config/app-config.module.ts` (`UpdateStoreSettingsDto`, `StoreSettings`), `apps/api/src/modules/promos/promos.module.ts`, `promo.schema.ts`, `apps/api/src/main.ts` (ValidationPipe), `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`.
- **Approach:**
  - Settings: remove `otpVerificationRequired` from the admin payload or add it properly to the schema + DTO + `isOtpRequired()`; clamp `maxDeliveryRadiusKm` to `@Max(15)` and make the restaurant coordinates non-editable from the panel (config/code only). Show the radius as pinned in the UI.
  - Promos: rename the form state, payload and table to `usageLimit` everywhere.
  - Loyalty: send a numeric point count, remove `enableImplicitConversion`, add explicit `@Type(() => Number)` where a number is expected, and add a server quote endpoint (`POST /v1/orders/quote`) that the checkout displays, so the customer never sees a client-only total.
  - Add controller tests that use the real `ValidationPipe` settings.
- **Acceptance criteria:** every settings field saves; a 16 km radius payload is 400; the promo form creates a capped promo and the table shows its usage; a 50-point redemption reduces the server total by exactly 5,000 paisa and the checkout displays the quote; no DTO relies on implicit conversion.
- **Tests:** admin controller specs with the real pipe; API unit tests for the quote; a customer test that the displayed total equals the quote response.
- **Risk / rollback:** the quote endpoint is additive; the pipe change can surface latent DTO bugs (the contract tests will catch them). Rollback: revert the pipe flag only.
- **Preserves:** the 15 km business rule (now enforced, not merely defaulted).

#### P0-5 · Always-on hosting, one region, paid Redis, backups, uptime

**Apps:** operations · **Effort:** M · **Depends on:** P0-1 (new credentials)
**Findings closed:** PF-01, PF-11, PF-15 (region part), SEC-03, SEC-04 (bootstrap)

- **Files/modules:** `render.yaml`, Render dashboard, Atlas console, Redis console, `PROJECT.md` (region record), uptime monitor config.
- **Approach:** Move the API from Render `free` to `starter` (always on). Put MongoDB Atlas and Redis in the same region as the API and document it. Enable Atlas continuous backups (M10+) or a scheduled `mongodump` to object storage, and write the restore runbook. Use a paid Redis tier (or a self-hosted Redis on the same host) so BullMQ and the socket adapter are not throttled. Add an external uptime check on `/v1/health` with an alert (email + WhatsApp/SMS). The region choice (Singapore vs a Mumbai-capable host) is a decision for the owner in section 11; the minimum is that all three components share a region.
- **Acceptance criteria:** `render.yaml` shows a paid plan and the API has no idle sleep (an idle 30 min then a request succeeds in < 1 s); Atlas backups are enabled and their retention is recorded; `/v1/health` down for 5 minutes sends an alert; the region of API, Mongo and Redis is written in `PROJECT.md`; a test Redis outage degrades to polling and in-memory locations without 500s (existing behaviour preserved).
- **Tests:** a deliberate health-check failure in a maintenance window that pages the operator; a Redis-stop drill on staging.
- **Risk / rollback:** cost increases (~$75–110/month, section 11); moving Atlas regions requires a maintenance window. Rollback: the free plan can be restored, but not recommended.

### Phase 1 — Launch blockers (weeks 2–5)

#### P1-1 · Auth lifecycle hardening

**Apps:** API, admin, rider, customer · **Effort:** M · **Depends on:** P0-2
**Findings closed:** SEC-02, SEC-05, SEC-06, SEC-07

- **Files/modules:** `auth.service.ts`, `auth.controller.ts`, `refresh-token.schema.ts`, `users.controller.ts`, `users.service.ts`, `riders.module.ts` (QR signing), the three frontends' login/profile screens.
- **Approach:** Add `POST /auth/change-password`, `POST /auth/forgot-password` (token by SMS/email, hashed, single-use, 15 min) and `POST /auth/reset-password`; revoke all refresh tokens on change/reset. Add a `familyId`/`jti` and `replacedByHash` to refresh tokens; a reused rotated token revokes the family and writes an alert. Guard `PATCH /users/:id` against self-suspension and against suspending the last active admin. Introduce `SETTLEMENT_QR_SECRET` (with a key id for rotation) and stop using `JWT_SECRET`.
- **Acceptance criteria:** a forgotten password can be reset and the user is logged out everywhere afterwards; admin A cannot suspend himself or the last admin; reusing an old refresh token after rotation returns 401 and kills the new token too; rotating `SETTLEMENT_QR_SECRET` does not log users out, and an old QR with the old key id is rejected after the cut-off.
- **Tests:** unit tests for family reuse, guards and QR signatures; e2e for reset flow; frontend tests for the new forms.
- **Risk / rollback:** reset delivery depends on SMS/email; keep an admin-assisted reset as fallback. Rollback is a deploy revert; the token family field is additive.

#### P1-2 · Money core: transactions, outbox, reconciliation

**Apps:** API · **Effort:** L · **Depends on:** P0-3
**Findings closed:** CQ-10, CQ-08, CQ-16 (and completes CQ-11 hardening)

- **Files/modules:** `orders.service.ts` (`create`, `cancelOrder`, `rejectOrder`, promo consume/refund), `menu.service.ts` (`reserveStock`, `releaseStock`), `promos.module.ts` (`consume`, `refund`), new `outbox/` module + worker in `jobs.module.ts`, new `reconciliation.service.ts`, `order.schema.ts`, `promo.schema.ts`.
- **Approach:** Reserve and consume the promo inside the order transaction with the per-user limit in the update filter; refund on cancel/reject. Track `autoSoldOut` so releasing stock never re-enables an item staff disabled deliberately. Write outbox events in the same transaction for FCM, socket-not-required side effects and reconciliation. Replace the order-counter bootstrap with a single idempotent `ensureCounter()` documented in one place. Add a nightly reconciliation job (order totals vs ledger vs settlements vs loyalty) that writes a report and alerts on any non-zero difference.
- **Acceptance criteria:** a promo used at its per-user limit is rejected atomically under two concurrent requests; cancelling an order restores the promo use; a cancelled order leaves an 86'd item unavailable; the counter survives a cold database; reconciliation is zero for 30 consecutive days before go-live and pages on any difference.
- **Tests:** integration tests for concurrent promo use, cancel refund, stock release, counter bootstrap; a reconciliation test that plants a discrepancy and sees it reported.
- **Risk / rollback:** transactions touch the hottest path; measure order-create p95 before/after (P1-10). Rollback: flag `USE_TRANSACTIONS_FOR_ORDERS=false` returns to the previous path, with the outbox still draining.

#### P1-3 · Rider dispatch, presence and realtime hygiene

**Apps:** API, rider, admin · **Effort:** M · **Depends on:** none
**Findings closed:** IN-03, IN-06, IN-10, IN-11, CQ-12, PF-16

- **Files/modules:** `orders.service.ts` (dispatch, unassign, re-dispatch), `realtime.gateway.ts`, `riders.module.ts`, `jobs.module.ts`, `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/admin/src/pages/DashboardPage.tsx` / fleet map.
- **Approach:** Send `expiresAt` in the offer and count down from it; one TTL constant. Add `lastSeenAt` + heartbeat + a presence sweep that sets riders offline after 3 minutes. Reset `deliveryOtpAttempts` (and optionally rotate the OTP) on re-dispatch/unassign. Remove the server-side `transports: ['websocket']` restriction. Emit `delivery:unassigned` instead of a fake `CANCELLED`. Batch fleet locations every 1–2 s; add `leave:order`; throttle `join:order`.
- **Acceptance criteria:** the rider countdown ends exactly when the server expires the offer; a killed rider app is offline in the admin within 3 minutes; a re-dispatched order can be delivered with a fresh OTP attempt budget; a polling-only client can connect; a customer who leaves tracking stops receiving rider locations; the fleet map updates in batches.
- **Tests:** integration test for re-dispatch, presence sweep and offer expiry; a socket test with a polling client; a rider component test for the countdown.
- **Risk / rollback:** presence timeouts can mark a rider offline during a long GPS gap; set the timeout above the GPS interval. Rollback: the timeout is configurable.

#### P1-4 · Checkout and identity consistency

**Apps:** customer, API · **Effort:** M · **Depends on:** P0-2, P0-4
**Findings closed:** CQ-13, CQ-15, IN-04, IN-05; customer problems #3, #5, #6, #13, #14

- **Files/modules:** `CheckoutScreen.tsx`, `GuestSignInModal.tsx`, `TrackOrderScreen.tsx` (cancel), `apps/customer/src/lib/api.ts`, `packages/utils/src/phone.ts`, `users.controller.ts`/`users.service.ts`, `promos.controller.ts`.
- **Approach:** One phone normaliser and one validator shared by checkout, the guest modal and the API. After `GuestSignInModal` succeeds, use the authenticated user object to build the order (never stale `pendingValues`), and `PATCH /users/me` when an already-signed-in customer edits their name. Validate the map pin radius on every pin move. Allow promo validation for an anonymous quote (or sign in first) so a first-time guest is not 401'd. Persist the idempotency key in `sessionStorage` keyed by the payload hash so reloads and retries reuse it; on a timeout, poll the order by the key before allowing a second submit. Fix the multi-tab refresh race with a `BroadcastChannel`/localStorage lock or a short server grace window.
- **Acceptance criteria:** all accepted phone formats pass everywhere; an order placed after editing the modal uses the edited identity on the server; a name edit survives reload; a promo can be previewed by a first-time guest; an out-of-radius pin shows red immediately; a 15 s timeout + reload + retry produces one order; two tabs refresh without either logging out.
- **Tests:** customer component tests for checkout totals/phone/radius; API tests for promos; an e2e for two-tab refresh and idempotent retry.
- **Risk / rollback:** the idempotency storage change is small and testable; a lock implementation can be reverted independently.

#### P1-5 · Customer post-order truth

**Apps:** customer, API · **Effort:** M · **Depends on:** none
**Findings closed:** CQ-04, CQ-05, CQ-06, CQ-07, CQ-23, IN-01, IN-09, IN-13; customer problems #1, #7, #8, #9, #10, #11

- **Files/modules:** `OrderDetailScreen.tsx`, `OrdersScreen.tsx`, `ProductDetailScreen.tsx`, `ItemDetailContent.tsx`, `MenuRow.tsx`, `FocusMode.tsx`, `AddButton.tsx`, `TrackOrderScreen.tsx`, `App.tsx`, `CartPanel.tsx`, `CheckoutScreen.tsx`, `ProfileScreen.tsx`, `app-config.module.ts`, `users.service.ts`, `packages/shared-types` (`isSoldOut` helper).
- **Approach:** Read `order.rating.*` and disable the form once rated. Real page cursor for order history (server page size 50). One navigation callback on Product Detail. Shared sold-out helper everywhere (`!isAvailable || stockCount === 0`). Emit `store:config:updated` to a `customers` room. One app-level socket shared by tracking. Push deep-links active orders to `/orders/:id/track`. `TrackOrderScreen`: `REJECTED` is terminal, remove or populate `vehicleInfo`, show the restaurant phone after `PLACED`, keep OTP visibility consistent. `CartPanel`: drift check + store-closed guard. Saved address: update by coordinates + line instead of duplicating; Profile can edit as well as delete. `Clear Saved Data` also clears cart and recent searches (or is renamed).
- **Acceptance criteria:** a rating appears after submit and cannot be resubmitted; order 51 is reachable; one back press from the product page; stock-0 items show Sold out everywhere; an open customer session sees a store-closed change within 2 s; one socket in devtools; a failed delivery shows a terminal banner; no duplicate saved address after three identical checkouts; clear data removes all three local keys.
- **Tests:** customer component tests (checkout, tracking, orders history, product detail); API test for the customers room emit; a manual multi-device matrix.
- **Risk / rollback:** mostly independent small changes; each can ship separately.

#### P1-6 · Admin live board truth

**Apps:** admin, API · **Effort:** M · **Depends on:** none
**Findings closed:** IN-07, IN-08, CQ-24

- **Files/modules:** `DashboardPage.tsx`, `OrderDrawer.tsx`, `orders.controller.ts`/`orders.service.ts` (new active query), `order.schema.ts` (`deliveredAt`), analytics queries, `EarningsScreen.tsx`.
- **Approach:** Add `GET /v1/orders/active` returning per-status lists with their own limits (or a projection-only board DTO) and drop the newest-100 assumption. Add an Exceptions column for `DELIVERY_FAILED`, `REJECTED` and stale unassigned orders with actions. Set `deliveredAt` on delivery (in the same atomic update) and group revenue by it; fix the "Week: Mon–Sun" label.
- **Acceptance criteria:** an active order older than the 100 newest still appears in its column; a failed delivery appears in Exceptions and can be re-dispatched from there; an order delivered after midnight counts on the delivery day; the label matches the query.
- **Tests:** API unit tests for the active query and analytics; an admin component test for the board grouping.
- **Risk / rollback:** the endpoint is additive; keep the old list endpoint for history.

#### P1-7 · Android push and background GPS, verifiable

**Apps:** customer, rider, operations · **Effort:** M · **Depends on:** none
**Findings closed:** ST-04, IN-02

- **Files/modules:** `apps/customer/android/app/build.gradle`, `apps/rider/android/app/build.gradle`, `google-services.json` in CI secrets, `apps/*/src/lib/push.ts`, `apps/rider/src/lib/location.ts`, `AndroidManifest.xml`, release workflow.
- **Approach:** Inject `google-services.json` from a CI secret during the Gradle build (never commit it); fail the build if `google-services` is expected and the file is missing. Verify FCM delivery and tap deep links on physical devices, and the background location foreground service with the screen off. Document the exact device settings (battery optimisation off for the rider app).
- **Acceptance criteria:** an APK built in CI receives a push with the app killed and opens the right screen; a rider keeps sending location with the screen off for 15 minutes; the build fails without the secret.
- **Tests:** a release-checklist smoke test on 3 devices (low-end Android, current Pixel, Samsung), plus a CI build check.
- **Risk / rollback:** OEM battery killers can still stop GPS; document a fallback (last known location + manual refresh). Rollback: the file injection is build-time only.

#### P1-8 · Test harness: integration, lifecycle, coverage

**Apps:** API, all frontends · **Effort:** L · **Depends on:** P0-3 (transactions)
**Findings closed:** CQ-25, CQ-26, CQ-27

- **Files/modules:** `apps/api/test/`, `apps/api/src/**/*.spec.ts`, `apps/api/test/jest-e2e.json`, `package.json` jest config, frontend `*.spec.tsx`.
- **Approach:** Add `mongodb-memory-server` (pinned version, replica set) integration specs for the four money paths: two concurrent rider accepts, OTP attempt cap and lockout, settlement over-payment, delivery finalisation (including an injected failure). Add one lifecycle e2e that creates an order, moves it through the real services (kitchen → ready → rider accept → pickup → OTP deliver), and asserts the ledger, loyalty, order status and emitted socket events. Add Testing Library tests for `CheckoutScreen` and `TrackOrderScreen`. Add coverage thresholds to Jest/Vitest and run with `--coverage` in CI.
- **Acceptance criteria:** the lifecycle test is red if the state machine or a side effect regresses; the concurrency tests prove exactly one winner; coverage gates are enforced and reported; the suite is green and deterministic in CI (no shared port, no flaky timeouts).
- **Tests:** these are the tests.
- **Risk / rollback:** e2e flakiness; pin Mongo, use ephemeral ports, keep unit tests fast. The coverage gate starts low (lines 60) and ratchets up.

#### P1-9 · Observability

**Apps:** API, customer, admin, rider · **Effort:** M · **Depends on:** P0-5
**Findings closed:** SEC-04, CQ-20 (pino)

- **Files/modules:** `apps/api/src/main.ts`, `app.module.ts`, a `common/logger`, `apps/*/src/lib/` for Sentry, `package.json` deps.
- **Approach:** Sentry in the API and the three frontends with `beforeSend` PII scrubbing (phone, address, tokens) and sampled traces. Wire pino with request IDs (and remove `pino-pretty` from production). Export basic metrics (request latency p50/p95, 5xx rate, Mongo/Redis health, queue depth, socket connections). Uptime monitor from P0-5. Define three alerts: API 5xx > 1 % for 5 min, p95 latency > budget for 10 min, queue depth > 50 or health down.
- **Acceptance criteria:** a forced 500 appears in Sentry with a request ID and no PII; a slow endpoint shows in the p95 metric; an outage pages within 5 minutes; logs are JSON in production.
- **Tests:** a manual drill for each alert; a unit test for the scrubbing function.
- **Risk / rollback:** Sentry quota and PII leakage; sample traces and scrub. Rollback: remove the SDK.

#### P1-10 · Performance and payload

**Apps:** API, customer, rider, admin · **Effort:** L · **Depends on:** P0-5
**Findings closed:** PF-02, PF-03, PF-04, PF-05, PF-06, PF-07, PF-08, PF-09, PF-10, PF-12, PF-15 (round trips), CQ-14, CQ-19

- **Files/modules:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, `vite.config.ts`, `index.html`, `TrackOrderScreen.tsx`, `menu.service.ts`, `orders.service.ts`, `app.module.ts` (Throttler), `redis.service.ts`, `apps/*/src/lib/api.ts`, new `packages/api-client`.
- **Approach:** Lazy-load the map and heavy routes with Suspense; bundle Inter locally; hide the splash when ready. Fit the map once and follow the rider afterwards. Use Atlas Search (autocomplete/ngram) or denormalised normalised fields for menu/order search, and drop the unused text index if regex stays. Cache the menu in Redis with invalidation. Project list endpoints and add a board DTO. One aggregation for order-create pre-checks, `bulkWrite` for stock, a kitchen counter instead of `countDocuments`, and promo consumption inside the transaction (P1-2). Redis-backed throttler; bounded location map; Redis invalidation for app config. Extract a shared `api-client` (axios factory, refresh single-flight, socket factory) and thin per-app stores. Add per-endpoint histograms and the CI latency budget from P2-1.
- **Acceptance criteria:** the initial customer preload is ≤ 160 KB gzip and the map chunk is not preloaded; rider entry ≤ 180 KB gzip; the tracking map does not re-fit on each GPS ping; order-create server p95 ≤ 250 ms in-region; menu p95 ≤ 80 ms cached; a list endpoint returns half the bytes of today for the same rows; no unbounded in-memory map.
- **Tests:** bundle-size check in CI (a script comparing gzip sizes to a budget file), a k6 scenario for order create, an API unit test for the projection/aggregation equivalence, a map component test.
- **Risk / rollback:** Atlas Search adds cost/config (fallback: keep regex + document the limitation); caching can serve stale menu (invalidate on write). Rollback per sub-item, each is independent.

#### P1-11 · One API contract and honest types

**Apps:** API, customer, admin, rider · **Effort:** M–L · **Depends on:** P0-4
**Findings closed:** ST-03, CQ-18, CQ-21, CQ-28 (naming part)

- **Files/modules:** all controllers and DTOs, new `packages/api-contract` (generated), `apps/*/src/lib/api.ts` types, `packages/shared-types/src/schemas.ts`.
- **Approach:** Add `@nestjs/swagger`, decorate the 42 DTOs and controllers, emit `openapi.json` on build, and generate a typed client consumed by the three frontends (start with admin, which owns two of the four contract bugs). Adopt the shared Zod schemas for runtime validation of frontend responses or delete them and the zod dependency chain. Replace boundary `any`s with contract types; keep `@typescript-eslint/no-explicit-any` as a warning with a per-directory budget that ratchets down.
- **Acceptance criteria:** renaming a DTO field breaks the frontend at compile time; `pnpm contract:check` fails if the checked-in `openapi.json` differs from the generated one; no hand-redeclared response types in the three apps; the `any` budget is enforced in CI.
- **Tests:** a CI drift check, one frontend test per app using the generated client, a compile-only fixture that must fail if a field is removed.
- **Risk / rollback:** generated-client churn across three apps; adopt admin first and keep the old hand-written types until each app migrates.

#### P1-12 · Runtime and repository hygiene

**Apps:** all · **Effort:** M · **Depends on:** P0-1
**Findings closed:** SEC-11, CQ-17, CQ-20, CQ-22 (dist part), CQ-28 (split/duplicate route), ST-06, ST-07, ST-09

- **Files/modules:** `Dockerfile`, `ci.yml`, root `package.json` `engines`, new `.nvmrc`, `.prettierrc`, `riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `orders.controller.ts`, `menu.controller.ts`, `packages/ui/src/index.ts`, `apps/*/public/`.
- **Approach:** Move to Node 24 LTS (fallback 22), rebuild `argon2`, update Docker/CI/engines. `git rm -r --cached` the committed `dist` trees. Split the three oversized modules into schema/service/controller/DTO files and move the inline order DTOs to `orders.dto.ts`. Delete the duplicate `POST /menu` route (or alias it explicitly). Add a one-page `README.md`, a Prettier config, per-package test deps, a favicon/manifest/robots for the web apps, and format the UI barrel. Remove unused dependencies (`@hookform/resolvers` or use it) and either wire `bootStatus` on customer or remove it.
- **Acceptance criteria:** `node --version` in Docker and CI is 24 (or 22), `pnpm install && pnpm build && pnpm test` is green, no module file over 300 lines, `git ls-files | grep dist` is empty, the app has a favicon and manifest, and the `any`/dead-dependency list is shorter.
- **Tests:** the full CI suite on Node 24; a size check for the module files is optional.
- **Risk / rollback:** Node 24 and native `argon2` are the main risk; keep Node 22 as a fallback branch. Splitting modules is mechanical and covered by tests.

#### P1-13 · CI, container and static-site security

**Apps:** API, web apps, CI · **Effort:** M · **Depends on:** P1-12 (Node version)
**Findings closed:** SEC-10, SEC-12, SEC-16, SEC-17, SEC-18, PF-14

- **Files/modules:** `.github/workflows/ci.yml`, `Dockerfile`, `.dockerignore`, `render.yaml`, `uploads.module.ts`, `apps/api/.env.example`, `main.ts` (secondary port).
- **Approach:** Add `pnpm audit --prod`, Dependabot, CodeQL (or eslint security), gitleaks, and a Docker build/push job to CI. Add CSP/HSTS/X-Frame-Options to the static hosts (Render headers file or a CDN). Validate image magic bytes with `file-type` before Cloudinary. Use a production-only pruned Docker install and copy only runtime artefacts. Default `.env.example` to development. Remove the secondary HTTP port (or attach Socket.IO to it).
- **Acceptance criteria:** CI fails on a high-severity production dependency, on a committed secret, and on a broken Docker build; the static sites return the headers (checked by curl); a renamed `.txt` file claiming `image/png` is rejected; the runtime image has no dev dependencies; only one public API port.
- **Tests:** CI jobs; a curl header check; an upload unit test with a fake magic byte.
- **Risk / rollback:** a strict CSP can break the Vite apps; deploy in report-only mode first, then enforce. Docker pruning can break a runtime import; keep the build-stage test.

#### P1-14 · Environments, docs and migrations

**Apps:** all · **Effort:** M · **Depends on:** P0-5
**Findings closed:** ST-01, ST-02, ST-05, ST-10

- **Files/modules:** new `env.staging`, Render staging services, `PROJECT.md`, `AUDIT_AND_ROADMAP.md`, `scripts/setup-env.mjs`, `apps/api/.env.example`, `apps/api/migrations/` + `migrate-mongo` config, deploy workflow.
- **Approach:** Create a staging API and staging static sites with separate Mongo/Redis and a documented promotion path (PR preview optional). Regenerate `PROJECT.md` from the current code and mark the audit as history. Remove legacy Lahore env values and SMS prompts from the setup script; define one env schema per app with generated examples; resolve `envFilePath` explicitly. Adopt `migrate-mongo` (or an ordered scripts folder with a `migrations` collection) and run pending migrations on deploy.
- **Acceptance criteria:** staging deploys from a branch and production only from a tagged release; `PROJECT.md` statements match the code (a reviewer can spot-check); no legacy Lahore coordinates anywhere; a schema migration runs once and is recorded; a second deploy skips it.
- **Tests:** a staging smoke script (health, app-config, guest order, rider deliver on a test account), migration idempotency.
- **Risk / rollback:** migrations can be destructive; every migration gets a down path or a backup-before-run rule. Staging costs money (small instance + Atlas free/shared tier).

#### P1-15 · Audit log and settlement hardening

**Apps:** API, admin · **Effort:** M · **Depends on:** P1-1
**Findings closed:** SEC-09, SEC-14

- **Files/modules:** new `audit-log` module + schema, `users.service.ts`, `riders.module.ts`, `app-config.module.ts`, `orders.service.ts` (admin override), `settlement` QR generation, admin settlement dialog.
- **Approach:** Append-only `AuditLog { actorId, action, targetId, before, after, at, ip }` written by salary changes, staff creation, suspensions, settlements, settings updates and admin overrides; expose a read-only admin page with filters. Bind the settlement QR to the outstanding amount and a single-use nonce (or `jti` recorded on settle), so an old QR cannot settle a newer balance.
- **Acceptance criteria:** every listed action produces one audit row with before/after; the audit collection rejects updates/deletes; a QR issued before a second cash collection cannot settle the larger balance; reusing a QR after settlement returns `alreadySettled`.
- **Tests:** integration tests for each audited action and for QR replay/amount binding.
- **Risk / rollback:** audit writes must never block the main action; write them best-effort within the transaction where possible or as an outbox event. The QR change invalidates old QRs (acceptable, short TTL).
