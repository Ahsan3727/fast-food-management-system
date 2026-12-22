---

## 5. Work packages

**How to read a package.** Effort follows the review scale: **S** ≤ ½ day, **M** = 1–3 days, **L** > 3 days. "Closes" lists the finding IDs from `REVIEW_REPORT.md` (and CE #n for `CUSTOMER_EXPERIENCE.md`). Acceptance criteria are written so they can be tested, not judged. Every package can be merged independently unless a dependency says otherwise.

---

### Phase 0 — Emergency (security and secrets), week 1

#### P0-01 · Rotate every leaked credential and purge the release archive from git history
- **Apps:** repo, Render, MongoDB Atlas, Cloudinary, Redis, CI.
- **Files:** `fast-food-management-system.zip` (delete from tree and history), `.dockerignore`, `.github/workflows/ci.yml`, Render env groups, `docs/ops/secrets.md` (new, names and rotation dates only — never values).
- **Closes:** SEC-19.
- **Approach:**
  1. Announce a 30-minute maintenance window. Take a pre-rotation Atlas snapshot.
  2. Rotate, in this order: Atlas database user password (create the new user, update `MONGO_URI` in Render, verify, delete the old user); `JWT_SECRET` and `JWT_REFRESH_SECRET` (`openssl rand -base64 48`); Cloudinary API key/secret; Redis password/URL. Also generate `SETTLEMENT_QR_SECRET` now so the JWT rotation happens once (the code switch is P2-02).
  3. Purge the archive: `git filter-repo --path fast-food-management-system.zip --invert-paths`, force-push, ask every collaborator to re-clone, expire GitHub caches.
  4. Add the archive to `.dockerignore` (and keep `dist` out of the image).
  5. Add `gitleaks` pre-commit and a CI job; enable GitHub push protection and secret scanning.
- **Acceptance:** `git log --all --oneline -- fast-food-management-system.zip` is empty; a fresh clone contains no `.env` and no archive; the old JWT is rejected (401), the old Mongo user cannot authenticate, the old Cloudinary key is disabled; gitleaks is green; `docker run --rm <image> find /app -name '*.zip'` is empty; `docs/ops/secrets.md` records each key's rotation date without values.
- **Tests:** CI gitleaks job; a one-off verification script (`scripts/verify-secrets-rotated.mjs`, no secret values) that checks the old JWT fails and the new one works.
- **Effort:** M (2 days, mostly coordination) · **Depends on:** nothing · **Risk:** a forgotten consumer breaks after rotation; a history rewrite disrupts clones. · **Rollback:** keep the old secrets in a sealed offline vault for 7 days in case a service was missed; the archive purge cannot be "rolled back" and should not be.

#### P0-02 · Untrack committed build output and the archive
- **Apps:** repo.
- **Files:** `apps/api/dist/**`, `packages/*/dist/**`, `fast-food-management-system.zip`, `.gitignore`, `.dockerignore`, CI.
- **Closes:** CQ-22, ST-08 (the archive part is also SEC-19, handled by P0-01).
- **Approach:** `git rm -r --cached apps/api/dist packages/shared-types/dist packages/utils/dist`; delete the archive from the working tree; add a CI guard `git ls-files | grep -E '(^|/)dist/|\.zip$'` that fails. Production paths already build from source (`render.yaml` build command; `Dockerfile` multi-stage), so nothing ships stale.
- **Acceptance:** the guard passes on `main`; a fresh clone builds with `pnpm build`; the Docker image contains no `dist` from the repo (only build output).
- **Tests:** the CI guard.
- **Effort:** S (0.5 day) · **Depends on:** P0-01 for the archive history · **Risk:** a tool that relied on committed dist breaks; CI/Docker rebuild covers it. · **Rollback:** revert the commit (the files remain in history).

---

### Phase 1 — Launch blockers (weeks 2–7)

#### P1-01 · Verified customer identity with a scoped guest path
- **Apps:** api, customer.
- **Files:** `apps/api/src/modules/auth/auth.service.ts` (`guestSignIn`, `findOrCreateCustomer`, `verifyOtp`), `auth.controller.ts`, `phone-otp.schema.ts`, `user.schema.ts` (device trust), `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/screens/ProfileScreen.tsx`, `apps/customer/src/store/auth.store.ts`, `packages/shared-types` (auth error codes).
- **Closes:** SEC-01, CE #4.
- **Approach:**
  - Keep `POST /auth/guest` for a **first order**. If the phone has order history and the device is not trusted, return `403 { code: 'OTP_REQUIRED' }`; the UI runs `POST /auth/otp/request` → `POST /auth/otp/verify` (the endpoints exist; the SMS/WhatsApp provider is an owner decision, §11).
  - Device trust: `X-Device-Id` (UUID in localStorage) hashed and stored on the user with a 90-day expiry, max 5 devices; a successful OTP adds/refreshes it.
  - Scope unverified guest tokens: claim `scope: 'order-only'` and `sid`; orders store `checkoutSessionId: sid`; such a token can place an order and read only orders from that session (no order history, no saved addresses list, no loyalty redemption). Verified tokens keep full access.
  - Rate-limit OTP request/verify per phone and per IP; 5 attempts; 60 s resend cooldown (existing caps kept).
- **Acceptance:** on a fresh browser with an existing customer's phone, no orders/addresses/loyalty are visible without the code; a first-time customer places an order in ≤ 3 taps and can track it; a trusted device skips the code for 90 days; wrong code 6 times locks verification for 15 min; the API returns 403 for `GET /orders/my` and another order's id with a guest-scoped token.
- **Tests:** API e2e (guest scope, OTP cap, trusted device), customer RTL for the modal state machine, one test that a tampered `X-Device-Id` does not grant trust.
- **Effort:** M (3 days) · **Depends on:** P1-02 for normalisation · **Risk:** conversion drop if OTP is forced too often. · **Rollback:** env `CUSTOMER_VERIFICATION_MODE=off|first_order|returning` (default `returning`); `off` restores today's guest behaviour without a deploy.

#### P1-02 · One phone normaliser and validator for checkout, modal and API
- **Apps:** customer, api, utils.
- **Files:** `packages/utils/src/phone.ts`, `packages/shared-types/src/schemas.ts` (or `phone.ts`), `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/api/src/modules/auth/auth.controller.ts`, `apps/api/src/modules/users/users.dto.ts`.
- **Closes:** CQ-15, CE #14.
- **Approach:** export `normalizePakistaniPhone`, `isValidPakistaniPhone` (canonical `+923XXXXXXXXX`) and shared test vectors. Checkout normalises on blur, displays the canonical form and validates with `isValid`; the modal and the API use the same functions. The API DTO uses a custom `@IsPakistaniPhone()` validator.
- **Acceptance:** a shared table of 12 inputs (`0300-1234567`, `0300 1234567`, `+92 300 1234567`, `00923001234567`, `923001234567`, `3001234567`, `12345`, letters, empty, too long, `0300123456`, `03211234567`) gives identical accept/reject results in all three layers.
- **Tests:** one table-driven test in `packages/utils`, one API DTO test, one RTL checkout test consuming the same vector file.
- **Effort:** S (0.5 day) · **Depends on:** nothing · **Risk:** low · **Rollback:** revert; the old regex remains in history.

#### P1-03 · Atomic delivery finalisation, cash-discrepancy display and nightly reconciliation
- **Apps:** api, admin.
- **Files:** `apps/api/src/modules/orders/orders.service.ts` (`verifyOtpAndDeliver`, `adminDeliverOverride`, `finalizeDeliverySideEffects`), `apps/api/src/modules/riders/riders.module.ts` (`addUnsettledCash`), `apps/api/src/modules/users/users.service.ts` (`adjustLoyaltyPoints`), `apps/api/src/jobs/ledger-reconciliation.processor.ts` (new), `apps/api/src/modules/orders/order.schema.ts` (`deliveredAt`, `ledgerAppliedAt`), `apps/admin/src/components/OrderDrawer.tsx`.
- **Closes:** CQ-11, CQ-09.
- **Approach:** inject the Mongoose connection; wrap the conditional order update + rider ledger `$inc` + loyalty `$inc` + `loyaltyAwarded` claim in `session.withTransaction` (Atlas replica set). On `TransientTransactionError` retry; on abort nothing is written. Keep the OTP attempt bump outside the transaction (it must persist a wrong attempt). Add `deliveredAt` and `ledgerAppliedAt`. Nightly job compares per-rider `sum(DELIVERED COD totals)` vs ledger credits minus settlements, writes a `ReconciliationReport` and alerts on mismatch. Fix the admin drawer to read `order.cashDiscrepancyPaisa` and show expected vs collected, blocking settlement until acknowledged with a note.
- **Acceptance:** injecting a failure after the order update aborts the whole delivery (order stays PICKED_UP, ledger unchanged); a seeded mismatch produces a report row and an alert; the drawer shows "Expected Rs. 1,093 · Collected Rs. 1,050 · Short Rs. 43".
- **Tests:** `mongodb-memory-server` replica-set integration spec for commit and abort; unit test for retry; admin RTL for the discrepancy panel.
- **Effort:** M (3 days) · **Depends on:** nothing; its crash-injection test uses the P1-19 harness, which is built first in the same milestone · **Risk:** transactions need a replica set; a standalone local Mongo must use the outbox fallback. · **Rollback:** flag `DELIVERY_LEDGER_MODE=transaction|outbox|legacy`; the outbox path writes a `LedgerOutbox` record in the same order update and a worker applies it idempotently.

#### P1-04 · Admin store settings save again, and pin the 15 km service area
- **Apps:** admin, api.
- **Files:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/app-config/app-config.module.ts` (`UpdateStoreSettingsDto`, `StoreSettings`, `updateSettings`), `apps/api/src/modules/orders/orders.service.ts` (service-area read), `packages/utils/src/restaurant.ts`.
- **Closes:** CQ-01, ST-11.
- **Approach:** `otpVerificationRequired` is derived from `isOtpRequired()` (provider configuration), not stored: remove it from the admin payload and show it read-only ("Enabled when an SMS/WhatsApp provider is configured"). DTO `maxDeliveryRadiusKm` becomes `@Max(MAX_DELIVERY_RADIUS_KM)` (15); the service additionally clamps any stored value to 15 at read time (defence in depth); the admin input is disabled with "Pinned at 15 km". The centre may only move inside a 2 km box around the Chiniot constant unless `ALLOW_SERVICE_AREA_CHANGE=true` (default false). Changing the radius is a code change in `packages/utils` + test + deploy, deliberately.
- **Acceptance:** every settings field saves from the admin UI (200); a 16 km payload returns 400; a 100 km value written directly to Mongo is ignored at order time (order at 20 km rejected); an admin cannot move the pin to Lahore; the admin screen explains why the field is locked.
- **Pre-deploy check:** a read-only query lists existing orders farther than 15 km from Chiniot (placed while a wider radius was configured); the owner decides case by case. The clamp applies to new orders only.
- **Tests:** controller e2e with the real `ValidationPipe` (`forbidNonWhitelisted`), app-config service clamp test, admin RTL form save.
- **Effort:** S (0.5 day) · **Depends on:** nothing · **Risk:** low; the business keeps the ability to change the radius through code review. · **Rollback:** revert the DTO and UI change together.

#### P1-05 · Promo creation and display contract, and guest promo preview
- **Apps:** admin, customer, api.
- **Files:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/promos/promos.module.ts`, `apps/api/src/modules/promos/promo.schema.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`.
- **Closes:** CQ-02, CE #3.
- **Approach:** rename form state, payload and table to `usageLimit` / `usedCount` (one canonical term, also used by P2-01). When an unauthenticated customer taps **Apply**, open `GuestSignInModal` and retry the validation after success instead of showing a fake "invalid code". Show the server-returned discount.
- **Acceptance:** an admin creates a promo with limit 50 and sees `12 / 50`; a first-time guest can apply a valid promo and sees the exact server discount; an invalid code still shows a clear error.
- **Tests:** promos controller spec with the global pipe, admin RTL create, checkout RTL apply-as-guest.
- **Effort:** S (1 day) · **Depends on:** P1-02 (modal phone) · **Risk:** low · **Rollback:** revert both sides in one PR.

#### P1-06 · Promo redemption accounting
- **Apps:** api.
- **Files:** `apps/api/src/modules/promos/promos.module.ts`, `promo.schema.ts`, new `promo-redemption.schema.ts`, `orders.service.ts` (create, cancel, status transitions).
- **Closes:** CQ-10.
- **Approach:** replace the non-atomic `consume()` with a `promo_redemptions` collection (`{promoId, userId, orderId, createdAt}`) with a unique `(promoId, orderId)` index and a `(promoId, userId)` index. In the order transaction: `$inc usedCount` with filter `{usedCount: {$lt: usageLimit}}`, insert the redemption, and fail the order if either fails. Per-user limit = count of redemptions for that user inside the same transaction (or a counter with a conditional update). On cancel/reject: delete the redemption and `$dec usedCount` in the refund transaction. A nightly check compares redemptions to `usedCount`.
- **Acceptance:** with one promo use left, two concurrent orders produce exactly one success and one clear "promo no longer available" (the order may still be placed without the promo, and the UI says so); cancelling restores the use; the per-user limit holds under concurrency.
- **Tests:** integration spec with two parallel calls, cancel/refund test, reconciliation test.
- **Effort:** M (2 days) · **Depends on:** P1-03 transaction helper · **Risk:** promo counters can drift if a transaction is bypassed; the reconciliation job catches it. · **Rollback:** keep the old `consume()` behind `PROMO_ACCOUNTING=legacy|redemptions`; the redemption collection is additive.

#### P1-07 · Server-authoritative quote, numeric loyalty redemption, explicit DTO conversion
- **Apps:** api, customer.
- **Files:** `apps/api/src/modules/orders/orders.controller.ts` (new `POST /orders/quote`), `orders.service.ts` (extract the pricing into `priceOrder()` reused by quote and create), all DTOs with numeric fields (`orders.controller.ts`, `menu.dto.ts`, `users.dto.ts`, `promos.module.ts`, `app-config.module.ts`), `apps/api/src/main.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`.
- **Closes:** CQ-03, SEC-08, CE #2.
- **Approach:** remove `enableImplicitConversion`; add explicit `@Type(() => Number)` to every numeric/boolean DTO field (a checklist from `grep -n "@IsInt\|@IsNumber\|@Min\|@Max"`); query params get `@Type(() => Number)` too. Checkout sends `redeemPoints: number` (a stepper capped by `min(available, floor(remaining/pointValue))`) instead of a boolean, calls `POST /orders/quote` (debounced 300 ms) and displays the returned `subtotalPaisa`, `promoDiscountPaisa`, `loyaltyDiscountPaisa`, `deliveryFeePaisa`, `totalPaisa`, `pointsEarned`, `etaMinutes`. If the final create total differs from the last quote, a confirmation dialog shows both.
- **Acceptance:** 50 points → −Rs. 50 in the UI and the API total; `redeemPoints: true` → 400, not 1; `"50"` in a query string is still parsed; all contract e2e tests pass; the worked example's quote equals the created order total.
- **Tests:** unit for `priceOrder`, e2e for quote == create, DTO tests for string/number/boolean inputs, checkout RTL.
- **Effort:** M (2 days) · **Depends on:** nothing · **Risk:** removing implicit conversion can break an unnoticed DTO. · **Rollback:** revert the `main.ts` line first; the explicit `@Type` decorators are harmless.

#### P1-08 · Always-on hosting, region co-location and the order-create latency budget
- **Apps:** api, infrastructure.
- **Files:** `render.yaml`, `docs/ops/environments.md` (new), `apps/api/src/modules/orders/orders.service.ts` (pre-check aggregation, kitchen counter), `apps/api/src/common/metrics.ts` (new, p50/p95 histograms per endpoint), `apps/api/src/main.ts`.
- **Closes:** PF-01, PF-11, PF-15.
- **Approach:**
  - Render Starter (always-on) for the API and a paid Redis (Upstash or Render) with the same vendor region as Atlas. Document the region of each service (API, Atlas, Redis, Cloudinary, FCM) in a table.
  - Region decision: Phase 1 keeps Render **Singapore** with Atlas and Redis in **Singapore** (co-located at least for API ↔ DB). If the on-device p95 budget fails after measurement, move the API to Fly.io **Mumbai (`bom`)** with Atlas/Upstash Mumbai in a planned maintenance window (§11).
  - Cut the serial chain: one aggregation for the read-only pre-checks where possible, a cached kitchen counter (Redis, 10 s) instead of `countDocuments` on every order, and `Promise.all` for independent reads. Menu cache and stock `bulkWrite` are P2-03 (avoid double work).
  - Per-endpoint histograms exposed at `/v1/metrics` (admin-only or internal) and logged.
- **Acceptance:** a 24 h idle test shows no cold start; the region table is documented; order-create DB round trips ≤ 16 after this package and ≤ 12 after P2-03 (measured by the Mongo profiler in the integration test); server p95 ≤ 250 ms in-region from k6.
- **Tests:** k6 baseline (P2-04 extends it), a profiler-count assertion in the integration spec.
- **Effort:** M (3 days) · **Depends on:** nothing (staging measurement happens in P2-04) · **Risk:** cost increase (~$20–80/month estimates) and a maintenance window if the DB region moves. · **Rollback:** Render plan is a dashboard change; region moves are documented with a restore-from-backup path.

#### P1-09 · Backups and a rehearsed restore drill
- **Apps:** infrastructure.
- **Files:** `docs/ops/backup-restore.md` (new), `docs/ops/restore-drills.md` (new), `scripts/restore-drill.mjs` (new), Atlas/Cloudflare R2 configuration.
- **Closes:** SEC-03.
- **Approach:** Atlas M10+ with continuous backups (PITR); a monthly `mongodump --gzip` to object storage (R2/S3) as a second copy; documented RPO 1 h, RTO 4 h; a restore drill into a scratch cluster that verifies collection counts, the `orders` total sum and the rider ledger sum against the dump, and appends a dated record. Cloudinary assets: weekly metadata export; originals stay in Cloudinary.
- **Acceptance:** a dated drill record with counts and checksums; a failed backup job alerts; a fresh developer can follow the doc and restore in ≤ 4 h.
- **Tests:** the drill script exits non-zero on any mismatch.
- **Effort:** M (2 days) · **Depends on:** P1-08 (Atlas tier) · **Risk:** cost of M10 (~$57/month est.). · **Rollback:** none needed; backups are additive.

#### P1-10 · Monitoring, alerting and error tracking
- **Apps:** api, customer, admin, rider.
- **Files:** `apps/api/src/common/logger.ts` (new, pino + request IDs), `apps/api/src/main.ts`, Sentry init in the API and the three frontends, `docs/ops/monitoring.md` (new), `docs/ops/incident-runbook.md` (new), uptime monitor configuration.
- **Closes:** SEC-04.
- **Approach:** pino JSON logs with a request ID (returned as `X-Request-Id`), Sentry with `beforeSend` scrubbing phone numbers, addresses and OTP fields, uptime check every 60 s from two regions on `/v1/health`, alerts (email + WhatsApp/SMS to the owner) for: health 503, 5xx rate > 1% for 5 min, p95 above budget for 10 min, BullMQ queue depth > 100 or failed jobs > 5, backup failure, reconciliation mismatch. Log retention 14 days, Sentry 30 days.
- **Acceptance:** a deliberate 500 in staging pages the owner within 5 min; killing the API triggers the uptime alert; a Sentry event carries a request ID and no PII; every alert has an owner and a runbook link.
- **Tests:** a staging fault-injection drill recorded in the runbook.
- **Effort:** M (3 days) · **Depends on:** P1-11 (staging for the drill) · **Risk:** alert fatigue. · **Rollback:** alert rules can be muted per rule; logging is additive.

#### P1-11 · Staging environment and release gates
- **Apps:** infrastructure, CI.
- **Files:** `render-staging.yaml` (new), `docs/ops/environments.md` (new), `.github/workflows/deploy-staging.yml` (new), `scripts/smoke.mjs` (new), `render.yaml`.
- **Closes:** ST-02.
- **Approach:** a staging API web service, three staging static sites and a staging Atlas database/Redis database, seeded from an anonymised production dump (`scripts/anonymise-dump.mjs`). Flow: PR → CI (lint/typecheck/test/build/contract/secret scan) → deploy to staging → smoke test (login, menu, place order, kitchen, rider accept, deliver, settlement) → manual production deploy (`autoDeploy: false` stays). Staging never holds production secrets.
- **Acceptance:** any PR gets a staging URL; smoke passes there; a broken smoke blocks promotion; a documented promotion checklist exists.
- **Tests:** the smoke script itself in CI.
- **Effort:** M (2 days) · **Depends on:** P1-08 · **Risk:** extra hosting cost (~$7/month est.) and seed data care (anonymise phones/addresses). · **Rollback:** tear down the staging services; no production impact.

#### P1-12 · Android push and background GPS that actually ship
- **Apps:** customer (Android), rider (Android), CI.
- **Files:** `apps/customer/android/app/build.gradle`, `apps/rider/android/app/build.gradle`, `apps/customer/android/app/src/main/AndroidManifest.xml`, `apps/rider/android/app/src/main/AndroidManifest.xml`, `apps/rider/src/lib/location.ts`, `apps/rider/src/lib/push.ts`, `apps/customer/src/lib/push.ts`, `.github/workflows/android.yml` (new).
- **Closes:** ST-04, IN-02.
- **Approach:** create the Firebase project (owner), store `google-services.json` as `GOOGLE_SERVICES_JSON` in CI, write it at build time, and **fail the build** if push is enabled and the Google Services plugin was skipped. Fix the background-geolocation plugin usage (`registerPlugin` + `addWatcher`, per the installed plugin version), foreground-service notification, battery-optimisation guidance, and the notification channel. Verify on named physical devices (e.g. Samsung Galaxy A14, Redmi Note 12) with the screen off and the app swiped away.
- **Acceptance:** a rider receives an offer push with the app killed and lands on the order after tapping; GPS updates every ≤ 10 s for 30 min with the screen off and drains < 8% battery/hour; a customer receives a status push and lands on the tracking screen; the build fails if the file is missing.
- **Tests:** JS unit tests for the payload→route mapping; a documented device matrix with results.
- **Effort:** M (3 days + device testing) · **Depends on:** owner Firebase account · **Risk:** Android OEM battery killers; document per-OEM settings. · **Rollback:** the push feature flag disables registration; the app still works with polling.

#### P1-13 · Auth lifecycle: password reset/change, last-admin guard and refresh-token family reuse detection
- **Apps:** api, admin, rider, customer.
- **Files:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `refresh-token.schema.ts`, `apps/api/src/modules/users/users.service.ts` (`suspendUser`), admin/rider login screens, `apps/customer` profile.
- **Closes:** SEC-02, SEC-05, SEC-06.
- **Approach:**
  - `POST /auth/change-password` (current password required), `POST /auth/password/reset-request` (OTP to the account phone) and `POST /auth/password/reset` (OTP + new password); all revoke every refresh token; rate-limited; UI in admin/rider login ("Forgot password?") and a rider/admin profile.
  - `suspendUser` rejects self-suspension and rejects suspending the last active admin (`countDocuments({role:'admin', isActive:true}) <= 1`).
  - Refresh tokens gain `familyId`, `jti`, `usedAt`, `revokedAt`; rotation marks the old one used; presenting a used token revokes the whole family, logs a security event and forces a re-login. No server grace window (the multi-tab fix is client-side, P2-06).
- **Acceptance:** a reset works end to end; the last admin cannot be suspended (400); replaying a used refresh token after rotation kills all sessions in the family and writes an audit entry; two tabs are handled by the P2-06 lock without triggering family revocation.
- **Tests:** auth integration specs with real Mongo, admin/rider RTL for the reset screens.
- **Effort:** L (4 days) · **Depends on:** P1-02 · **Risk:** a bug here logs everyone out; ship with a feature flag and a long-lived token grace during rollout. · **Rollback:** flag `REFRESH_FAMILY_ENFORCEMENT=off` keeps the old single-token behaviour.

#### P1-14 · Rider dispatch, presence and socket transport hardening
- **Apps:** api, rider.
- **Files:** `apps/api/src/modules/orders/orders.service.ts` (`handlePostTransition`, `riderAccept`, `unassignRider`, `updateStatus`), `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/users/users.service.ts` (`findOnlineRiders`), `apps/api/src/jobs/rider-presence.processor.ts` (new), `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/rider/src/lib/socket.ts`, `packages/shared-types/src/constants.ts`.
- **Closes:** IN-03, IN-06, IN-10, IN-11, CQ-12.
- **Approach:**
  - One offer TTL constant `DELIVERY_OFFER_TTL_SECONDS = 45` in `shared-types`; the server sends `expiresAt`; the sheet counts down from it; the BullMQ delay is the same value.
  - On unassign/re-dispatch: reset `deliveryOtpAttempts` to 0, rotate `deliveryOtp`, clear `riderId`, add a `statusHistory` note; emit `delivery:unassigned` (new event) to the old rider instead of `ORDER_STATUS: CANCELLED`.
  - Presence: socket heartbeat (client ping every 25 s) writes `rider:seen:<id>` with a 90 s TTL; a repeating BullMQ job marks a rider offline after 3 minutes without a heartbeat or GPS ping, leaves `riders:available`, and pushes no new offers; a rider with an active order keeps the order but stops receiving new offers.
  - Remove the server-side `transports: ['websocket']` restriction (keep WebSocket preferred).
- **Acceptance:** the sheet and the server expire at the same second; a killed rider app goes offline within 3 min; after a failed delivery a new rider completes with the new OTP and the old OTP is rejected; a client on a WebSocket-blocked network connects via polling (test with a proxy that drops the upgrade).
- **Tests:** gateway spec for transports, fake-timer sheet test, presence integration test, re-dispatch OTP test.
- **Effort:** M (3 days) · **Depends on:** P1-19 (integration harness) · **Risk:** auto-offline could hide a rider with a bad network. · **Rollback:** `RIDER_AUTO_OFFLINE_MINUTES=0` disables it.

#### P1-15 · Customer tracking reliability and push deep links
- **Apps:** customer, api.
- **Files:** `apps/customer/src/App.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`, new `apps/customer/src/lib/socket.ts`, `apps/customer/src/lib/push.ts`, `apps/api/src/realtime/realtime.gateway.ts` (`leave:order`, `join:order` throttle), `apps/api/src/modules/orders/orders.service.ts` (terminal emits).
- **Closes:** IN-09, IN-13, CE #11 (tracking part).
- **Approach:** one app-level socket provided via context; tracking joins `order:<id>` on mount and leaves on unmount (server `leave:order`); poll `GET /orders/:id` every 10 s while the screen is open and the socket is down, every 30 s otherwise; treat REJECTED as terminal and show the reason + restaurant call; label rider GPS stale after 60 s; deep-link active-order pushes to `/orders/:id/track`; remove `order.rider.vehicleInfo` (no such data) or add the field consistently (decision: remove the UI line and keep the projection honest).
- **Acceptance:** stopping the API for 60 s during tracking recovers without a reload; restarting the API reconnects; a rejected order shows the terminal banner; after 100 mount/unmount cycles the server's order-room membership is back to baseline.
- **Tests:** RTL with a mocked socket, gateway room test, push route unit test.
- **Effort:** M (3 days) · **Depends on:** P1-14 (gateway changes) · **Risk:** refactoring the socket touches the whole customer app. · **Rollback:** keep the old per-screen socket behind a flag for one release.

#### P1-16 · Checkout identity, pin truth, address book and saved-data semantics
- **Apps:** customer, api.
- **Files:** `apps/customer/src/screens/CheckoutScreen.tsx`, `GuestSignInModal.tsx`, `ProfileScreen.tsx`, `apps/customer/src/store/auth.store.ts`, `apps/api/src/modules/users/users.service.ts` (address upsert).
- **Closes:** IN-04, IN-05, CE #5, CE #6, CE #10.
- **Approach:** `PATCH /users/me` before ordering when the name changed; the guest modal returns the authenticated user and the order payload is rebuilt from it; the map readout turns red/amber with "Outside delivery area (X km, max 15 km)" and disables Place Order; saved-address saving upserts by `addressLine + lat + lng` (no duplicates) and respects the 10 cap with a clear error; "Clear Saved Data" either clears everything (auth + cart + recent searches) with an explicit confirmation or is renamed "Sign out" with a separate "Clear all data"; `CartPanel` gets the same store-closed and drift guard as `CartScreen`.
- **Acceptance:** an edited name survives a reload; a modal phone edit does not revert the local identity; a 79 km pin shows red and the button is disabled; two orders with the same address keep one saved address; the cart panel disables checkout when the store is closed; the clear action's label matches what it clears.
- **Tests:** checkout RTL (pin states, identity), address upsert API test, profile RTL.
- **Effort:** M (2 days) · **Depends on:** P1-01, P1-02 · **Risk:** low · **Rollback:** per-change revert.

#### P1-17 · Live board exceptions and a server-side active-order query
- **Apps:** admin, api.
- **Files:** `apps/admin/src/pages/DashboardPage.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts` (new `GET /orders/active`), `apps/admin/src/components/OrderDrawer.tsx`.
- **Closes:** IN-07, IN-08.
- **Approach:** a server endpoint returning one bucket per active status (`PLACED`, `ACCEPTED`, `PREPARING`, `READY`, `RIDER_ASSIGNED`, `PICKED_UP`, `DELIVERY_FAILED`, plus `REJECTED` in the last 24 h) with per-bucket limits and a board DTO (id, number, status, total, customer name, rider name, age, OTP-locked flag). The board renders an Exceptions column with age badges and actions (assign, re-dispatch, cancel, override), refetches every 10 s and on socket events.
- **Acceptance:** with 5,000 historical orders an old stuck DELIVERY_FAILED order is still visible; a new exception appears within 10 s; each action works from the board and is recorded in status history.
- **Tests:** API spec for the active query, admin RTL for the exception column and actions.
- **Effort:** M (2 days) · **Depends on:** P1-14 (re-dispatch) · **Risk:** low · **Rollback:** keep the old board behind a flag.

#### P1-18 · Push store-config changes to customer sockets
- **Apps:** api, customer.
- **Files:** `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/app-config/app-config.module.ts`, `apps/customer/src/App.tsx`.
- **Closes:** IN-01, CE #7.
- **Approach:** join every customer socket to a `customers` room on connect; `updateSettings()` emits `store:config:updated` to `customers` and `restaurant:main`; the customer invalidates `appConfig` on receipt. Keep the 5-minute staleTime as a backstop.
- **Acceptance:** toggling "closed" in admin changes an open customer app within 1 s (banner + disabled checkout); a reconnected socket re-joins and receives the next change.
- **Tests:** gateway room test, app-config emit test.
- **Effort:** S (0.5 day) · **Depends on:** nothing · **Risk:** low · **Rollback:** revert.

#### P1-19 · Real-persistence integration tests and one order-lifecycle e2e
- **Apps:** api.
- **Files:** `apps/api/test/integration/rider-claim.spec.ts`, `otp-cap.spec.ts`, `settlement.spec.ts`, `delivery-finalisation.spec.ts`, `apps/api/test/lifecycle.e2e-spec.ts`, `apps/api/test/jest-e2e.json`, `apps/api/package.json`, `.github/workflows/ci.yml`.
- **Closes:** CQ-25, CQ-26.
- **Approach:** `mongodb-memory-server` pinned to one Mongo version with `replSet` (for transactions), a real ephemeral Redis (or `ioredis-mock` only where the semantics don't matter), the real services/guards/pipe, and a fake gateway that records emitted events. Four money-path specs plus one lifecycle: verified customer token → `POST /orders` (2 items, promo, 50 points) → ACCEPTED → PREPARING → READY → rider accept → PICKED_UP → wrong OTP ×5 (locked) → admin override or re-dispatch with a rotated OTP → DELIVERED → assert the rider ledger +109,300, loyalty +57, payment status and the recorded socket events. Run in CI in < 5 min.
- **Acceptance:** deleting the `$lt: 5` OTP filter or the rider claim condition makes a test fail (mutation check recorded in the PR); the lifecycle test fails if any side effect is removed.
- **Tests:** these are the tests.
- **Effort:** L (4 days) · **Depends on:** P1-03 for the delivery-finalisation spec; the harness itself has no dependency and starts first · **Risk:** flakiness; pin versions, seed deterministically, no shared state. · **Rollback:** tests only.

#### P1-20 · Customer state batch: ratings, pagination, back, sold-out, stock release
- **Apps:** customer, api.
- **Files:** `OrderDetailScreen.tsx`, `OrdersScreen.tsx`, `ProductDetailScreen.tsx`, `ItemDetailContent.tsx`, `MenuRow.tsx`, `FocusMode.tsx`, `AddButton.tsx`, `CartScreen.tsx`, `SearchScreen.tsx`, `HomeScreen.tsx`, `apps/api/src/modules/menu/menu.service.ts` (`releaseStock`).
- **Closes:** CQ-04, CQ-05, CQ-06, CQ-07, CQ-08, CE #1, CE #8, CE #9.
- **Approach:** read `order.rating.*` and render submitted stars read-only; a real page cursor for orders (server page size 50); one back callback on the product page and an error Retry; one shared `isSoldOut(item) = !item.isAvailable || item.stockCount === 0` helper used by every menu component; search includes sold-out items marked as such (keeps the existing UI branch meaningful); `releaseStock` never flips `isAvailable` back on (staff decides), or tracks `autoSoldOut` and only clears that.
- **Acceptance:** a rating persists on screen; 120 past orders are all reachable; one back press from a product page returns one screen; a stock-0 item shows Sold out and the `+` gives an explanatory toast; a cancelled order does not re-enable an 86'd item; search shows a sold-out item with a chip.
- **Tests:** RTL per screen, menu service unit test for releaseStock.
- **Effort:** L (4 days across the screens) · **Depends on:** nothing · **Risk:** touching many screens; do it as a series of small PRs. · **Rollback:** per-screen revert.

#### P1-21 · Idempotency across reloads and timeouts
- **Apps:** customer.
- **Files:** `apps/customer/src/screens/CheckoutScreen.tsx`, new `apps/customer/src/lib/pending-order.ts`.
- **Closes:** CE #13.
- **Approach:** persist `{key, sig, createdAt}` in `localStorage` (`ff-pending-order`) for 10 min; reuse when the serialized payload matches; keep it after a timeout and show "Retry placing order" (same key) plus "Check my orders"; clear it only on a 201 or when the payload changes. The server already returns the existing order on a duplicate key (add an `Idempotent-Replay: true` response header for clarity).
- **Acceptance:** a simulated timeout after the server committed, followed by a reload and retry, yields exactly one order and lands on it; editing the cart generates a new key; the pending record is gone after success.
- **Tests:** RTL with a mocked timeout, API integration for duplicate-key replay.
- **Effort:** S (1 day) · **Depends on:** nothing · **Risk:** a stale key could return an old order if the payload matches exactly; the 10-min TTL and payload signature bound it. · **Rollback:** remove the persistence, behaviour returns to today's.

#### P1-22 · Frontend performance and mobile startup
- **Apps:** customer, rider.
- **Files:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, `apps/customer/vite.config.ts`, `apps/rider/vite.config.ts`, `TrackOrderScreen.tsx`, `capacitor.config.ts` (both), `index.html` files, `package.json` (`@fontsource/inter`).
- **Closes:** PF-02, PF-03, PF-12.
- **Approach:** `React.lazy` every map-heavy and secondary route with a skeleton Suspense fallback; fit the map bounds once when the order loads (do not refit on every rider GPS update; pan only if the rider leaves the viewport); bundle Inter locally; hide the splash on app-ready instead of a fixed 2 s.
- **Acceptance:** the maps chunk is not modulepreloaded on the home screen; Lighthouse CI budgets pass (customer initial ≤ 160 KB gzip, rider ≤ 170 KB); no font network request; TTI improvement recorded in the PR.
- **Tests:** Lighthouse CI budget job, a map test that the fit callback runs once.
- **Effort:** M (2 days) · **Depends on:** nothing · **Risk:** lazy loading can flash; use meaningful skeletons. · **Rollback:** revert per route.

#### P1-23 · Port and environment hygiene
- **Apps:** api, tooling.
- **Files:** `apps/api/src/main.ts` (secondary listener), `apps/api/src/app.module.ts` (env path), `apps/api/.env.example`, `scripts/setup-env.mjs`, `render.yaml` (`RIDER_PAYOUT_PAISA`).
- **Closes:** PF-14, ST-05, SEC-18.
- **Approach:** delete the secondary HTTP listener; resolve `envFilePath` explicitly (repo root or app directory); remove legacy Lahore `VITE_RESTAURANT_LAT/LNG` and SMS prompts from the setup script; default the example to `NODE_ENV=development`; delete the obsolete payout variable.
- **Acceptance:** only one port listens; starting from the repo root finds `apps/api/.env`; `git grep 31.5204` is empty; `git grep RIDER_PAYOUT_PAISA` is empty.
- **Tests:** a startup test from the repo root and from `apps/api`.
- **Effort:** S (0.5 day) · **Depends on:** nothing · **Risk:** low · **Rollback:** revert.
