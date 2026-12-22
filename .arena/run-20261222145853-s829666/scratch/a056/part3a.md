## 5. Work packages

Packages are grouped by phase. Each has the eleven fields the brief requires. Effort: **S** ≤ ½ day, **M** = 1–3 days, **L** > 3 days. Dependencies refer to other package IDs. The traceability matrix in section 6 is the reverse index.

### Phase 0 — Emergency (security and secrets), week 1

#### WP-0.1 Secret incident response and repository purge
- **Apps:** repository-wide (API, customer, admin, rider).
- **Files/modules:** `fast-food-management-system.zip` (delete only, never open), `.dockerignore`, `.gitignore`, `.github/workflows/ci.yml`, `render.yaml`, git history, Render environment group.
- **Closes:** SEC-19, ST-08, CQ-22.
- **Approach:** (1) Freeze deploys and snapshot the database. (2) `git rm fast-food-management-system.zip` and `git rm -r --cached apps/api/dist packages/*/dist`. (3) Purge history with `git filter-repo --path fast-food-management-system.zip --invert-paths --force`, force-push with lease, and have every clone re-cloned. (4) Rotate every value that was in the archive: the Atlas database user password, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Cloudinary key/secret and Redis credentials, generated with `openssl rand -base64 48` and stored only in the Render env group and the local ignored `.env`. (5) Add `fast-food-management-system.zip`, `**/dist` and `**/.env*` to `.dockerignore`; rebuild the image and verify no archive or env file is inside it. (6) Enable GitHub push protection and a gitleaks pre-commit hook.
- **Acceptance:** `git log --all -- fast-food-management-system.zip` is empty; `gitleaks detect --source . --redact` is clean; the old Atlas user and Redis credentials are rejected; an old forged JWT returns 401; the rebuilt image contains no `.env`/zip.
- **Tests:** gitleaks CI job; a smoke test that the API boots with the new env; a manual check that old tokens fail.
- **Effort:** M.
- **Depends on:** none. It must be first.
- **Risk:** History rewrite disrupts every clone and logs all users out; rotation invalidates settlement QRs. Coordinate a maintenance window and announce it.
- **Rollback:** The history rewrite is not rolled back (a mirror of the old repo is kept offline). Rotation is not rolled back by design; if a new key breaks a provider, fix the configuration, never restore the old value.

#### WP-0.2 CI security gates
- **Apps:** repository-wide.
- **Files/modules:** `.github/workflows/ci.yml`, `.github/dependabot.yml`, `package.json`.
- **Closes:** SEC-10.
- **Approach:** Add jobs: `pnpm audit --prod --audit-level=high`, gitleaks (full history on push to main, diff on PR), CodeQL for JavaScript/TypeScript (weekly), Dependabot for npm, GitHub Actions and Docker, and a Docker build on PR. Fail the pipeline on any of them.
- **Acceptance:** A deliberately vulnerable branch fails the audit job; a fake secret in a branch fails gitleaks; the Docker build runs.
- **Tests:** CI run on a throwaway PR with a planted test secret and an intentionally old dependency.
- **Effort:** S.
- **Depends on:** WP-0.1 (history must be clean before gitleaks can pass).
- **Risk:** Audit noise from dev-only packages; scope to `--prod` and document exceptions with an expiry date.
- **Rollback:** Remove the new jobs from `ci.yml`; the code is untouched.

