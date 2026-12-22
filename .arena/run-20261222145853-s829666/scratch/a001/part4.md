
---

## 5. Work packages

Every package has the same shape: ID, title, app(s), files/modules, findings closed, approach, acceptance criteria that can be tested, tests to add, effort, dependencies, risk and rollback. Packages are ordered by risk inside each phase. A package is "done" only when its acceptance criteria and tests pass in CI; a partial package does not ship.

**Legend:** Effort S ≤ ½ day, M 1–3 days, L > 3 days. "Findings closed" uses the review IDs; CP means the customer problems in `CUSTOMER_EXPERIENCE.md` section 8.

---

### Phase 0 — Emergency (security and secrets), 1–2 days plus a maintenance window

#### WP-0.1 — Purge and rotate the leaked secrets; give the settlement QR its own key

- **App(s):** repository, API, CI, hosting.
- **Findings closed:** SEC-19, SEC-07, ST-08, CQ-22.
- **Files/modules:** the tracked `fast-food-management-system.zip`; `.gitignore`; `.dockerignore`; `Dockerfile`; `apps/api/src/modules/riders/riders.module.ts` (settlement HMAC key); `render.yaml`/Render env group; `.github/workflows/ci.yml`.
- **Approach.**
  1. Treat every value in the archive as live. Do not open or print it; the review already established what it contains.
  2. Keep a mirror clone for safety. Remove the archive from all history with `git filter-repo --path fast-food-management-system.zip --invert-paths`, force-push, and have everyone re-clone. Remove `apps/api/dist` and `packages/*/dist` from tracking (`git rm -r --cached`) while keeping the build in CI/Docker.
  3. Add `*.zip`, `dist/`, `.env*` to `.dockerignore` (the Dockerfile copies the whole repo, so the archive can otherwise ship inside the image).
  4. Rotate in one maintenance window: the Mongo user/password, `JWT_SECRET`, `JWT_REFRESH_SECRET`, the Cloudinary key/secret, the Redis credentials, and the FCM service account if it was in the archive. Store the new values in a Render env group and GitHub Actions secrets.
  5. Introduce `SETTLEMENT_QR_SECRET` and `OTP_PEPPER`; the QR HMAC uses the settlement secret, not `JWT_SECRET`, so rotating login keys no longer invalidates cash settlement.
  6. Turn on GitHub push protection and run gitleaks in CI and pre-commit.
  7. Check Atlas access logs, Cloudinary usage and Redis connections for unexpected access before revoking the old keys.
- **Acceptance criteria:** `git log --all -- fast-food-management-system.zip` is empty; `git ls-files` has no archive or `dist/`; a gitleaks run over the full history is clean; the old credentials are rejected; a settlement QR generated after the change previews and settles correctly; the image contains no archive or `.env`.
- **Tests:** a CI gitleaks job; a smoke test of the settlement QR (preview → settle) on staging; a Docker image inspection step (`! test -f /app/fast-food-management-system.zip`).
- **Effort:** M.
- **Depends on:** nothing (do first).
- **Risk:** a history rewrite breaks every existing clone and open PR, and rotation logs every user out and invalidates old settlement QRs. Coordinate the window and announce it.
- **Rollback:** the history rewrite is not reversible in place; the mirror clone is the fallback. Old credentials are not restored (they are compromised). If the new QR secret breaks scanning, both sides read the same env value and can be redeployed together.

---

### Phase 1 — Launch blockers (the smallest complete, safe ordering loop)

#### WP-1.1 — Verify customer identity

- **App(s):** API, customer.
- **Findings closed:** SEC-01, SEC-13. **Customer problem:** #4.
- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `phone-otp.schema.ts`, `refresh-token.schema.ts`, `apps/api/src/modules/users/user.schema.ts`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/store/auth.store.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`.
- **Approach.** Keep the existing OTP endpoints (`/auth/otp/request`, `/auth/otp/verify`). Add a device identity: a random `deviceId` kept on the device, stored with the refresh-token record. A returning phone on a known device signs in smoothly; a new device must pass OTP (or a customer PIN if the owner chooses that option in section 11). A first-ever order may stay unverified but gets a limited session: no order history, no saved addresses, no spending loyalty, until verification. Set `isPhoneVerified` on the user when OTP succeeds and gate those features on it. Hash OTP codes with HMAC-SHA256 using `OTP_PEPPER` instead of plain SHA-256.
- **Acceptance criteria:** with an existing customer's phone and a fresh browser, order history/addresses/loyalty are not readable without the code; a correct code returns a session; 5 wrong attempts lock it; a resend inside 60 s is rejected with the wait time; blocklisted, rider, staff and suspended phones are rejected; the code never appears in logs.
- **Tests:** extend `auth.service.spec.ts` (new device vs known device, expiry, attempt cap, lockout, pepper); an integration spec against real Mongo for the OTP record; a `GuestSignInModal` component test; a manual checklist entry for the Android app.
- **Effort:** M.
- **Depends on:** WP-0.1 (pepper/secret).
- **Risk:** extra friction lowers conversion. Keep device trust long (30 days, rotating) and measure sign-in completion; the `CUSTOMER_OTP_MODE` flag allows `off | new-device | always`.
- **Rollback:** `CUSTOMER_OTP_MODE=off` restores guest sign-in without a deploy.

#### WP-1.2 — One phone format, one identity

- **App(s):** customer, API.
- **Findings closed:** CQ-15, IN-04, IN-05. **Customer problems:** #5, #14.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx` (the local regex at line ~567), `apps/customer/src/components/GuestSignInModal.tsx`, `packages/utils/src/phone.ts`, `apps/api/src/modules/users/users.service.ts`, `users.controller.ts`.
- **Approach.** Delete the checkout regex and validate with `normalizePakistaniPhone` (one shared function, already used by the modal and API). Show the canonical `+923XXXXXXXXX` in the message. When a signed-in customer edits their name, call `PATCH /users/me` before placing the order and invalidate the profile query. When the guest modal authenticates, rebuild the order payload from the returned user instead of the stale pre-modal values.
- **Acceptance criteria:** `0300-1234567`, `0300 1234567`, `+92 300 1234567`, `0092...` and `3001234567` all resolve to the same customer; a name edited at checkout survives a reload; the order is placed under the identity that was just authenticated.
- **Tests:** unit tests for the normaliser (valid/invalid set); `CheckoutScreen` component tests for the phone field and the name persistence call; an API test that two formats hit one user record.
- **Effort:** S.
- **Depends on:** WP-1.1 (same auth surface).
- **Risk:** low; the normaliser is already the API's source of truth.
- **Rollback:** pure code revert, no data migration.

