
---

# 5. Work packages

Every package lists what the review requires: ID, title, app(s), files/modules, finding IDs, approach, testable acceptance criteria, tests, effort, dependencies, risk and rollback. Packages are grouped by phase and ordered by risk inside each phase.

## Phase 0 — Emergency (week 1): secrets, backups, key separation

### P0-01 · Purge and rotate every leaked secret
- **Apps:** repository, API, deployment, CI.
- **Files/modules:** delete `fast-food-management-system.zip`; `.dockerignore`; `.gitignore`; `.github/workflows/security.yml` (new); `docs/runbook-secrets.md` (new); Render/Fly and Atlas/Redis/Cloudinary/Firebase consoles; GitHub repository settings (push protection).
- **Findings closed:** `SEC-19`, `ST-08`.
- **Approach:** freeze merges → run P0-02 first → rotate `MONGO_URI` credentials, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Cloudinary key/secret, Redis credentials and any FCM service-account key in the providers → update deploy secrets → remove the archive from the working tree and from history with `git filter-repo --path fast-food-management-system.zip --invert-paths` → force-push and have every developer re-clone → add `*.zip` and `.env*` to `.dockerignore`, rebuild and redeploy images → enable gitleaks in pre-commit and CI (full history) → enable GitHub push protection.
- **Acceptance criteria:** `git log --all -- fast-food-management-system.zip` returns nothing; `git ls-files` matches no `.zip` and no `.env`; each old credential fails authentication against its provider; gitleaks on the full history is clean; a test commit containing a fake secret is blocked in CI; the production image contains no `.env` or archive.
- **Tests:** gitleaks history scan; a CI script asserting the tracked-file policy; a Docker image inspection step.
- **Effort:** M · **Depends on:** P0-02 · **Risk:** history rewrite breaks clones and CI caches; rotation logs users out and invalidates settlement QRs (handled in P0-03). Coordinate one maintenance window. · **Rollback:** keep a mirror of the pre-rewrite repo for 30 days; rotation itself cannot be rolled back, so the runbook documents the old→new map and forward fixes.

### P0-02 · Backups and a rehearsed restore
- **Apps:** infrastructure, API data.
- **Files/modules:** Atlas console or `scripts/backup/mongodump` job; `.github/workflows/backup.yml` if dumping to object storage; `docs/runbook-restore.md` (new).
- **Findings closed:** `SEC-03`.
- **Approach:** confirm the Atlas tier and region. If continuous backups are available, enable them with a 7-day point-in-time window; otherwise run a nightly `mongodump` to S3-compatible storage with 30-day retention and a weekly restore test. Restore into a scratch database in staging, verify counts and a known order, measure RPO/RTO, and write the runbook with screenshots and commands. Alert if the backup job fails.
- **Acceptance criteria:** a scratch database restored from the latest backup contains the same order/user/menu counts within one day of tolerance; the restore takes under 2 hours; a backup failure triggers an alert; the runbook has been executed by someone other than its author.
- **Tests:** a monthly scheduled restore drill in staging; a failure-injection on the backup job.
- **Effort:** M · **Depends on:** none · **Risk:** low; the only cost is Atlas M10 (see Section 11) or storage. · **Rollback:** not applicable.

### P0-03 · Separate the settlement-QR key from the JWT key
- **Apps:** API.
- **Files/modules:** `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/app.module.ts` (env validation), `render.yaml` or `fly.toml`, `apps/api/.env.example`, `docs/runbook-secrets.md`.
- **Findings closed:** `SEC-07`.
- **Approach:** add `SETTLEMENT_QR_SECRET` (32+ random bytes) as a required production secret, read via `ConfigService`, and use it in the HMAC. Rotate it in the same window as P0-01. Document that all pre-rotation QR tokens become invalid.
- **Acceptance criteria:** a QR signed with the new secret verifies; a token signed with `JWT_SECRET` is rejected; the deployment blueprint lists the secret with `sync: false`; the API refuses to start in production without it.
- **Tests:** `riders.module.spec.ts` cases for valid, tampered, expired and wrong-key tokens.
- **Effort:** S · **Depends on:** P0-01 · **Risk:** low; a missed env var stops the API, so add it to staging first. · **Rollback:** redeploy with the old code only if the QR flow must be restored; old tokens remain invalid.

## Phase 1 — Launch blockers (weeks 2–5)

