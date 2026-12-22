
### Phase 2 — Public launch (weeks 7–14)

#### P2-01 · Customer app state and stock correctness
**Apps/scope:** customer, API, shared packages · **Closes:** CQ-04, CQ-05, CQ-06, CQ-07, CQ-08, IN-01, PF-03 · **Effort:** M · **Depends on:** P1-10

**Files/modules:** `apps/customer/src/screens/OrderDetailScreen.tsx`, `OrdersScreen.tsx`, `ProductDetailScreen.tsx`, `ItemDetailContent.tsx`, `CartScreen.tsx`, `HomeScreen.tsx`, `screens/menu/MenuRow.tsx`, `FocusMode.tsx`, `AddButton.tsx`, `TrackOrderScreen.tsx`, `components/CartPanel.tsx`, `ProfileScreen.tsx`, `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/modules/menu/menu.service.ts`, `packages/shared-types/src/`.

**Approach.** Read ratings from `order.rating` and hide the form once rated. Paginate order history with the server's 50-item pages. One callback for the product page. A shared `isSoldOut(item)` helper used by every menu component. Never re-enable an item that staff disabled (`autoSoldOut` flag or no availability flip in `releaseStock`). Emit store config to a customers room. Fit the tracking map once, then follow the rider. Fix the desktop cart guard, address de-duplication and `Clear Saved Data` (also clear cart and recent searches). Open sign-in before promo validation for a first-time guest. Keep the pin radius check from `P1-10`.

**Acceptance criteria:** a submitted rating shows immediately and cannot be submitted twice; page 2 of history loads; adding from the product page navigates back once; zero-stock items show Sold out everywhere; a customer socket receives a store-config change within 2 s; the map does not jump on each GPS update; the cart panel disables checkout when the store is closed.

**Tests:** Testing Library specs for `OrderDetailScreen`, `OrdersScreen`, `ItemDetailContent`, `TrackOrderScreen` map-fit logic with a mocked socket; a stock-state unit test.

**Risk & rollback:** low; independent commits per bug.

#### P2-02 · Tracking resilience and socket discipline
**Apps/scope:** customer, rider, API · **Closes:** IN-09, PF-16, CQ-13 · **Effort:** M · **Depends on:** P1-09

**Files/modules:** `apps/customer/src/App.tsx`, `TrackOrderScreen.tsx`, `apps/customer/src/lib/api.ts`, `apps/rider/src/App.tsx`, `apps/rider/src/lib/socket.ts`, `apps/admin/src/layouts/AdminLayout.tsx`, `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/redis/redis.service.ts`.

**Approach.** One app-level socket per client, passed by context; the tracking screen only joins/leaves the order room. Add `leave:order` and cleanup. Throttle `join:order` and cache the ownership check. Batch the admin fleet map into a 1–2 s snapshot. Add a cross-tab refresh lock (`BroadcastChannel` or a localStorage lock) so two tabs cannot log each other out. Add a socket JWT refresh on reconnect and a heartbeat.

**Acceptance criteria:** the customer app opens exactly one socket; leaving the tracking screen leaves the room; 125 simulated riders × 10 staff tabs produce bounded messages (measured); two tabs refreshing at once keep the session; a token expiry reconnects without logout.

**Tests:** socket integration test with a fake fleet; a multi-tab refresh unit test; k6 socket scenario (`P2-05`).

**Risk & rollback:** room-leave bugs can hide events; verify with the tracking e2e.

#### P2-03 · Live board, active-order query and projections
**Apps/scope:** admin, API · **Closes:** IN-07, IN-08, PF-06 · **Effort:** M · **Depends on:** P1-01