#### WP-1.3 — Money-safe delivery and promo accounting

- **App(s):** API, admin.
- **Findings closed:** CQ-09, CQ-10, CQ-11.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (`verifyOtpAndDeliver`, `adminDeliverOverride`, `finalizeDeliverySideEffects`, `create`, `cancel`, `transition`), `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/modules/promos/promos.module.ts`, `apps/api/src/modules/orders/order.schema.ts`, new `apps/api/src/common/transaction.ts`, new `apps/api/src/modules/riders/rider-ledger.schema.ts`, `apps/admin/src/components/OrderDrawer.tsx`.
- **Approach.** Wrap the delivery completion write, the rider ledger credit and the loyalty award in one Mongo transaction (`withTransaction` with retry), or write an outbox event in the same update and process it idempotently. Add a ledger entry per order with a unique `(orderId, type)` index so a retry cannot double-credit. Move promo consumption/reservation into the order-creation transaction, enforce the per-user limit in the update filter, and release it on cancel/reject. Fix the admin drawer to read the top-level `order.cashDiscrepancyPaisa` and show expected vs collected. Add the nightly reconciliation report and a `deliveredAt` timestamp.
- **Acceptance criteria:** a simulated Mongo failure between the order update and the ledger leaves no delivered order without its ledger entry (or leaves an outbox entry that the worker completes); running finalisation twice credits once; cancelling an order restores the promo; the drawer shows a non-zero discrepancy; the reconciliation report is empty on a clean dataset.
- **Tests:** four integration specs against a real Mongo replica set (two riders accepting one order, OTP cap and lockout, settlement over-payment, delivery finalisation with an injected failure), plus a reconciliation unit test. These also feed CQ-25.
- **Effort:** L (3–5 days).
- **Depends on:** WP-1.8 (Atlas replica set/backup) for production, but the code and tests can start earlier.
- **Risk:** transactions need a replica set and retry handling; a bug here touches money. Keep the old path behind a flag for one release and compare reports.
- **Rollback:** disable the transaction flag and fall back to the current sequential path; the ledger entries are additive and can be reconciled.

#### WP-1.4 — Store settings that save, a radius that cannot widen

- **App(s):** API, admin.
- **Findings closed:** CQ-01, ST-11.
- **Files/modules:** `apps/api/src/modules/app-config/app-config.module.ts` (DTO and service), `apps/api/src/modules/app-config/store-settings.schema.ts`, `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/app-config.spec.ts`/controller test.
- **Approach.** Add `otpVerificationRequired` as a real settings field and DTO field (used by `isOtpRequired()`), or remove it from the form and show it read-only. Change `maxDeliveryRadiusKm` to `@Max(MAX_DELIVERY_RADIUS_KM)` and clamp in the service. Show 15 km as fixed in the admin UI. Keep `restaurantLat/Lng` editable but label them clearly.
- **Acceptance criteria:** every field on the page saves with HTTP 200 (the exact payload is used in the test); a payload of 16 km returns 400; the UI cannot enter more than 15; the order API still rejects a pin outside 15 km.
- **Tests:** a controller test with the real `ValidationPipe` for the full admin payload and the 16 km payload; an app-config service spec for the clamp.
- **Effort:** S.
- **Depends on:** nothing.
- **Risk:** low.
- **Rollback:** code revert.

#### WP-1.5 — Promo admin contract

