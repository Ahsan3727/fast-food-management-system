---

## 5. Work packages

### 5.0 Already fixed at this commit: do not redo

The review's Appendix A is authoritative. These items are fixed in code and must not be planned again: customer delivery-OTP display (controller returns `{ otp }`, tracking parses it including `READY`); rider creation 500 (conflicting Mongo operators); refresh race on reload within one tab (single-flight; the multi-tab case remains, CQ-13); admin menu edit 100× prices; `READY` without Redis; offline riders receiving offers and the wrong dispatch payload fields; admin socket CORS/reconnect; order-number cold start; global throttler on WebSockets; customer push tap deep link and nested-route reload. The remaining multi-tab refresh race, the Android push configuration and the Render free plan are **not** fixed (CQ-13, IN-02/ST-04, PF-01).

### Phase 0 · Emergency: secrets

#### P0-01 · Purge and rotate leaked credentials
**Apps:** repo, ops · **Effort:** M · **Depends on:** none
**Files:** `fast-food-management-system.zip` (remove from tree and history), `.dockerignore`, `.gitignore`, deployment secrets (Render dashboard / Atlas / Cloudinary / Redis console), `SECURITY.md` (new rotation log).
**Closes:** SEC-19 (the archive part of CQ-22/ST-08 is completed in P2-14).
**Approach:** delete the archive from the working tree; purge it from history with `git filter-repo --path fast-food-management-system.zip --invert-paths` on a coordinated maintenance window and force-push; have everyone re-clone. Treat every value in it as live: rotate the Mongo user password, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Cloudinary key/secret and Redis credentials. Add the archive pattern to `.dockerignore`, rebuild and redeploy the API image so no built image carries it. Record what was rotated, when and where (never the values).
**Acceptance:** `git ls-files` and `git log --all -- fast-food-management-system.zip` are empty; all five credentials rotated and the old ones revoked; a fresh clone contains no archive; the deployed image contains no archive (`docker run ... find / -name '*.zip'`); all staff re-logged in.
**Tests:** a CI check `git ls-files | grep -E '\.zip$|/dist/'` fails the build; a gitleaks run on full history is green.
**Risk:** history rewrite breaks clones and open PRs; rotation logs every user out and invalidates settlement QRs (fixed by P0-03 first). **Rollback:** keep the old repo as a read-only mirror until the new one is verified; never restore the archive.

#### P0-02 · Stop secrets from coming back
**Apps:** repo, CI · **Effort:** S · **Depends on:** P0-01
**Files:** `.github/workflows/ci.yml`, `.pre-commit-config.yaml` (new), `apps/*/.env.example`, `scripts/setup-env.mjs`.
**Closes:** SEC-18.
**Approach:** add gitleaks (or trufflehog) to CI with `--redact`, a pre-commit hook, and GitHub push protection; make `.env.example` default to `NODE_ENV=development` and document production overrides; remove legacy SMS/Twilio prompts and the Lahore `VITE_RESTAURANT_LAT/LNG` writes from `setup-env.mjs` (ST-05 overlaps); update the secret list in `PROJECT.md` by name only.
**Acceptance:** a deliberately fake secret in a branch fails CI; `.env.example` contains no production default; no example file references a real origin or coordinate.
**Tests:** CI job `secret-scan`; a small script test that `.env.example` keys match the Joi schema.
**Risk:** false positives slow PRs; tune the allowlist. **Rollback:** remove the hook, keep the CI job.

#### P0-03 · Separate secrets for OTP hashing and settlement QR
**Apps:** api · **Effort:** S · **Depends on:** P0-01
**Files:** `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/auth/phone-otp.schema.ts`, `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/app.module.ts` (Joi env schema), `render.yaml`.
**Closes:** SEC-07, SEC-13.
**Approach:** add `OTP_PEPPER` and `SETTLEMENT_QR_SECRET` to the Joi-validated env (≥ 32 chars). Hash OTP codes with `HMAC-SHA256(pepper, code)` instead of plain SHA-256, keeping the attempt cap. Sign the settlement QR with `SETTLEMENT_QR_SECRET` and support verifying the previous key during a rotation window (`SETTLEMENT_QR_SECRET_OLD`, expiry 30 min). Customer delivery OTPs and rider-auth OTPs share the helper.
**Acceptance:** rotating `JWT_SECRET` no longer invalidates settlement QRs; a DB dump alone cannot brute-force an OTP in seconds; old QR tokens still verify for 30 min after rotation.
**Tests:** `apps/api/src/modules/auth/auth.service.spec.ts` (hash not equal to plain sha256, pepper changes hash), `apps/api/src/modules/riders/riders.module.spec.ts` (QR signed with the new secret, old secret accepted until expiry).
**Risk:** a missing env var breaks auth/settlement at boot; Joi must fail fast and the deploy docs must list both keys. **Rollback:** restore the previous signing key and redeploy; OTP hashes have no migration because codes are short-lived.

### Phase 1 · Launch blockers

#### P1-01 · Admin store settings save and the pinned 15 km radius
**Apps:** admin, api · **Effort:** S · **Depends on:** none
**Files:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/modules/app-config/store-settings.schema.ts`, `packages/utils/src/restaurant.ts`.
**Closes:** CQ-01, ST-11.
**Approach:** decide one owner for `otpVerificationRequired` (recommended: keep it in `StoreSettings` + DTO and use it in `isOtpRequired()`; remove it from the form until it is real). Clamp `maxDeliveryRadiusKm` to `@Max(MAX_DELIVERY_RADIUS_KM)` (15) and show the value as pinned in the admin UI with an explanation. Keep `whitelist`/`forbidNonWhitelisted`.
**Acceptance:** every field on the settings screen saves with HTTP 200; a 16 km payload returns 400; the customer and API both still accept a 14.9 km Chiniot pin.
**Tests:** `apps/api/src/modules/app-config/app-config.spec.ts` with the real `ValidationPipe` (16 km rejected, 15 accepted); admin component test that submits the exact form payload and expects success.
**Risk:** staff rely on a wider radius; the owner must confirm 15 km (it is the stated business rule). **Rollback:** revert the DTO; the stored setting is unchanged.

#### P1-02 · Promo contract end to end
**Apps:** admin, api · **Effort:** S · **Depends on:** none
**Files:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/promos/promos.module.ts`, `apps/api/src/modules/promos/promo.schema.ts`.
**Closes:** CQ-02.
**Approach:** rename form state, payload and table to `usageLimit`; return `usedCount` and `usageLimit` from the list endpoint; show the remaining uses. Keep `maxUses` out of the codebase (see CQ-28).
**Acceptance:** creating a capped promo succeeds and the table shows `used / limit`; a promo with no limit shows unlimited.
**Tests:** `apps/admin/src/pages/StoreAndPromosPage.spec.tsx`; a promos controller test with the global pipe.
**Risk:** none beyond the UI rename. **Rollback:** revert the commit.

