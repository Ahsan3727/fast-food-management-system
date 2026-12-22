# FastFood Delivery Platform — Full Engineering Review

**Repository:** `D:\fast-food-management-system` · commit `6a62b15` (`main`)
**Review date:** 22 December 2026
**Scope:** `apps/api`, `apps/customer`, `apps/admin`, `apps/rider`, `packages/shared-types`, `packages/ui`, `packages/utils`, workspace configuration, Docker/Render deployment and CI.
**Fixed business rules (treated as constraints, not recommendations):** one restaurant in Chiniot, 15 km delivery radius, cash on delivery, rider cash ledger and settlement, Leaflet + OpenStreetMap tracking, FCM push.

---

## Assumptions, method and how to read this report

- The review is a **static read of the code on disk**, cross-checked against `PROJECT.md`, `AUDIT_AND_ROADMAP.md` and `CUSTOMER_EXPERIENCE.md`. Every finding below was checked against source; where an earlier document was stale, the code wins.
- The test suite was **not executed** in this review environment (Node and pnpm are not on the shell PATH), so statements about tests describe coverage that exists in the repository, not a green run. Test counts are per-file `it()` counts.
- **Bundle weights** are measured from the committed `apps/*/dist` build output (gzip computed locally). They are the last build in the repo, so they may lag HEAD source, but they are real shipped weights, not estimates.
- The tracked release archive was inspected **read-only** (archive listing and key-by-key placeholder check). No secret value is reproduced anywhere in this report; only variable names and value lengths appear.
- `PKR` means Pakistani rupees; **paisa** is 1/100 of a rupee. All money is handled as integer paisa.
- **Severity:** *Critical* = in normal operation it can lose money or data, allow an account takeover, or block all order-taking; *High* = it breaks a core workflow, or is a major security, availability or disaster-recovery risk; *Medium* = a real bug or risk with a workaround; *Low* = polish, maintainability or a minor edge case.
- **Effort:** *S* = up to half a day, *M* = one to three days, *L* = more than three days (or a multi-week migration).
- **Priority order** in section 2 is severity first, then likelihood/certainty, then effort within the same severity.

---

## 1. Executive summary

This is a **good codebase with a production-grade domain core and a hobby-grade operations shell**. The money and state logic is genuinely well designed: server-authoritative pricing, integer paisa everywhere, an explicit order state machine, atomic rider claim, a capped delivery OTP, an authoritative rider cash ledger, and an HMAC-signed settlement QR. The monorepo is also clean, and the shared `@fastfood/shared-types`, `@fastfood/utils` and `@fastfood/ui` packages are actually used across all four apps instead of being decorative.

What stops it from being safe for real customers is not the domain design; it is the **edges around it**: a tracked release archive that contains a populated server `.env` (database, JWT, Cloudinary and Redis credentials), a passwordless customer identity that lets anyone with a phone number read someone else's orders, a few frontend/backend contract mismatches that make admin forms fail silently, non-atomic cash finalisation, missing backups/monitoring, and free-tier hosting that sleeps under load. Many of the launch blockers listed in the older `AUDIT_AND_ROADMAP.md` have since been fixed in code (OTP display, rider creation, refresh race, menu 100× price bug, Redis-less `READY`, offline-rider dispatch), but the audit was not regenerated, so it now overstates the remaining work and understates the newer gaps.

| Dimension | Score / 10 | One line |
|---|---|---|
| **Code quality** | **7.0** | Disciplined domain code with strict TypeScript, but roughly 180 `any` escapes, very large module files, several cross-layer contract bugs, and no integration test of the money paths. |
| **Structure** | **7.0** | Sensible monorepo and module boundaries with real shared packages; documentation drift, committed build output, and duplicated frontend plumbing pull it down. |
| **Performance** | **6.5** | Well-indexed Mongo queries, aggregation-based analytics and a wired Redis socket adapter, but order creation is a serial 9–21 round-trip chain, the API is deployed in Singapore while every user is in Chiniot, bundles are eager and search is unindexed. Compute handles 500 orders/hour easily; latency and the rider fleet are the limits (see §3.4). |
| **Security** | **4.5** | Strong auth primitives (argon2, rotating hashed refresh tokens, DB-checked JWT, Helmet, CORS allowlist, validation, rate limits) undermined by live credentials inside a tracked archive, phone-only customer identity, no password recovery, and no backup/audit/monitoring story. |
| **Market readiness** | **5.5** | The order loop is wired end to end in code, but credential exposure, operations, verification, infrastructure and observability gaps still make unsupervised customer traffic risky. |

**Headline score: 5.9 / 10** for a first real deployment (the five dimension scores average 6.1, marked down for the credential exposure); roughly **7.5–8 / 10** for a supervised pilot once the ten fixes in section 2 are done.

**Strongest parts to preserve:**
- Integer-paisa money invariant and server-side re-pricing (`packages/utils/src/money.ts`, `apps/api/src/modules/menu/menu.service.ts:164-247`).
- Atomic concurrency primitives: conditional status updates, atomic rider claim (`orders.service.ts:790-801`), OTP attempt cap (`orders.service.ts:833-884`), `$gte` cash settlement (`riders.module.ts:200-226`), single-use refresh rotation (`auth.service.ts:353-372`).
- Ownership and privacy checks on orders, OTP, tracking rooms and rider locations (`orders.service.ts:441-456`, `realtime.gateway.ts:140-238`).
- Clean shared packages genuinely used by every app.

---

## 2. Top 10 most important fixes, in priority order

| # | Fix | Why here | Severity / Effort | Detailed IDs |
|---|---|---|---|---|
| 1 | **Rotate the leaked credentials and purge the release archive from git** | Critical: the tracked zip contains a populated `apps/api/.env`; anyone with a clone can forge admin JWTs or reach the database, Cloudinary and Redis directly | **Critical / M** | SEC-19 (also CQ-22, ST-08) |
| 2 | **Verify customer identity** and normalise phone input everywhere | Critical: anyone who knows a customer's phone number can take over the account and read their orders, addresses and loyalty points; checkout also rejects phone formats that sign-in accepts | **Critical / M** | SEC-01, CQ-15 |
| 3 | Make **delivery completion and the cash ledger atomic**, and show the discrepancy | Critical: the order is marked DELIVERED before the rider ledger and loyalty are updated, so a crash loses rider cash or customer points | **Critical / M** | CQ-11, CQ-09 |
| 4 | Make the admin **Store Settings** form save again **and pin the 15 km radius** | High and certain: every admin save returns HTTP 400 (staff saves pass, because the four fields they send all exist in the DTO), so delivery fee, radius, hours, maintenance mode and store identity cannot be changed from the panel; and once it saves, the pinned 15 km rule is one edit away from 100 km (ST-11) | **High / S** | CQ-01, ST-11 |
| 5 | Make **promo creation** work and show the real usage limit | High and certain: the create form always sends an unknown field, so promos with a usage cap fail; the table reads a field the API never returns | **High / S** | CQ-02 |
| 6 | Fix the **loyalty redemption contract** | High: the UI promises a full-points discount but sends a boolean, so the customer is asked for more cash at the door than the preview showed | **High / S** | CQ-03 |
| 7 | Move to **always-on hosting in one region with Redis, database backups and alerting** | High: the API is on Render's free plan, which sleeps and drops WebSockets; it runs in Singapore while every user is in Chiniot; there is no documented backup or monitoring | **High / S–M** | PF-01, PF-15, SEC-03, SEC-04 |
| 8 | Close the **auth lifecycle gaps**: password reset/change, self-lockout guard, refresh-token reuse detection | High: staff and riders have no password recovery, an admin can suspend themselves, and a stolen refresh token has no family revocation | **High / M** | SEC-02, SEC-05, SEC-06, SEC-07 |
| 9 | Make **Android push and background GPS actually shippable** | High: the FCM code and permissions exist, but no `google-services.json` is present, so the Gradle plugin is skipped and push cannot work in the APK | **High / S** | IN-02, ST-04 |
| 10 | Tighten **rider dispatch and presence** | Medium: offer expiry is 30 s in the UI but 60 s on the server; riders can stay "online" after the app dies; re-dispatch keeps a locked OTP attempt counter; the server accepts WebSocket only | **Medium / M** | IN-03, IN-10, CQ-12, IN-11 |

---

## 3. Detailed findings

### 3.1 Code quality

