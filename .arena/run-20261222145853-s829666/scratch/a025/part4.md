---

## 5. Work packages

**How to read a package.** Every package lists: apps, findings closed, dependencies, files touched, approach, testable acceptance criteria, tests to add, effort (S/M/L), risk and rollback. IDs are stable and are referenced by sections 2, 6 and 12.

**Phase order.** Phase 0 is the emergency (live secrets). Phase 1 makes it safe and correct for real customers. Phase 2 makes it provably 10/10 and operationally boring. Phase 3 is market-leading work that is not needed to score 10/10.

---

### Phase 0 — Emergency (security and secrets)

#### P0-01 · Secret containment and rotation

- **Apps:** all (repository, deployment, every credential).
- **Findings:** SEC-19, CQ-22, ST-08.
- **Depends on:** nothing. Start here.
- **Files/modules:** the tracked `fast-food-management-system.zip` (delete from the working tree, the index and git history), `.dockerignore`, `.gitignore`, `Dockerfile`, `.github/workflows/ci.yml`, Render dashboard environment group, `apps/api/.env.example`, `packages/*/dist` and `apps/api/dist` (remove from the index, keep building them in CI/Docker).
- **Approach:** treat every credential that was in the archive as live. (1) Create a dated incident record `docs/operations/secret-rotation.md` with names only, never values. (2) Rotate `MONGO_URI` credentials (new database user, delete the old one), `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CLOUDINARY_API_KEY`/`SECRET` and `REDIS_URL` credentials in their consoles and in Render. (3) Delete the archive, purge history with `git filter-repo --path fast-food-management-system.zip --invert-paths`, force-push, and have every clone re-cloned. (4) Add `*.zip` and `.env*` to `.dockerignore`, rebuild and redeploy the image. (5) Add gitleaks to pre-commit and CI, plus GitHub push protection. (6) `git rm -r --cached` the `dist` trees.
- **Acceptance (testable):** `git log --all -- fast-food-management-system.zip` returns nothing; `gitleaks detect` is clean; a token signed with the old `JWT_SECRET` gets 401; the old Mongo user cannot connect; the new Docker image contains no archive (`docker run ... find / -name '*.zip'` empty); `git ls-files` shows no `dist/`.
- **Tests:** a CI `secret-scan` job (gitleaks) that fails on a planted test secret; a repo-hygiene job that fails if the archive or `dist` returns.
- **Effort:** M (half a day of work plus a coordinated window).
- **Risk:** the history rewrite disrupts every existing clone and fork; rotation logs every user out and invalidates settlement QRs (SEC-07 fixes the QR key next). Coordinate a maintenance window, announce it, and rotate during it.
- **Rollback:** history cannot be "rolled back" safely. Keep a mirror backup of the rewritten repository tag `pre-secret-purge` only for recovery, never re-push it. Old credentials are never restored.

---

### Phase 1 — Launch blockers

#### P1-01 · Verified customer identity and one phone format