- **App(s):** admin, API.
- **Findings closed:** CQ-02.
- **Files/modules:** `apps/admin/src/pages/StoreAndPromosPage.tsx` (form state, payload, table), `apps/api/src/modules/promos/promos.module.ts` (DTO), `apps/api/src/modules/promos/promo.schema.ts`.
- **Approach.** Rename the form field and table read to `usageLimit` everywhere. Keep the DTO's `@IsInt() @Min(1)`.
- **Acceptance criteria:** an admin creates a promo with a usage limit; the table shows `used / limit`; an invalid limit is rejected with a readable message.
- **Tests:** a promos controller validation test; an admin component test for the payload.
- **Effort:** S.
- **Depends on:** nothing.
- **Risk:** low.
- **Rollback:** code revert.

#### WP-1.6 — Loyalty redemption and explicit DTO types

- **App(s):** customer, API.
- **Findings closed:** CQ-03, SEC-08. **Customer problem:** #2.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`, `apps/api/src/main.ts`, numeric DTOs across `apps/api/src/modules/**`.
- **Approach.** Send a numeric point count (`redeemPoints: pointsToUse`), never a boolean. Add `POST /orders/quote` that runs the same pricing path as create without writing, and display its breakdown (items, promo, loyalty, delivery, total) in checkout. Remove `enableImplicitConversion` and add explicit `@Type(() => Number)` to numeric body and query fields, one module at a time, guarded by the contract tests. For launch, at minimum add `@Type` to `redeemPoints` and the order DTO and fix the client; the global removal can follow in the same package once the suite is green.
- **Acceptance criteria:** 50 available points with "redeem all" reduces the server total by Rs. 50; the checkout preview equals the order total equals the rider's collection amount; sending `true` is rejected (not coerced to 1); a query string `page=2` still works after the conversion change.
- **Tests:** an orders service spec for point maths; a contract e2e for the DTO (`true` rejected, `50` accepted); a `CheckoutScreen` component test for the preview.
- **Effort:** M.
- **Depends on:** WP-1.3 (quote shares pricing).
- **Risk:** removing implicit conversion touches every DTO; do it in one reviewed PR with the full contract suite.
- **Rollback:** revert the `main.ts` change and keep the client numeric fix (which is compatible either way).

#### WP-1.7 — Always-on hosting, one region, paid Redis

- **App(s):** infrastructure.
- **Findings closed:** PF-01, PF-11; the region half of PF-15. **Customer problem:** #12.
- **Files/modules:** `render.yaml`, hosting dashboards, `docs/operations/environments.md`.
- **Approach.** Upgrade the API from Render `free` to `starter` (always-on, no WebSocket drops). Put the API, MongoDB Atlas and Redis in the **same region**. Today the API is Singapore; confirm Atlas/Redis and move them to Singapore if they differ. Evaluate Mumbai (`ap-south-1`) for Atlas/Redis plus a host with an Indian region (for example Fly.io `bom`) as a later option: it cuts the client RTT from roughly 120–180 ms to 40–80 ms but means migrating hosting. For launch, co-location is the must; the city is a measured decision. Replace the free Redis with a paid tier sized for BullMQ + socket adapter + cache (start 250 MB, monitor).
- **Acceptance criteria:** the API does not sleep (a request after 30 idle minutes is fast); `render.yaml` shows a paid plan; the regions of API, Atlas and Redis are written down in one doc; the Redis plan is not the Upstash free tier; the health check is unchanged.
- **Tests:** a scheduled uptime probe after idle; a load test of WP-2.12 later confirms capacity.
- **Effort:** S–M (about 1 hour of config plus a data migration window if Atlas moves).
- **Depends on:** WP-1.8 if the database moves.
- **Risk:** monthly cost goes from $0 to roughly $70–120 (Render $7, Redis $10–15, Atlas M10 ~$57; estimates). Moving Atlas is a maintenance window.
- **Rollback:** keep the old Atlas cluster until the new one is verified; Render plan changes are reversible.

#### WP-1.8 — Backups and a rehearsed restore

- **App(s):** infrastructure, API.
- **Findings closed:** SEC-03.
- **Files/modules:** Atlas settings, new `scripts/backup/`, `docs/operations/backup-restore.md`, `scripts/reconcile-cash.mjs`.
- **Approach.** Atlas M10+ with continuous backups and point-in-time recovery, or a nightly `mongodump` to object storage (R2/S3) with 30-day retention if the budget is tight. Document RPO (≤ 15 min with PITR, ≤ 24 h with dumps) and RTO (≤ 2 h). Restore into staging, verify counts and money sums (orders, delivered totals, rider unsettled cash, loyalty), and write the drill report with the date. Schedule quarterly drills. Include a `mongodump` of the `order_counters` and `store_settings` collections in the drill.
- **Acceptance criteria:** a restore from a backup into staging completes and the integrity script reports zero mismatches; the report is committed under `docs/operations/`; an alert fires if the backup job has not run in 26 h.
- **Tests:** the integrity script itself (unit-tested on fixtures) and the recorded drill.
- **Effort:** M.
- **Depends on:** WP-1.7 (Atlas tier).
- **Risk:** an untested backup is not a backup; the drill is the point.
- **Rollback:** none needed (read-only drill).