#### WP-0.3 Auth lifecycle hardening
- **Apps:** API, admin, rider, customer (password screens).
- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts`, `auth.controller.ts`, `auth.module.ts`, `refresh-token.schema.ts`, `apps/api/src/modules/users/users.service.ts` (`suspendUser`), `apps/admin/src/pages/LoginPage.tsx`, `apps/rider/src/screens/LoginScreen.tsx`, `apps/*/src/lib/api.ts`.
- **Closes:** SEC-02, SEC-05, SEC-06, SEC-15.
- **Approach:** Add `POST /v1/auth/change-password` (requires the current password, revokes all refresh tokens and disconnects sockets), `POST /v1/auth/forgot-password` (rate-limited, single-use token hashed in DB, 15-minute TTL, delivered by the configured SMS/WhatsApp provider) and `POST /v1/auth/reset-password`. Add `familyId`, `jti` and `replacedByHash` to the refresh-token schema; if an already-rotated token is presented, delete the whole family and alert. Guard `suspendUser`: reject when the target is the actor or the last active admin. Add a Redis-backed per-identifier exponential backoff (5 failures → 1 min, 10 → 15 min) on top of the per-IP limits.
- **Acceptance:** A rider can reset a forgotten password and log in; an admin cannot suspend themselves or the last admin (400 with a reason); reusing a rotated refresh token logs out the family; 6 wrong passwords on one identifier delays the 7th even from a new IP.
- **Tests:** `auth.service.spec.ts` for family revocation and reset-token single use; controller e2e for self/last-admin suspension; a manual two-browser reuse test.
- **Effort:** M.
- **Depends on:** WP-0.1 (secrets), WP-0.5 (OTP pepper for reset codes if OTP is used).
- **Risk:** Password reset via SMS depends on a provider; keep an admin-initiated reset as fallback. Changing the refresh schema requires a migration (see WP-2.1).
- **Rollback:** Feature-flag the new endpoints off; old refresh tokens keep working until the schema migration is reverted.

#### WP-0.4 Customer identity verification and phone normalisation
- **Apps:** API, customer.
- **Files/modules:** `apps/api/src/modules/auth/auth.service.ts` (`guestSignIn`, `findOrCreateCustomer`), `auth.controller.ts`, `apps/api/src/modules/users/user.schema.ts` (device ids), `packages/utils/src/phone.ts`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/store/auth.store.ts`.
- **Closes:** SEC-01, CQ-15; customer problems #4 and #14.
- **Approach:** One exported validator/normaliser (`normalizePakistaniPhone` + `isValidPakistaniMobile`) used by the modal, checkout and the API DTO. Store a hashed device id with `lastSeenAt` on the customer. A first-time phone may place one order as today; a returning phone on an unknown device must pass the existing OTP endpoints (or a 4-digit PIN, decision D1) before the API returns order history, saved addresses or loyalty. A verified device is trusted for 180 days. Checkout no longer has its own regex. Name edits are persisted through `PATCH /v1/users/me`.
- **Acceptance:** `0300-1234567`, `0300 1234567`, `00923001234567`, `+92 300 1234567` all work in the same field; a second device with the same phone is challenged; a first order still works with no SMS provider; a blocked phone gets a clear message.
- **Tests:** `packages/utils/src/phone.spec.ts`; auth e2e for first order, known device, unknown device; a checkout component test for each accepted format.
- **Effort:** M.
- **Depends on:** WP-0.3 for reset/OTP plumbing, WP-0.5 for OTP hashing.
- **Risk:** Requiring OTP by default reduces conversion and costs SMS money. Mitigate with device trust, a limited first-order path, and measuring conversion during the pilot (decision D1).
- **Rollback:** Set `REQUIRE_CUSTOMER_OTP=false` and the device check to warn-only; the normaliser stays because it is a bug fix.

#### WP-0.5 Key separation, QR nonce and OTP hashing
- **Apps:** API.
- **Files/modules:** `apps/api/src/modules/riders/riders.module.ts` (HMAC at lines ~297-337), `apps/api/src/modules/auth/auth.service.ts` (OTP hash), `apps/api/src/modules/auth/phone-otp.schema.ts`, `render.yaml`, `apps/api/.env.example`.
- **Closes:** SEC-07, SEC-13, SEC-14.
- **Approach:** Introduce `SETTLEMENT_QR_SECRET` (independent of `JWT_SECRET`) with a key id so it can rotate. Include a random `jti` in the QR payload, store `{ jti, riderId, amountPaisa, expiresAt, usedAt }` in a TTL-indexed collection, and reject a used nonce. Hash phone OTPs with `createHmac('sha256', OTP_PEPPER).update(code)` and keep the 5-attempt cap. Document rotation for both keys.
- **Acceptance:** Rotating `JWT_SECRET` logs users out but old settlement QRs still validate until their own secret rotates; a QR scanned twice settles once; an OTP lookup with a leaked database alone cannot brute-force the code without the pepper.
- **Tests:** HMAC unit tests for tamper, expiry, reuse; an OTP hash test that the same code with a different pepper does not match.
- **Effort:** S.
- **Depends on:** WP-0.1.
- **Risk:** Existing QR codes and OTP records become invalid; do it in a maintenance window and clear the OTP collection.
- **Rollback:** Keep the old key as `SETTLEMENT_QR_SECRET_PREVIOUS` for one release; accept both during the transition.

### Phase 1 — Launch blockers, weeks 1–5

#### WP-1.1 Atomic delivery finalisation, discrepancy and reconciliation
- **Apps:** API, admin.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (`verifyOtpAndDeliver`, `adminDeliverOverride`, `finalizeDeliverySideEffects`), `order.schema.ts` (`deliveredAt`, `cashDiscrepancyPaisa`), `apps/api/src/modules/riders/riders.module.ts` (`addUnsettledCash`), `apps/api/src/modules/users/users.service.ts` (`adjustLoyaltyPoints`), new `apps/api/src/common/mongo-unit-of-work.ts`, new `apps/api/src/jobs/reconciliation.processor.ts`, `apps/admin/src/components/OrderDrawer.tsx`.
- **Closes:** CQ-11, CQ-09.
- **Approach:** Wrap the delivery order update, rider ledger `$inc`, loyalty credit and audit insert in one `session.withTransaction` (Atlas is a replica set). Pass the session through the service calls. Emit sockets and FCM only after commit, via an outbox record consumed by a BullMQ worker. Write `deliveredAt` in the same update. Show `cashDiscrepancyPaisa` with expected vs collected in the admin drawer and settlement dialog. Add a nightly reconciliation job that compares delivered totals, the ledger and settlements per rider and alerts on any mismatch.
- **Acceptance:** An injected Mongo error after the order write leaves no delivered order without rider cash and no rider cash without an order; the customer points are awarded once; the discrepancy is visible to the admin; the reconciliation report is zero for a clean test data set.
- **Tests:** Integration test with a failure hook between the writes (asserts no partial state); a duplicate-delivery test (409, ledger once); a discrepancy test; a reconciliation mismatch test.
- **Effort:** L.
- **Depends on:** WP-1.17 (the integration harness) can start in parallel; the test lands with this package.
- **Risk:** Transactions need a replica set and retry handling; an order may fail while the rider is at the door. The rider sees a retryable error and the order stays PICKED_UP. Keep the old non-transactional path behind a flag for one week.
- **Rollback:** Feature flag `USE_ORDER_TRANSACTIONS`; turn it off to return to the current behaviour while keeping the discrepancy display.

#### WP-1.2 Promo integrity
- **Apps:** API, admin, customer.
- **Files/modules:** `apps/api/src/modules/promos/promos.module.ts`, `promo.schema.ts`, `apps/api/src/modules/orders/orders.service.ts` (create, cancel, transition), `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/customer/src/screens/CheckoutScreen.tsx`.
- **Closes:** CQ-02, CQ-10, CQ-28 (promo naming); customer problem #3.
- **Approach:** Rename the admin form state, payload and table to `usageLimit`. Move `consume()` into the order transaction with a filter that enforces the global limit **and** the per-user limit (`$expr: { $lt: [{ $ifNull: [`$usedBy.${userId}`, 0] }, perUserLimit] }`). Add `refund()` on cancel/reject. The checkout Apply button signs the user in first (or shows the modal) instead of calling the authenticated validate endpoint anonymously. Keep the promo table refreshed from the same field names.
- **Acceptance:** A capped promo can be created; two concurrent orders cannot exceed the cap or the per-user limit; a cancelled order restores the use; a first-time guest can apply a promo after the sign-in prompt; the admin table shows `used / usageLimit`.
- **Tests:** Controller test for create with `usageLimit`; integration test for concurrent consume; cancel-refund test; a checkout component test for the sign-in-before-apply path.
- **Effort:** M.
- **Depends on:** WP-1.1 (transaction).
- **Risk:** A promo used in an already-placed order may be refunded twice if the cancel path runs twice; guard with an idempotent `promoRefunded` flag.
- **Rollback:** Keep the admin rename (a bug fix); disable the transaction path with the same flag as WP-1.1.

#### WP-1.3 Loyalty redemption and validation conversion
- **Apps:** API, customer.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/api/src/main.ts` (ValidationPipe), `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts`, `apps/api/src/modules/app-config/app-config.module.ts`.
- **Closes:** CQ-03, SEC-08; customer problem #2.
- **Approach:** Send a numeric `redeemPoints` (available points, or a customer-editable amount capped by the server). Remove `enableImplicitConversion`; add explicit `@Type(() => Number)` on numeric DTO fields. Add `POST /v1/orders/quote` that runs the same pricing pipeline without writes and returns subtotal, discount, loyalty discount, delivery fee and total; checkout displays that quote instead of its own arithmetic.
- **Acceptance:** With 50 points the server total drops by Rs. 50 and the preview matches to the paisa; `true` is rejected instead of coerced to 1; a string `"5"` still works where the DTO expects a number; no DTO silently accepts an array.
- **Tests:** DTO validation tests for each numeric field; an integration test of quote vs create totals; a checkout component test for the displayed total.
- **Effort:** M.
- **Depends on:** WP-1.2 (pricing order), WP-1.1 for the create path.
- **Risk:** Removing implicit conversion may break frontends that send strings. Fix the callers in the same PR and keep a one-week log-only mode that records rejected payloads before enforcing.
- **Rollback:** Re-enable implicit conversion temporarily; the numeric payload and quote screen are safe to keep.

#### WP-1.4 Store settings save and radius pin
- **Apps:** API, admin.
- **Files/modules:** `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/api/src/modules/app-config/app-config.module.ts`, `store-settings.schema.ts`, `app-config.spec.ts`.
- **Closes:** CQ-01, ST-11.
- **Approach:** Remove `otpVerificationRequired` from the save payload and render it read-only from `GET /app-config` (it is derived from provider configuration). Clamp `maxDeliveryRadiusKm` to `@Max(MAX_DELIVERY_RADIUS_KM)` (15) in the DTO, show "15 km (fixed)" in the admin, and keep the Chiniot coordinates as defaults with a warning if they are edited.
- **Acceptance:** Every field on the settings form saves with 200; a 16 km payload returns 400; a 15 km payload returns 200; the public config still reports 15 km; the form shows the pinned value.
- **Tests:** Controller test with the real `ValidationPipe` for 15/16 km and the full settings payload; an admin form test.
- **Effort:** S.
- **Depends on:** none.
- **Risk:** Staff saving other fields may now see a read-only OTP line; communicate it.
- **Rollback:** Revert the form change; the server clamp stays (it is a business rule).

#### WP-1.5 Checkout integrity
- **Apps:** customer, API.
- **Files/modules:** `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/customer/src/components/GuestSignInModal.tsx`, `apps/customer/src/store/auth.store.ts`, `apps/customer/src/components/CartPanel.tsx`, `apps/customer/src/screens/ProfileScreen.tsx`, `apps/api/src/modules/users/users.controller.ts`.
- **Closes:** IN-04, IN-05; customer problems #5, #6, #10 (address duplicates and Clear Saved Data), #13.
- **Approach:** (1) Call `PATCH /v1/users/me` before placing an order when the name changed and invalidate the profile query. (2) `GuestSignInModal.onSuccess` returns the authenticated user; rebuild the order payload from it. (3) `setCoordinates` computes the Haversine distance and sets the green "Pin set" only inside the radius; otherwise red "X km away, maximum 15 km" and a disabled submit; the message uses one decimal. (4) Before saving an address, match an existing one by rounded coordinates and line and update it instead of creating a duplicate; the checkbox defaults to off when it already exists. (5) Persist the idempotency key in `sessionStorage` keyed by a hash of the payload for 30 minutes, so a reload-retry reuses it. (6) Clear Saved Data also removes `fastfood-cart` and `ff-recent-searches`. (7) `CartPanel` reuses the cart sync check and respects store closed.
- **Acceptance:** A name edit survives a reload; a guest-modal edit is the identity used by the order; an out-of-radius pin is red and cannot submit; placing the same order twice across a reload creates one order; an address saved twice does not duplicate; Clear Saved Data empties all three keys.
- **Tests:** Checkout component tests for radius, phone and idempotency; a Playwright-style E2E for reload-retry if Playwright is added; users controller test for the name patch.
- **Effort:** M.
- **Depends on:** WP-0.4 (phone), WP-1.3 (quote).
- **Risk:** Address matching could merge two genuinely different houses on the same street; match on coordinates within ~10 m plus the address line.
- **Rollback:** Each sub-fix is independent; revert the sessionStorage key to the in-memory ref if it misbehaves.

#### WP-1.6 Cart and menu truth
- **Apps:** customer, API, admin.
- **Files/modules:** `apps/customer/src/screens/menu/MenuRow.tsx`, `FocusMode.tsx`, `AddButton.tsx`, `HomeScreen.tsx`, `SearchScreen.tsx`, `CartScreen.tsx`, `CartPanel.tsx`, `ProfileScreen.tsx`, `apps/api/src/modules/menu/menu.service.ts`, `menu.schema.ts`, `packages/utils/src/index.ts`.
- **Closes:** CQ-07, CQ-08; customer problems #8 and #10 (CartPanel / Clear Saved Data).
- **Approach:** Add one shared `isSoldOut(item)` helper (`!isAvailable || stockCount === 0`) and use it in every menu surface. Make `updateMenuItem` keep availability consistent with stock, and make `toggleAvailability` refuse to enable a zero-stock item. Add an `autoSoldOut` flag: `reserveStock` sets it, `releaseStock` clears availability only when it is set, so an item 86'd by staff stays 86'd. Return unavailable items in search with a sold-out flag instead of hiding them, or delete the dead UI branch; the plan chooses returning them for consistency. Clear Saved Data clears the cart and recent searches.
- **Acceptance:** An item with `stockCount: 0` shows Sold out everywhere and its `+` is disabled with a reason; after a cancelled order a deliberately 86'd item stays disabled; after a normal stock-out it becomes available again; search shows sold-out items with the chip.
- **Tests:** `isSoldOut` unit tests; menu service tests for reserve/release with `autoSoldOut`; component tests for each menu surface.
- **Effort:** M.
- **Depends on:** none.
- **Risk:** Showing sold-out items in search changes relevance; cap the list at 25 as today.
- **Rollback:** Keep the helper and the availability fix; revert the search inclusion to the old filter.

#### WP-1.7 Orders, detail and rating
- **Apps:** customer, API.
- **Files/modules:** `apps/customer/src/screens/OrdersScreen.tsx`, `OrderDetailScreen.tsx`, `ProductDetailScreen.tsx`, `TrackOrderScreen.tsx`, `ItemDetailContent.tsx`, `apps/api/src/modules/users/users.service.ts` (projection), `apps/api/src/modules/orders/orders.service.ts` (list).
- **Closes:** CQ-04, CQ-05, CQ-06, CQ-23; customer problems #1, #9, #11 (history part).
- **Approach:** Read ratings from `order.rating.*` and hide the form once present. Replace the ever-growing `limit` with a real `page` cursor or `useInfiniteQuery` at the server's 50-item page size. Pass only one callback from `ProductDetailScreen` (or call `onAdded ?? onClose`). Remove the phantom `vehicleInfo` line or add the field to the rider schema and projection; the plan removes the line and shows "Delivery Partner". Add a retry branch to Product Detail for network errors.
- **Acceptance:** A submitted rating appears immediately and cannot be submitted twice; the 51st order is reachable; adding from the product page goes back exactly one screen; an offline product page offers Retry.
- **Tests:** Component tests for rating display, load-more and product navigation; a list service test for page 2.
- **Effort:** M.
- **Depends on:** none.
- **Risk:** Low; UI-only except the list query.
- **Rollback:** Per-screen reverts.

#### WP-1.8 Tracking reliability
- **Apps:** customer, API, rider.
- **Files/modules:** `apps/customer/src/screens/TrackOrderScreen.tsx`, new `apps/customer/src/lib/socket.ts` and a provider in `App.tsx`, `apps/customer/src/lib/push.ts`, `apps/api/src/realtime/realtime.gateway.ts`, `packages/shared-types/src/enums.ts`, `apps/rider/src/screens/OrderAssignedScreen.tsx`.
- **Closes:** PF-03, IN-06, IN-09, IN-13; customer problem #11 (tracking part).
- **Approach:** Fit map bounds once per order id and update only the rider marker afterwards. Add `delivery:unassigned` with a message instead of emitting CANCELLED to the old rider. Move the tracking socket into one app-level provider (like the rider app). Deep-link push notifications to `/orders/:id/track` for active orders. Add a "Last seen X s ago" state when the rider GPS is stale, and show REJECTED as terminal with the restaurant phone link after PLACED.
- **Acceptance:** The map does not jump on every GPS tick; the rider does not see "cancelled" when unassigned; one customer socket exists; tapping a push opens tracking; a rejected order shows a terminal banner.
- **Tests:** A component test with fake GPS updates asserting one fit and many marker updates; a gateway test for the unassigned event; a push payload unit test.
- **Effort:** M.
- **Depends on:** WP-1.10 (socket changes).
- **Risk:** Consolidating the socket touches app lifecycle; keep the old screen socket behind a flag for one release.
- **Rollback:** Restore the screen-local socket; the event and deep-link fixes are independent.

#### WP-1.9 Rider dispatch and presence
- **Apps:** API, rider, admin.
- **Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (dispatch, transition), `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/modules/users/user.schema.ts` (`lastSeenAt`), `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/admin/src/pages/RidersPage.tsx`, new heartbeat endpoint.
- **Closes:** IN-03, IN-10, CQ-12.
- **Approach:** Send `expiresAt` in the offer and derive the countdown from it in the sheet (no hard-coded 30). Add `lastSeenAt` updated by a 60 s heartbeat; a scheduled sweep marks riders offline after 5 minutes and emits `riders:presence`. On re-dispatch/unassign reset `deliveryOtpAttempts` and rotate `deliveryOtp`. Record declines per rider per order and do not re-offer within 10 minutes.
- **Acceptance:** The sheet countdown equals the server TTL at any clock; a rider whose app was killed shows offline within 5 minutes and receives no offer; a re-dispatched order accepts a fresh OTP; a declined rider is not immediately re-offered.
- **Tests:** Dispatch worker test for expiry; presence sweep test with fake timers; OTP reset integration test.
- **Effort:** M.
- **Depends on:** WP-1.10.
- **Risk:** Marking a rider offline during a temporary network blip; use a 5-minute grace and keep the active-order assignment untouched.
- **Rollback:** Disable the sweep with a flag; the TTL and OTP reset stay.