- **Apps:** API, customer (web + Android).
- **Findings:** SEC-01, CQ-15. Customer problems #4, #14.
- **Depends on:** P0-01 (rotation first).
- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `apps/api/src/modules/auth/phone-otp.schema.ts`, new `trusted-device.schema.ts`, `apps/api/src/modules/users/user.schema.ts`, `packages/utils/src/phone.ts`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/store/auth.store.ts`, `apps/customer/src/screens/ProfileScreen.tsx`.
- **Approach:** one normaliser (`normalizePakistaniPhone`) is already shared; make it the only validator in checkout, the guest modal and the API DTO (`@Transform` → canonical `+923XXXXXXXXX`, `@Matches(/^\+923\d{9}$/)`). Turn on the existing OTP endpoints by default for a phone seen on a **new device** or after a phone change; issue a 90-day trusted-device token (stored hashed, revocable from Profile). Keep guest checkout for first-time customers with a limited profile (this order only, no history, no saved addresses, no points redemption). If no SMS/WhatsApp provider is configured, fall back to a 4–6 digit customer PIN (owner decision, section 11).
- **Acceptance:** a new device asking for a known phone cannot see orders, addresses or points before a correct code; the same device skips the code for 90 days; `0300-1234567`, `0300 1234567`, `0092...` and `+92 ...` all work in checkout and sign-in; `3001234567` is rejected with a clear message; a wrong code 5 times locks for 15 minutes.
- **Tests:** unit tests for the normaliser; API integration for new device → OTP → verify → history visible, expired code, attempt cap; a customer component test for checkout phone validation.
- **Effort:** M.
- **Risk:** conversion drops when a code is required. Mitigate with trusted devices and a feature flag.
- **Rollback:** set `REQUIRE_CUSTOMER_OTP=false` (the existing switch) and keep the phone-normalisation fix, which is independent.

#### P1-02 · Atomic money path, outbox and reconciliation

- **Apps:** API, admin.
- **Findings:** CQ-08, CQ-09, CQ-10, CQ-11.
- **Depends on:** P0-01.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts`, `order.schema.ts`, `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/modules/menu/menu.service.ts`, `apps/api/src/modules/promos/promos.module.ts`, new `apps/api/src/common/outbox/outbox.service.ts` and `outbox.schema.ts`, new `apps/api/src/jobs/reconciliation.processor.ts`, `apps/admin/src/components/OrderDrawer.tsx`, `apps/admin/src/pages/RidersPage.tsx`.
- **Approach:** wrap delivery finalisation in `session.withTransaction`: conditional update of the order (`PICKED_UP` + assigned rider), `$inc` on the rider ledger and delivery count, loyalty credit, and an outbox row. Process the outbox idempotently for sockets, FCM and analytics. Wrap order creation (stock, counter, order, promo, points) and cancel/reject refunds (stock release, promo refund, points refund) in transactions too; `releaseStock` never flips `isAvailable` (only staff re-enable an 86'd item). Store `cashDiscrepancyPaisa` on the order and show it in the admin drawer with expected vs collected. Add a nightly reconciliation job comparing each rider's delivered totals to the ledger and re-driving stuck outbox rows.
- **Acceptance:** a fault injected between the order write and the ledger write leaves both unchanged and the outbox retries to a correct final state; the ledger equals the sum of delivered orders minus settlements for every rider; cancelling a promo order restores the promo usage and the points; cancelling never re-enables a manually disabled item; the drawer shows a Rs. 50 discrepancy when 950 was collected on a 1,000 order.
- **Tests:** `apps/api/test/integration/delivery-finalisation.int-spec.ts` (including a forced failure), `promo-refund.int-spec.ts`, `stock-release.int-spec.ts`, `reconciliation.int-spec.ts`; an admin component test for the discrepancy line.
- **Effort:** L.
- **Risk:** transactions need a replica set (Atlas is one; local test Mongo must be started as a replica set); write conflicts under concurrency need a retry policy.
- **Rollback:** keep the old non-transactional path behind `USE_ORDER_TX` for one release; the outbox and reconciliation run regardless, so a revert still loses no data permanently.

#### P1-03 · Admin settings and promos that save, and a pinned 15 km radius

- **Apps:** API, admin.
- **Findings:** CQ-01, CQ-02, ST-11.
- **Depends on:** nothing.
- **Files/modules:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/app-config/app-config.module.ts`, `store-settings.schema.ts`, `apps/api/src/modules/promos/promos.module.ts`, `promo.schema.ts`, `packages/shared-types/src/constants.ts`.
- **Approach:** make `otpVerificationRequired` read-only in the admin and remove it from the save payload; it is an owner/operator decision (env), not a daily setting. Rename `maxUses` → `usageLimit` in the form, payload and table. Clamp the DTO to `@Max(MAX_DELIVERY_RADIUS_KM)` and reject any value above 15 in the service, with the admin showing the 15 km value read-only and a note that widening is a business change.
- **Acceptance:** every field on the page saves with 200 and survives a reload; `PATCH /app-config { maxDeliveryRadiusKm: 16 }` returns 400; a promo with `usageLimit: 10` is created and the table shows "3 / 10".
- **Tests:** controller tests with the real `ValidationPipe` for both endpoints; an admin component test that saves every field.
- **Effort:** M.
- **Risk:** low; the only ambiguity is the OTP setting, which the owner decides.
- **Rollback:** pure code revert; no data migration.

#### P1-04 · Server-true checkout totals (quote, loyalty, promo, validation)

- **Apps:** API, customer.
- **Findings:** CQ-03, SEC-08. Customer problems #2, #3.
- **Depends on:** P1-01 for the sign-in-before-promo flow (can be done in parallel).
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/api/src/main.ts`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`, `apps/api/src/modules/promos/promos.module.ts`, `packages/shared-types/src/schemas.ts`.
- **Approach:** send a numeric `redeemPoints` clamped by the server to available points and the order subtotal; remove `enableImplicitConversion` and add explicit `@Type(() => Number)` on the DTOs that need it; add **[new] `POST /v1/orders/quote`** (public, rate-limited) reusing the exact create pricing path and returning a signed 10-minute quote token; checkout displays server numbers; create returns 409 `PRICE_CHANGED` when the quote does not match; applying a promo while signed out opens the sign-in modal inline instead of failing with 401.
- **Acceptance:** with 50 points the server total drops by exactly Rs. 50 and the UI shows the same; a boolean `redeemPoints` payload returns 400; the quote and the created order totals are equal in an integration test; a promo can be applied before placing the order by a first-time guest after the inline sign-in.
- **Tests:** integration test quote == create; DTO unit tests; a checkout component test for the points slider and promo sign-in.
- **Effort:** M.
- **Risk:** removing implicit conversion can expose DTOs that silently relied on it. Audit every numeric query/body field and run the contract e2e suite.
- **Rollback:** the quote endpoint is additive. If needed, checkout falls back to local preview, but the numeric points fix and the DTO audit stay.

#### P1-05 · Auth lifecycle and security hardening (audit, QR key, uploads)

- **Apps:** API, admin, rider, customer.
- **Findings:** SEC-02, SEC-05, SEC-06, SEC-07, SEC-09, SEC-13, SEC-14, SEC-15, SEC-16.
- **Depends on:** P0-01.
- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `refresh-token.schema.ts`, `apps/api/src/modules/users/users.service.ts`, `users.controller.ts`, `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/modules/uploads/uploads.module.ts`, new `apps/api/src/modules/audit/audit.schema.ts` and `audit.service.ts`, `apps/admin/src/pages/RidersPage.tsx`, `CustomersPage.tsx`, the rider/admin/customer profile and login screens.
- **Approach:** add authenticated change-password and forgot/reset-password (delivery via the same SMS/WhatsApp provider or email), revoke all sessions on change; reject self-suspension and suspension of the last active admin; add a `familyId`/`jti` to refresh tokens and revoke the family on reuse with an alert; replace the JWT secret in the settlement QR with `SETTLEMENT_QR_SECRET` (with `kid` rotation); add an append-only `AuditLog` for salary, settlement, suspension, staff creation, settings and menu deletion; HMAC the OTP with a server pepper; add a `jti` to the QR and mark it used; add identifier-based lockout; validate image magic bytes with `file-type`.
- **Acceptance:** a reused rotated refresh token revokes every token in its family and a second login is required; suspending the only admin is rejected; an old settlement QR cannot settle after it is used; audit rows exist for each privileged action; a `.txt` file with `image/png` MIME is rejected.
- **Tests:** auth integration (reset, lockout, family reuse), settlement QR unit (tamper, expiry, reuse), upload unit, audit integration.
- **Effort:** L.
- **Risk:** password reset needs a delivery channel; if none exists, an owner-assisted reset with an audited admin action is the fallback.
- **Rollback:** additive endpoints; the QR secret change needs a transition window where both keys are accepted (accept old for 30 minutes after deploy).

#### P1-06 · Always-on, same-region infrastructure with backups and alerting

- **Apps:** API, deployment, operations.
- **Findings:** PF-01, PF-11, SEC-03, SEC-04 (base), PF-15 (region half).
- **Depends on:** P0-01.
- **Files/modules:** `render.yaml`, Render dashboard, Atlas console, Redis console, `apps/api/src/modules/health/health.module.ts`, new `apps/api/src/common/observability/sentry.ts`, new `docs/operations/restore-drill.md`.
- **Approach:** Render Starter (always on) for the API and a paid Redis tier; put Atlas and Redis in the same region as the API (Singapore, since Render offers it); if Atlas/Redis are elsewhere today, move them and record the regions in `PROJECT.md`. Enable Atlas continuous backups on M10+; set up an external uptime monitor on `/v1/health` with an alert to the owner; add the Sentry DSN configuration (full instrumentation is P2-06).
- **Acceptance:** the API serves a request continuously for 24 h with no cold start; the external monitor checks every minute; an intentional staging outage triggers an alert within 5 minutes; a restore into a scratch cluster succeeded and is recorded with actual RPO/RTO.
- **Tests:** an ops verification script `scripts/check-infra.mjs` (health + region echo) and the written drill record.
- **Effort:** M.
- **Risk:** monthly cost and a maintenance window if Atlas moves.
- **Rollback:** keep the old Atlas cluster readable for 7 days; `render.yaml` is a one-line revert.

#### P1-07 · Shippable Android push and background GPS

- **Apps:** rider, customer (Android).
- **Findings:** ST-04, IN-02.
- **Depends on:** P1-06 (always-on API for reliable sockets).
- **Files/modules:** `apps/rider/android/app/build.gradle`, `apps/customer/android/app/build.gradle`, both `AndroidManifest.xml`, `apps/rider/src/lib/push.ts`, `apps/rider/src/lib/location.ts`, `apps/customer/src/lib/push.ts`, new `.github/workflows/android.yml`, `.gitignore`.
- **Approach:** inject `google-services.json` from a GitHub secret into both Android builds, and fail the build when push is expected but the plugin was skipped. Implement the background geolocation watcher with a foreground service and the correct plugin API; add notification and location permissions; request battery-optimisation exemption with an explanation; test deep links; document the device matrix.
- **Acceptance:** a rider receives an offer push with the app killed; location keeps streaming with the screen off for 30 minutes; tapping a push opens the right order; a customer gets a status push.
- **Tests:** a CI Gradle build that asserts the Google services plugin was applied; a manual device record in `docs/operations/device-matrix.md`.
- **Effort:** M.
- **Risk:** Android vendor battery management kills background work; document per-device settings and test on the riders' actual phones.
- **Rollback:** the web rider app keeps working; disable background GPS only if it is battery-draining, never silently.

#### P1-08 · Live tracking that survives real life

- **Apps:** API, customer, rider.
- **Findings:** IN-01, IN-03, IN-06, IN-09, IN-10, IN-11, IN-13, CQ-12, PF-03. Customer problem #7.
- **Depends on:** P1-02 (OTP finalisation), P1-06.
- **Files/modules:** `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/customer/src/App.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`, new `apps/customer/src/lib/socket.ts`, `packages/shared-types/src/enums.ts`, `apps/customer/src/lib/push.ts`, `packages/shared-types/src/schemas.ts`.
- **Approach:** one app-level socket for the customer; a versioned tracking snapshot (section 3.0); a server-sent offer `expiresAt` from one shared constant (45 s); a presence heartbeat (`lastSeenAt`) and a job that marks riders offline after 3 minutes; remove the WebSocket-only restriction so polling works; a `delivery:unassigned` event; reset `deliveryOtpAttempts` on unassign/re-dispatch; broadcast store config to a customers room; fit the tracking map once; push deep links to `/orders/:id/track`.
- **Acceptance:** with the rider app killed, the admin sees offline within 3 minutes and dispatch stops offering; the offer countdown equals the server deadline; after an API restart the tracking screen reconnects and shows the same status; the map does not re-zoom on GPS ticks; a store-closed change reaches an open customer session within 2 s.
- **Tests:** gateway unit tests (rate limit, rooms, join throttle), a customer tracking component test with a mocked socket, an integration test for presence expiry, a rider sheet unit test for the countdown.
- **Effort:** L.
- **Risk:** socket changes touch all three apps; do it in one branch with the component tests.
- **Rollback:** the snapshot endpoint is additive; keep the old event handling until the new screen is verified.

#### P1-09 · Admin live board and failed-delivery recovery

- **Apps:** API, admin.
- **Findings:** IN-07, IN-08.
- **Depends on:** P1-02 (re-dispatch paths).
- **Files/modules:** `apps/admin/src/pages/DashboardPage.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`, `apps/admin/src/api/queryKeys.ts`.
- **Approach:** a server-side active-order query (one endpoint returning active orders grouped by status with a light projection) instead of `/orders?limit=100`; an Exceptions column for `DELIVERY_FAILED`, stale unassigned `READY` and cash discrepancies; card actions for re-dispatch, unassign, cancel and override, each with a reason.
- **Acceptance:** with 5,000 historical orders every active order is on the board; a failed delivery appears in Exceptions within 1 s and can be re-dispatched from the card; no active order can be hidden by history.
- **Tests:** API integration for the active query; an admin component test for grouping and exceptions.
- **Effort:** M.
- **Risk:** low.
- **Rollback:** keep the old endpoint and switch the page with a query flag.

#### P1-10 · Checkout and account truthfulness

- **Apps:** customer, API.
- **Findings:** IN-04, IN-05. Customer problems #5, #6, #10, #13.
- **Depends on:** P1-01, P1-04.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/components/CartPanel.tsx`, `apps/customer/src/screens/CartScreen.tsx`, `apps/customer/src/screens/ProfileScreen.tsx`, `apps/customer/src/App.tsx`, `apps/api/src/modules/users/users.controller.ts`, `users.service.ts`.
- **Approach:** `PATCH /users/me` before placing an order when the name changed and invalidate the profile query; `GuestSignInModal.onSuccess` passes the authenticated user and the order is built from it; show the pin indicator in amber/red and disable submit outside the radius; keep the idempotency key in `sessionStorage` per payload signature and add the server-side 10-minute duplicate guard; upsert saved addresses by pin + address line (no duplicates); give `CartPanel` the same drift check and store-closed guard as `CartScreen`; make "Clear Saved Data" also clear the cart and recent searches (or change its label to say what it clears).
- **Acceptance:** a name edit survives a reload; a 15.4 km pin is blocked immediately; a timeout + retry + reload creates one order; ordering twice from the same address leaves one saved address; the desktop cart cannot check out while closed.
- **Tests:** checkout and guest-modal component tests, a users API integration test for the address upsert, an orders integration test for the duplicate guard.
- **Effort:** M.
- **Risk:** the duplicate guard could hide a legitimate second order of the same items; scope it to 10 minutes *while the first order is still active* and always return the existing order number so the customer sees what happened.
- **Rollback:** remove the guard; the sessionStorage key is harmless.

#### P1-11 · Customer order states and history

- **Apps:** customer.
- **Findings:** CQ-04, CQ-05, CQ-06, CQ-07, CQ-23 (vehicle display part). Customer problems #1, #8, #9, #11.
- **Depends on:** P2-01 for the shared `isSoldOut` helper? No: the helper can live in `packages/utils` now; P2-01 only cleans up the rest. No dependency.
- **Files/modules:** `apps/customer/src/screens/OrderDetailScreen.tsx`, `OrdersScreen.tsx`, `ProductDetailScreen.tsx`, `ItemDetailContent.tsx`, `TrackOrderScreen.tsx`, `apps/customer/src/screens/menu/MenuRow.tsx`, `FocusMode.tsx`, `AddButton.tsx`, `apps/customer/src/api/queryKeys.ts`, `packages/utils/src`.
- **Approach:** read `order.rating.{foodRating,riderRating,comment}` and disable the form once rated; a real `page` state (50 per page) or an infinite query; one back callback from the product page; a shared `isSoldOut(item)` helper used by every menu surface; remove the phantom `vehicleInfo` line or add the field to the rider projection and schema; show `REJECTED` as terminal; show the restaurant phone after `PLACED`; show the OTP from `PREPARING`; invalidate `myOrders` after cancel.
- **Acceptance:** a submitted rating appears after reload; 120 orders are reachable; add from `/menu/:id` goes back one screen; a stock-0 item shows sold out; a rejected order shows a terminal card; the OTP appears at `PREPARING`.
- **Tests:** component tests for Orders, OrderDetail, ProductDetail and TrackOrder; unit tests for `isSoldOut`.
- **Effort:** M.
- **Risk:** low.
- **Rollback:** trivial per change.

---

### Phase 2 — Public launch (provable quality and boring operations)

#### P2-01 · One API contract and naming cleanup

- **Apps:** API, customer, admin, rider, shared-types.
- **Findings:** ST-03, CQ-17, CQ-18, CQ-21, CQ-23 (API part), CQ-28.
- **Depends on:** P1-03, P1-04 (the contract bugs are fixed first).
- **Files/modules:** `packages/shared-types/src/schemas.ts`, every `apps/api/src/modules/**/*.controller.ts` and `*.dto.ts`, `apps/api/src/modules/riders/riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `apps/api/src/modules/menu/menu.controller.ts`, `apps/*/src/lib/api.ts`, `apps/*/src/**/*.types.ts`.
- **Approach:** finish the shared Zod schemas (auth, menu, order, promo, store settings, rider), convert DTOs with `nestjs-zod` module by module (keep class-validator until each module is migrated), infer frontend types from the schemas instead of hand-declaring them, split the three mixed module files into schema/service/controller/DTO, delete the duplicate `POST /menu` route, adopt canonical names (`usageLimit`, `rider:location` vs `fleet:locations`), and add an eslint `no-explicit-any` budget that fails above the threshold.
- **Acceptance:** renaming a field in the shared schema breaks compilation in every app that uses it; no file above ~400 lines; `any` count ≤ 20; the contract e2e suite is green; the admin, customer and rider builds pass.
- **Tests:** a "contract drift" test that parses committed frontend payload fixtures with the shared schemas; the existing contract e2e; per-module DTO unit tests.
- **Effort:** L.
- **Risk:** `nestjs-zod` compatibility with Nest 10 and the migration churn across three frontends.
- **Rollback:** the migration is per module; class-validator stays until the last module, so a module can revert alone.

#### P2-02 · Test harness and coverage gates

- **Apps:** API, customer, admin, rider, CI.
- **Findings:** CQ-25, CQ-26, CQ-27.
- **Depends on:** P1-02 (the money paths exist to test).
- **Files/modules:** `apps/api/test/integration/*.int-spec.ts`, `apps/api/test/order-lifecycle.e2e-spec.ts`, frontend `*.spec.tsx` files, `apps/api/package.json` (jest config), each frontend's `vite.config.ts`/`package.json`, `.github/workflows/ci.yml`.
- **Approach:** add `mongodb-memory-server` as a replica set (for transactions) and an ephemeral Redis (or an in-memory substitute where Redis is not the subject); write the four money-path integration specs (rider claim under two concurrent accepts, OTP cap and lockout, settlement over-payment, delivery finalisation with a forced failure); write one lifecycle e2e (create → accept → prepare → ready → accept rider → picked up → deliver → assert ledger, loyalty, socket events); add Testing Library specs for Checkout, TrackOrder, Orders, admin StoreAndPromos and the rider offer sheet; add coverage thresholds and run them in CI.
- **Acceptance:** `pnpm --filter @fastfood/api test:integration` and `test:e2e:lifecycle` run in CI; the lifecycle test fails if the ledger or loyalty assertion is wrong; coverage gates pass (API 70/60, frontends 60).
- **Tests:** these *are* the tests.
- **Effort:** L.
- **Risk:** flaky e2e and Mongo version drift; pin the memory-server version and the test timeouts, run the integration suite on one worker where needed.
- **Rollback:** the specs are additive; the coverage gate can start as a warning for one sprint.

#### P2-03 · API and frontend performance

- **Apps:** API, customer, rider, admin.
- **Findings:** PF-02, PF-05, PF-06, PF-07, PF-08, PF-09, PF-10, PF-12, PF-14, PF-15 (round trips), PF-16.
- **Depends on:** P1-06 (region), P2-02 (tests to protect the changes).
- **Files/modules:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, `apps/customer/vite.config.ts`, `apps/customer/index.html`, `apps/customer/capacitor.config.ts`, `apps/api/src/modules/menu/menu.service.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/app.module.ts`, `apps/api/src/redis/redis.service.ts`, `apps/api/src/main.ts`, `apps/api/src/realtime/realtime.gateway.ts`.
- **Approach:** `React.lazy` for the map-heavy routes (`CheckoutScreen`, `TrackOrderScreen`, `ProductDetailScreen`, the rider assignment screen) with Suspense, keeping Recharts on the already-lazy Analytics route; local Inter font; splash hidden on app-ready; Redis menu cache with invalidation; light board DTOs with `.select()`; `bulkWrite` for stock with conditional filters; Redis-backed throttler; prune `memoryLocations` on write; delete the secondary HTTP port; aggregate the read-only order-create pre-checks, use a kitchen counter instead of `countDocuments`, and consume the promo inside the order transaction; batch the admin fleet map (1–2 s), leave order rooms on unmount, throttle `join:order`. For the per-request user read in `jwt.strategy.ts`, keep the database check (it is what makes suspension immediate) and only add a 15 s Redis cache invalidated on suspension if the measured p95 misses the budget.
- **Acceptance:** the budgets in section 2.3 are met; no second port; a socket load test shows bounded fan-out; the order-create round trips are ≤ 8 for a 3-item cart (from 15–21).
- **Tests:** the k6 scenario (P2-05), a socket load script, bundle-size checks.
- **Effort:** L.
- **Risk:** caching can serve a stale menu; invalidation on every admin write plus a 60 s TTL bounds it.
- **Rollback:** each optimisation is behind a small change; the cache can be turned off with one env flag.

#### P2-04 · Search and indexes

- **Apps:** API.
- **Findings:** PF-04, CQ-14.
- **Depends on:** P1-06 (Atlas M10+).
- **Files/modules:** `apps/api/src/modules/menu/menu.service.ts`, `menu.schema.ts`, `apps/api/src/modules/orders/orders.service.ts`, `order.schema.ts`, new `apps/api/atlas-search/menu.json` and `orders.json`.
- **Approach:** create Atlas Search indexes with autocomplete/ngram analysers for menu name/description/category and for order number plus a denormalised customer name/phone on the order; switch the search queries to `$search`; delete the dead `phoneCandidates` branch; drop the unused text index if any regex stays; add the compound `status + createdAt` index for the admin list.
- **Acceptance:** "chick" matches "Chicken Burger"; "1042" matches "FD-1042"; searching by a customer's second phone match still returns their orders; search p95 < 50 ms with 50k orders.
- **Tests:** integration tests for each search case; an index-definition file committed and deployed by a script.
- **Effort:** M.
- **Risk:** Atlas Search needs the paid tier and an index deployment step.
- **Rollback:** keep the regex path behind a feature flag for one release.

#### P2-05 · Load tests and performance budgets

- **Apps:** API, CI.
- **Findings:** PF-13.
- **Depends on:** P2-02, P2-03.
- **Files/modules:** new `tests/load/order-flow.js` (k6), `tests/load/seed.ts`, `tests/load/README.md`, `.github/workflows/load.yml`.
- **Approach:** a scenario that browses, quotes, creates, transitions to READY, accepts as a rider, picks up and delivers, with realistic think time and seeded data; thresholds from section 2.3; nightly against staging; the report is committed as an artefact.
- **Acceptance:** 500 orders/hour for 30 minutes with error rate < 0.1% and all thresholds green.
- **Tests:** the load script itself, plus a small smoke run on every PR (10 orders).
- **Effort:** M.
- **Risk:** load tests on a free/staging DB distort results; run against a staging cluster with the same Atlas tier as production.
- **Rollback:** the workflow is separate from the release pipeline until it is stable.

#### P2-06 · Observability and SLOs

- **Apps:** API, customer, admin, rider.
- **Findings:** SEC-04 (full).
- **Depends on:** P1-06.
- **Files/modules:** `apps/api/src/common/observability/*`, `apps/api/src/main.ts`, `apps/*/src/lib/monitoring.ts`, `docs/operations/monitoring.md`.
- **Approach:** Sentry for the API and all three frontends with `beforeSend` PII scrubbing (phone, address, OTP, tokens); pino JSON logs with request IDs and a redaction list; metrics for order-create/quote latency, 5xx rate, queue depth, socket count, dispatch timeouts; uptime checks; dashboards with SLOs (availability 99.9%, order-create success ≥ 99.5%, tracking update < 2 s p95) and alert routing to the owner.
- **Acceptance:** every 5xx has a request ID and a Sentry event; an intentional staging failure alerts within 5 minutes; no phone/address/OTP appears in an event payload (a test with a fake order proves the scrubber).
- **Tests:** unit tests for the scrubber and the request-ID middleware; an ops check that the alert fires.
- **Effort:** M.
- **Risk:** Sentry quota and PII leakage; sample traces and scrub aggressively.
- **Rollback:** the SDK is initialised from env; remove the DSN to disable.

#### P2-07 · Release engineering and operations documentation

- **Apps:** all, repository, CI.
- **Findings:** ST-01, ST-02, ST-05, ST-06, ST-07, ST-09, ST-10, SEC-10, SEC-11, SEC-12, SEC-17, SEC-18.
- **Depends on:** P0-01, P2-02 (CI gates), P2-05.
- **Files/modules:** `.github/workflows/ci.yml`, new `deploy.yml`, `render.yaml`, new `apps/api/migrations/`, `package.json`, new `.nvmrc`, new `.prettierrc`, new `README.md`, `PROJECT.md`, `apps/*/public/`, `apps/api/.env.example`, `Dockerfile`, `scripts/setup-env.mjs`.
- **Approach:** upgrade to Node 24 LTS (fallback 22 if a native dependency lags) in Docker, CI and engines; add a staging API and static sites with separate Mongo/Redis and a promotion path; adopt `migrate-mongo` with a committed migrations folder and a deploy step; add `pnpm audit --prod`, Dependabot, CodeQL, gitleaks and a Docker build to CI; add CSP/HSTS/X-Frame-Options at the static hosts; prune the production Docker image (`pnpm deploy --prod`, copy only runtime artefacts); fix `.env.example` (development default, no Lahore coordinates, no Twilio prompts); add a one-page README; add favicon/manifest/robots to the web apps; format the `packages/ui` barrel; declare per-package test dependencies; regenerate `PROJECT.md` from the code; remove the obsolete `RIDER_PAYOUT_PAISA` from `render.yaml` and the legacy Lahore/SMS prompts from `scripts/setup-env.mjs`.
- **Acceptance:** every CI gate exists and blocks a merge; a merge to `main` deploys to staging; a migration runs before the API starts; the frontends return the security headers; the Docker image contains no source or dev dependencies; `PROJECT.md` matches the code.
- **Tests:** CI jobs themselves; a header check with `curl -I`; a migration smoke test on staging.
- **Effort:** L.
- **Risk:** many small changes; group them into separate PRs by theme.
- **Rollback:** per workflow/PR.

#### P2-08 · Shared frontend client and multi-tab auth

- **Apps:** customer, admin, rider.
- **Findings:** CQ-13, CQ-19, CQ-20.
- **Depends on:** P2-01 (types), P2-02 (tests).
- **Files/modules:** new `packages/api-client/src/index.ts` (axios factory, refresh single-flight, cross-tab lock, socket factory), `apps/*/src/lib/api.ts`, `apps/*/src/store/auth.store.ts`.
- **Approach:** one axios factory with a token provider and a refresh queue; a `BroadcastChannel`/`localStorage` lock so only one tab refreshes; a short server grace window that returns the rotated token to a second caller; a socket factory; shared Query defaults and query-key factories; remove unused dependencies (`pino`/`pino-pretty`, `@hookform/resolvers`) or wire them; gate the customer UI on `bootStatus`.
- **Acceptance:** two tabs open, one refresh, neither logs out; the three apps import the same client; no unused dependency.
- **Tests:** unit tests for the refresh lock (simulate two tabs), the existing store tests, a build of all three apps.
- **Effort:** M.
- **Risk:** auth regressions; keep the per-app stores as thin wrappers and test the boot path.
- **Rollback:** per app, one at a time (admin first, then rider, then customer).

#### P2-09 · Customer web push and offline shell

- **Apps:** customer web.
- **Findings:** IN-12.
- **Depends on:** P1-07 (push infrastructure), P2-07 (static headers).
- **Files/modules:** `apps/customer/public/sw.js` or a Vite PWA plugin, `apps/customer/src/lib/push.ts`, `apps/customer/index.html`, `apps/customer/vite.config.ts`.
- **Approach:** a service worker with an offline app shell and a menu cache; web push subscription (FCM web push/VAPID); notification click opens `/orders/:id/track`; an opt-in prompt after the first order.
- **Acceptance:** offline reload shows the shell and the last menu; a push about a status change opens the tracking screen; opt-out is possible.
- **Tests:** a Lighthouse PWA check (installable, offline), a push test in Chrome.
- **Effort:** M.
- **Risk:** iOS Safari web push limitations; document what is supported.
- **Rollback:** the service worker can be unregistered; keep it behind a flag until verified.

#### P2-10 · Reporting truth and small cleanups

- **Apps:** API, admin, rider.
- **Findings:** CQ-16, CQ-24.
- **Depends on:** P1-02 (delivery writes `deliveredAt`).
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts`, `order.schema.ts`, `apps/admin/src/pages/AnalyticsPage.tsx`, `apps/rider/src/screens/EarningsScreen.tsx`.
- **Approach:** add `deliveredAt` on delivery and group today/analytics by it; fix the rider earnings label or the data it shows; simplify order-number recovery into one documented `ensureCounter()`.
- **Acceptance:** an order placed at 23:50 and delivered at 00:10 counts on the delivery day; the week label matches the numbers; a unit test covers the cold-start counter.
- **Tests:** analytics integration test, a counter unit test.
- **Effort:** S.
- **Risk:** none.
- **Rollback:** trivial.

---

### Phase 3 — Market-leading (after 10/10)

These packages are not needed to score 10/10. They are included because the task asks for the full platform, and each one is the simplest version that adds real value.

#### P3-01 · Fleet snapshot, smarter dispatch and rider shifts

- **Apps:** API, admin, rider.
- **Findings:** none (extends PF-16 and IN-10 into a feature).
- **Depends on:** P1-08 (presence), P2-03 (socket batching).
- **Approach:** batched fleet map on the admin, nearest idle rider assignment with a per-rider offer queue, shift start/end with a summary, and a live ETA per rider.
- **Acceptance:** the nearest idle rider gets the offer; a rider never has two offers or two active orders; admins see shifts and idle time.
- **Tests:** dispatch unit tests with a fake clock; an admin component test.
- **Effort:** L. **Risk:** fairness and edge cases when no rider is near; keep the broadcast fallback.
- **Rollback:** keep the current broadcast dispatch behind a flag and switch back if assignments starve.

#### P3-02 · Online payments behind a provider abstraction

- **Apps:** API, customer, rider, admin.
- **Findings:** none (explicitly a later item).
- **Depends on:** the Phase 2 go-live (payments are a later item).
- **Approach:** a `PaymentProvider` interface (initiate, verify, refund, webhook), one provider first (JazzCash/Easypaisa/card), keep COD as the default, mark prepaid orders paid and pay riders a separate commission (never mix prepaid money into the COD ledger).
- **Acceptance:** the fake provider pays and refunds in tests; every COD regression test stays green; a prepaid delivery collects zero cash.
- **Tests:** provider contract tests, a webhook signature test, a COD regression suite.
- **Effort:** L. **Risk:** reconciliation and webhook security; do it only after Phase 2 is stable.
- **Rollback:** the provider is a module behind a checkout flag; COD is never removed.

#### P3-03 · Kitchen printing bridge and KOT pipeline

- **Apps:** admin, kitchen.
- **Findings:** none.
- **Depends on:** P1-09 (order actions and printer-friendly tickets).
- **Approach:** a local ESC/POS bridge with retry, a printed marker on the order (no duplicate tickets), and a reprint action.
- **Acceptance:** an accepted order prints exactly one ticket even after a retry; a reprint is marked.
- **Tests:** unit for the ticket formatter; a manual printer test record.
- **Effort:** M. **Risk:** printer hardware variance; support two common models.
- **Rollback:** printing is optional; the browser print dialog remains.

#### P3-04 · Scale playbook (documentation only)

- **Apps:** none.
- **Findings:** none.
- **Depends on:** nothing (documentation).
- **Approach:** `docs/operations/scale-playbook.md` describing what changes if the business opens a second branch (a `Branch` collection, delivery zones, per-branch menu/hours), how to run two API instances (shared Redis cache, throttler and socket adapter are already required by the plan), and what to measure first (kitchen prep time and rider round-trip time, since the review shows the fleet and kitchen are the real limits, not the API). This does **not** change the pinned single-restaurant rule.
- **Acceptance:** a costed, documented plan; no code change now.
- **Effort:** S.
- **Rollback:** none needed (documentation only).
