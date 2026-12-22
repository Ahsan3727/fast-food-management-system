
---

## 5. Work packages

Packages are grouped into four phases and ordered by risk. Each package is independently shippable. The "Closes" field uses the review IDs; the traceability matrix in section 6 proves every ID appears at least once. Effort: **S** ≤ half a day, **M** 1–3 days, **L** > 3 days (per the review's definitions, for the two-developer team).

### Phase 0 — Emergency: secrets and access (week 1)

#### P0-01 · Rotate every exposed credential and purge the archive
**Apps/scope:** repo, Render, Atlas, Cloudinary, Redis · **Closes:** SEC-19, CQ-22, ST-08 · **Effort:** M · **Depends on:** none

**Files/modules:** `fast-food-management-system.zip`, `.gitignore`, `.dockerignore`, `Dockerfile`, `.github/workflows/ci.yml`, Render env groups, Atlas users, Cloudinary keys, Redis credentials.

**Approach.**
1. Treat every key in the archive as live. Rotate: Mongo user password, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Cloudinary key/secret, Redis URL credentials. Schedule a maintenance window: rotation logs every user out and invalidates settlement QRs.
2. Delete the zip from the working tree and from history with `git filter-repo --path fast-food-management-system.zip --invert-paths`, then force-push and have every clone re-cloned.
3. Add the archive and all `.env*` (except `.env.example`) to `.dockerignore`; rebuild and redeploy the API image.
4. Add gitleaks/trufflehog to CI and a pre-commit hook, and enable GitHub push protection.
5. `git rm -r --cached` the committed `dist/` folders; CI and Docker build from source already.

**Acceptance criteria:** `git log --all -- fast-food-management-system.zip` is empty; `git ls-files | grep -E '\.zip$|/dist/'` is empty; gitleaks is green on the full history; the old credentials fail to authenticate; a fresh clone builds and runs.

**Tests:** a CI gitleaks job; a documented "rotate and verify" checklist with the date and the person.

**Risk & rollback:** history rewrite disrupts clones and open PRs (coordinate); rotation breaks running instances until env is updated (do it in one window, keep the old secrets disabled, not deleted, for 24 h). No code rollback is possible for a leak; the rollback is to re-rotate.

#### P0-02 · Supply chain and runtime upgrade
**Apps/scope:** API, CI, Docker · **Closes:** SEC-10, SEC-11, SEC-17, SEC-18 · **Effort:** S–M · **Depends on:** P0-01

**Files/modules:** `Dockerfile`, `.github/workflows/ci.yml`, root `package.json` (`engines`), `.nvmrc`, `apps/api/.env.example`, `apps/api/package.json`.

**Approach.** Move to Node 24 LTS (fallback 22) in Docker, CI, `engines` and `.nvmrc`; rebuild the native `argon2` addon. Add `pnpm audit --prod`, Dependabot and a Docker build job to CI. Use a production-only install in the runtime stage (`pnpm deploy --prod` or equivalent) and copy only runtime artefacts. Set `NODE_ENV=development` in `.env.example`.

**Acceptance criteria:** CI runs on Node 24; `docker build` succeeds; the API starts and `/v1/health` is 200 from the image; `pnpm audit --prod` is clean or every advisory is triaged in `EVIDENCE.md`; the image contains no dev dependencies and no source maps.

**Tests:** the existing suite on Node 24; an image smoke test (`docker run` + health check).

**Risk & rollback:** Node 24 may break a dependency (especially native modules). Rollback: revert the runtime pins to Node 22 LTS, keep the security jobs.

#### P0-03 · Verified customer identity
**Apps/scope:** API, customer · **Closes:** SEC-01, SEC-15, SEC-13 · **Effort:** M · **Depends on:** none (needs the shared phone validator; extract it from `packages/utils/src/phone.ts` first)

**Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `phone-otp.schema.ts`, `apps/api/src/modules/users/users.service.ts`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/App.tsx`, `apps/customer/src/store/auth.store.ts`, `apps/api/src/modules/auth/guards/jwt-auth.guard.ts`.

**Approach.** Keep the first-order guest path narrow: name + phone creates a session that can place an order and see only its own order, not history, saved addresses or loyalty. Before showing history/addresses/points, or on a new device, require a 6-digit OTP (SMS/WhatsApp) or the owner-chosen PIN (section 11). Store the OTP hash as HMAC-SHA256 with a server pepper (`OTP_PEPPER`), not plain SHA-256. Add per-identifier exponential backoff after 5 failed attempts, in addition to the per-IP limit. Issue a long-lived device token for trusted devices so repeat customers do not verify every order.

**Acceptance criteria:** a new phone number cannot read an existing customer's orders, addresses or loyalty without verification; the same phone normalises identically in sign-in, checkout and the API; 6 wrong codes lock the identifier for 15 min; a known device skips the OTP; the guest-first-order path still converts.

**Tests:** API unit tests for the trust levels; integration test "phone-only session cannot read history"; customer component test for the modal (OTP, cooldown, lockout, error); a rate-limit test.

**Risk & rollback:** OTP adds friction and SMS cost (section 11). Rollback: set the feature flag to "PIN" or "guest-first-order only" while keeping the attack surface reduced; the device-trust path stays.

### Phase 1 — Launch blockers (weeks 2–6)

#### P1-01 · Atomic delivery finalisation, cash visibility and reconciliation
**Apps/scope:** API, admin · **Closes:** CQ-11, CQ-09 · **Effort:** M · **Depends on:** P1-05 (Atlas replica set)

**Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (`verifyOtpAndDeliver`, `adminDeliverOverride`, `finalizeDeliverySideEffects`), `apps/api/src/modules/riders/riders.module.ts` (`addUnsettledCash`, `settleRider`), `apps/api/src/modules/users/users.service.ts` (`adjustLoyaltyPoints`), `apps/api/src/modules/orders/order.schema.ts`, new `apps/api/src/modules/orders/outbox.schema.ts`, `apps/api/src/jobs/`, `apps/admin/src/components/OrderDrawer.tsx`.

**Approach.** Wrap the delivery write, the rider ledger credit and the loyalty award in one Mongo transaction (`withTransaction`), or write an outbox record in the same update and process it idempotently. Add an idempotency guard on the ledger entry (`orderId + type` unique). Read `order.cashDiscrepancyPaisa` in the drawer and show expected vs collected. Add a nightly reconciliation job that compares rider balances and loyalty balances to their source documents and reports differences.

**Acceptance criteria:** a simulated Mongo failure between the order update and the ledger leaves either both or neither; the ledger has exactly one entry per delivered order; the admin drawer shows a discrepancy in red; the reconciliation report is empty on a clean dataset.

**Tests:** integration spec with real Mongo: crash injection between writes, double delivery request, loyalty awarded once; reconciliation unit test with a seeded mismatch.

**Risk & rollback:** transactions need a replica set and retry handling. Rollback: keep the outbox path (feature flag) and disable the transaction wrapper.

#### P1-02 · Store settings save and the pinned 15 km radius
**Apps/scope:** API, admin · **Closes:** CQ-01, ST-11 · **Effort:** S · **Depends on:** none

**Files/modules:** `apps/api/src/modules/app-config/app-config.module.ts` (`UpdateStoreSettingsDto`, `ADMIN_ONLY_FIELDS`), `store-settings.schema.ts`, `apps/admin/src/pages/StoreAndPromosPage.tsx`.

**Approach.** Make `otpVerificationRequired` read-only in the admin UI (it is derived from the SMS provider and `REQUIRE_CUSTOMER_OTP`). Reject any `maxDeliveryRadiusKm` above `MAX_DELIVERY_RADIUS_KM` (15) in the DTO and the schema, show the pinned value, and keep the restaurant coordinates fixed to Chiniot unless changed in code. Keep all other settings editable.

**Acceptance criteria:** every settings field saves (HTTP 200); a 16 km payload returns 400; the admin UI has no radius input; `PATCH /app-config` cannot move the restaurant or widen the area.

**Tests:** controller-level test with the real `ValidationPipe` for each field, and a rejection test for 16 km and for a Lahore coordinate.

**Risk & rollback:** none beyond admin confusion; document the pinned rule in the UI helper text.

#### P1-03 · Promo engine correctness
**Apps/scope:** API, admin · **Closes:** CQ-02, CQ-10 · **Effort:** M · **Depends on:** P1-01 (transaction pattern)

**Files/modules:** `apps/api/src/modules/promos/promos.module.ts`, `promo.schema.ts`, `apps/api/src/modules/orders/orders.service.ts` (create, cancel, reject), `apps/admin/src/pages/StoreAndPromosPage.tsx`.

**Approach.** Rename the admin form state, payload and table field to `usageLimit`. Enforce the per-user limit in the atomic update filter (`usedBy.<user>: { $lt: perUserLimit }`). Consume the promo inside the order transaction; refund it on cancel/reject. Show the real usage in the admin table.

**Acceptance criteria:** a capped promo can be created and shows `used / limit`; two concurrent orders with one remaining use produce exactly one success; cancelling a `PLACED` order restores the use; the per-user limit holds under concurrency.

**Tests:** promos controller test; integration test for concurrent consume; cancel-refund test.

**Risk & rollback:** the promo refund must be idempotent (guard by orderId). Rollback: keep the manual consume path behind a flag.

#### P1-04 · Loyalty redemption and explicit DTO conversion
**Apps/scope:** API, customer · **Closes:** CQ-03, SEC-08 · **Effort:** S · **Depends on:** none

**Files/modules:** `apps/api/src/main.ts`, `apps/api/src/modules/orders/orders.controller.ts` (`CreateOrderDto`), `orders.service.ts` (points redemption), `apps/customer/src/screens/CheckoutScreen.tsx`.

**Approach.** Remove `enableImplicitConversion`; add explicit `@Type(() => Number)` where numbers come from query strings. Send `redeemPoints` as a numeric amount (a slider or "use all"), and render the server's computed total. Add a max-points rule in the UI and server-side validation.

**Acceptance criteria:** a 50-point redemption reduces the server total by exactly Rs. 50; the checkout preview equals the server response; `true`, `"1"` and arrays are rejected with 400.

**Tests:** customer component test for the redemption total; API DTO validation tests; one integration test for the points debit.

**Risk & rollback:** removing implicit conversion can break DTOs that relied on it; the plan is to fix them in the same PR with a full contract test run.

#### P1-05 · Always-on, co-located hosting with backups
**Apps/scope:** infra · **Closes:** PF-01, PF-11, SEC-03 · **Effort:** M · **Depends on:** P0-01 (rotated secrets)

**Files/modules:** `render.yaml`, deployment dashboard, `PROJECT.md` operations section, backup scripts/docs.

**Approach.** Upgrade the API to an always-on paid instance and Redis to a paid tier. Measure the RTT from Chiniot to the API and from the API to Atlas/Redis; put all three in one region (section 11, D2). Put Mongo on Atlas with continuous backups (M10+) or a scheduled `mongodump` to object storage with 30-day retention. Write the restore runbook and do a restore drill.

**Acceptance criteria:** the API never sleeps; a forced 15-minute idle still answers in < 1 s; a restore of a real dump into a scratch database succeeds and is documented; the regions are recorded in `EVIDENCE.md`.

**Tests:** an uptime check; the restore drill record (date, duration, RTO/RPO).

**Risk & rollback:** cost increase; a region move is a maintenance window. Rollback: the previous deployment stays available until the new one passes.

#### P1-06 · Observability baseline
**Apps/scope:** API, three frontends · **Closes:** SEC-04 · **Effort:** M · **Depends on:** P1-05

**Files/modules:** `apps/api/src/main.ts`, `apps/api/src/common/` (request-id middleware), new `apps/api/src/common/telemetry.ts`, each frontend's `main.tsx`, `.env.production` (DSN only, never a secret key), `render.yaml` health check, uptime monitor.

**Approach.** Sentry on the API and all three frontends with PII scrubbing (`beforeSend` removes phone, address, notes). pino JSON logs with a request ID. Uptime checks on `/v1/health` from two locations every minute. Metrics: request rate, 5xx rate, p50/p95 per endpoint, Mongo connection state, Redis state, BullMQ queue depth. Alerts to email + WhatsApp/Slack.

**Acceptance criteria:** a deliberate 500 appears in Sentry with a request ID; a stopped API triggers an alert within 2 minutes; the p95 dashboard shows the order-create endpoint.

**Tests:** an alert drill; a log-format test.

**Risk & rollback:** quota and PII leaks. Mitigate with sampling and scrubbing; rollback by disabling the SDK (env flag).

#### P1-07 · Android push and background GPS that ship
**Apps/scope:** customer Android, rider Android, CI · **Closes:** ST-04, IN-02, IN-13 · **Effort:** M · **Depends on:** none

**Files/modules:** `apps/customer/android/app/build.gradle`, `apps/rider/android/app/build.gradle`, `AndroidManifest.xml` (both), `apps/rider/src/lib/location.ts`, `push.ts`, `apps/customer/src/lib/push.ts`, CI workflow, `capacitor.config.ts`.

**Approach.** Inject `google-services.json` from a CI secret at build time; fail the build if push is expected and the plugin was skipped. Use `registerPlugin` + `addWatcher` for background geolocation with a foreground-service notification. Deep-link customer notifications to `/orders/:id/track` and rider notifications to the assigned order. Document the Play background-location declaration.

**Acceptance criteria:** on a physical Android device: a rider receives an offer with the app killed; location keeps streaming with the screen off for 20 minutes; the customer receives a status push and tapping it opens the tracking screen; the build fails loudly if the Google Services plugin is skipped.

**Tests:** a documented device matrix (Android 10, 13, 15; one low-RAM phone), plus a CI check for the plugin.

**Risk & rollback:** Android background restrictions and Play review. Rollback: the foreground-only location still works; ship with a clear "keep the app open" message.

#### P1-08 · Auth lifecycle and settlement-key separation
**Apps/scope:** API, admin, rider · **Closes:** SEC-02, SEC-05, SEC-06, SEC-07, SEC-14 · **Effort:** M · **Depends on:** P0-03

**Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `refresh-token.schema.ts`, `apps/api/src/modules/users/users.service.ts` (`suspendUser`), `users.controller.ts`, `apps/api/src/modules/riders/riders.module.ts` (QR signing), `apps/admin/src/pages/`, `apps/rider/src/screens/`.

**Approach.** Add change-password (authenticated) and forgot-password (token by SMS/email, 15 min, single use), revoking all sessions on change. Guard self-suspension and the last active admin. Add a refresh-token family/jti and revoke the family on reuse with an alert. Introduce `SETTLEMENT_QR_SECRET` and a nonce bound to the outstanding amount, marked used. Add the UI for reset and change password.

**Acceptance criteria:** a rider can reset a forgotten password; an admin cannot suspend themselves or the last admin; reusing a rotated refresh token logs out the family; a rotated `JWT_SECRET` does not invalidate settlement QR; an old QR cannot settle a newer balance.

**Tests:** auth unit tests for family revocation; API integration test for last-admin; QR replay test.

**Risk & rollback:** password-reset delivery depends on SMS/email (section 11). Rollback: admin-initiated reset remains.

#### P1-09 · Dispatch, presence and offer lifecycle
**Apps/scope:** API, rider, admin · **Closes:** IN-03, IN-10, CQ-12, IN-11, IN-06 · **Effort:** M · **Depends on:** P1-05 (paid Redis)

**Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (dispatch, accept, unassign), `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/riders/riders.module.ts` (`setOnlineStatus`), `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/rider/src/screens/DashboardScreen.tsx`.

**Approach.** Send `expiresAt` from the server and count down to it in the sheet. Track `lastSeenAt` (socket ping, GPS, foreground) and auto-offline riders after 5 min. Reset `deliveryOtpAttempts` (optionally rotate the OTP) on unassign/re-dispatch. Enable polling fallback on the server. Emit `delivery:unassigned` instead of `ORDER_STATUS CANCELLED` to the old rider.

**Acceptance criteria:** the sheet and the server agree on expiry to the second; a killed rider app is marked offline within 5 min; a re-dispatched order accepts a new rider's OTP; a client on a polling-only network connects; the unassigned rider sees "unassigned", not "cancelled".

**Tests:** integration test for the OTP reset; a presence sweep unit test; socket test for the new event.

**Risk & rollback:** false offlines if the heartbeat is too aggressive; use 5 min with a visible "last seen". Rollback: disable the sweep.

#### P1-10 · Checkout identity, pin radius and one phone validator
**Apps/scope:** customer, API · **Closes:** IN-04, IN-05, CQ-15 · **Effort:** M · **Depends on:** P0-03 (validator shared)

**Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/store/auth.store.ts`, `packages/utils/src/phone.ts`, `apps/api/src/modules/users/users.service.ts`, `apps/api/src/modules/auth/auth.service.ts`.

**Approach.** One `normalizePakistaniPhone` + canonical validator used by checkout, the modal and the API. Persist a name edit with `PATCH /users/me` before placing the order and invalidate the profile query. Have the guest modal return the authenticated user and rebuild the payload from it. Make the pin indicator turn red and disable submit outside the radius, with a clear message.

**Acceptance criteria:** `0300-1234567`, `+92 300 1234567`, `0092...` all work in every field; a name edit survives reload; the order is placed for the identity that signed in; an out-of-radius pin never shows green or allows submit.

**Tests:** customer component tests for phone formats and pin distance; API validator tests.

**Risk & rollback:** none; keep the old regex only until the new tests pass.

#### P1-11 · Idempotency across reloads and retries
**Apps/scope:** customer, API · **Closes:** customer problem #13 · **Effort:** S–M · **Depends on:** P1-03

**Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/lib/api.ts`, `apps/api/src/modules/orders/orders.service.ts`, `order.schema.ts`.

**Approach.** Persist the idempotency key with the cart signature (e.g. `fastfood-checkout-key`), regenerate only when the payload changes, and have the server keep a 10-minute `(customerId, payloadHash)` record that returns the existing order. Keep the unique index as the last guard.

**Acceptance criteria:** a 15 s client timeout followed by a reload and retry returns the same order number; editing the cart produces a new key and a new order; the double-tap test creates one order.

**Tests:** API integration test for the payload-hash dedupe; customer test for key persistence.

**Risk & rollback:** a too-long window could block a legitimate identical reorder; 10 minutes plus an explicit "new order" button.

#### P1-12 · OpenAPI contract and generated client
**Apps/scope:** API, all frontends, shared packages · **Closes:** ST-03, CQ-18, CQ-28 (naming) · **Effort:** M–L · **Depends on:** P1-02, P1-03, P1-04, P1-10

**Files/modules:** `apps/api/src/**/*.controller.ts` (Swagger decorators), new `apps/api/src/openapi.ts`, `packages/api-client/` (generated types + thin fetch wrapper), `packages/shared-types/src/schemas.ts`, `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/customer/src/screens/menu/menu.types.ts`, `apps/customer/src/hooks/useAppConfig.ts`.

**Approach.** Add `@nestjs/swagger`, decorate the 42 DTO classes, emit `openapi.json` in CI and fail on drift. Generate types with `openapi-typescript` into `packages/api-client` and migrate the admin first (2 of the 4 contract bugs), then the customer and rider. Delete the unused Zod schemas or adopt them as the contract source; do not keep both. Settle names: `usageLimit`, `rider:location` vs `fleet:locations`, one menu create route.

**Acceptance criteria:** `openapi.json` is committed; CI fails if a controller changes without regenerating; the three apps import types from `packages/api-client`; the four contract bugs are impossible to reintroduce (a changed field is a compile error).

**Tests:** a contract drift check; the existing contract e2e suite updated to the generated types.

**Risk & rollback:** churn across three apps. Mitigate by adopting app by app; rollback is per app (keep the hand-written types until the generated ones compile).

#### P1-13 · Order-create latency budget
**Apps/scope:** API, ops · **Closes:** PF-15 · **Effort:** M · **Depends on:** P1-05

**Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (`create`), `apps/api/src/modules/menu/menu.service.ts` (`validateCartAndPrice`, `reserveStock`), `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/modules/auth/strategies/jwt.strategy.ts`.

**Approach.** Measure first: add per-segment timing around order creation. Then cut round trips: one aggregation for the read-only pre-checks, one `bulkWrite` for stock, a kitchen counter document instead of `countDocuments`, promo consume inside the order transaction, and (from `P2-04`, when it lands) a cached menu for the pricing reads. Keep the JWT user read unless a short cache is judged safe.

**Acceptance criteria:** the k6 order-create scenario reports p95 ≤ 250 ms (server) with the DB in-region; the round-trip count for a 3-item order with promo and points is ≤ 10 (from 15–21), documented.

**Tests:** the k6 script (`P2-05`); a timing unit test that fails if the round-trip count grows.

**Risk & rollback:** caching the JWT user read can delay suspension by the cache TTL; keep the TTL at 30 s or skip that step. Rollback: revert to the serial chain; the timing metrics stay.