### P1-01 · Customer identity and one phone normaliser
- **Apps:** API, customer (web + Android).
- **Files/modules:** `apps/api/src/modules/auth/{auth.service.ts,auth.controller.ts,phone-otp.schema.ts}`, `apps/api/src/modules/users/{users.service.ts,user.schema.ts}`, `packages/utils/src/phone.ts`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/screens/{CheckoutScreen.tsx,ProfileScreen.tsx}`, `apps/customer/src/store/auth.store.ts`.
- **Findings closed:** `SEC-01`, `CQ-15`. **Customer problems:** `CX-4`, `CX-14`.
- **Approach:** one canonicaliser (already in `packages/utils/src/phone.ts`) used by the API and all three frontends; store only `+923XXXXXXXXX` and merge any existing duplicate accounts with a migration script (inspect first). First order may use guest sign-in, but the session is limited: it can place an order but cannot list history, addresses or loyalty until the phone is verified. A known phone on an untrusted device must pass SMS/WhatsApp OTP (the endpoints already exist) or a PIN. Issue a 90-day trusted-device token (hashed in DB, revoked on logout-all/password change). The checkout field uses the shared normaliser, not the local regex.
- **Acceptance criteria:** from a new device, a known phone cannot read `GET /orders/my`, saved addresses or loyalty without OTP/PIN; `0300-1234567`, `0300 1234567`, `+92 300 1234567` and `0092…` all resolve to the same account and pass checkout; `3001234567` is rejected with a clear message; rider/staff/admin phones still cannot guest sign in; a first-order guest can still order in under a minute.
- **Tests:** extended `auth.service.spec.ts`; `test/integration/customer-identity.int-spec.ts`; `GuestSignInModal.spec.tsx`; `CheckoutScreen.spec.tsx` phone cases; a merge-script dry run.
- **Effort:** M · **Depends on:** P0-01 (provider secrets) · **Risk:** OTP friction lowers conversion. Mitigate with device trust and measure drop-off. · **Rollback:** `CUSTOMER_OTP_MODE=off|new-device|always` (default `new-device`).

### P1-02 · Loyalty redemption and DTO validation
- **Apps:** API, customer.
- **Files/modules:** `apps/api/src/main.ts`, `apps/api/src/modules/orders/{orders.controller.ts,orders.service.ts}`, every DTO relying on implicit conversion, `apps/customer/src/screens/CheckoutScreen.tsx`.
- **Findings closed:** `CQ-03`, `SEC-08`. **Customer problem:** `CX-2`.
- **Approach:** remove `enableImplicitConversion`; add explicit `@Type(() => Number)` on numeric query/body fields; `redeemPoints` becomes an integer the UI computes (default all available, editable, capped by balance and order total); show the server-calculated breakdown before submit (add `POST /v1/orders/quote` or extend promo validation to return the full quote); render the created order's total on the success screen.
- **Acceptance criteria:** 50 points reduce the server total by exactly Rs. 50; the checkout preview equals the created order total; `redeemPoints: true` returns 400; no other DTO changes behaviour because of the removed implicit conversion (contract e2e proves it).
- **Tests:** controller validation test for the boolean, `orders.service.spec.ts` redemption caps, `CheckoutScreen.spec.tsx` totals, contract e2e.
- **Effort:** M · **Depends on:** none · **Risk:** other DTOs may have relied on implicit conversion; the contract suite plus typecheck finds them. · **Rollback:** re-enable the pipe option (not recommended).

### P1-03 · Atomic delivery finalisation, discrepancy display and promo atomicity
- **Apps:** API, admin, customer.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/modules/users/users.service.ts`, `apps/api/src/modules/orders/order.schema.ts`, `apps/api/src/jobs/{jobs.module.ts,rider-dispatch.processor.ts}` plus a new reconciliation processor, `apps/admin/src/components/OrderDrawer.tsx`.
- **Findings closed:** `CQ-11`, `CQ-09`, `CQ-10`.
- **Approach:** wrap order → rider ledger → loyalty in one Mongo session transaction with bounded retries on `TransientTransactionError`; write side-effect events to an `outbox` collection in the same transaction and let a worker send FCM/socket events idempotently; add `deliveredAt`; add a nightly reconciliation job that compares delivered totals with the rider ledger plus settlements and writes/alert on a mismatch; display `order.cashDiscrepancyPaisa` with expected vs collected in the drawer; consume and refund promos inside the same transaction with `usedCount`/`usedBy` filters.
- **Acceptance criteria:** a fault injected between the order update and the ledger leaves neither delivered nor credited (the retry completes both or neither); reconciliation reports zero on clean data and the exact delta on seeded data; a second delivery submit returns "already delivered" without crediting twice; cancelling a promo order restores the promo use.
- **Tests:** `test/integration/delivery-finalisation.int-spec.ts`, `test/integration/promo-usage.int-spec.ts`, `test/integration/reconciliation.int-spec.ts`, `OrderDrawer.spec.tsx`.
- **Effort:** M · **Depends on:** P0-02; coordinate with P1-13 · **Risk:** transaction retries must be bounded; Atlas must be a replica set (it is). · **Rollback:** `USE_TX_FINALISATION` flag; outbox consumers are idempotent.