**Files/modules:** `apps/admin/src/pages/DashboardPage.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `orders.service.ts` (`listAll`), `apps/admin/src/components/OrderDrawer.tsx`.

**Approach.** Add `GET /orders/active` (or per-status queries) returning only active orders with a board projection (status, order number, total, customer name, rider name, age, exception flag). Add an Exceptions column for `DELIVERY_FAILED`, stale READY, long-assigned and cash discrepancy. Use `.select()` projections and a 10 s `refetchInterval` on the board.

**Acceptance criteria:** an active order stays on the board even with 500 historical orders; a failed delivery appears in Exceptions; the board payload is < 100 KB for 100 active orders; the board refreshes every 10 s.

**Tests:** API projection test; admin component test for the Exceptions column.

**Risk & rollback:** low; keep the old endpoint until the new one is verified.

#### P2-04 · Frontend and API performance pack
**Apps/scope:** customer, rider, admin, API · **Closes:** PF-02, PF-04, PF-05, PF-07, PF-08, PF-09, PF-10, PF-12, PF-14 · **Effort:** M · **Depends on:** P1-13

**Files/modules:** `apps/customer/src/App.tsx`, `apps/rider/src/App.tsx`, `apps/customer/vite.config.ts`, `apps/*/index.html`, `apps/api/src/modules/menu/menu.service.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/app.module.ts`, `apps/api/src/redis/redis.service.ts`, `apps/api/src/main.ts`.

**Approach.** `React.lazy` the map and heavy routes with Suspense; bundle Inter locally; hide the splash when ready; Redis-cache the menu with invalidation on write; Atlas Search (or documented token search) for menu/order search; `bulkWrite` stock reservation; Redis throttler storage; app-config invalidation over Redis; prune rider locations on write; delete the secondary HTTP port. Enforce bundle budgets in CI (`size-limit` or Vite's report).

**Acceptance criteria:** customer initial JS ≤ 180 KB gzip (from ≈ 202 KB preloaded), rider entry ≤ 160 KB gzip (from 205.7 KB), admin largest vendor chunk ≤ 120 KB gzip (from 105.7 KB for Recharts, so keep it), menu p95 ≤ 80 ms, cache hit ≥ 90%.

**Tests:** CI bundle budget; a menu-cache unit test; a load test for menu.

**Risk & rollback:** lazy routes can flash; use a stable Suspense fallback. Search semantics must be documented before switching.

#### P2-05 · Test harness, coverage gates and load tests
**Apps/scope:** API, frontends, CI · **Closes:** CQ-25, CQ-26, CQ-27, PF-13 · **Effort:** L · **Depends on:** P1-01, P1-03, P1-04

**Files/modules:** new `apps/api/test/integration/` (`orders-money.int-spec.ts`, `auth.int-spec.ts`, `promos.int-spec.ts`), `apps/api/test/order-lifecycle.e2e-spec.ts`, `apps/api/test/jest-int.json`, `apps/customer/src/screens/CheckoutScreen.spec.tsx`, `TrackOrderScreen.spec.tsx`, `apps/admin/src/pages/StoreAndPromosPage.spec.tsx`, `tests/load/` (k6), `.github/workflows/ci.yml`, `apps/api/package.json` (coverage config).

**Approach.** Add `mongodb-memory-server` pinned to one Mongo version for integration specs; run the lifecycle e2e against ephemeral Mongo + a Redis service container. Write k6 scenarios: browse → order → READY → accept → deliver, 500 orders/hour burst, and socket fan-out. Add coverage thresholds and publish the report as a CI artefact. Keep the existing 79 API unit tests and 109 frontend tests.

**Acceptance criteria:** CI fails below the coverage gates; the lifecycle test catches a deliberately broken state transition; the k6 report meets the p95 budgets; a full CI run is < 20 minutes.

**Tests:** this package *is* the tests.

**Risk & rollback:** flakiness. Pin versions, use deterministic fixtures, retry only infrastructure errors (not assertions).

#### P2-06 · Staging environment and one env schema
**Apps/scope:** all · **Closes:** ST-02, ST-05 · **Effort:** M · **Depends on:** P1-05

**Files/modules:** `render.yaml` (staging services), `.env.example` files, `scripts/setup-env.mjs`, `apps/api/src/app.module.ts` (`envFilePath`), `PROJECT.md`.

**Approach.** A staging API + three staging static sites with a separate Atlas database and Redis. A single documented env schema per app, generated examples, explicit `envFilePath` resolution so running from the repo root works. Remove the legacy Lahore coordinates and SMS prompts from the setup script.

**Acceptance criteria:** a PR deploys to staging, runs the smoke test, and promotes to production with one approval; no stale coordinates are written by setup.

**Tests:** a staging smoke suite (guest order, status change, OTP delivery, settlement).

**Risk & rollback:** extra hosting cost; the staging DB is separate so no production data is at risk.

#### P2-07 · Codebase hygiene and type safety
**Apps/scope:** API, admin, customer, rider · **Closes:** CQ-14, CQ-16, CQ-17, CQ-19, CQ-20, CQ-21, CQ-23 · **Effort:** L · **Depends on:** P1-12

**Files/modules:** `apps/api/src/modules/riders/riders.module.ts`, `app-config.module.ts`, `promos.module.ts`, `orders.controller.ts`, `orders.service.ts`, `users.service.ts`, `menu.controller.ts`, `apps/*/src/lib/api.ts`, `apps/*/src/store/*auth*`, all socket payload types.

**Approach.** Split the "module" bundles into `*.schema.ts`, `*.service.ts`, `*.controller.ts`, `*.dto.ts`. Extract `packages/api-client` (axios factory, single-flight refresh, socket factory). Fix the dead search branch and the 50-customer cap. Remove unused dependencies (`pino` is now used by P1-06; drop `@hookform/resolvers`), wire or remove `bootStatus`, add `vehicleInfo` to the rider schema/projection or remove the UI line, and delete the duplicate menu route. Type socket payloads from `shared-types`, define API response interfaces, and turn on `no-explicit-any` with a budget.

**Acceptance criteria:** `any` count ≤ 60 and CI fails on any increase; no file over 400 lines; no duplicate route; the shared api-client is used by all three apps; no unused deps.

**Tests:** the existing suites must stay green after each extraction; a lint rule test.

**Risk & rollback:** refactors can break behaviour. Move one module at a time, with tests before and after; no behaviour change in the same commit.

#### P2-08 · Documentation, tooling and migrations
**Apps/scope:** repo · **Closes:** ST-01, ST-06, ST-07, ST-09, ST-10 · **Effort:** M · **Depends on:** none

**Files/modules:** `README.md`, `PROJECT.md`, `AUDIT_AND_ROADMAP.md`, `.nvmrc`, `.prettierrc`, `packages/ui/src/index.ts`, `apps/*/public/`, `apps/api/migrations/`, deploy scripts.

**Approach.** Regenerate the docs from the current commit; add a one-page README and a LICENSE; pin Node; add Prettier and per-package test deps; format the UI barrel and add favicons/manifest; adopt `migrate-mongo` with a ledger and run it in deploy.

**Acceptance criteria:** a new developer can clone, install, run and deploy by following the README; `migrate-mongo status` is part of the release; no doc contradicts the code.

**Tests:** a CI doc-link check; a migration dry-run.

**Risk & rollback:** low.

#### P2-09 · Admin operations, audit trail and analytics
**Apps/scope:** admin, API · **Closes:** SEC-09, CQ-24 · **Effort:** M · **Depends on:** P1-08

**Files/modules:** `apps/admin/src/pages/RidersPage.tsx`, `DashboardPage.tsx`, `AnalyticsPage.tsx`, new `StaffPage.tsx`, `AuditLogPage.tsx`, `apps/api/src/modules/orders/order.schema.ts` (`deliveredAt`), `orders.service.ts` (summary/analytics), new `apps/api/src/modules/audit/`, `apps/api/src/modules/users/users.service.ts`, `apps/api/src/modules/riders/riders.module.ts`.

**Approach.** Write an append-only `AuditLog { actorId, action, targetId, before, after, at, ip }` from staff creation, suspension, salary change, settlement and settings updates; add a read-only admin page. Add `deliveredAt` on delivery and group revenue by it. Add the Staff management page.

**Acceptance criteria:** every privileged action appears in the audit log with before/after; an order placed at 23:50 and delivered at 00:10 is counted on the delivery day; staff can be listed and suspended.

**Tests:** audit unit tests per service; an analytics test with a midnight boundary.

**Risk & rollback:** audit writes must never block the main action; write after the main operation or in the same transaction where money is involved.

#### P2-10 · App and static security hardening
**Apps/scope:** static sites, API · **Closes:** SEC-12, SEC-16 · **Effort:** S · **Depends on:** P1-12

**Files/modules:** `render.yaml` (headers), frontend `index.html`/host config, `apps/api/src/modules/uploads/uploads.module.ts`.

**Approach.** Add CSP, HSTS and `X-Frame-Options` at the static host, with a CSP that allows only the API/socket origin, the map tile host and self-hosted fonts. Check upload magic bytes with `file-type` before sending to Cloudinary.

**Acceptance criteria:** securityheaders.com grade A; an HTML file with an image MIME is rejected; the apps still load under the CSP.

**Tests:** a header check in the deploy smoke test; upload unit tests.

**Risk & rollback:** a too-strict CSP can blank the app; stage it in report-only first.

### Phase 3 — Market-leading (weeks 17–24)

#### P3-01 · Online payments behind a provider abstraction
**Apps/scope:** API, customer · **Closes:** none (business-rule extension; no review ID) · **Effort:** L · **Depends on:** all Phase 1–2 packages

**Files/modules:** new `apps/api/src/modules/payments/` (`payment-provider.interface.ts`, `cod.provider.ts`, `easypaisa.provider.ts`, `jazzcash.provider.ts`, `card.provider.ts`, `payments.module.ts`), `orders.service.ts` (payment state), `order.schema.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`, `apps/admin/src/pages/`.

**Approach.** Define `PaymentProvider { createIntent, confirm, refund, handleWebhook }`. Move the existing COD behaviour behind the COD implementation first, with no behaviour change. Then add one provider at a time, keeping COD as the default and every order able to fall back to it. Webhooks are verified, idempotent and recorded.

**Acceptance criteria.** COD works exactly as before with the abstraction in place; an online payment creates an order only after a verified webhook/confirmation; a failed payment leaves no order and no stock held; a refund restores stock, loyalty and the ledger correctly; reconciliation covers online payments.

**Tests.** Integration tests for webhook verification and replay, a refund test, a lifecycle e2e variant with an online payment, and a fake provider for deterministic CI.

**Risk & rollback:** reconciliation and refund complexity, provider outages. Rollback: disable the provider by feature flag; COD remains untouched.

#### P3-02 · Smart dispatch, shifts and fleet operations
**Apps/scope:** API, admin, rider · **Closes:** none (capability; builds on `P1-09`) · **Effort:** L · **Depends on:** `P1-09`, `P2-03`

**Files/modules:** `apps/api/src/modules/orders/orders.service.ts` (dispatch), `apps/api/src/modules/riders/riders.module.ts`, `apps/admin/src/pages/RidersPage.tsx`, `apps/rider/src/screens/DashboardScreen.tsx`.

**Approach.** Offer to the nearest idle rider first, then widen; per-rider offer queue instead of broadcasting to everyone; shift start/end; auto-offline from presence; live fleet ETA; rider performance (on-time rate, cash accuracy).

**Acceptance criteria.** A READY order offers to the nearest idle rider within 2 s; a rider never gets two offers at once; a rider who goes offline mid-offer frees the order immediately; the admin fleet map shows a 1–2 s snapshot; performance numbers match delivered orders.

**Tests.** Dispatch algorithm unit tests; a two-rider race integration test; a socket fan-out load test.

**Risk & rollback:** a smarter algorithm can starve far riders; keep the broadcast as a fallback flag.

#### P3-03 · Web push and offline app shell
**Apps/scope:** customer web · **Closes:** IN-12 · **Effort:** M · **Depends on:** `P2-04`

**Files/modules:** `apps/customer/src/service-worker.ts`, `apps/customer/vite.config.ts`, `apps/customer/src/lib/push.ts`, `apps/customer/index.html`, `apps/api/src/modules/notifications/notifications.service.ts`.

**Approach.** Workbox app-shell cache plus web push (FCM web or VAPID) for status updates; an offline "last menu" view. Mobile push stays FCM.

**Acceptance criteria.** The web app opens offline with the last menu; a customer who granted permission receives a status push and clicking it opens tracking; the service worker updates cleanly (no stale shell from a previous release).

**Tests.** Lighthouse PWA/offline check; a push permission component test; a manual Chrome/Firefox test.

**Risk & rollback:** a stale cached shell after a deploy. Use skipWaiting + a versioned cache; rollback by unregistering the worker.

#### P3-04 · Map tiles hardening and offline maps
**Apps/scope:** customer, rider, admin · **Closes:** none (quality; review tech table) · **Effort:** S–M · **Depends on:** `P2-04`

**Files/modules:** the Leaflet tile URL config in all three apps, `apps/rider/src/lib/location.ts`, env files, `render.yaml`.

**Approach.** Swap public OSM tiles for MapTiler/Stadia/self-hosted (section 11, D3), add attribution, and cache the rider's active area offline.

**Acceptance criteria.** No public OSM tile requests in production; a map still renders after 100 refreshes; the rider's active route is usable offline; attribution is visible.

**Tests.** A network-log check, an offline rider test, and a tile-provider key rotation note.

**Risk & rollback:** provider outage or key limit. Keep a second tile URL behind an env switch; Leaflet is unchanged.

#### P3-05 · Thermal printer bridge
**Apps/scope:** admin, kitchen · **Closes:** none (quality; review tech table) · **Effort:** M · **Depends on:** `P2-09`

**Files/modules:** `apps/admin/src/lib/printKot.ts`, new `tools/printer-bridge/`, kitchen settings page.

**Approach.** A small local bridge service for 80 mm USB/Bluetooth printing, with the browser print as fallback.

**Acceptance criteria.** A ticket prints from the bridge on the real printer; a printer-offline state is visible; the browser fallback still works.

**Tests.** A hardware checklist (two printers), a bridge health endpoint test.

**Risk & rollback:** printer drivers and kitchen PC variability. Rollback: keep the browser print path as the default until the bridge proves stable.

#### P3-06 · Multi-branch readiness (owner-gated)
**Apps/scope:** API, all frontends · **Closes:** none (explicitly gated: the fixed business rule forbids it now) · **Effort:** L (4–6 weeks) · **Depends on:** an explicit owner decision to change the single-restaurant rule

**Files/modules:** new `apps/api/src/modules/branches/` (`branch.schema.ts`, `branches.service.ts`), `menu.schema.ts`, `order.schema.ts`, `packages/utils/src/restaurant.ts`, admin settings, checkout.

**Approach.** Move coordinates, radius, hours and menu ownership into a `Branch` collection with delivery zones; the 15 km rule becomes per-branch. Migrate the existing settings into branch #1.

**Acceptance criteria.** Branch #1 behaves exactly like today; a second branch cannot receive orders outside its own zone; the customer picks/gets the right branch by area.

**Tests.** A migration test (settings → branch #1), a zone test, an order-routing integration test.

**Risk & rollback:** high data-model churn. Rollback: the branch model can keep a single-branch flag that reproduces today's behaviour.

#### P3-07 · SLOs, error budgets and advanced analytics
**Apps/scope:** API, admin · **Closes:** none (operational maturity) · **Effort:** M · **Depends on:** `P1-06`, `P2-09`

**Files/modules:** metrics config, `apps/admin/src/pages/AnalyticsPage.tsx`, `apps/api/src/modules/orders/orders.service.ts`.

**Approach.** Formal SLOs (availability 99.5%, order-create p95, delivery success 99%), error-budget alerts, cohort/retention analytics, delivery-time distribution and a weekly operations report.

**Acceptance criteria.** A dashboard shows SLO burn; an error-budget burn alerts before the budget is gone; the weekly report is generated automatically; every number has a definition.

**Tests.** A metrics unit test; a dashboard review.

**Risk & rollback:** alert fatigue. Start with the three SLOs and tune thresholds with real data; the dashboard is read-only.
