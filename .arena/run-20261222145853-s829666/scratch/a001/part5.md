
#### WP-1.9 — See failures before customers do

- **App(s):** API, all three frontends, operations.
- **Findings closed:** SEC-04.
- **Files/modules:** `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `apps/api/package.json` (pino is installed but unused), the three frontends' `main.tsx`, `render.yaml`/monitoring dashboards.
- **Approach.** Add Sentry to the API and the three web apps with `beforeSend` scrubbing of phone, name, address and any OTP-like field (sample traces, not everything). Add pino structured logging with a request ID taken from `x-request-id` (or generated) and propagated to Sentry. Add an uptime monitor on `/v1/health` every minute with an email/WhatsApp alert. Add basic metrics (5xx rate, p95 latency per route, BullMQ queue depth, Mongo/Redis connection state, socket connections) to a free-tier dashboard (for example Grafana Cloud). Define alert rules: health down 2 min, 5xx > 1% for 5 min, order-create p95 > 400 ms for 10 min, queue depth > 100, dispatch timeouts > 5 in 10 min. Run an alert drill (break the health check on staging) and record it.
- **Acceptance criteria:** an API exception and a frontend exception each appear in Sentry with a request ID and no PII; stopping the staging API triggers an alert within 5 minutes; the dashboard shows the five metrics; the drill is documented.
- **Tests:** a unit test for the redaction function; the documented drill.
- **Effort:** M.
- **Depends on:** WP-1.7 (stable hosting).
- **Risk:** Sentry quota and PII leakage; scrub and sample.
- **Rollback:** remove the Sentry initialisation; logging is additive.

#### WP-1.10 — Account recovery and refresh-token families

- **App(s):** API, admin, rider.
- **Findings closed:** SEC-02, SEC-05, SEC-06, SEC-15.
- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `refresh-token.schema.ts`, `apps/api/src/modules/users/users.service.ts`, `users.controller.ts`, `apps/admin/src/pages/RidersPage.tsx`/`CustomersPage.tsx`, `apps/rider/src/screens/ProfileScreen.tsx`.
- **Approach.** Add `POST /auth/change-password` (authenticated, revokes all refresh tokens), `POST /auth/forgot-password` + `POST /auth/reset-password` (single-use hashed token, 15 min, delivered by SMS/WhatsApp or email, rate-limited), and an admin "reset password" action. Reject self-suspension and suspension of the last active admin in `users.service`. Replace refresh-token deletion with family tracking: store `familyId`, `replacedByHash`, `revokedAt`; on reuse of an already-rotated token, revoke the whole family and write an audit entry/alert. Add identifier-based login backoff (Redis counter with exponential delay) in addition to the IP throttle.
- **Acceptance criteria:** a rider can reset a forgotten password and old sessions are gone; the last admin cannot be suspended; replaying an old refresh token kills the family; 10 failed logins for one identifier are slowed even from different IPs; every action is audit-logged.
- **Tests:** auth service unit tests (family reuse, reset expiry, self-suspend guard) and an e2e for the reset flow.
- **Effort:** M.
- **Depends on:** WP-1.9 (alerts), WP-1.1 (SMS provider).
- **Risk:** reset tokens are a takeover vector; hash them, expire them, rate-limit them.
- **Rollback:** feature flags per endpoint; the family change is backward compatible with existing tokens if old records are treated as one family.

#### WP-1.11 — Push and background GPS that work on a real phone

- **App(s):** rider Android, customer Android, CI.
- **Findings closed:** ST-04, IN-02, IN-13.
- **Files/modules:** `apps/rider/android/app/build.gradle`, `apps/customer/android/app/build.gradle`, both `AndroidManifest.xml`, `apps/rider/src/lib/push.ts`, `location.ts`, `apps/customer/src/lib/push.ts`, `.github/workflows/android.yml` (new), `.gitignore`.
- **Approach.** Inject `google-services.json` from a CI secret (base64) into both Android projects before Gradle runs; fail the build if push is expected but the plugin was skipped. Create the `fastfood_orders` notification channel, request `POST_NOTIFICATIONS` (Android 13+), and test FCM delivery and tap deep links on a physical device. Rewrite background GPS with `registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation')` + `addWatcher`, a foreground-service notification, and a battery-optimisation prompt; test with the screen off and the app swiped away. Point push deep links at `/orders/:id/track` for customers and the assigned order for riders.
- **Acceptance criteria:** a rider receives an offer with the app killed; location keeps streaming for 10 minutes with the screen off; tapping the notification opens the right screen; the APK builds in CI without a local `google-services.json`; the build fails if the file is missing.
- **Tests:** a CI build job; a manual device matrix (at least 2 Android versions) recorded in `docs/operations/android-test-matrix.md`.
- **Effort:** M.
- **Depends on:** WP-1.7, WP-1.12 (dispatch TTL).
- **Risk:** Android battery restrictions vary by vendor; document the Xiaomi/Samsung settings.
- **Rollback:** the push/GPS code is behind a Capacitor platform check; web builds are unaffected.