| ID | Sev | Effort | Finding & evidence | Fix |
|---|---|---|---|---|
| **CQ-01** | High | S | Admin settings save is rejected. `apps/admin/src/pages/StoreAndPromosPage.tsx:107` sends `otpVerificationRequired`, but `UpdateStoreSettingsDto` (`apps/api/src/modules/app-config/app-config.module.ts:46-69`) has no such field, and the global pipe uses `forbidNonWhitelisted: true` (`apps/api/src/main.ts:55-62`) → HTTP 400 for every admin save. | Either add `otpVerificationRequired` to `StoreSettings` + DTO and use it in `isOtpRequired()`, or remove it from the payload and show it read-only. Add a controller-level test with the real `ValidationPipe`. |
| **CQ-02** | High | S | Promo creation fails and usage is mis-displayed. The admin sends `maxUses` (`StoreAndPromosPage.tsx:149`) while `CreatePromoDto` expects `usageLimit` (`promos.module.ts:42`); the table also reads `p.maxUses` (`StoreAndPromosPage.tsx:395`) while the schema field is `usageLimit` (`promo.schema.ts:25`). Unknown fields are rejected by the global pipe. | Rename the form state, payload and display to `usageLimit`; add a promos controller test. |
| **CQ-03** | High | S | Loyalty redemption preview and server disagree. `CheckoutScreen.tsx:116-119` subtracts the full points value, but `CheckoutScreen.tsx:368` sends `redeemPoints: true`; with `enableImplicitConversion` (`main.ts:60`) the API's `@IsInt()` DTO sees `1`, so only one point (Rs. 1) is redeemed (`orders.service.ts:238-249`). The customer pays the difference in cash at the door. | Send a numeric point count (`redeemPoints: availablePoints` or a user-editable amount), remove global implicit conversion and use explicit `@Type(() => Number)`, and display the server-calculated total. |
| **CQ-04** | Medium | S | Submitted ratings never appear. The API stores `order.rating.{foodRating,riderRating,comment}` (`order.schema.ts:93-99`, `orders.service.ts:995-1005`), but `OrderDetailScreen.tsx:363-373` reads top-level `order.foodRating`, `order.riderRating` and `order.ratingComment`. The screen keeps offering "Rate" and a second submit returns 409. | Read from `order.rating` and disable the form once `order.rating` exists. |
| **CQ-05** | Medium | S | Order history is unreachable past 50. `OrdersScreen.tsx:19,26` always requests `page=1` and only raises `limit` (20 → 40 → 60); the API caps the limit at 50 (`orders.service.ts:430`), so after the 60 request returns 50 items, the condition `orders.length >= limit` is false and "Load more" disappears (`OrdersScreen.tsx:228-231`). | Use a real page cursor (`page` state) or infinite query with the server's 50-item page size. |
| **CQ-06** | Medium | S | Adding an item from the Product Detail page requests two back navigations. `ProductDetailScreen.tsx:53` passes both `onClose={() => navigate(-1)}` and `onAdded={() => navigate(-1)}`, and `ItemDetailContent.tsx:74-75` calls both; the second is redundant and can skip a screen in the history. | Pass only one callback for the page variant (or make `handleAdd` call `onAdded ?? onClose`). |
| **CQ-07** | Medium | S | Sold-out detection ignores stock. `MenuRow.tsx:57`, `FocusMode.tsx:12` and `AddButton.tsx:21` check only `!item.isAvailable`; an item with `stockCount === 0` still looks buyable, and tapping `+` silently does nothing. `CartScreen.tsx:36` already does the correct combined check. | Add one shared helper (`isSoldOut = !isAvailable \|\| stockCount === 0`) in `shared-types`/`utils` and use it in all menu components. |
| **CQ-08** | Medium | S | Cancelling an order can re-enable a menu item that staff deliberately disabled. `menu.service.ts:291-294` always sets `isAvailable: true` on stock release, even if the item was 86'd for another reason. | Track whether availability was auto-cleared by stock (`autoSoldOut` flag), or never flip availability in `releaseStock`; let staff re-enable. |
| **CQ-09** | Medium | S | Cash discrepancies are recorded but never shown. The API writes top-level `cashDiscrepancyPaisa` (`order.schema.ts:75`, `orders.service.ts:930-937`), while `OrderDrawer.tsx:294` reads `order.payment?.cashDiscrepancyPaisa`. | Read `order.cashDiscrepancyPaisa` and show it prominently with the expected vs collected amounts. |
| **CQ-10** | Medium | M | Promo usage is not atomic with the order and is never rolled back. `orders.service.ts:357-361` consumes the promo after the order is saved and only logs failure; cancelling/rejecting an order does not restore the promo use (`orders.service.ts:601-659`, `1020-1068`). `consume()` also enforces the global limit but not the per-user limit atomically (`promos.module.ts:157-183`). | Reserve/consume inside the order transaction (or an outbox), enforce `usedBy.<user> < perUserLimit` in the update filter, and refund on cancel/reject. |
| **CQ-11** | **Critical** | M | Delivery completion is not atomic with cash and loyalty. `orders.service.ts:833-852` marks the order DELIVERED, then `finalizeDeliverySideEffects()` (`:930-975`) updates the rider ledger and loyalty in separate writes. A process crash or Mongo error between them loses rider cash or customer points with no retry or reconciliation. | Use a Mongo transaction for order + rider ledger + loyalty (Atlas is a replica set), or write an outbox record in the same update and process it idempotently. Add a nightly reconciliation job and the integration test in CQ-25. |
| **CQ-12** | Medium | S | Re-dispatch keeps a locked OTP counter. `DELIVERY_FAILED → READY` only clears `riderId` (`orders.service.ts:596-599`); `deliveryOtpAttempts` is not reset, so a new rider is blocked by the `$lt: 5` filter (`:839`, `:864-866`) and needs an admin override. | Reset `deliveryOtpAttempts` (and optionally rotate the OTP) on re-dispatch/unassign. |
| **CQ-13** | Medium | M | Two browser tabs can log the user out. The single-flight refresh promise is per tab (`apps/customer/src/lib/api.ts:36-63`, `rider/src/lib/api.ts:35-62`, `admin/src/lib/api.ts:35-59`), while the refresh token is shared through `localStorage` and rotates single-use on the server. The losing tab calls `logout()` and overwrites the winner's token with `null`. | Use a `BroadcastChannel`/`localStorage` lock or a short server-side grace window that returns the rotated token to the second caller. |
| **CQ-14** | Low | S | Dead and truncated search code. `orders.service.ts:484-498` computes `phoneCandidates` and then does nothing with it (`if (...) { // already covered }`), and `matchedCustomerIds` is capped at the first 50 matching customers, so orders of later matches are silently omitted from search results. | Remove the dead branch, or add an explicit phone `$or` clause; either paginate the customer match or search orders by a denormalised phone/name field. |
| **CQ-15** | Medium | S | Checkout rejects phone formats that sign-in accepts. `CheckoutScreen.tsx:567` uses `/^(\+92\|0)?3\d{9}$/`, while `normalizePakistaniPhone` (`packages/utils/src/phone.ts:5-24`) accepts spaces, dashes, parentheses, `0092…` and `+92 …`. A user can sign in with `0300-1234567` but is blocked by checkout; conversely the 10-digit `3001234567` passes the regex despite the "11-digit" message. | Normalise first, validate the canonical `+923XXXXXXXXX`, and reuse one shared validator in checkout, the guest modal and the API. |
| **CQ-16** | Low | S | Order-number generation is more complex than it needs to be: a bootstrap seed plus a `seq === 1` recovery branch plus a 3-attempt retry loop (`orders.service.ts:58-126`, `299-355`). It is correct, but hard to reason about. | Keep the atomic counter, move recovery into one idempotent `ensureCounter()` and document the invariant. |
| **CQ-17** | Low | M | Three 300–480 line "modules" mix schema, service, controller and DTOs in one file: `riders.module.ts` (481 lines), `app-config.module.ts` (315), `promos.module.ts` (231). `orders.controller.ts:42-164` also defines all order DTOs inline while other domains use `*.dto.ts`. | Split into `*.schema.ts`, `*.service.ts`, `*.controller.ts`, `*.dto.ts` per Nest convention. |
| **CQ-18** | Low | S | The shared Zod schemas are unused. `packages/shared-types/src/schemas.ts` (159 lines) is exported from `index.ts:4`, but no app imports any of its schemas; the API uses class-validator and the frontends hand-write types. | Either adopt them as the contract (see the tech table) or delete the module and its zod dependency chain. |
| **CQ-19** | Low | M | The three frontends duplicate the same plumbing: base-URL resolution, token refresh, 401 retry, socket bootstrap and auth stores (`apps/*/src/lib/api.ts`, `apps/*/src/store/*auth*`). The copies have already drifted (customer boot does not gate on `bootStatus`; rider does). | Extract a small `packages/api-client` (axios factory + refresh single-flight + socket factory) and per-app thin stores. |
| **CQ-20** | Low | S | Dead dependency and dead state: `pino`/`pino-pretty` are declared (`apps/api/package.json:49-50`) but never imported; `@hookform/resolvers` is declared in the customer app but never used; customer `bootStatus` is written (`auth.store.ts:40,59,80`) but no customer component reads it. | Remove unused dependencies, or wire pino logging; gate customer screens on `bootStatus` like rider/admin, or remove the field. |
| **CQ-21** | Low | M | Type-safety escapes are common: roughly 180 `any` usages in source (API 69, admin 64, customer 33, rider 13), mostly around Mongo lean results, socket payloads and page data. `strict` is on, so these are deliberate holes, not compiler failures. | Type the socket payloads from `shared-types`, define API response interfaces, and enable `no-explicit-any` as a warning with a per-directory budget. |
| **CQ-22** | Low | S | Build artefacts are committed despite being ignored: 160 files under `apps/api/dist` plus `packages/*/dist` and `fast-food-management-system.zip` are tracked while `.gitignore:6-15` excludes them. Diffs are noisy and clones are bloated, and committed `dist` can be executed or packaged by any local or tooling path that does not rebuild first. Both documented production paths rebuild from source (`render.yaml:14-15`; `Dockerfile:2,12-14,29`), so they do not ship stale `dist`. | `git rm -r --cached` the dist folders (keep building in CI/Docker) and remove the archive (SEC-19). |
| **CQ-23** | Low | S | Phantom fields and duplicate endpoints. `TrackOrderScreen.tsx:597` renders `order.rider.vehicleInfo`, but `UsersService.findManyByIds` only selects `_id name phone` (`users.service.ts:33-41`) and the rider model has no vehicle field. `POST /menu` and `POST /menu/items` are identical handlers (`menu.controller.ts:70-82`). | Add `vehicleInfo` to the user/rider schema and projection (or remove the UI line); delete one of the duplicate menu routes. |
| **CQ-24** | Low | S | Reporting attributes revenue to the order's creation time, not delivery: `getTodaySummary` and `getAnalytics` filter/group `DELIVERED` orders by `createdAt` (`orders.service.ts:519-570`, `1110-1122`), so an order placed before midnight and delivered after is counted on the wrong day. Relatedly, `EarningsScreen.tsx:48,104` labels lifetime totals as "Week: Mon–Sun". | Group revenue by a `deliveredAt` timestamp (add it on delivery) and fix or remove the week label. |
| **CQ-25** | Medium | M | The API unit tests never touch real persistence. `orders.service.spec.ts:32-58` builds the Order model from `jest.fn()` and hand-applies `$set`/`$push`, `auth.service.spec.ts:18-47` mocks the user and refresh models, and none of the 10 unit specs under `apps/api/src` opens a database. The atomic filters the report praises — rider claim, OTP `$lt` cap, settlement `$gte` — are therefore asserted against whatever the mock returns, not against MongoDB's matched-count and operator semantics. | Add integration tests with `mongodb-memory-server` (pinned version) for the four money/state paths: rider claim under two concurrent accepts, OTP attempt cap and lockout, settlement over-payment, and delivery finalisation. Keep the unit tests. |
| **CQ-26** | Medium | M | No end-to-end order lifecycle test. `apps/api/test/contract.e2e-spec.ts` (546 lines) is an HTTP contract/RBAC suite: it boots the controllers with every service mocked (`:75-94`) and a fake Mongo connection (`:48-49`, `:177`), so it proves routing, guards and DTO validation but never walks customer create → kitchen → rider accept → OTP deliver → ledger. A regression in the state machine or its side effects would still pass it. | Add one lifecycle e2e against ephemeral Mongo + Redis (or testcontainers): create the order, transition it through the real services, and assert the rider ledger, loyalty and emitted socket events. Run it in CI. |
| **CQ-27** | Low | S | Frontend tests cover stores and utilities only. Existing specs: customer `cart.store.spec.ts` (16 cases), `menu.utils.spec.ts` (28), `chooseLayout.spec.ts` (34), `delivery.spec.ts` (16), `hooks-order.spec.ts` (7), `ItemDetailSheet.spec.tsx` (1); admin `admin.store.spec.ts` (2), `unwrap.spec.ts` (3); rider `auth.store.spec.ts` (2). No test covers `CheckoutScreen` (where CQ-03 and CQ-15 live) or `TrackOrderScreen`, and no coverage threshold is configured (`apps/api/package.json:72-83`; CI runs tests without `--coverage`, `ci.yml:42-49`). | Add Testing Library tests for checkout totals/phone validation and tracking; add a coverage gate (e.g. lines ≥ 60% to start) once the integration tests exist. |
| **CQ-28** | Low | S | Naming is inconsistent across layers: the same menu handler exists as `create` and `createItem` (`menu.controller.ts:70-82`); two socket events differ by one letter but carry different payloads (`RIDER_LOCATION_UPDATE` = one rider vs `RIDER_LOCATIONS_UPDATE` = fleet, `packages/shared-types/src/enums.ts:68,71`); three files named `*.module.ts` are not Nest modules but schema + service + controller + DTO bundles (`riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, see CQ-17); and one promo field is `maxUses` in the admin UI, `usageLimit` in the DTO and `usageLimit` in the schema (`StoreAndPromosPage.tsx:149`, `promos.module.ts:42`, `promo.schema.ts:25`). The last one is exactly the mismatch behind CQ-02. | Pick one canonical term per concept (`usageLimit`; `rider:location` vs `fleet:locations`), delete the duplicate route, split the module files, and add a naming note to the review checklist so the next contract field is checked on both sides. |

**What is already good in this area:** the money invariant is consistent, DTO validation is strict, order transitions are centralised, and most comments explain *why* rather than *what*. The core order tests are meaningful *unit* tests (28 cases in `orders.service.spec.ts`, including concurrency of the claim, OTP lockout, PII stripping and Redis failure), but they mock persistence (CQ-25) and there is no lifecycle test (CQ-26).

---

### 3.2 Project structure

| ID | Sev | Effort | Finding & evidence | Fix |
|---|---|---|---|---|
| **ST-01** | Medium | S | Documentation drift. `PROJECT.md:171-180` says the service area is fixed in code and env is ignored, but `StoreSettings` now overrides centre and radius (`app-config.module.ts:149-155`, `225-254`; `orders.service.ts:149-155`) — the rule-enforcement problem is ST-11. It says OTP endpoints are removed/404 (`PROJECT.md:271-276`), but they exist (`auth.controller.ts:52-64`). It says `packages/ui` is not in the local checkout (`PROJECT.md:70`), but it is. `AUDIT_AND_ROADMAP.md` still lists C1–C8 as launch blockers although most are fixed. | Regenerate `PROJECT.md` and the audit from the current commit; add a CI check for doc links/snippets if possible. Treat `CUSTOMER_EXPERIENCE.md` as the most current of the three. |
| **ST-02** | Medium | M | No staging environment or environment separation. There is one Render blueprint (`render.yaml`) pointing at production URLs, with `autoDeploy: false`; the frontends ship committed `.env.production` files and there is no `.env.staging`. Every change is tested locally or in production. | Add a staging API + staging static sites (or a preview deploy per PR) with separate Mongo/Redis, and a documented promotion path. |
| **ST-03** | Medium | S | The API contract is hand-written on both sides. There is no OpenAPI/Swagger document and no generated client; each app re-declares shapes (`apps/customer/src/screens/menu/menu.types.ts:7-29`, `useAppConfig.ts:6-33`, `apps/admin/src/pages/MenuPage.tsx:16-33`, `apps/rider/src/store/auth.store.ts:4-11`). This is the root cause of CQ-01/02/03/15. | Add `@nestjs/swagger` and generate a typed client package, or convert the DTOs to shared Zod and reuse them on both sides. Then fail CI on drift. |
| **ST-04** | High | S | The Android projects are committed but cannot deliver push: both `apps/rider/android/app/build.gradle:47-53` and `apps/customer/android/app/build.gradle` apply the Google Services plugin only if `google-services.json` exists, and no such file is present. `.gitignore` correctly excludes it, but there is no documented CI/secret path to supply it. | Document and automate injecting `google-services.json` from a CI secret at build time; add a build check that fails if push is expected but the plugin was skipped. |
| **ST-05** | Medium | S | Environment handling is inconsistent. `scripts/setup-env.mjs:168-189` still writes legacy `VITE_RESTAURANT_LAT/LNG` values pointing at Lahore (`31.5204`, `74.3587`) and asks SMS/Twilio questions; `apps/api/.env.example:38` lists old Vercel origins while `render.yaml:62` lists Render origins; the API loads `.env` from the process CWD (`app.module.ts:32`), so running from the repo root misses `apps/api/.env`. | One documented env schema per app, generated examples, and an explicit `envFilePath` resolution. Remove legacy keys and Lahore values. |
| **ST-06** | Low | S | No root `README.md`; `PROJECT.md` is the handbook, but there is no short "what is this, how do I run it, who owns it" entry point. There is also no `LICENSE`. | Add a 1-page README that links to `PROJECT.md` and the review. |
| **ST-07** | Low | S | Tooling gaps: no `.prettierrc` despite Prettier in root devDependencies; no `.nvmrc`/`.node-version`; `vitest` is used by admin/rider scripts but declared only at the root (`apps/admin/package.json`, `apps/rider/package.json`). | Pin Node with `.nvmrc`, declare per-package test dependencies, add a Prettier config. |
| **ST-08** | Low | S | The repo root carries a generated archive (`fast-food-management-system.zip`, which also carries credentials — SEC-19) and a committed `dist` tree (see CQ-22), which hides real source changes in review. | Remove them from version control. |
| **ST-09** | Low | S | `packages/ui/src/index.ts:5` packs two exports onto one line (`export * from './EmptyState';export * from './components/Skeleton';`), and none of the three web apps ship a `public/` directory (no favicon, web manifest or robots.txt). | Format the barrel; add basic static assets and a web app manifest for the customer web app. |
| **ST-10** | Low | M | The API has no migrations framework; schema changes rely on Mongoose defaults plus one-off scripts (`migrate-idempotency`, `migrate-rider-salary`). There is no migration ledger. | Adopt `migrate-mongo` (or an ordered scripts folder with a `migrations` collection) and run it in deploy. |
| **ST-11** | High | S | The pinned 15 km delivery rule is admin-mutable. The business rule is one restaurant in Chiniot with a 15 km radius, and `packages/utils/src/restaurant.ts:5-8` encodes it (`RESTAURANT_LAT/LNG`, `MAX_DELIVERY_RADIUS_KM = 15`). But `UpdateStoreSettingsDto` accepts `maxDeliveryRadiusKm` from 1 to 100 and any valid latitude/longitude (`app-config.module.ts:50-52`), and order creation prefers the stored settings over the constants (`orders.service.ts:149-155`): one admin form edit can widen the radius to 100 km or move the restaurant. | Clamp the DTO to at most 15 km (or reject widening without an explicit code/config change), keep `MAX_DELIVERY_RADIUS_KM` as the source of truth for the default, show the pinned value in the admin UI, and add a controller test that a 16 km payload is rejected. |

**Structure that should be kept:** the pnpm workspace + Turborepo layout is correct; the API is a set of cohesive feature modules rather than a layer cake; the shared packages are consumed by all apps; and the Docker multi-stage build intentionally builds from source instead of trusting committed `dist`.

---

### 3.3 How the apps work together (order lifecycle, sockets, auth)

| ID | Sev | Effort | Finding & evidence | Fix |
|---|---|---|---|---|
| **IN-01** | Medium | S | Customers never receive store-config changes. `AppConfigService.updateSettings()` emits `store:config:updated` only to `restaurant:main` (`app-config.module.ts:252`), while the customer app listens for it (`apps/customer/src/App.tsx:161-163`) but is only joined to `user:<id>`. Open customer sessions keep stale open/closed/maintenance state until the 5-minute refetch. | Emit to a `customers` room (or all sockets) as well, or rely on `GET /app-config` with a shorter TTL and push a data-only FCM. |
| **IN-02** | High | S | Push cannot work in the native builds without `google-services.json` (see ST-04). The JS registration code exists and is correct (`apps/rider/src/lib/push.ts:6-60`, `apps/customer/src/lib/push.ts:13-77`), and the manifests now have notification/location permissions, so the remaining blocker is the Gradle/Firebase configuration plus real-device testing. | Add the file via CI secret, verify FCM delivery and tap deep links on a physical Android device, and add a smoke test to the release checklist. |
| **IN-03** | Medium | S | Offer expiry disagrees. The server sets `expiresAt = now + 60s` and a 60s BullMQ timeout (`orders.service.ts:1271`, `1292-1298`), but the rider sheet counts down from 30s and auto-declines at zero (`DeliveryRequestSheet.tsx:31-32`, `72-87`). A rider who dismisses at 30s can still accept from the available list for another 30s, and the admin is alerted only at 60s. | Align on one TTL (send it from the server in the payload and use it in the sheet), and track per-rider declines if that matters. |
| **IN-04** | Medium | S | Checkout identity edits are not persisted. `CheckoutScreen.tsx:344-348` only updates the local auth store; the server user is unchanged, and the next boot `/users/me` overwrites it (`App.tsx:77-80`). | `PATCH /users/me` before placing the order when the name changed, and invalidate the profile query. |
| **IN-05** | Medium | S | Guest sign-in can authenticate a different identity than the one used for the order. `CheckoutScreen.tsx:1071-1074` places the order with `pendingValues` after `GuestSignInModal` succeeded, but the user may have edited name/phone inside the modal; `finishAuth` writes the modal's values, then `placeOrder(pendingValues)` writes the stale ones back. | Have `onSuccess` receive the authenticated user, and rebuild the order payload from that user (or close and resubmit through `onSubmit`). |
| **IN-06** | Low | S | Unassigning a rider emits `ORDER_STATUS` with `CANCELLED` to the old rider (`orders.service.ts:759-762`) even though the order returns to `READY`. The rider app may show a misleading "cancelled" toast or navigate away. | Add a dedicated `delivery:unassigned` event, or emit `READY` with an explanatory message. |
| **IN-07** | Medium | S | Failed deliveries disappear from the live board. `DashboardPage.tsx:112-133` only groups PLACED, kitchen, READY and transit orders; `DELIVERY_FAILED` (and `REJECTED`) appear in no column, although they need admin action (re-dispatch, override, cancel). | Add an "Exceptions" column or a banner for `DELIVERY_FAILED` and stale unassigned orders. |
| **IN-08** | Medium | S | The live board fetches only 100 orders (`DashboardPage.tsx:41`) and groups them client-side. At 500 orders/day (or a busy hour with a long tail), an older active order can fall out of the newest 100 and vanish from the board. | Query each active status with its own limit (or add a server-side `activeOnly` endpoint); keep the board independent of history size. |
| **IN-09** | Low | M | The customer app opens two sockets for the same user: a global one in `App.tsx:96-171` and a second in `TrackOrderScreen.tsx:129-189`. Both reconnect and refresh independently. | Consolidate into one app-level socket and pass it through context, as the rider app now does (`apps/rider/src/lib/socket.ts`). |
| **IN-10** | Medium | M | Rider presence can stay "online" forever. `RealtimeGateway.handleDisconnect` only logs (`realtime.gateway.ts:136-138`); nothing marks a rider offline when the app is killed or the network drops, so the admin sees them online and `findOnlineRiders()` keeps sending them pushes. | Add a heartbeat/visibility timeout (or a `lastSeenAt` field) that auto-offlines riders after N minutes without a socket or GPS ping. |
| **IN-11** | Medium | S | The socket server accepts WebSocket only (`realtime.gateway.ts:30-36`, `transports: ['websocket']`), while all clients request `['websocket','polling']`. On networks that block WebSockets (some corporate/mobile proxies), clients cannot fall back to polling, even though polling is the standard resilience path. | Remove the server-side transport restriction; keep WebSocket preferred. |
| **IN-12** | Low | M | Customer push exists only in the native builds (`apps/customer/src/lib/push.ts:13-15` no-ops on web), and the customer web app is a first-class experience. There is no service worker, web push subscription or offline app shell. | Add a service worker + web push (VAPID/FCM) for the web app; cache the app shell. |
| **IN-13** | Low | S | Push deep links go to `/orders/:id` for customers (`apps/customer/src/lib/push.ts:63-69`) but `/order/:id` for riders (`apps/rider/src/lib/push.ts:49-53`); the customer tracking screen is `/orders/:id/track`. | Point the notification at the tracking screen for active orders. |

**Cross-app flow that is now correct (keep it that way):** the delivery OTP is returned as `{ otp }` JSON (`orders.controller.ts:189-194`) and parsed robustly including `READY` (`TrackOrderScreen.tsx:103-112`, `207`); rider creation no longer writes conflicting Mongo operators (`users.service.ts:85-104`); `READY` survives Redis being down (`orders.service.ts:1292-1302`); rider sockets are app-level (`apps/rider/src/App.tsx:92-164`); and the rider acceptance path checks online + active-order state (`orders.service.ts:769-788`).

---

### 3.4 Speed and scalability

| ID | Sev | Effort | Finding & evidence | Fix |
|---|---|---|---|---|
| **PF-01** | High | S | The API runs on Render's **free** plan (`render.yaml:10`, with the file's own comment at `:9` that free instances sleep and drop WebSockets). A sleeping instance means tens of seconds of failed requests and lost live tracking whenever the service idles; this is the single biggest availability risk. | Upgrade to an always-on paid instance (Render Starter or Fly/Railway equivalent) and keep the health check. Expected effect: removes the idle-sleep class of failures entirely. |
| **PF-02** | Medium | S | Eager bundles. `apps/customer/src/App.tsx:15-25` and `apps/rider/src/App.tsx:13-17` statically import every screen, including the Leaflet-heavy checkout/tracking/assignment screens. Measured from the committed `dist`: the rider entry is one **662 KB JS chunk (205.7 KB gzip)**, and the customer `index.html` **modulepreloads** `index` 357 KB + `vendor` 155 KB + `maps` 154 KB (≈202 KB gzip) before first paint, because `apps/customer/vite.config.ts:35-39` splits Leaflet into a `maps` chunk but every map screen is statically imported. The admin app already lazy-loads routes (`apps/admin/src/App.tsx:11-18`); its `vendor-recharts` chunk is 384 KB (105.7 KB gzip). | `React.lazy` the map screens (and other heavy routes) with a Suspense fallback. Expected effect: the ~45 KB gzip Leaflet/maps chunk and the map-heavy screens are deferred until a map screen opens; faster mobile startup. |
| **PF-03** | Medium | S | The tracking map re-fits bounds on every rider GPS update. `TrackOrderScreen.tsx:18-27` keys the fit effect on all points, and `mapPoints` (`:209-213`) includes `riderPos`, which changes every few seconds. The map jumps/zooms continuously instead of following the rider smoothly. | Fit bounds once when the order loads; afterwards keep the rider marker updated (or pan only if the rider leaves the viewport). |
| **PF-04** | Medium | M | Case-insensitive unanchored regex searches cannot use indexes: `orders.service.ts:481-499` on `orderNumber`, and `menu.service.ts:78-100` on item name/description and category name; the `{ name: 'text', description: 'text' }` index (`menu.schema.ts:60`) is never used. Fine at 10k orders, but every admin search degrades to a collection scan as the collection grows. `$text` is **not** a drop-in replacement: it matches whole stemmed tokens, so "chick" would stop matching "Chicken Burger"; the index has no category field, so category-name matches ("drinks") would be lost; and a prefix index misses a mid-string order-number fragment like "1042" in "FD-1042". | If substring semantics must stay (they should), use Atlas Search with autocomplete/ngram analyzers over the menu fields and the order fields, or denormalise a normalised customer name/phone onto the order and keep anchored regex there. If `$text` is adopted instead, accept and document the token-only semantics. Either way, drop the unused text index if regex stays. Add a compound index for the admin list filter (`status + createdAt` already exists). |
| **PF-05** | Medium | S | The menu is not cached. `GET /menu` hits Mongo on every customer browse (`menu.service.ts:62-69`), even though the menu changes rarely. At 500 orders/hour, browsing dominates read traffic. | Cache categories/menu in Redis for 30–60 s (invalidate on admin write) or use HTTP `ETag`/`Cache-Control`. Expected effect: large reduction in DB reads for the most frequent public endpoint. |
| **PF-06** | Medium | S | List endpoints return full documents. `orders.service.ts:505-515` fetches complete orders (items, statusHistory, addresses, payment) for up to 100 rows on every board refetch. `DashboardPage.tsx:38-45` sets `staleTime: 10_000` but **no `refetchInterval`**, so the board refetches on invalidation (socket events), window focus and manual refresh rather than a 10 s timer; `RidersPage.tsx:82` is the only 15 s poll in the admin app. The cost is per refresh, not a fixed timer, but each refresh is heavy. | Add `.select()` projections per endpoint and a lightweight board DTO (status, totals, customer name, rider, age). |
| **PF-07** | Low | S | `reserveStock` costs 2–3 round trips per distinct item: `findById` (`menu.service.ts:259`), `findOneAndUpdate` (`:261-265`) and, when stock hits zero, another `updateOne` to clear availability (`:269-271`). With the 50-item order cap (`orders.controller.ts:87-92`) that is up to 100–150 round trips inside order creation. | Use one `bulkWrite` with conditional filters (including the availability clear in the same operation), then one compensating release on failure. |
| **PF-08** | Low | S | The app-config cache is per process with a 15 s TTL (`app-config.module.ts:94-95`, `151-172`); with multiple API instances, a settings change can be stale on another instance for 15 s and there is no cross-instance invalidation. | Publish an invalidation event on the Redis channel, or use a shared Redis cache with explicit busting. |
| **PF-09** | Low | S | Rate limiting is in-memory (`ThrottlerModule.forRoot` in `app.module.ts:105-109`), so limits multiply by instance count and reset on restart. | Use `@nestjs/throttler`'s Redis storage when Redis is present. |
| **PF-10** | Low | S | `RedisService.memoryLocations` is an unbounded Map (`redis.service.ts:17-18`, `47-52`): entries are only pruned on read for a rider, so riders that disappear leave entries forever. | Prune on write (size/time sweep) as the gateway already does for `lastLocationEmit`. |
| **PF-11** | Medium | S | The dispatch worker is explicitly tuned for Upstash's free 500k req/day limit (`jobs.module.ts:27-35`). At 500 orders/hour plus polling, a free Redis can throttle or bill unexpectedly. | Use a paid Redis tier (or self-host) before launch; keep the polling tuning. |
| **PF-12** | Medium | S | Mobile startup cost: a 2 s splash (`apps/customer/capacitor.config.ts:8-13`, `apps/rider/capacitor.config.ts:8-13`), Google Fonts from CDN (`apps/customer/index.html:9-11`, rider/admin likewise) and map code in the entry bundle (rider: one 662 KB JS chunk; customer: a 154 KB `maps` chunk modulepreloaded in `index.html:39`). Offline startup also loses the font. | Bundle Inter locally, hide the splash when the app is ready instead of a fixed 2 s, and lazy-load maps. |
| **PF-13** | Medium | M | There are no load tests or performance budgets. `500 orders/hour` has never been simulated, and no bundle-size or API-latency budget exists in CI. | Add a k6/Artillery scenario (browse → order → READY → accept → deliver) and Lighthouse bundle budgets. |
| **PF-14** | Low | S | A second HTTP listener is opened on the "compatibility" port (`main.ts:76-92`) that serves Express but not Socket.IO. It is closed on SIGTERM/SIGINT (`:85-89`), so there is no cleanup leak, but clients reaching that port get a half-working API and the process exposes an extra public port for no benefit. | Remove the secondary port (Render and Docker can use one), or attach Socket.IO to it too. |
| **PF-15** | Medium | M | **No latency budget, and the API is in the wrong region for its users.** Order creation (`orders.service.ts:128-373`) is a serial chain of awaited round trips before the HTTP response: idempotency lookup (`:143`), customer read (`:160`), blocklist check (`:168`), active-COD count (`:177`), cart pricing (2 reads, `menu.service.ts:172,176`), promo validation (`:226`), kitchen-queue count (`:260`), stock reservation (2–3 writes per distinct item, `menu.service.ts:259-271`), loyalty debit (`:283`), order-counter increment (`:303`), order save (`:329`) and promo consume (`:358`). That is 9 round trips for a bare order and 15–21 for a 3-item cart with stock, a promo and points, before the JWT strategy's own user read on every authenticated request (`jwt.strategy.ts:25-44`). Meanwhile `render.yaml:8` deploys the API in **singapore** while every user is in Chiniot, Pakistan, and the Mongo/Redis regions are external services that are not documented anywhere in the repo. Compute is fine; the latency budget is not. See the latency budget below. | Put the API, Mongo and Redis in one region: confirm the Atlas and Redis regions, and evaluate moving all three to a Mumbai (`ap-south-1`) region, since Render has no India region and Mumbai is far closer to Chiniot than Singapore. Then cut round trips: one aggregation for the read-only pre-checks, one `bulkWrite` for stock, a cached menu, a kitchen counter instead of `countDocuments`, and promo consumption inside the order transaction. Add per-endpoint p50/p95 histograms and a CI budget. |
| **PF-16** | Low | S | **Socket fan-out is unquantified, and some room state leaks.** Every accepted rider location update (at most one per 3.5 s per rider/order, `realtime.gateway.ts:201-203`) is broadcast to the order room (`:224-228`) and to `restaurant:main` (`:231-237`). At the 125-rider fleet model in this report that is ~36 emits/s (~72 room broadcasts/s; with 10 staff sockets ~430 message deliveries/s; ~72 Redis publishes/s with the adapter). That is fine today, but it grows linearly with fleet size × staff tabs. There is no `leave` handler anywhere in the gateway, so a customer's tracking room memberships persist for the life of the socket, and `join:order` performs an unthrottled DB read per message (`:153-156`) that any authenticated socket can spam. | Batch the admin fleet map into one snapshot every 1–2 s instead of per-rider events, leave order rooms when the tracking screen unmounts, throttle `join:order`, and add a socket load test with N riders × M staff tabs. |

**Latency budget for the hot path (order creation).** This is a static budget derived from the call chain above, not a measurement; the per-round-trip figures are stated assumptions (Mongo on a warm indexed query ≈ 1–3 ms in-region; cross-region ≈ 50 ms is optimistic; a warm HTTPS request costs about one client RTT).

| Segment (order create) | Round trips | Same-region @ 2 ms | Cross-region @ 50 ms |
|---|---|---|---|
| Auth user read + pre-checks (idempotency, customer, blocklist, COD count) | 5 | ~10 ms | ~250 ms |
| Cart pricing + promo validate + kitchen count | 4 | ~8 ms | ~200 ms |
| Stock reserve (3 items) + loyalty + counter + save + promo consume | 9–12 | ~18–24 ms | ~450–600 ms |
| In-process work (validation, pricing, serialisation, 4 socket emits) | — | ~10–20 ms | ~10–20 ms |
| **API server p50 estimate** | | **~50–65 ms** | **~0.9–1.1 s** |
| Client network, Chiniot → Singapore (RTT ~120–180 ms, one RTT warm) | | **+120–180 ms** | |
| Client network, Chiniot → Mumbai region (RTT ~40–80 ms, one RTT warm) | | **+40–80 ms** | |

Proposed budgets to enforce in CI and monitoring: order-create server p95 ≤ 250 ms with the database in-region; order-create on-device p95 ≤ 500 ms; menu list p95 ≤ 80 ms once cached; admin board p95 ≤ 150 ms; rider-location end-to-end ≤ 500 ms. The region choice is the largest and cheapest lever on perceived latency; the round-trip count is the second. TLS adds two more RTT on a cold connection, which is why mobile startup should also reuse connections.

**Scalability verdict, split by tier.** *API tier:* 500 orders/hour is ≈8.3 orders/min ≈0.14 orders/s; with 10–30 API calls per order that is a few requests per second. The hot queries are indexed (`order.schema.ts:127-134`), analytics are aggregations, and rider GPS is Redis/memory with ~36 location emits/s at the modeled fleet (~72 room broadcasts/s, PF-16), so one paid instance is comfortably adequate **for the API** at that rate in compute terms. Latency is a separate limit (PF-15): with the API in Singapore and users in Chiniot, every request pays ~120–180 ms before any database work, and each of the 9–21 serial round trips in order creation adds to it.

*The fleet and the kitchen are the first limits, not the API.* Deliveries per rider-hour = `60 ÷ round-trip minutes`, so riders needed for 500 orders/hour = `500 ÷ (60 ÷ minutes)`:

| Round trip | Deliveries per rider-hour | Riders needed for 500 orders/hour |
|---|---|---|
| 15 min | 4 | ~125 |
| 20 min | 3 | ~167 |
| 30 min | 2 | ~250 |

At a 15-minute round trip, 20 riders cap at ~80 orders/hour, not 500 (even an unrealistic 5-minute trip caps 20 riders at 240/hour). The kitchen has the same shape: 500/hour is one order every 7.2 s, so an 8-minute average ticket needs ~67 parallel prep slots. 500 orders/hour is therefore a sensible API stress target but not a plausible single-restaurant peak; plan rider shifts and kitchen capacity from the measured business peak, and re-run this model with real round-trip and prep times. Multi-branch or multiple API instances will additionally require shared rate-limit/cache state and the transactions described above.

---

### 3.5 Technology choices

The required comparison is in section 4, with an explicit measurable benefit, migration cost and risk for every replacement. The short version: **keep the current stack**; the only clear replacements are infrastructure (paid always-on hosting, paid Redis, Atlas with backups), the missing contract tooling, the secrets-handling practice, and the observability stack. A framework rewrite (NestJS → something else, MongoDB → Postgres, Capacitor → React Native) would cost months and would not fix any of the top ten problems.

---

### 3.6 Security and production readiness

| ID | Sev | Effort | Finding & evidence | Fix |
|---|---|---|---|---|
| **SEC-01** | **Critical** | M | Passwordless customer identity allows account takeover. `POST /auth/guest` signs in by phone alone (`auth.service.ts:71-100`, `findOrCreateCustomer` `:311-350`); anyone knowing a customer's number can read their order history, saved addresses and loyalty balance. This is a documented trade-off, but it is the largest customer-facing security risk in the platform. | Enable the existing SMS/WhatsApp OTP flow by default for returning customers (the endpoints already exist: `auth.controller.ts:52-64`), or add a customer PIN/device trust. Keep guest sign-in only for a first order with limited data exposure. |
| **SEC-02** | High | M | No password reset or change. The auth surface has login, guest, OTP, refresh and logout only; there is no `change-password` or admin reset. A rider/staff/admin who forgets a password is locked out with no self-service recovery. | Add change-password (authenticated) and forgot-password (token by SMS/email) endpoints, rate-limit them, revoke all refresh tokens on change, and add UI. |
| **SEC-03** | High | M | No backup or disaster-recovery story is documented or automated. There is no `mongodump` job, no Atlas backup tier in `render.yaml`/docs, and no restore runbook. Rider cash ledgers and orders are the business. | Put Mongo on Atlas M10+ with continuous backups (or a scheduled `mongodump` to object storage), document a restore drill, and test it quarterly. |
| **SEC-04** | High | M | No monitoring or alerting. The only observability is Nest's console logger and `GET /v1/health` (`health.module.ts:6-29`); pino is installed but unused, there is no error tracker, no request IDs, no metrics and no uptime alert. A silent outage would only be noticed by customers. | Add Sentry (API + three frontends), pino with request IDs, uptime checks on `/v1/health`, and basic metrics (latency, 5xx rate, queue depth). |
| **SEC-05** | Medium | S | An admin can suspend themselves or the last admin. `PATCH /users/:id` (`users.controller.ts:131-145`) calls `suspendUser` (`users.service.ts:244-254`) with no self/last-admin guard; the account is immediately locked out and its tokens are revoked. | Reject self-suspension and require at least one active admin afterwards. |
| **SEC-06** | Medium | M | Refresh-token theft is not detected. `refresh()` uses `findOneAndDelete` (`auth.service.ts:353-372`); if a stolen token is used after the legitimate rotation, the legitimate user is simply logged out and no token family is revoked or alerted. | Store a token family/jti, revoke the whole family on reuse, and log an alert. |
| **SEC-07** | Medium | S | The JWT secret doubles as the settlement-QR key (`riders.module.ts:297-301`). Rotating `JWT_SECRET` logs every user out *and* invalidates the cash-settlement QR; a leak compromises both. | Use a separate `SETTLEMENT_QR_SECRET` and support key rotation. |
| **SEC-08** | Medium | S | Global implicit conversion (`main.ts:55-62`) is the root cause of CQ-03 and can silently coerce `"1"`/`true`/arrays in every DTO. It also hides type errors that `strict` TypeScript would otherwise catch. | Remove `enableImplicitConversion`, add explicit `@Type(() => Number)` where needed, and keep `whitelist`/`forbidNonWhitelisted`. |
| **SEC-09** | Medium | M | No audit log for privileged actions. Salary changes, staff creation, suspensions, settlements and settings updates are visible only in their own records or not at all. `statusHistory` covers orders and `settlements` covers cash, but there is no admin-action trail. | Add an append-only `AuditLog` collection `{actorId, action, targetId, before, after, at, ip}` and write it from the sensitive services. |
| **SEC-10** | Medium | S | Dependency and container scanning are absent from CI (`ci.yml:9-52` runs lint/typecheck/tests/build only). No `pnpm audit`, Dependabot, CodeQL, secret scanning or Docker build. | Add `pnpm audit --prod`, Dependabot, gitleaks/trufflehog, and a Docker build/push job. |
| **SEC-11** | Medium | S | The runtime is Node 20, which reached end of life in April 2026: `Dockerfile:5,17` (`node:20-slim`), `.github/workflows/ci.yml:20`, root `engines` (`package.json:25`). Security patches stop. | Move to Node 24 LTS (or 22 until 24 is supported by all tooling), update Docker/CI/engines, and pin with `.nvmrc`. |
| **SEC-12** | Medium | S | The static frontends have no security headers (CSP, HSTS, X-Frame-Options). Helmet only protects API responses; `render.yaml` configures SPA rewrites but no headers. | Add headers at the static host (Render headers file, or a CDN such as Cloudflare) with a strict CSP for the Vite apps. |
| **SEC-13** | Low | S | 6-digit OTP codes are stored as plain SHA-256 of the code (`auth.service.ts:145-146`). A database leak allows an offline brute force of all 1M codes in seconds. | Use an HMAC with a server-side pepper (or bcrypt/argon2) and keep the attempt cap. |
| **SEC-14** | Low | S | The settlement QR token has no `jti`/single-use marker (`riders.module.ts:303-337`). It is valid for 30 minutes; if a rider collects more cash within that window, an old QR can settle the new balance without the rider presenting a fresh code. | Add a nonce and mark it used, or bind it to the outstanding amount. |
| **SEC-15** | Low | S | No per-account login lockout. Protection is per IP only (`auth.controller.ts:36-41`: 5/min, 30/hour per IP); a distributed attack against one admin identifier is not slowed. | Add an identifier-based exponential backoff or temporary lock after N failures. |
| **SEC-16** | Low | S | Image uploads validate the declared MIME type only (`uploads.module.ts:19-24`, `57-67`); magic bytes are not checked, so a non-image file with an image MIME can be uploaded to Cloudinary. | Inspect the file signature (`file-type`) before uploading and reject mismatches. |
| **SEC-17** | Low | S | The Docker image ships source and dev dependencies: `pnpm install` without `--prod` (`Dockerfile:11`) and the whole build stage is copied (`Dockerfile:29`). Larger image, larger attack surface. | Use `pnpm deploy --prod` or a pruned production install, and copy only the runtime artefacts. |
| **SEC-18** | Low | S | `.env.example:6` sets `NODE_ENV=production`, which encourages production behaviour (CORS wildcard ignored, trust proxy) during local runs; the secondary port (PF-14) belongs in the deployment hygiene cleanup too. | Default examples to `development` and document production overrides. |
| **SEC-19** | **Critical** | M | **Production secrets are committed inside a tracked archive.** `fast-food-management-system.zip` is tracked (`git ls-files`; added in `af8de72`, 15 commits before `6a62b15`) and contains `apps/api/.env` with non-placeholder values for `MONGO_URI` (283 chars), `JWT_SECRET` (51), `JWT_REFRESH_SECRET` (48), `CLOUDINARY_API_KEY`/`CLOUDINARY_API_SECRET` (15/27) and `REDIS_URL` (116), plus the frontends' `.env`/`.env.production` files. `.gitignore:17-23` explicitly says `apps/api/.env*` must never be un-ignored. Second order: `.dockerignore` does not exclude the zip, so `COPY . .` (`Dockerfile:10`) puts it in the build stage and the runtime copies `/app` wholesale (`:29`) — the credentials ship inside the production image even though `.env` itself is ignored. Every clone, fork, CI cache and backup of the repo carries them. Values are not reproduced here. | Treat the keys as live until proven otherwise: delete the zip; purge it from history (`git filter-repo --path fast-food-management-system.zip --invert-paths`, force-push, have everyone re-clone); rotate the Mongo credentials, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Cloudinary key/secret and Redis credentials (rotation logs everyone out and invalidates settlement QRs, SEC-07); add the zip to `.dockerignore` and rebuild images; add gitleaks/trufflehog to CI and pre-commit plus GitHub push protection. |

**Security foundations that should be kept:**
- Argon2 password hashing and opaque, hashed, single-use refresh tokens with a TTL index (`refresh-token.schema.ts:20-26`).
- JWT strategy re-reads the user from Mongo on every request, so suspension/demotion takes effect immediately (`jwt.strategy.ts:25-44`).
- Helmet, a CORS allowlist (wildcards ignored in production), global validation with whitelisting, Mongo operator sanitisation, and per-IP throttling (`main.ts:26-64`, `app.module.ts:136-142`).
- Ownership checks on orders, OTP and socket rooms; rider GPS only from the assigned rider; PII stripped from available orders.
- Signed settlement QR with `timingSafeEqual` and a 30-minute expiry; blocklisted phones; suspended-account token revocation.

---

## 4. Technology recommendation table

Each **Replace** row states the measurable benefit, the migration cost and the risk, as required. Effort: S ≤ ½ day, M = 1–3 days, L > 3 days.

| Layer | Current | Keep or Replace | Recommended | Why (speed / cost / scale) | Migration effort | Risk |
|---|---|---|---|---|---|---|
| **Backend framework** | NestJS 10 on Express | **Keep** | NestJS 10/11, modular monolith | No rewrite: guards, DI and module boundaries already carry the domain; rebuilding `apps/api` would not improve latency at ~8 orders/min. | None now; S for the planned major upgrade | Low: staying on Nest 10 defers a forced upgrade; do it with Node 24 in one PR. |
| **Runtime** | Node 20 (EOL) | **Replace/upgrade** | Node 24 LTS (22 if a dependency lags) | **Measurable benefit:** security patches resume (Node 20 is EOL since April 2026); no benchmarked speed claim is made. | **S (~0.5–1 day):** `Dockerfile:5,17`, `ci.yml:20`, `engines` (`package.json:25`), add `.nvmrc`; rebuild the native `argon2` addon; run the suite. | **Low–Medium:** `argon2` is a native addon, so a Node 24 build must exist; Nest 10 and Mongoose 8 support Node 24. Fallback: Node 22 LTS. |
| **Language** | TypeScript 5.6, strict | **Keep** | TypeScript 5.9+, strict + `no-explicit-any` budget | Already strict; tightening ~180 `any`s is incremental, not a migration. | S | Low: no runtime change. |
| **Database/ORM** | MongoDB Atlas + Mongoose 8 | **Keep** | Same, with multi-document transactions, Atlas M10+ backups, reviewed indexes | The data model (orders, users, menu) is document-shaped and the indexes are good; a Postgres move is a rewrite with no measured speed win at this scale. | S for backups; M for transactions | Medium: transactions need a replica set (Atlas provides one) and retry handling; the code uses none today (no `$session`/`withTransaction` anywhere in `apps/api/src`). |
| **Cache/queue** | Redis + BullMQ (dispatch timeout only) | **Keep, expand** | Paid Redis; BullMQ for dispatch, FCM retries, ledger reconciliation, settlement exports | Redis is already the right tool; expanding it closes the CQ-10/CQ-11 windows without new technology. | S–M | Low: queue workers add operational surface; monitor queue depth. |
| **Real-time** | Socket.IO + Redis adapter | **Keep** | Socket.IO with polling fallback enabled, batched admin fleet updates | The adapter is already wired and scales to multiple instances; the flaws are the WebSocket-only restriction (IN-11), per-rider fan-out to every staff socket and room leaks (PF-16), not the technology. | S (minutes) | Low: enabling polling increases server connections slightly; keep WebSocket preferred. |
| **API contract** | Hand-written class-validator DTOs + hand-written frontend types | **Replace** | `@nestjs/swagger` → generated typed client (alternative: `nestjs-zod` reusing the 159-line shared Zod schemas in `packages/shared-types/src/schemas.ts`) | **Measurable benefit:** the 4 confirmed contract bugs (CQ-01/02/03/15) become compile-time errors instead of runtime 400s or wrong totals; removes 4+ hand-redeclared type sites (ST-03); all 42 DTO classes (19 exported plus 23 file-local, 10 of them in `orders.controller.ts:118-164`) become one documented contract. | **M–L (~5–8 days):** decorate 42 DTOs + controllers, generate the client, migrate the 3 frontends incrementally, starting with admin (2 of the 4 bugs). | **Medium:** generated-client churn across 3 frontends, and Swagger decorators can drift from class-validator if both remain. Mitigate by adopting on admin first and keeping the contract e2e suite. |
| **Customer frontend** | React 18 + Vite 5 + TanStack Query + Zustand | **Keep** | Same, lazy routes, local fonts, web push | Good stack for this team; no reason to rewrite. | S–M | Low: no framework migration; only incremental changes. |
| **Rider frontend** | React 18 + Vite 5 + Capacitor 8 | **Keep** | Same + verified background GPS/push | The native plugins are already chosen; finish the configuration. | S | Medium: Android background-location restrictions need a real-device test. |
| **Admin frontend** | React 18 + Vite 5 + Recharts | **Keep** | Same | Already code-split and functional. | S | Low. |
| **Frontend state** | TanStack Query 5 + Zustand 5 in all three apps (`@tanstack/react-query` and `zustand` in each app's `package.json`) | **Keep** | Same: Query for server state, Zustand for session/cart, with shared defaults and key factories | **Measurable benefit:** none from replacing - Query already provides caching, retries and background refetch, and Zustand keeps auth persisted to localStorage; a Redux Toolkit/RTK Query or SWR migration would add code without a measured speed win. The real problems are defaults and duplication: three copies of refresh/socket plumbing (CQ-19), a 10 s `staleTime` with no polling on the live board (PF-06), and ad-hoc query keys. | **S:** extract a shared `api-client` + Query defaults, add key factories and a lint rule; no library change. | **Low:** both libraries are current and maintained; the only risk is in the shared extraction, covered by the existing store tests. |
| **Mobile packaging** | Capacitor 8 (customer + rider) | **Keep** | Capacitor 8 + CI-built APK/AAB | A React Native rewrite would cost months; Capacitor is adequate for a map + forms app. | S | Low: stay on Capacitor 8; no vendor decision. |
| **Maps / tiles** | Leaflet + public OSM tiles | **Keep Leaflet; Replace tile source** | Leaflet + commercial or self-hosted OSM-compatible tiles (MapTiler, Stadia, self-hosted OSM) | **Measurable benefit:** removes public-tile throttling/blocking; OSM's public tiles are best-effort and not intended for heavy commercial traffic, and a blank map breaks live tracking. Cost moves from $0 to a metered per-1,000-tiles price (free tiers cover test/small volume). | **S (~2 h):** tile URL + key in env, attribution, re-check the rider offline cache. | **Low–Medium:** provider lock-in is low (a URL swap), but offline-caching terms and per-tile cost at fleet scale must be checked. |
| **Push** | FCM (native only) | **Keep, complete** | FCM + `google-services.json` in CI; web push for the customer web app | Push is required for riders and valuable for customers; the code exists. | S | Low: device-matrix testing only. |
| **Auth** | Custom JWT + refresh rotation | **Keep, harden** | Same + OTP for customers, password reset, token-family reuse detection | A managed auth provider (Firebase/Supabase) would lose the custom roles and add vendor lock-in; the primitives are already good. | M | Medium: requiring OTP by default changes customer UX and may lower conversion; measure it and keep a limited guest path. |
| **Secrets & config** | Env files + Render dashboard; a populated `.env` is committed inside a zip | **Replace practice** | Render env groups / GitHub Actions secrets + gitleaks/trufflehog + pushed secret scanning | **Measurable benefit:** today production DB, JWT, Cloudinary and Redis credentials are recoverable from any clone or built image (SEC-19); after rotation + history purge + scanning, a secret cannot be committed again without failing CI. | **S–M (~1–2 days):** rotate, purge history, update CI and docs. | **Medium:** history rewrite disrupts existing clones and rotation logs users out; coordinate a maintenance window. |
| **API hosting** | Render free, region `singapore` (`render.yaml:8-10`) | **Replace** | Render Starter (or Fly.io/Railway) always-on, with Atlas and Redis in the same region; evaluate a Mumbai `ap-south-1` region for all three | **Measurable benefit:** removes the idle-sleep failure class (`render.yaml:9-10` itself says free instances sleep and drop WebSockets) and cuts client RTT: Chiniot → Singapore is ~120–180 ms versus ~40–80 ms to Mumbai (estimates). Cost: $0 → single-digit USD/month. | **S (~1 h):** change the plan in `render.yaml`/dashboard; confirm the Atlas and Redis regions in their consoles and move them if they differ; keep the health check. | **Low:** cost and one maintenance window if the database is moved; deploys still restart sockets (clients reconnect). |
| **Static hosting** | Render static sites | **Keep** | Render (optionally Cloudflare Pages) | Current setup works; Cloudflare is an optional edge improvement, not required. | S | Low: no change. |
| **CI/CD** | GitHub Actions lint/test/build | **Keep, extend** | Add secret scanning, Docker build, `pnpm audit`, staging deploy, migration step, coverage gate | The pipeline is a good base but not a release gate. | S–M | Low: more CI minutes; keep jobs parallel. |
| **Payments** | COD only | **Keep** (business rule) | COD now; Easypaisa/JazzCash/card later behind a provider | Do not break the COD model; online payments are a growth item, not a fix. | L when added | Medium when added: reconciliation, refunds and webhook security. |
| **Observability** | Console logs + health endpoint | **Replace/Add** | Sentry + pino + uptime monitor + basic metrics | **Measurable benefit:** from 0 error tracking, 0 request IDs and 0 uptime alerts today to every 5xx captured with a request ID and an alert within minutes; `/v1/health` only helps if something polls it. | **M (~2–3 days):** Sentry in the API + 3 frontends, pino with request IDs, uptime check, basic metrics. | **Medium:** order payloads carry phone numbers and addresses, so error reports can leak PII; Sentry quota can be exceeded. Scrub in `beforeSend` and sample traces. |
| **Testing** | Jest (API) + Vitest (frontends), 79 API unit tests + 1 contract e2e + 109 frontend tests, all mocked persistence | **Keep, extend** | + `mongodb-memory-server` integration specs, one lifecycle e2e, coverage gate | **Measurable benefit:** today no API test touches real Mongo semantics and no test walks the order lifecycle (CQ-25/26); the money paths (claim, OTP cap, settlement, finalisation) are exactly where mock/production divergence loses cash. | **M (~3–5 days):** integration specs for the 4 paths, one lifecycle e2e, coverage gate. | **Medium:** e2e flakiness and Mongo-version drift; pin the Mongo image, run in CI, and keep the unit tests fast. |
| **Admin charts/printing** | Recharts, browser 80 mm KOT print | **Keep** | Same; evaluate a thermal-printer bridge later | Adequate for a single kitchen. | S | Low. |

---

## 5. Target architecture and phased roadmap

### 5.1 Target architecture

```mermaid
flowchart LR
  subgraph Clients
    CW["Customer web<br/>React + Vite"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS"]
  end

  subgraph Edge
    CDN["Static hosting / CDN<br/>customer · admin · rider"]
    API["NestJS API<br/>REST /v1 + Socket.IO"]
  end

  subgraph Data
    MDB[("MongoDB Atlas<br/>replica set · backups")]
    RDS[("Redis<br/>cache · BullMQ · socket adapter")]
  end

  subgraph Workers
    WK["Dispatch worker<br/>BullMQ"]
    REC["Ledger reconciliation<br/>scheduled job"]
  end

  subgraph External
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    OBS["Sentry · uptime monitor · logs"]
    SECS["Secret store<br/>CI secrets · scanning"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  RDS --> WK
  WK --> FCM
  WK --> API
  MDB --> REC
  REC --> MDB
  API --> OBS
  SECS --> API
```

Key properties of the target, versus today: one always-on API (two instances only when needed), Redis serving cache + queue + socket adapter + rate limits, Mongo transactions for money writes, an idempotent reconciliation job, integration tests around the money paths, secrets supplied at deploy time and scanned in CI, and observability on the API and all three frontends. The mobile apps stay Capacitor; the customer web app gains a service worker.

### 5.2 Roadmap

#### Now — 0–2 weeks (launch blockers)

- [ ] **Rotate and purge the leaked credentials** (SEC-19) → *done when* the archive is gone from the working tree **and** history, every key it contained has been rotated, `.dockerignore` excludes it, and a gitleaks run is green in CI.
- [ ] **Verify customer identity** (SEC-01) → *done when* a returning phone must pass SMS/WhatsApp OTP (or a PIN) before seeing order history, and checkout/guest/API use the same phone normaliser (CQ-15).
- [ ] **Make delivery finalisation atomic and visible** (CQ-11, CQ-09) → *done when* a simulated Mongo failure between order and ledger leaves no delivered order without rider cash, the admin drawer shows any discrepancy, and an integration test reproduces the crash window (CQ-25).
- [ ] **Fix admin settings + promo saves** (CQ-01, CQ-02) → *done when* an admin can save every field on `/settings` and create a capped promo, covered by controller tests.
- [ ] **Fix loyalty redemption** (CQ-03) → *done when* a 50-point redemption reduces the server total by Rs. 50 and the checkout preview matches the API response.
- [ ] **Always-on hosting + Redis + backups + uptime alert, all in one region** (PF-01, PF-15, SEC-03, SEC-04) → *done when* the API has no idle sleep, the API/Atlas/Redis regions are documented and co-located, a restore from backup has been rehearsed, and an intentional outage pages the operator.
- [ ] **Add `google-services.json` via CI and test push/background GPS on a real Android device** (ST-04, IN-02) → *done when* a rider receives an offer while the app is killed and the location keeps streaming with the screen off.
- [ ] **Auth lifecycle** (SEC-02, SEC-05, SEC-06) → *done when* a forgotten password can be reset, an admin cannot suspend the last admin, and reusing a rotated refresh token revokes the family.

#### Next — 1 month (safe for public traffic)

- [ ] Mongo transactions/outbox for order → rider ledger → loyalty (CQ-11), plus a nightly reconciliation report.
- [ ] Test harness: `mongodb-memory-server` integration specs for claim/OTP/settlement/finalisation, one lifecycle e2e, and a coverage gate (CQ-25, CQ-26, CQ-27).
- [ ] Capacity model with real round-trip and kitchen prep times; rider shift planning for the measured peak (the fleet, not the API, is the limit at 500 orders/hour).
- [ ] OTP attempt reset on re-dispatch (CQ-12); align offer TTLs (IN-03); auto-offline stale riders (IN-10); remove the WebSocket-only server restriction (IN-11).
- [ ] Customer state batch: rating display, order-history pagination, double-back, stock-aware sold-out chips, saved-address deduplication, name persistence (CQ-04..CQ-07, IN-04, IN-05).
- [ ] Live board exceptions column and server-side active-order query (IN-07, IN-08).
- [ ] Store-config push to customers (IN-01); consolidate the customer socket (IN-09).
- [ ] OpenAPI + generated client (ST-03); delete unused Zod or adopt it.
- [ ] Lazy-load routes and maps; local fonts; map fit fix (PF-02, PF-03, PF-12).
- [ ] Latency: cut the order-create round-trip chain, add per-endpoint p50/p95 histograms and the CI budget from PF-15; socket fan-out batching, room leave and `join:order` throttle (PF-16).
- [ ] Add Sentry, pino, request IDs, and a load test at 500 orders/hour (SEC-04, PF-13).
- [ ] Upgrade to Node 24 LTS and remove committed `dist`/zip (SEC-11, CQ-22).

#### Later — 2–6 months (market-leading)

- [ ] Multi-branch (only if the business explicitly changes the pinned single-restaurant rule): move coordinates, radius, menus and hours into a `Branch` collection with delivery zones. Until then, the single 15 km radius is enforced (ST-11).
- [ ] Online payments (Easypaisa/JazzCash/card) behind a provider abstraction, while keeping COD.
- [ ] Smarter dispatch: nearest idle rider, per-rider offer queue, shift management, auto-offline, live fleet ETA.
- [ ] Customer accounts with real verification, saved addresses, ratings, loyalty and web push.
- [ ] Kitchen printing integration (thermal printer bridge) and a proper KOT/receipt pipeline.
- [ ] Map tile source hardening (keep Leaflet): commercial or self-hosted OSM-compatible tiles; offline map caching for riders.
- [ ] Observability SLOs (p95 order create < 500 ms, delivery completion success > 99.9%) and error budgets.

---

## Appendix A — Status of the earlier audit and customer-experience cautions

This is a compact reconciliation so nobody re-fixes what is already done.

| Earlier item | Current status | Evidence |
|---|---|---|
| AUDIT C1 customer OTP never renders | **Fixed** | `orders.controller.ts:189-194`; `TrackOrderScreen.tsx:207` |
| AUDIT C2 rider creation 500 | **Fixed** | `users.service.ts:85-104` |
| AUDIT C3 refresh race on reload | **Fixed** (single-flight); multi-tab race remains | `apps/*/src/lib/api.ts`; CQ-13 |
| AUDIT C4 menu edit 100× prices | **Fixed** | `MenuPage.tsx:117-124`, `140-155` |
| AUDIT C5 READY 500 without Redis | **Fixed** | `orders.service.ts:1292-1302` |
| AUDIT C6 offline riders receive offers / payload mismatch | **Fixed** | `realtime.gateway.ts:117-121`; `riders.module.ts:104-117`; `DashboardScreen.tsx:117-130` |
| AUDIT C7 rider FCM + background GPS | **Partly fixed** (code + permissions; no `google-services.json`, no device test) | `apps/rider/src/lib/push.ts`; `location.ts`; `AndroidManifest.xml`; IN-02 |
| AUDIT C8 push tap + nested-route reload | **Fixed** | `apps/customer/src/lib/push.ts:63-69`; `apps/customer/vite.config.ts:12` |
| AUDIT H1 Throttler on WebSockets | **Fixed** | `common/http-throttler.guard.ts` |
| AUDIT H5 unrecoverable order states | **Mostly fixed** (admin override, unassign, failed → ready) | `orders.controller.ts:261-273`; `order.state-machine.ts:36-39` |
| AUDIT H7 socket CORS/reconnect | **Fixed** | `realtime.gateway.ts:55-67`; `AdminLayout.tsx:172-198` |
| AUDIT H9 order-number cold start | **Fixed** | `orders.service.ts:58-126`, `299-355` |
| AUDIT H10 Render free / static build | **Partly fixed** (root build; still free plan) | `render.yaml:10,96-128`; PF-01 |
| AUDIT H6 passwordless takeover | **Open by design** | SEC-01 |
| CUSTOMER_EXPERIENCE #1 rating display | **Open** | CQ-04 |
| CUSTOMER_EXPERIENCE #2 loyalty boolean | **Open** | CQ-03 |
| CUSTOMER_EXPERIENCE #4 phone privacy | **Open** | SEC-01 |
| CUSTOMER_EXPERIENCE #6 green pin outside radius | **Open** | `CheckoutScreen.tsx:674-682` shows "Pin set" with no radius check; only submit rejects (`:313-319`) |
| CUSTOMER_EXPERIENCE #7 store config not pushed | **Open** | IN-01 |
| CUSTOMER_EXPERIENCE #8 sold-out visibility | **Open** | CQ-07 |
| CUSTOMER_EXPERIENCE #9 double back on Product Detail | **Open** | CQ-06 |
| CUSTOMER_EXPERIENCE #10 CartPanel no store-closed guard / address duplicates | **Open** | `CartPanel.tsx:91-98`; `CheckoutScreen.tsx:380-394` |
| CUSTOMER_EXPERIENCE #11 order history cap | **Open** | CQ-05 |
| CUSTOMER_EXPERIENCE #13 idempotency same-session only | **Open** (improved: payload-signature key) | `CheckoutScreen.tsx:104`, `371-374` |
| CUSTOMER_EXPERIENCE #14 checkout phone regex | **Open** | CQ-15 |

---

## Appendix B — Verification notes

- All file/line references are against commit `6a62b15` on disk. Line numbers can shift with unrelated edits; the surrounding code and identifiers are the durable reference.
- The following were verified by reading implementation and, where present, tests: the state machine transitions, the OTP comparison and attempt cap, the rider claim filter, the settlement `$gte` update, the QR HMAC check, the order indexes, the global validation settings, the Render/Docker/CI configuration, and the frontend/API payloads of the failing admin forms.
- Bundle weights were measured from the committed `apps/*/dist` output (`apps/rider/dist/assets/index-D9FL5hFJ.js` 662,132 B raw / 205,689 B gzip; `apps/customer/dist/index.html` preloads 357,332 + 155,376 + 154,441 B; `apps/admin/dist/assets/vendor-recharts-BqZwxrfA.js` 384,533 B / 105,726 B gzip). They reflect the last build in the repo, not necessarily HEAD source.
- The tracked archive was inspected read-only with an archive reader and a key-by-key placeholder check; no secret value was printed or reproduced in this report.
- The latency figures in PF-15 and the budget table are a static estimate from the call chain with stated assumptions (2 ms per in-region round trip, 50 ms cross-region, client RTT estimated from distance), not measurements. The API region is `singapore` (`render.yaml:8`); the MongoDB Atlas and Redis regions are external services and must be confirmed in their consoles.
- Test inventory (per-file `it()` counts, not executed): API 79 unit tests across 10 spec files plus the 546-line contract e2e; frontends 5 admin + 102 customer + 2 rider. Persistence is mocked in all of them (CQ-25) and no test walks the full order lifecycle (CQ-26).
- Not verified at runtime: Android/FCM behaviour (no `google-services.json` and no device), actual Render cold-start duration, whether the committed `dist` matches HEAD, and whether the full test suite is green in CI.