### P1-04 · Admin store settings and promo forms
- **Apps:** admin, API.
- **Files/modules:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/app-config/{app-config.module.ts,store-settings.schema.ts}`, `apps/api/src/modules/promos/{promos.module.ts,promo.schema.ts}`.
- **Findings closed:** `CQ-01`, `CQ-02`, `ST-11`.
- **Approach:** make `otpVerificationRequired` a real persisted setting (preferred, since the UI exposes it) used by `isOtpRequired()` with an env fallback; clamp `maxDeliveryRadiusKm` to 15 in the DTO and again in the service; show "15 km is the pinned maximum" in the UI; validate restaurant coordinates inside a Chiniot bounding box; rename `maxUses` to `usageLimit` in state, payload and table, and display `usedCount / usageLimit`.
- **Acceptance criteria:** every settings field saves with 200; a 16 km payload returns 400; a 15 km payload saves; a capped promo is created and shows `used / limit`; coordinates outside Chiniot are rejected with a clear message.
- **Tests:** `app-config.spec.ts` controller tests with the real `ValidationPipe`; `promos.module.spec.ts`; `StoreAndPromosPage.spec.tsx`.
- **Effort:** S · **Depends on:** none · **Risk:** low · **Rollback:** UI revert; keep the server clamp.

### P1-05 · Always-on, co-located hosting
- **Apps:** infrastructure, API.
- **Files/modules:** `render.yaml` or new `fly.toml`, `docs/architecture.md`, `apps/api/.env.example`, Atlas/Redis consoles.
- **Findings closed:** `PF-01`, `PF-15` (region part), `PF-11`. **Customer problem:** `CX-12`.
- **Approach:** upgrade to an always-on instance; put API, MongoDB and Redis in one region. Recommended: Fly.io `bom` (Mumbai) + Atlas `ap-south-1` + Redis in `ap-south-1`; if Render must stay, keep everything in Singapore. Document all regions. Keep the health check. Measure from a Chiniot network before/after.
- **Acceptance criteria:** 24 h idle with no sleep; a socket stays connected for 30 minutes idle; the region of each service is documented; a latency sheet shows p50/p95 for menu, order create and tracking from Chiniot.
- **Tests:** a one-week uptime check; a socket idle test; a k6 smoke.
- **Effort:** S–M · **Depends on:** P1-06 (measurement), P0-02 (Atlas move) · **Risk:** a database move needs a maintenance window. · **Rollback:** keep the old service warm for a week.

### P1-06 · Observability baseline
- **Apps:** API, customer, admin, rider.
- **Files/modules:** `apps/api/src/main.ts`, `app.module.ts`, new `common/{request-id.middleware.ts,sentry.ts}`; `apps/*/src/main.tsx`; deploy config; `docs/runbook-incidents.md`.
- **Findings closed:** `SEC-04`.
- **Approach:** Sentry for the API and three frontends with `beforeSend` PII scrubbing; pino structured logs with request IDs (pino is installed but unused); uptime monitor on `/v1/health` every minute with phone/email alerts; metrics for request count, 5xx, p50/p95 per route, Mongo state, Redis ping and BullMQ queue depth; a dashboard.
- **Acceptance criteria:** a forced 500 appears in Sentry within one minute with its request ID; stopping the API pages within five minutes; logs contain no phone, address, OTP or token.
- **Tests:** scrubber unit test; alert drill checklist.
- **Effort:** M · **Depends on:** P1-05 · **Risk:** Sentry quota and PII · **Rollback:** disable via env.

### P1-07 · Android push, channels and deep links
- **Apps:** customer Android, rider Android, CI.
- **Files/modules:** `apps/{customer,rider}/android/app/build.gradle`, `AndroidManifest.xml`, `capacitor.config.ts`, `apps/{customer,rider}/src/lib/push.ts`, CI workflow.
- **Findings closed:** `ST-04`, `IN-02`, `IN-13`.
- **Approach:** inject `google-services.json` from a CI secret at build time and fail a release build when the plugin is skipped; create the `fastfood_orders` channel at startup; customer push opens `/orders/:id/track` for active orders; rider push opens the assigned order; test with the app killed and backgrounded on physical devices; document battery-optimisation settings for riders.
- **Acceptance criteria:** a rider gets an offer push with the app killed and lands on the order; a customer gets a status push and lands on tracking; the merged release manifest contains the Firebase provider.
- **Tests:** a manual device matrix (at least Android 10, 14 and 16 or whatever is available); a CI assertion on the merged manifest.
- **Effort:** S · **Depends on:** none (Firebase project) · **Risk:** OEM battery killers · **Rollback:** a build flag that disables push, never shipped.

### P1-08 · Auth lifecycle
- **Apps:** API, admin, rider, customer.
- **Files/modules:** `apps/api/src/modules/auth/{auth.service.ts,auth.controller.ts,refresh-token.schema.ts}`, `apps/api/src/modules/users/{users.service.ts,users.controller.ts}`, `apps/admin/src/pages/LoginPage.tsx`, `apps/rider/src/screens/LoginScreen.tsx`, `apps/customer/src/screens/ProfileScreen.tsx`.
- **Findings closed:** `SEC-02`, `SEC-05`, `SEC-06`.
- **Approach:** authenticated change-password; forgot/reset password with a single-use hashed token, 15-minute expiry, rate limit and full refresh-token revocation; block self-suspension and suspension of the last active admin; store refresh `familyId`/`jti`/`replacedBy`, revoke the family and alert on reuse; admin reset for staff/riders; UI for all of it.
- **Acceptance criteria:** a rider resets a forgotten password; an admin cannot suspend themselves or the last admin; reusing a rotated token revokes the family and writes an alert.
- **Tests:** `auth.service.spec.ts`, `users.service.spec.ts`, an e2e reset flow.
- **Effort:** M · **Depends on:** P1-01 (delivery channel) · **Risk:** reset delivery depends on SMS/email; add a dev console link. · **Rollback:** feature flag per endpoint.

### P1-09 · Dispatch, presence and transport reliability
- **Apps:** API, rider, admin.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/users/users.service.ts`, `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/rider/src/screens/DashboardScreen.tsx`, `apps/rider/src/store/dispatch.store.ts`, `apps/admin/src/pages/DashboardPage.tsx`.
- **Findings closed:** `CQ-12`, `IN-03`, `IN-06`, `IN-10`, `IN-11`.
- **Approach:** reset `deliveryOtpAttempts` (and rotate the OTP) on re-dispatch/unassign; send `expiresAt` in `delivery:request` and count down from it; add a 30 s heartbeat and `lastSeenAt`, plus a sweep job that sets riders offline and removes them from `riders:available` after 3 minutes; remove the server `transports: ['websocket']` restriction; emit `delivery:unassigned` instead of `ORDER_STATUS CANCELLED` to the old rider; poll available/active orders on the rider dashboard when the socket is down.
- **Acceptance criteria:** a killed rider app is offline within 3 minutes; a re-dispatched order is deliverable by the new rider without override; the sheet timer equals the server expiry; a polling-only client connects.
- **Tests:** `orders.service.spec.ts` re-dispatch, gateway presence spec, `DeliveryRequestSheet.spec.tsx`, a socket e2e with polling.
- **Effort:** M · **Depends on:** none · **Risk:** heartbeat write load (one update per rider per 30 s is trivial). · **Rollback:** disable the sweep job.

### P1-10 · Checkout truthfulness
- **Apps:** customer.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `components/{GuestSignInModal.tsx,CartPanel.tsx}`, `store/auth.store.ts`, `lib/delivery.ts`.
- **Findings closed:** `IN-04`, `IN-05`, `CX-6`. **Customer problem:** `CX-3`, `CX-5`.
- **Approach:** PATCH the name before placing when it changed and invalidate the profile; the modal returns the authenticated user and the payload is built from it; the pin indicator turns red and disables the CTA outside the radius immediately; promo Apply opens sign-in when needed and retries; saved addresses upsert by line + coordinates.
- **Acceptance criteria:** a name edit survives a reload; a phone edit in the modal orders under the authenticated phone; a 16 km pin cannot enable Place Order; a guest can apply a promo after sign-in.
- **Tests:** `CheckoutScreen.spec.tsx`, `GuestSignInModal.spec.tsx`.
- **Effort:** M · **Depends on:** P1-01, P1-02 · **Risk:** low · **Rollback:** UI-only.

### P1-11 · Order history and ratings
- **Apps:** customer, API.
- **Files/modules:** `apps/customer/src/screens/{OrdersScreen.tsx,OrderDetailScreen.tsx,TrackOrderScreen.tsx}`, `apps/api/src/modules/orders/orders.service.ts`.
- **Findings closed:** `CQ-04`, `CQ-05`. **Customer problem:** `CX-1`, part of `CX-11`.
- **Approach:** read `order.rating.*` and hide the form once rated; real page/infinite pagination at the server's 50 page size; consistent order query keys so the nav dot works; restaurant phone on tracking after acceptance; REJECTED is terminal.
- **Acceptance criteria:** order 51 is reachable; a rating appears after submit and cannot be submitted twice; the nav dot appears after visiting orders.
- **Tests:** `OrdersScreen.spec.tsx`, `OrderDetailScreen.spec.tsx`, a service pagination test.
- **Effort:** S · **Depends on:** none · **Risk:** low · **Rollback:** UI-only.

### P1-12 · Tracking resilience and one socket
- **Apps:** customer.
- **Files/modules:** `apps/customer/src/App.tsx`, `screens/TrackOrderScreen.tsx`, new `lib/socket.ts` (or a context), `lib/lifecycle.ts`.
- **Findings closed:** `IN-09`, `PF-03`.
- **Approach:** one app-level socket in context; tracking joins/leaves `order:<id>` through it; fit map bounds once on load and then update the rider marker without refitting (pan only when the rider leaves the viewport); refresh the JWT on `connect_error` auth failures; refetch the snapshot on resume and reconnect.
- **Acceptance criteria:** one socket per customer in devtools; no map jump per GPS tick; 30 s of airplane mode then recovery resumes updates without a reload.
- **Tests:** a component test with a mocked socket; an airplane-mode manual script.
- **Effort:** M · **Depends on:** P1-09 · **Risk:** the screen is large; keep the same route and extract hooks. · **Rollback:** git revert of the screen.

### P1-13 · Money-path integration tests and lifecycle e2e
- **Apps:** API, CI.
- **Files/modules:** `apps/api/test/integration/*.int-spec.ts`, `apps/api/test/lifecycle.e2e-spec.ts`, `apps/api/test/jest-e2e.json`, `apps/api/package.json`, CI workflow.
- **Findings closed:** `CQ-25`, `CQ-26`.
- **Approach:** add `mongodb-memory-server` (pinned) and a real Redis for integration specs. Six specs: rider claim with two concurrent accepts; OTP cap and lockout; settlement over-payment; delivery finalisation crash window; promo usage/per-user limit and refund; idempotent duplicate submit. One lifecycle e2e drives create → accept → prepare → ready → rider accept → pickup → OTP deliver and asserts the ledger, loyalty and emitted events. Keep the unit tests.
- **Acceptance criteria:** the integration job runs in CI under 10 minutes; each spec fails when its guard is removed (documented mutation check for at least OTP and claim); coverage gates pass.
- **Tests:** the specs themselves.
- **Effort:** M–L · **Depends on:** P1-03 · **Risk:** flaky Mongo startup; run serial with a pinned version. · **Rollback:** the job may be marked non-blocking for at most one week, never removed.

### P1-14 · Idempotent order submission across reloads
- **Apps:** customer, API.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/lib/api.ts`, `apps/api/src/modules/orders/orders.service.ts`.
- **Findings closed:** none of the 87 directly; **customer problem:** `CX-13`.
- **Approach:** persist `{ payloadHash, idempotencyKey }` in `sessionStorage`; regenerate only when the canonical payload changes; add a short-window server duplicate guard (same customer + address + total within 2 minutes returns the existing order with `duplicate: true`); the UI shows "still confirming" after the 15 s timeout instead of an error.
- **Acceptance criteria:** submit → reload during a timeout → resubmit creates exactly one order; editing the promo makes a new key but the guard still returns the existing order inside the window; the 2-active-COD cap stays.
- **Tests:** `CheckoutScreen.spec.tsx`, `test/integration/idempotency.int-spec.ts`.
- **Effort:** S · **Depends on:** P1-13 · **Risk:** the guard could merge two genuinely identical orders; the window is 2 minutes and the existing order is shown to the customer. · **Rollback:** remove the guard, keep the persisted key.