#### WP-1.12 — Dispatch and rider presence

- **App(s):** API, rider, admin.
- **Findings closed:** IN-03, IN-06, IN-10, IN-11, CQ-12.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/jobs/rider-dispatch.processor.ts`, `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/riders/riders.module.ts`, `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/rider/src/App.tsx`, `apps/admin/src/pages/RidersPage.tsx`.
- **Approach.** Send `expiresAt` from the server and count down from it; align the BullMQ timeout; track declines per rider. Add the heartbeat and auto-offline sweep (4.2). Reset `deliveryOtpAttempts` on re-dispatch/unassign and rotate the OTP. Emit a dedicated `delivery:unassigned` event instead of `CANCELLED`. Remove the server-side `transports: ['websocket']` restriction so clients can fall back to polling.
- **Acceptance criteria:** the sheet countdown always equals the server's remaining time; a killed rider app goes offline within 2 minutes (or is flagged "on delivery"); a re-dispatched order accepts a new rider without an admin override; the old rider sees "unassigned", not "cancelled"; a client forced to polling still connects.
- **Tests:** `deliveryRequestSheet` component test with a server timestamp; gateway spec for the heartbeat and room leave; orders service spec for the OTP reset; a socket client test with polling.
- **Effort:** M.
- **Depends on:** WP-1.11 (real device) for the presence check.
- **Risk:** auto-offline could flip a rider mid-delivery; the active-order exception prevents that.
- **Rollback:** the sweep can be disabled with a config flag; TTL alignment is a code revert.

#### WP-1.13 — Checkout truth: pin, cart, retry

- **App(s):** customer.
- **Findings closed:** none directly; **customer problems:** #3, #6, #10, #13.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/components/CartPanel.tsx`, `apps/customer/src/screens/ProfileScreen.tsx`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/lib/api.ts`.
- **Approach.**
  - Radius-aware pin: green only inside the radius, red + exact distance outside, CTA disabled, unrounded comparison.
  - `CartPanel` gets the same live sync check and closed-store guard as `CartScreen`.
  - Saved addresses: apply real coordinates, dedupe on save (update by id when the address matches), keep the 10 cap, and let the profile edit as well as delete.
  - "Clear saved data": either clear `fastfood-cart` and `ff-recent-searches` too, or rename to "Sign out" and add a separate cache clear.
  - Idempotency key persisted in `sessionStorage` with the payload signature and a 15-minute TTL; after a timeout, reconcile with `GET /orders/my?limit=5` before offering Retry.
  - Promo Apply while signed out opens the identity step, then retries.
- **Acceptance criteria:** an out-of-radius pin cannot be submitted; the laptop cart blocks checkout when closed; ordering twice with the same address keeps one saved address; a reload after a timeout reuses the key; applying a promo signed-out leads to sign-in and then a validated discount.
- **Tests:** `CheckoutScreen` component tests (radius, phone, totals, promo flow), `CartPanel` test, address dedupe unit test.
- **Effort:** M.
- **Depends on:** WP-1.2, WP-1.6.
- **Risk:** low, all UI-level.
- **Rollback:** code revert.

#### WP-1.14 — Order history, menu and tracking truth

- **App(s):** customer, API.
- **Findings closed:** CQ-04, CQ-05, CQ-06, CQ-07, CQ-08. **Customer problems:** #1, #8, #9, #11.
- **Files/modules:** `apps/customer/src/screens/OrderDetailScreen.tsx`, `OrdersScreen.tsx`, `ProductDetailScreen.tsx`, `ItemDetailContent.tsx`, `TrackOrderScreen.tsx`, `screens/menu/MenuRow.tsx`, `FocusMode.tsx`, `AddButton.tsx`, `HomeScreen.tsx`, `SearchScreen.tsx`, `apps/api/src/modules/menu/menu.service.ts`, `packages/shared-types`/`packages/utils`.
- **Approach.** Read `order.rating` and lock the form after rating. Paginate order history with a real page cursor (the API caps at 50) or an infinite query. Call one navigation callback after adding from the product page. Add one shared `isSoldOut(item)` helper and use it in every menu surface. Track an `autoSoldOut` flag (or never flip `isAvailable` in `releaseStock`) so cancelling does not undo a deliberate 86. Add `REJECTED` to the tracking terminal states, remove the phantom `vehicleInfo` line or add the field, show the restaurant phone after acceptance, and hide the OTP only before `PREPARING`.
- **Acceptance criteria:** a rated order shows its stars and cannot be rated again; "Load more" can reach order 51; adding from `/menu/:id` goes back one screen; a `stockCount: 0` item shows Sold out and its `+` explains why; cancelling an order does not re-enable an 86'd item; a rejected order shows a terminal panel.
- **Tests:** `OrderDetailScreen` and `OrdersScreen` component tests; a menu utility test for `isSoldOut`; a menu service spec for `releaseStock`.
- **Effort:** M.
- **Depends on:** WP-1.13 (shared checkout utilities).
- **Risk:** low.
- **Rollback:** code revert.

#### WP-1.15 — Node 24 LTS

- **App(s):** API, CI, Docker.
- **Findings closed:** SEC-11.
- **Files/modules:** `Dockerfile` (`node:20-slim`), `.github/workflows/ci.yml` (`node-version: 20`), root `package.json` `engines`, new `.nvmrc`.
- **Approach.** Move to Node 24 LTS (fallback 22 if a dependency lags), rebuild the native `argon2` addon, update the lockfile if needed, run the full suite, and pin the version in `.nvmrc`.
- **Acceptance criteria:** CI and the Docker image run Node 24; `argon2` hashes and verifies; tests and build are green; the version is documented.
- **Tests:** the existing suite plus a Docker build.
- **Effort:** S.
- **Depends on:** WP-1.16 (CI can be edited together).
- **Risk:** a native module may not have a Node 24 binary; the 22 fallback is the mitigation.
- **Rollback:** revert the version pins (one commit).

#### WP-1.16 — CI security gates

- **App(s):** CI.
- **Findings closed:** SEC-10.
- **Files/modules:** `.github/workflows/ci.yml`, new `.github/workflows/codeql.yml`, `dependabot.yml`, `.github/workflows/docker.yml`.
- **Approach.** Add `pnpm audit --prod` (fail on high), Dependabot for npm and GitHub Actions, CodeQL for TypeScript, gitleaks over the diff, a Docker build (no push on PR, push on main), and GitHub dependency review. Keep the existing lint/typecheck/test/build jobs. Add pnpm store caching.
- **Acceptance criteria:** a PR with a known vulnerable dependency fails; a PR with a fake token fails gitleaks; the Docker image builds; Dependabot opens PRs.
- **Tests:** the workflow itself in a throwaway branch.
- **Effort:** S.
- **Depends on:** WP-0.1.
- **Risk:** noisy advisories; use `--prod` and an allowlist with reasons.
- **Rollback:** remove jobs from the workflow.