#### P1-03 · Loyalty redemption end to end
**Apps:** customer, api · **Effort:** S · **Depends on:** none
**Files:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/main.ts`.
**Closes:** CQ-03, SEC-08.
**Approach:** send a numeric `redeemPoints` (available points, or a customer-editable amount capped by balance and subtotal); remove `enableImplicitConversion` and add explicit `@Type(() => Number)` where numbers arrive as strings; the checkout breakdown shows the server-calculated total (add a `POST /v1/orders/quote` or reuse the validation endpoint if a preview is needed before submit).
**Acceptance:** a 50-point redemption reduces the server total by exactly Rs. 50 and the preview equals the response; `true` is rejected with 400; a redemption above the balance is rejected.
**Tests:** `apps/customer/src/screens/CheckoutScreen.spec.tsx` (50 points → Rs. 50), API DTO test (`true` rejected, `"50"` coerced only where declared).
**Risk:** removing implicit conversion can break other DTOs that relied on it; grep for numeric query params and add `@Type` first. **Rollback:** restore the pipe option; the loyalty fix is independent.

#### P1-04 · Atomic delivery finalisation and visible cash discrepancy
**Apps:** api, admin, rider · **Effort:** M · **Depends on:** P1-05
**Files:** `apps/api/src/modules/orders/orders.service.ts` (`deliver`, `adminDeliverOverride`, `finalizeDeliverySideEffects`), `apps/api/src/modules/riders/riders.module.ts` (`recordDelivery`), `apps/api/src/modules/users/users.service.ts` (loyalty), `apps/admin/src/components/OrderDrawer.tsx`, rider delivery screen.
**Closes:** CQ-11, CQ-09.
**Approach:** wrap order status, rider ledger entry and loyalty credit in one Mongo session/transaction (Atlas is a replica set); keep the OTP compare-and-set inside it. If a transaction is impossible for a step, write an outbox record in the same update and let an idempotent worker (BullMQ) process it. Give each ledger entry a unique `orderId + type` key so retries cannot double-credit. Admin drawer and rider app read `order.cashDiscrepancyPaisa` and show expected vs collected.
**Acceptance:** a simulated failure after the order update leaves no delivered order without a ledger entry (or the outbox retries to success); a duplicate deliver call credits once; the drawer shows a discrepancy of exactly the difference.
**Tests:** `apps/api/src/modules/orders/orders.finalisation.integration.spec.ts` (real Mongo replset, injected failure, retry, idempotency).
**Risk:** transactions add write conflicts under load; use retry with jitter and keep the transaction short. **Rollback:** keep the outbox path (it degrades to today's behaviour only if the worker is disabled).

#### P1-05 · Money-path integration tests, lifecycle e2e and coverage gate
**Apps:** api · **Effort:** M · **Depends on:** none (runs first)
**Files:** `apps/api/package.json` (add `mongodb-memory-server`), `apps/api/src/modules/orders/*.integration.spec.ts` (new), `apps/api/src/modules/riders/riders.settlement.integration.spec.ts` (new), `apps/api/test/order-lifecycle.e2e-spec.ts` (new), `apps/api/test/jest-e2e.json`, `.github/workflows/ci.yml`.
**Closes:** CQ-25, CQ-26 (feeds CQ-27).
**Approach:** use `MongoMemoryReplSet` (transactions need a replset) with a pinned Mongo version. Cover four paths against real Mongo semantics: two concurrent rider accepts (one wins), OTP attempt cap and lockout, settlement over-payment (`$gte`), and delivery finalisation under an injected failure. The lifecycle e2e boots the real services against ephemeral Mongo/Redis and walks create → kitchen → rider accept → OTP deliver, asserting the ledger, loyalty and emitted socket events. Add `--coverage` with thresholds (lines 60 to start; raised to 80 in P2-19).
**Acceptance:** the four specs fail on the current code where a mock would pass (the finalisation one must reproduce the crash window) and pass after P1-04; CI runs them in under 10 minutes.
**Tests:** these are the tests.
**Risk:** Mongo binary download and flakiness in CI; cache the binary and pin the version. **Rollback:** none needed; the specs are additive.

#### P1-06 · Always-on hosting in one region with paid Redis
**Apps:** ops · **Effort:** S · **Depends on:** owner decision on region (Section 11)
**Files:** `render.yaml` (`plan`, `region`), provider consoles (Atlas, Redis), `PROJECT.md` deployment section, `docs/latency-budget.md` (new).
**Closes:** PF-01, PF-11 (region part of PF-15).
**Approach:** Render Starter (or Fly/Railway equivalent) always-on; confirm the Atlas and Redis regions in their consoles and document them; put API, Mongo and Redis in one region. If the data services are already Singapore, stay in Singapore; if not, evaluate moving all three to Mumbai (decision in Section 11). Keep the health check. Record the measured RTT from Chiniot to the chosen region.
**Acceptance:** the API never sleeps (a request after 30 idle minutes responds in < 1 s); the region is written in `PROJECT.md`; Redis has no free-tier request cap in use (queue depth and connection count monitored).
**Tests:** an uptime monitor (P1-08) with a 1-minute check; a cold-start measurement recorded before/after.
**Risk:** monthly cost; a region move has a maintenance window. **Rollback:** switch the plan back; the region change needs a data migration plan.

#### P1-07 · Backups and a restore drill
**Apps:** ops · **Effort:** M · **Depends on:** P1-06
**Files:** Atlas cluster tier settings, `docs/runbook-restore.md` (new), optional `scripts/backup-mongo.ps1` if a self-managed dump is chosen.
**Closes:** SEC-03.
**Approach:** Atlas M10+ with continuous backups (or a nightly `mongodump` to object storage with a 30-day retention), plus a documented restore procedure. Perform one real restore into a scratch database, verify order/user/ledger counts against production at the same timestamp, and record the drill (date, duration, counts) in the runbook.
**Acceptance:** restore completed in a drill within the target RTO (propose 4 h) and RPO (propose 15 min with continuous backups); the runbook has the exact commands.
**Tests:** the drill itself, plus a quarterly reminder in the runbook.
**Risk:** backup cost; restore mistakes overwrite production, so the drill always restores to a new database. **Rollback:** n/a.

#### P1-08 · Observability baseline
**Apps:** api, customer, admin, rider · **Effort:** M · **Depends on:** none
**Files:** `apps/api/src/main.ts`, `apps/api/src/common/all-exceptions.filter.ts`, `apps/api/src/app.module.ts`, `apps/*/src/main.tsx`, `apps/*/package.json` (Sentry), `render.yaml` (uptime check).
**Closes:** SEC-04.
**Approach:** wire the already-installed pino with request IDs and JSON logs; add Sentry to the API and the three frontends with PII scrubbing (`beforeSend` removes phone, address, name, tokens), environment tags and release versions; set an external uptime check on `/v1/health` with an on-call email/WhatsApp alert; add basic counters (requests, 5xx, latency p50/p95, BullMQ queue depth, socket connections) exposed at `/v1/metrics` (protected) or shipped to the provider.
**Acceptance:** a deliberate 500 appears in Sentry with a request ID within 1 minute; killing the API pages the operator within 5 minutes; logs contain no phone number or token.
**Tests:** a scrubbing unit test; a documented "chaos check" (stop the service for 3 minutes in staging).
**Risk:** Sentry quota and PII leakage; scrub and sample. **Rollback:** remove the SDK; logs remain.

#### P1-09 · Auth lifecycle
**Apps:** api, admin, customer, rider · **Effort:** M · **Depends on:** P1-10 (shared phone/identity helper)
**Files:** `apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts`, `refresh-token.schema.ts`, `apps/api/src/modules/users/users.service.ts`, `users.controller.ts`, admin profile/staff pages, rider profile.
**Closes:** SEC-02, SEC-05, SEC-06, SEC-15.
**Approach:** add authenticated `POST /auth/change-password` (revoke all refresh tokens) and `POST /auth/forgot-password` + `POST /auth/reset-password` (single-use token by SMS/email, rate-limited, 15 min TTL). Add token family/`jti` to refresh tokens: on reuse of a rotated token, revoke the whole family and write a security alert. Reject suspending yourself or the last active admin. Add per-account exponential backoff (e.g. 5 failures → 30 s, 10 → 5 min) on top of per-IP limits.
**Acceptance:** a forgotten password can be reset end to end; reuse of an old refresh token logs out the family and creates an alert; the last admin cannot be suspended; a distributed wrong-password attack slows down.
**Tests:** `auth.service.spec.ts` (family revocation, reset token single use), users service test (last-admin guard), admin UI test for the reset form.
**Risk:** forgot-password needs an SMS/email provider (owner decision); until then, admin-driven reset for staff is the fallback. **Rollback:** disable the new endpoints via a feature flag; the family field is additive.

#### P1-10 · Verified customer identity and one phone normaliser
**Apps:** api, customer · **Effort:** M · **Depends on:** Section 11 decision D1
**Files:** `apps/api/src/modules/auth/auth.service.ts` (`guestSignIn`, `findOrCreateCustomer`, OTP verify), `auth.controller.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/components/GuestSignInModal.tsx`, `packages/utils/src/phone.ts`.
**Closes:** SEC-01, CQ-15 (customer problems #4 and #14).
**Approach:** first order: guest sign-in stays but returns a limited profile. Returning customer or any request to history/addresses/points: require proof of phone ownership (SMS/WhatsApp OTP via the existing `/auth/otp/*`, or a PIN, or a trusted-device token; see D1). One `normalizePakistaniPhone` used by checkout, the modal and the API, validated as canonical `+923XXXXXXXXX`; the checkout regex is removed. Rate-limit OTP request/verify per phone and per IP; cap attempts.
**Acceptance:** a fresh browser with someone else's phone cannot read orders/addresses/points without the code/PIN; any accepted format signs in and checks out identically; a 10-digit number is rejected everywhere with the same message.
**Tests:** `apps/api/src/modules/auth/auth.service.spec.ts` (returning customer requires verification, first order does not), `apps/customer/src/screens/CheckoutScreen.spec.tsx` (phone formats), an e2e "takeover attempt" case.
**Risk:** conversion drop; measure before/after and keep a limited guest path (Section 11). **Rollback:** feature flag `REQUIRE_CUSTOMER_OTP` (already exists conceptually) to return to guest-only.

#### P1-11 · Rider dispatch and presence hardening
**Apps:** api, rider, admin · **Effort:** M · **Depends on:** none
**Files:** `apps/api/src/modules/orders/orders.service.ts` (dispatch, accept, unassign), `apps/api/src/modules/riders/riders.module.ts` (rider schema: `lastSeenAt`), `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/jobs/rider-dispatch.processor.ts`, `apps/rider/src/screens/DashboardScreen.tsx`, `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/rider/src/lib/socket.ts`, `apps/admin/src/pages/DashboardPage.tsx`.
**Closes:** IN-03, IN-10, IN-11, CQ-12.
**Approach:** send `expiresAt` in the offer and use it in the sheet; reset `deliveryOtpAttempts` and rotate the OTP on unassign/re-dispatch; track `lastSeenAt` from socket ping + GPS and sweep riders offline after 3 minutes (not while on an active delivery); join/leave `riders:available` in `setOnlineStatus`; remove `transports: ['websocket']` from the server so clients can fall back to polling; emit `delivery:unassigned` instead of a fake `CANCELLED`.
**Acceptance:** the countdown matches the server; a rider who kills the app is marked stale/offline within 3 minutes and stops receiving offers; a re-dispatched order accepts a new OTP immediately; a client on a WebSocket-blocking network connects via polling.
**Tests:** API unit test for the OTP reset filter; gateway test for the offline sweep; rider component test for the countdown.
**Risk:** force-offlining a rider mid-delivery; guard with the active-order flag. **Rollback:** disable the sweep with a config flag.

#### P1-12 · Android push and background GPS that actually ship
**Apps:** customer, rider, CI · **Effort:** S (plus device testing) · **Depends on:** none
**Files:** `apps/customer/android/app/build.gradle`, `apps/rider/android/app/build.gradle`, `apps/*/android/app/src/main/AndroidManifest.xml`, `.github/workflows/ci.yml` (inject `google-services.json` from a secret), `apps/rider/src/lib/location.ts`, `apps/rider/src/lib/push.ts`, `apps/customer/src/lib/push.ts`.
**Closes:** ST-04, IN-02.
**Approach:** supply `google-services.json` from a CI secret at build time (never committed); fail the build if the plugin was skipped while `ENABLE_PUSH=true`; verify FCM registration, tap deep link, and the background geolocation watcher on physical devices (Android 10, 12, 14) with the app killed and the screen off; document the device matrix.
**Acceptance:** a rider receives an offer with the app killed, and location keeps streaming for a 20-minute delivery with the screen off; a customer receives a status push and lands on tracking.
**Tests:** manual device checklist recorded in the release doc; a CI build that asserts the plugin was applied.
**Risk:** Android OEM battery killers; document per-device settings. **Rollback:** ship the build without push (the plugin condition stays).

#### P1-13 · Checkout truth: identity, pin radius, promo sign-in, idempotency
**Apps:** customer, api · **Effort:** M · **Depends on:** P1-10
**Files:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/store/auth.store.ts`, `apps/customer/src/lib/api.ts`, `apps/customer/src/screens/CartScreen.tsx`.
**Closes:** IN-04, IN-05 (customer problems #3, #5, #6, #13).
**Approach:**
- Pin indicator checks the configured radius live and turns red outside it; Place Order disabled; the rounded-distance message never says "15 km away, max 15 km".
- `PATCH /users/me` when the name changed before placing the order; the guest modal returns the authenticated user and the order payload is rebuilt from it.
- Promo **Apply** opens sign-in first when unauthenticated.
- Idempotency key persisted with the payload hash in `localStorage`/`sessionStorage`; reused after reload/timeout for the same payload; cleared on success.
- On a timeout, show "We are checking your order…" and poll `GET /orders/my` for the latest order instead of resubmitting blindly.
**Acceptance:** editing the name in checkout survives a reload; changing phone in the modal never places an order under the old phone; a pin at 16 km shows red and is blocked; a guest can apply a promo after signing in; a 15 s timeout followed by a reload and retry creates exactly one order.
**Tests:** `CheckoutScreen.spec.tsx` (radius, phone, idempotency key reuse), an API test for the persisted key returning the same order.
**Risk:** stale keys can return an old order; key the storage by payload hash and user id. **Rollback:** remove persistence and keep in-memory keys.

#### P1-14 · Transactional order create/cancel and promo reservation
**Apps:** api · **Effort:** M · **Depends on:** P1-05
**Files:** `apps/api/src/modules/orders/orders.service.ts` (`create`, cancel, reject), `apps/api/src/modules/menu/menu.service.ts` (`reserveStock`, `releaseStock`), `apps/api/src/modules/promos/promos.module.ts` (`consume`, add `refund`).
**Closes:** CQ-10.
**Approach:** consume the promo atomically with the order write (conditional update inside the transaction) and refund on cancel/reject exactly once (a `promoRefunded` flag or ledger); enforce `usedBy.<user> < perUserLimit` in the filter; move stock reservation and loyalty debit into the same transaction where practical, otherwise the outbox from P1-04.
**Acceptance:** concurrent orders cannot exceed `usageLimit` or the per-user limit; cancel restores exactly one use; a failed order leaves no promo or stock consumed.
**Tests:** integration spec with two concurrent creates against one capped promo and one per-user promo.
**Risk:** transaction contention; retry with backoff and short sessions. **Rollback:** keep the pre-transaction path behind a config flag.

### Phase 2 · Public launch

#### P2-01 · Generated API contract and typed client
**Apps:** api, customer, admin, rider · **Effort:** L · **Depends on:** P1-01, P1-02, P1-03 (so the contract reflects fixed behaviour)
**Files:** `apps/api/package.json` (`@nestjs/swagger`), `apps/api/src/main.ts`, all `*.controller.ts`/`*.dto.ts` decorators, `packages/api-client` (new), frontend imports.
**Closes:** ST-03.
**Approach:** decorate the 42 DTOs and controllers, generate `openapi.json` at build, generate a typed client into `packages/api-client`, and migrate the frontends one at a time (admin first because it owns two of the four contract bugs). Fail CI when `openapi.json` differs from the committed one and when a frontend declares a duplicate response type.
**Acceptance:** changing a DTO field breaks the typecheck of the consuming screen; the four historical contract bugs would be compile errors; the cURL docs are published at `/v1/docs` (protected in production).
**Tests:** a CI drift check; one frontend test per migrated app using the generated types.
**Risk:** churn across three frontends; adopt incrementally and keep the contract e2e suite. **Rollback:** per-app revert to hand-written types; the spec remains.

#### P2-02 · Customer order-loop correctness
**Apps:** customer · **Effort:** M · **Depends on:** none
**Files:** `apps/customer/src/screens/OrderDetailScreen.tsx`, `OrdersScreen.tsx`, `ProductDetailScreen.tsx`, `ItemDetailContent.tsx`, `apps/customer/src/screens/menu/{MenuRow,FocusMode,AddButton}.tsx`, `apps/api/src/modules/menu/menu.service.ts`.
**Closes:** CQ-04, CQ-05, CQ-06, CQ-07, CQ-08 (customer problems #1, #8, #9, the history half of #11).
**Approach:** read `order.rating.*` and disable the form once rated; real page cursor for order history (50 per page); one callback for Product Detail add; shared `isSoldOut` helper used everywhere (and show sold-out items in search with a chip, or keep excluding them consistently and document it); `releaseStock` must not re-enable a manually disabled item (track `autoSoldOut`).
**Acceptance:** a rated order shows stars and no second submit; the 51st order is reachable; adding from `/menu/:id` goes back once; a `stockCount: 0` item shows Sold out and no active `+`; cancelling an order does not re-enable an intentionally disabled item.
**Tests:** `OrderDetailScreen.spec.tsx`, `OrdersScreen.spec.tsx`, `menu.utils.spec.ts`, `menu.service.spec.ts`.
**Risk:** low. **Rollback:** per-file revert.

#### P2-03 · Tracking screen edge cases and one app-level socket
**Apps:** customer · **Effort:** M · **Depends on:** P1-12
**Files:** `apps/customer/src/App.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`, `apps/customer/src/lib/socket.tsx` (new context), `packages/shared-types/src/enums.ts`.
**Closes:** IN-09, PF-03, the tracking half of customer problem #11 and CQ-23.
**Approach:** one socket created at app level and shared through context, with room re-join on reconnect and token refresh; `REJECTED` terminal; restaurant phone link after `PLACED`; show the rider's real projected fields (or remove `vehicleInfo`); OTP visibility driven by server data; map fits once then follows the rider.
**Acceptance:** only one socket connection per customer tab; after airplane mode the tracking resumes without a reload; rejected shows a terminal banner; the map does not jump on every GPS update.
**Tests:** `TrackOrderScreen.spec.tsx` with a mocked socket (reconnect, terminal, OTP).
**Risk:** refactor touches app boot; covered by tests. **Rollback:** keep the old screen behind a route flag briefly.

#### P2-04 · Live board exceptions, unassign event and ledger/settlement UX
**Apps:** api, admin, rider · **Effort:** M · **Depends on:** P1-04, P1-11
**Files:** `apps/api/src/modules/orders/orders.service.ts` + `orders.controller.ts` (`GET /orders/board`), `apps/admin/src/pages/DashboardPage.tsx`, `apps/admin/src/components/OrderDrawer.tsx`, `apps/admin/src/pages/RidersPage.tsx` + settlement dialogs, `apps/rider/src/screens/EarningsScreen.tsx`.
**Closes:** IN-06, IN-07, IN-08.
**Approach:** server-side board endpoint grouped by lane with a slim projection and an exceptions lane; `delivery:unassigned` event; admin cash drawer shows expected/collected/discrepancy and blocks settlement until resolved; rider earnings show real settled vs unsettled and the correct period label.
**Acceptance:** a `DELIVERY_FAILED` order appears in exceptions within 15 s; an order is never missing from the board because of history size; the old rider gets a clear unassigned notice; settlement of a rider with a discrepancy requires an explicit reason.
**Tests:** API board query test; admin board component test; rider earnings test.
**Risk:** medium, touches money UI. **Rollback:** keep the old board query behind a flag.

#### P2-05 · Push store-config updates to customers
**Apps:** api, customer · **Effort:** S · **Depends on:** none
**Files:** `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/realtime/realtime.gateway.ts`, `apps/customer/src/App.tsx`.
**Closes:** IN-01.
**Approach:** join every customer socket to a `customers` room (or emit to all sockets) and emit `store:config:updated` there as well as to `restaurant:main`; the customer invalidates the app-config query on the event. Optionally send a data-only FCM for background sessions.
**Acceptance:** an admin toggling "closed" updates an open customer app within 2 s.
**Tests:** gateway unit test for room membership; customer listener test.
**Risk:** event storms are not an issue at this scale. **Rollback:** remove the extra emit.

#### P2-06 · Push deep links and web push/service worker
**Apps:** customer, rider, admin? · **Effort:** M · **Depends on:** P1-12
**Files:** `apps/customer/src/lib/push.ts`, `apps/rider/src/lib/push.ts`, `apps/customer/public/sw.js` (new), `apps/customer/vite.config.ts` (PWA manifest), `apps/api/src/modules/notifications/notifications.service.ts`.
**Closes:** IN-12, IN-13.
**Approach:** deep-link active-order notifications to `/orders/:id/track`; add a service worker with an app-shell cache and web push (VAPID via FCM) for the customer web app; register the subscription through the existing `fcm-token` pattern (or a new `web-push` endpoint).
**Acceptance:** a web customer gets a push and lands on tracking; the app opens offline with the cached shell; rider taps go to the assigned order.
**Tests:** push payload unit test; Lighthouse PWA installability check.
**Risk:** web push permissions UX; ask after the first order. **Rollback:** feature flag to disable web push.

#### P2-07 · Frontend startup performance
**Apps:** customer, rider · **Effort:** S · **Depends on:** none
**Files:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, both `vite.config.ts`, `apps/*/index.html`, `apps/*/capacitor.config.ts`.
**Closes:** PF-02, PF-12.
**Approach:** `React.lazy` every heavy route (checkout, tracking, assignment) with a Suspense fallback; never preload the Leaflet `maps` chunk; bundle Inter locally; hide the splash when the app is ready instead of a fixed 2 s.
**Acceptance:** the maps chunk is fetched only when a map screen opens; customer first-screen JS ≤ 185 KB gzip (budget thereafter enforced in P2-18); offline startup renders the shell with the local font.
**Tests:** bundle budget check in CI; a Lighthouse run.
**Risk:** lazy boundaries can flash; use a skeleton fallback. **Rollback:** revert per route.

#### P2-08 · Menu cache, search indexes and list projections
**Apps:** api · **Effort:** M · **Depends on:** none
**Files:** `apps/api/src/modules/menu/menu.service.ts`, `menu.schema.ts`, `apps/api/src/modules/orders/orders.service.ts` (admin list).
**Closes:** PF-04, PF-05, PF-06.
**Approach:** Redis cache of menu/categories for 30–60 s with invalidation on admin writes; decide substring search strategy (Atlas Search with autocomplete is recommended; keep regex + drop the unused text index if deferred); add `.select()` projections and a slim board DTO for orders.
**Acceptance:** menu p95 ≤ 80 ms cached and a cache hit does not touch Mongo; a mid-string search ("1042") still finds the order; the admin board payload drops the heavy fields.
**Tests:** menu service cache-hit/invalidate test; admin list projection test.
**Risk:** stale menu after an admin edit; invalidate on every write and use a short TTL. **Rollback:** disable the cache with a flag.

#### P2-09 · Order-create round trips and latency budget
**Apps:** api · **Effort:** M · **Depends on:** P1-06, P2-08
**Files:** `apps/api/src/modules/orders/orders.service.ts` (`create`), `apps/api/src/modules/menu/menu.service.ts` (`reserveStock`), `docs/latency-budget.md`.
**Closes:** PF-15, PF-07.
**Approach:** one aggregation for the read-only pre-checks; one `bulkWrite` for stock reservation including the availability clear and a compensating release; a cached menu; replace `countDocuments` for the kitchen queue with a maintained counter; consume the promo in the order transaction (P1-14); add per-endpoint p50/p95 histograms and the CI budget.
**Acceptance:** a 3-item order with a promo and points uses ≤ 12 DB round trips (from 15–21); server p95 ≤ 250 ms in-region under the load test.
**Tests:** a round-trip counter in the integration test; the k6 load test asserts the budget.
**Risk:** optimising changes money paths; the integration tests from P1-05 protect it. **Rollback:** keep each optimisation behind its own commit.

#### P2-10 · Socket fan-out batching and room hygiene
**Apps:** api, admin, customer · **Effort:** M · **Depends on:** P2-03
**Files:** `apps/api/src/realtime/realtime.gateway.ts`, `apps/admin/src/pages/DashboardPage.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`.
**Closes:** PF-16.
**Approach:** batch the admin fleet map into one snapshot every 1–2 s; add a `leave:order` handler and leave on tracking unmount; throttle `join:order` per socket; add a socket load test (N riders × M staff tabs).
**Acceptance:** the admin map receives ≤ 1 fleet message per 2 s; a socket that leaves tracking stops getting rider locations; `join:order` spam is throttled.
**Tests:** gateway spec for leave/throttle; the socket load script.
**Risk:** batching can look laggy; 1–2 s is acceptable for a fleet map. **Rollback:** revert to per-event emits.

#### P2-11 · Multi-tab refresh and shared API client
**Apps:** customer, admin, rider · **Effort:** M · **Depends on:** none
**Files:** `packages/api-client` (new: axios factory, single-flight refresh, BroadcastChannel lock, socket factory), `apps/*/src/lib/api.ts`, `apps/*/src/store/auth.store.ts`.
**Closes:** CQ-13, CQ-19.
**Approach:** extract the shared client; use a `BroadcastChannel`/`localStorage` lock so only one tab refreshes, and retry the losers with the rotated token instead of logging out; align boot gating (`bootStatus`) across the three apps.
**Acceptance:** two tabs open, token expires: neither tab logs out; one refresh happens; all apps share the same behaviour.
**Tests:** a Vitest test with two simulated clients and a mocked refresh; auth store tests per app.
**Risk:** refactor across three apps; migrate one app at a time. **Rollback:** per-app revert.

#### P2-12 · Shared state for throttle, cache and rider locations
**Apps:** api · **Effort:** S · **Depends on:** P1-06
**Files:** `apps/api/src/app.module.ts`, `apps/api/src/redis/redis.service.ts`, `apps/api/src/modules/app-config/app-config.module.ts`.
**Closes:** PF-08, PF-09, PF-10.
**Approach:** `@nestjs/throttler` Redis storage when Redis is present; publish an app-config invalidation event over Redis; prune `memoryLocations` on write (size/time sweep) like `lastLocationEmit`.
**Acceptance:** rate limits are shared across instances and survive a restart; a settings change is visible on every instance within 1 s; the location map stays bounded under a churn test.
**Tests:** unit tests for the prune and the invalidation subscriber.
**Risk:** low. **Rollback:** fall back to in-memory storage.

#### P2-13 · Remove the secondary HTTP port
**Apps:** api · **Effort:** S · **Depends on:** none
**Files:** `apps/api/src/main.ts`, `render.yaml`, `Dockerfile`, deployment docs.
**Closes:** PF-14.
**Approach:** delete the compatibility listener and update every reference (docs, env, health checks) to one port.
**Acceptance:** the service exposes exactly one port; Render and Docker health checks still pass.
**Tests:** a deployment smoke test.
**Risk:** something external may still call the old port; check access logs first. **Rollback:** restore the block.

#### P2-14 · Repository and documentation hygiene
**Apps:** repo · **Effort:** M · **Depends on:** P0-01
**Files:** `apps/api/dist`, `packages/*/dist` (untrack), `.gitignore`, `README.md` (new), `.nvmrc`, `.prettierrc`, `PROJECT.md`, `AUDIT_AND_ROADMAP.md`, `packages/ui/src/index.ts`, `apps/*/public/` (new), `apps/api/scripts/migrations/` + `migrate-mongo-config.js` (new), app `package.json` test deps.
**Closes:** CQ-22, ST-01, ST-06, ST-07, ST-08, ST-09, ST-10.
**Approach:** `git rm -r --cached` the dist trees; write a one-page README linking to `PROJECT.md` and the review; pin Node with `.nvmrc` (24, see P2-17); add Prettier config; regenerate the project docs from the current code; format the UI barrel; add favicon/web manifest/robots for the web apps; adopt `migrate-mongo` with a `migrations` collection and a deploy step.
**Acceptance:** `git ls-files` has no dist/zip; a fresh clone builds from source; docs contain no statement contradicted by code; `pnpm migrate:status` works in staging.
**Tests:** CI check for tracked artefacts; a doc link check.
**Risk:** removing dist means every deploy must build (Render and Docker already do). **Rollback:** re-add dist only if a deploy path depends on it, which none should.

#### P2-15 · Staging environment and one env schema
**Apps:** ops, all · **Effort:** M · **Depends on:** P1-06
**Files:** `render.yaml` or a separate `render.staging.yaml`, `.env.staging` handling (never committed), `apps/api/src/app.module.ts` (`envFilePath`), `scripts/setup-env.mjs`, `apps/api/.env.example`.
**Closes:** ST-02, ST-05.
**Approach:** a staging API + static sites with their own Atlas/Redis (smallest tier), seed data and a documented promotion path; one env schema per app with generated examples; explicit `envFilePath` resolution so running from the repo root works; remove legacy keys and Lahore values.
**Acceptance:** a PR deploys to staging, the full smoke test passes, and the same build is promoted to production; no `.env` is committed.
**Tests:** the staging smoke script (guest order, rider flow, settlement).
**Risk:** extra monthly cost (small Atlas/Redis tiers). **Rollback:** keep only production if the owner declines the cost, but record the risk.

#### P2-16 · Code-quality sweep
**Apps:** api, customer, admin, rider, shared packages · **Effort:** L · **Depends on:** P2-01
**Files:** `apps/api/src/modules/riders/riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `orders/orders.controller.ts` (DTOs), `orders.service.ts` (search, counter, analytics), `apps/customer/src/screens/menu/*`, `apps/*/src/lib/api.ts`, `packages/shared-types/src/schemas.ts`, `apps/rider/src/screens/EarningsScreen.tsx`, `packages/shared-types/src/enums.ts`.
**Closes:** CQ-14, CQ-16, CQ-17, CQ-18, CQ-20, CQ-21, CQ-23, CQ-24, CQ-28.
**Approach:** split the three large "module" files into `*.schema.ts`, `*.service.ts`, `*.controller.ts`, `*.dto.ts`; move order DTOs out of the controller; fix the dead phone search branch and paginate matched customers (or denormalise phone/name on the order); simplify the order counter with one `ensureCounter()`; decide Zod (adopt in the contract or delete); remove unused deps/state (`pino` is used by P1-08, `@hookform/resolvers`, customer `bootStatus`); type socket payloads and API responses, set an `any` budget; add `deliveredAt` and fix analytics + the week label; remove the duplicate `POST /menu` route and rename the one-letter socket events; remove the phantom `vehicleInfo` line or add the field.
**Acceptance:** no domain file > 250 lines; `knip` clean; `any` budget met; revenue is grouped by delivery date; no duplicate route.
**Tests:** existing specs must pass unchanged; add analytics tests (an order across midnight).
**Risk:** large diff; do it file by file with tests. **Rollback:** per-commit revert.

#### P2-17 · Security hardening sweep
**Apps:** api, repo, ops · **Effort:** M · **Depends on:** P0-03
**Files:** `apps/api/src/common/audit-log.schema.ts` + service (new), `apps/api/src/modules/{users,riders,app-config,auth}/*.service.ts` (write audit entries), `.github/workflows/ci.yml`, `Dockerfile`, `render.yaml` or static `_headers`, `apps/api/src/modules/uploads/uploads.module.ts`, `apps/api/src/modules/riders/riders.module.ts` (QR nonce), `package.json` engines.
**Closes:** SEC-09, SEC-10, SEC-11, SEC-12, SEC-14, SEC-16, SEC-17.
**Approach:** append-only `AuditLog` `{actorId, action, targetId, before, after, ip, at}` written from sensitive services; CI adds `pnpm audit --prod`, Dependabot, CodeQL, a Docker build; Node 24 LTS in Docker/CI/engines with a rebuilt argon2; CSP/HSTS/X-Frame-Options for the static apps; QR nonce bound to the amount; magic-byte check (`file-type`) before Cloudinary; Docker runtime from `pnpm deploy --prod`.
**Acceptance:** every sensitive admin action produces an audit row; CI fails on a high advisory; the three static apps return the headers (check with `curl -I`); a disguised non-image is rejected; the image contains no dev dependencies.
**Tests:** audit service test; upload validation test; QR replay test.
**Risk:** Node upgrade breaks the native argon2 build; test in a branch. **Rollback:** pin Node 22 if 24 fails.

#### P2-18 · Load tests and CI performance budgets
**Apps:** api, customer, admin, rider · **Effort:** M · **Depends on:** P2-07, P2-09
**Files:** `tests/load/k6-order-flow.js` (new), `tests/load/k6-tracking.js` (new), `tests/load/README.md`, `.github/workflows/load.yml` (nightly), `lighthouserc.json` (new), `ci.yml`.
**Closes:** PF-13.
**Approach:** k6 scenario browse → create order → READY → rider accept → deliver at 500 orders/hour for 30 minutes with realistic think time; a socket scenario with N riders × M staff tabs; thresholds as code (error rate < 0.1 %, p95 budgets). Lighthouse CI with bundle budgets per app.
**Acceptance:** the test runs nightly against staging and fails on a threshold breach; the budget table is in the repo.
**Tests:** n/a (the tests are the deliverable).
**Risk:** load on staging can affect real orders; use a separate database and a maintenance toggle. **Rollback:** run manually only.

#### P2-19 · Frontend component tests and coverage gates
**Apps:** customer, admin, rider · **Effort:** M · **Depends on:** P2-01
**Files:** `apps/customer/src/screens/CheckoutScreen.spec.tsx`, `TrackOrderScreen.spec.tsx`, `OrdersScreen.spec.tsx`, `apps/admin/src/pages/StoreAndPromosPage.spec.tsx`, `apps/rider/src/screens/DashboardScreen.spec.tsx`, `apps/*/vite.config.ts` (coverage thresholds).
**Closes:** CQ-27.
**Approach:** Testing Library tests for the checkout totals/phone/radius, tracking reconnect/terminal, order pagination, admin settings/promo submit and rider offer countdown; coverage thresholds (lines ≥ 60, rising to 70).
**Acceptance:** the named screens have tests and CI enforces the threshold.
**Tests:** these are the tests.
**Risk:** jsdom lacks map APIs; mock Leaflet. **Rollback:** lower the threshold temporarily if flaky, never remove tests.

#### P2-20 · Cart panel, saved addresses and clear-data
**Apps:** customer · **Effort:** S · **Depends on:** none
**Files:** `apps/customer/src/components/CartPanel.tsx`, `CheckoutScreen.tsx`, `ProfileScreen.tsx`.
**Closes:** customer problem #10.
**Approach:** CartPanel gets the live-sync banner and the store-closed guard; saving an address upserts by coordinates + line; Profile can add/edit addresses; Clear Saved Data clears `fastfood-auth`, `fastfood-cart` and `ff-recent-searches` after a confirmation.
**Acceptance:** no duplicate addresses after repeat orders; checkout is disabled when the store is closed in the panel too; clear-data leaves nothing behind.
**Tests:** a store test for clear-data; a Checkout address test.
**Risk:** low. **Rollback:** per-file revert.

#### P2-21 · Map tile source and rider offline map
**Apps:** customer, rider · **Effort:** S · **Depends on:** P1-12
**Files:** `apps/*/src/screens/*` (Leaflet `TileLayer`), `.env` examples, `render.yaml`.
**Closes:** none (technology decision from the review table).
**Approach:** keep Leaflet, move from public OSM tiles to a commercial/self-hosted OSM-compatible source (MapTiler/Stadia) through `VITE_MAP_TILE_URL`, keep attribution, and cache the rider's recent tiles for short network drops.
**Acceptance:** my own keyed tiles load; public OSM is not used in production; the rider map shows cached tiles offline for a short window.
**Tests:** manual offline check; a map smoke test.
**Risk:** per-tile cost and offline-caching terms; check the provider's terms. **Rollback:** switch the URL back.

### Phase 3 · Market-leading (after public launch)

Every Phase 3 package is growth work: **Closes: none** (no open review finding). They are listed with the same fields so the owner can start one independently.

#### P3-01 · Online payments behind a provider abstraction
**Apps:** api, customer, admin · **Effort:** L · **Depends on:** P2-01
**Files:** `apps/api/src/modules/payments/` (new: `payment-provider.interface.ts`, `cod.provider.ts`, `easypaisa.provider.ts`, `jazzcash.provider.ts`, `payments.controller.ts`), `order.schema.ts` (`payment.provider`, `providerRef`), `CheckoutScreen.tsx`, `OrderDrawer.tsx`.
**Closes:** none (business growth; COD stays the default).
**Approach:** a provider interface with COD as the first implementation, then a sandbox integration with signed, idempotent webhooks, reconciliation and refunds. An online payment never changes the COD state machine.
**Acceptance:** a sandbox payment completes, a duplicate webhook is idempotent, a refund is recorded, and COD still works unchanged.
**Tests:** provider contract tests, webhook signature/replay tests, a sandbox e2e.
**Risk:** reconciliation and chargebacks. **Rollback:** disable the provider by config.

#### P3-02 · Smarter dispatch: nearest rider, per-rider queue, shifts
**Apps:** api, rider, admin · **Effort:** L · **Depends on:** P1-11
**Files:** `orders.service.ts` dispatch, `riders.module.ts` (shift schema), admin rider page, rider dashboard.
**Closes:** none (extends IN-03/IN-10 behaviour).
**Approach:** nearest idle rider with load balancing, a per-rider offer queue, shift start/end, auto-offline, live fleet ETA and capacity warnings ("20 riders online carry ~80 orders/hour at a 15-minute round trip").
**Acceptance:** mean rider pickup time decreases, no rider has more than one active offer, and admin sees capacity vs queue.
**Tests:** dispatch ranking unit tests; a simulated fleet scenario.
**Risk:** fairness complaints. **Rollback:** feature flag to the current broadcast.

#### P3-03 · SLOs and error budgets
**Apps:** ops · **Effort:** M · **Depends on:** P1-08, P2-18
**Files:** `docs/slo.md` (new), monitoring dashboards and alerts.
**Closes:** none.
**Approach:** define SLOs (order create p95 < 500 ms, delivery completion success > 99.9 %, tracking freshness < 2 s), alert on burn rate, review the error budget monthly, keep an on-call rotation.
**Acceptance:** a dashboard shows each SLO and its remaining budget; an alert fires on a burn.
**Tests:** a synthetic failure that consumes budget in staging.
**Risk:** alert fatigue. **Rollback:** keep the dashboard, mute the alerts.

#### P3-04 · Kitchen printer bridge and KOT pipeline
**Apps:** admin · **Effort:** M · **Depends on:** none
**Files:** `apps/admin/src/lib/printing.ts`, a print-bridge service (new).
**Closes:** none.
**Approach:** evaluate a thermal-printer bridge (WebUSB or a small print server) instead of browser printing, with retry, reprint audit and a fallback to the browser.
**Acceptance:** a ticket prints on accept and every reprint is logged.
**Tests:** a mocked printer service test plus a manual hardware checklist.
**Risk:** hardware dependency. **Rollback:** keep the browser print fallback.

#### P3-05 · Rider capacity and shift planning
**Apps:** admin · **Effort:** S · **Depends on:** P3-02
**Files:** admin riders page, a small calculator component.
**Closes:** none.
**Approach:** turn the fleet model (`riders = orders/hour ÷ (60 ÷ round-trip minutes)`) into an admin calculator and a weekly shift template.
**Acceptance:** the admin can see required vs online riders for the next hour.
**Tests:** a calculator unit test.
**Risk:** low. **Rollback:** remove the widget.

#### P3-06 · Multi-branch (explicitly gated)
**Apps:** api, all · **Effort:** L · **Depends on:** an owner decision that changes the one-restaurant business rule.
**Files:** a future `Branch` collection, `store-settings.schema.ts`, menu and hours modules.
**Closes:** none.
**Approach:** do not start unless the owner changes the rule. If it changes, move coordinates, radius, menu and hours into `Branch` with delivery zones.
**Acceptance:** the current 15 km single-radius behaviour is unchanged until the owner signs off.
**Tests:** the existing Chiniot tests must stay green.
**Risk:** high scope. **Rollback:** keep the single-branch default behind the same settings.
