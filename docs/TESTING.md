# Testing Strategy & §3.2 Verification Matrix

This document defines the automated test pyramid, local/CI execution commands, coverage gates, and the §3.2 **10 Screens × 4 States** and **10 Journey Stages × 4 States** checklist enforced by [`scripts/check-testing-matrix.mjs`](../scripts/check-testing-matrix.mjs).

---

## 1. Test Pyramid & Commands

| Layer | Runner | Scope | Command |
|---|---|---|---|
| API unit & guard specs | Jest | Money paths, state machine, OTP/PIN/JWT, session-scope matrix, dispatch, uploads | `pnpm.cmd --filter @fastfood/api test:cov` |
| API OpenAPI contract tests | Jest + Supertest | Bootstrapped HTTP validation & OpenAPI alignment | `pnpm.cmd --filter @fastfood/api test:e2e` |
| API real-Mongo replica-set tests | Jest | Atomic `$gte` settlement, checkout transactions, outbox *(requires MongoDB binary / Linux CI)* | `pnpm.cmd --filter @fastfood/api test:int` |
| Customer web/mobile specs | Vitest + Testing Library | Layout solver, cart store, Keystore guard, §3.2 screens & journey states | `pnpm.cmd --filter @fastfood/customer test:coverage` |
| Admin portal specs | Vitest + Testing Library | Live ops board, OrderDrawer, cash exceptions, Store & Promos, dialogs | `pnpm.cmd --filter @fastfood/admin test:coverage` |
| Rider app specs | Vitest + Testing Library | Duty toggle, GPS watch, dispatch sheet, 6-digit OTP lockout, handover footer | `pnpm.cmd --filter @fastfood/rider test:coverage` |
| Matrix drift guard | Node script | Verifies every mapped row in this file resolves to an active test case | `node scripts/check-testing-matrix.mjs` |
| Two-tab & lifecycle E2E | Playwright *(live stack)* | Full lifecycle order flow (`E2E_LIVE=1`) | `pnpm.cmd --filter @fastfood/e2e test` |

---

## 2. §3.2 Matrix — 10 Customer Screens × 4 States

Every screen row maps to named automated tests covering **Loading**, **Empty**, **Offline**, and **Error** (plus happy-path transitions). Removing any listed test causes `node scripts/check-testing-matrix.mjs` to exit non-zero in CI.

| # | Screen | State | Mapped Spec File | Exact Test Name |
|---|---|---|---|---|
| 1 | Home (`/`) | Loading / Empty / Offline / Error | `apps/customer/src/stage-matrix.spec.tsx` | `Stage 0 & 1 (Open/Home/Menu): handles loading, empty menu, cached offline menu, and error states` |
| 1 | Home (`/`) | Busy notice & Deals | `apps/customer/src/customer-screens.spec.tsx` | `renders HomeScreen across busy notice, Deals section, non-deal filtering, and empty deals state` |
| 2 | Menu (`/menu`) | Loading / Empty / Offline / Error | `apps/customer/src/stage-matrix.spec.tsx` | `Stage 0 & 1 (Open/Home/Menu): handles loading, empty menu, cached offline menu, and error states` |
| 2 | Menu (`/menu`) | Board & Focus Accordion | `apps/customer/src/customer-checkout-profile.spec.tsx` | `renders Board (CatBlock/MenuRow/AddButton) and FocusMode accordion controls` |
| 3 | Search (`/search`) | Loading / Empty / Offline / Error | `apps/customer/src/stage-matrix.spec.tsx` | `Stage 1 (SearchScreen): covers prompt empty, loading skeleton, network error + retry, and no-results states` |
| 4 | Product (`ItemDetailSheet`, `/menu/:id`) | Mount / Open / Close / Reopen | `apps/customer/src/screens/ItemDetailSheet.spec.tsx` | `opens after mounting closed, closes, and reopens without crashing` |
| 4 | Product (`menu.utils` stock/sold-out) | Variant Caps & Sold-Out | `apps/customer/src/store/cart.store.spec.ts` | `refuses a 21st add to the same line` |
| 5 | Cart (`/cart` & `CartPanel`) | Empty / Closed / Populated | `apps/customer/src/stage-matrix.spec.tsx` | `Stage 3 (Cart & CartSummaryFooter): handles empty cart CTA and populated summary + Store Closed lock` |
| 5 | Cart (`/cart` & `CartPanel`) | Live Price Drift / Offline Sync / Panel | `apps/customer/src/customer-components.spec.tsx` | `detects live price changes / unavailable items via useCartSync and detects browser GPS` |
| 5 | Cart (`CartPanel` parity) | Empty / Populated / Store Closed | `apps/customer/src/customer-checkout-profile.spec.tsx` | `renders BottomNav with active orders indicator and CartPanel across empty/populated/closed states` |
| 6 | Checkout (`/checkout`) | Validation / Store Closed / Min Order / Summary | `apps/customer/src/stage-matrix.spec.tsx` | `Stage 4 & 5 (Checkout & Identity): renders storeClosed, belowMinOrder, COD breakdown, and limited guest banner` |
| 6 | Checkout (`/checkout`) | Pin / Promo / Draft Offline / Retry Error | `apps/customer/src/customer-checkout-profile.spec.tsx` | `renders CheckoutScreen with cart item, promo validation, GPS pin feedback, and ProfileScreen with theme/PIN/addresses` |
| 7 | Orders (`/orders`) | Active & Past Segments / Search | `apps/customer/src/customer-screens.spec.tsx` | `renders OrdersScreen with active/past segments, search filter, and order lookup` |
| 7 | Orders (`OrderListCard`) | Active Card & Empty / Track CTA | `apps/customer/src/stage-matrix.spec.tsx` | `Stage 7, 8 & 9 (Track, Handover, Orders & Rating Modals): covers PLACED/no-OTP, active OrderListCard, and rating dialog` |
| 8 | Order Detail (`/orders/:id`) | Breakdown / Promo / Loyalty | `apps/customer/src/customer-components.spec.tsx` | `renders OrderDetailItemsSection breakdown with promo, loyalty, and free delivery` |
| 8 | Order Detail (`/orders/:id`) | Rating Modal & Cancel Flow | `apps/customer/src/stage-matrix.spec.tsx` | `Stage 7, 8 & 9 (Track, Handover, Orders & Rating Modals): covers PLACED/no-OTP, active OrderListCard, and rating dialog` |
| 9 | Live Track (`/orders/:id/track`) | Loading / Error / Offline-Cached / Active OTP | `apps/customer/src/customer-screens.spec.tsx` | `renders TrackOrderScreen across loading, missing order error, and active OTP tracking` |
| 9 | Live Track (`TrackStatusDetails`) | Handover OTP & Cash Exception Warning | `apps/customer/src/components/track/TrackStatusDetails.spec.tsx` | `renders OTP card when PICKED_UP and open cash exception warning` |
| 10 | Profile (`/profile`) | Limited Banner / Addresses / Theme / PIN | `apps/customer/src/customer-components.spec.tsx` | `renders ProfileAddressesSection and enforces verified-only edit controls` |
| 10 | Profile (`/profile`) | Screen States & Verified PIN Controls | `apps/customer/src/customer-checkout-profile.spec.tsx` | `renders CheckoutScreen with cart item, promo validation, GPS pin feedback, and ProfileScreen with theme/PIN/addresses` |

---

## 3. §3.2 Matrix — 10 Customer & Rider Journey Stages × 4 States

| Stage | Description | Mapped Spec File | Exact Test Name |
|---|---|---|---|
| Stage 0 | Open app (`/`): cached shell, busy/maintenance banner, empty & error fallback | `apps/customer/src/customer-screens.spec.tsx` | `renders HomeScreen across busy notice, Deals section, non-deal filtering, and empty deals state` |
| Stage 1 | Browse & search (`/menu`, `/search`): hysteresis board/focus, debounce, error retry | `apps/customer/src/lib/chooseLayout.spec.ts` | `chooses board when rows are comfortably above the floor` |
| Stage 2 | Customise (`ItemDetailSheet`, `/menu/:id`): sizes, add-ons, qty <= 20 cap | `apps/customer/src/screens/ItemDetailSheet.spec.tsx` | `opens after mounting closed, closes, and reopens without crashing` |
| Stage 3 | Cart (`/cart`, `CartPanel`): empty CTA, `useCartSync` drift/unavailable, closed lock | `apps/customer/src/customer-components.spec.tsx` | `detects live price changes / unavailable items via useCartSync and detects browser GPS` |
| Stage 4 | Checkout & pin (`/checkout`): saved addresses, Chiniot 15 km radius, draft sync, pricing | `apps/customer/src/lib/checkout-helpers.spec.ts` | `computes free delivery, promo cap, and verified-only loyalty discount deterministically` |
| Stage 5 | Identity (`GuestSignInModal`): limited guest session, PIN lockout, native Keystore trust | `apps/customer/src/customer-checkout-profile.spec.tsx` | `handles GuestSignInModal details submit and switches to OTP/PIN steps cleanly` |
| Stage 5 | Identity (Device Trust Keystore & PIN Guard) | `apps/customer/src/lib/session.spec.ts` | `never uses browser storage for Keystore device tokens outside native Android bridge` |
| Stage 5 | Identity (API 5-attempt PIN lockout & OTP throttling) | `apps/api/src/modules/auth/auth-password.spec.ts` | `manages customer PIN lifecycle with 5-attempt lockout` |
| Stage 6 | Place order (`POST /v1/orders`): cross-tab draft lock, idempotency 5xx retry, `PHONE_BUSY` | `apps/customer/src/lib/checkout-helpers.spec.ts` | `reuses the exact idempotency-key across 5xx retry and triggers phoneBusy modal on 409 PHONE_BUSY` |
| Stage 6 | Place order (API fenced lease & concurrent claim race) | `apps/api/src/modules/orders/orders.transactions.spec.ts` | `fences completeOrderIdempotencyLease if leaseId was superseded` |
| Stage 7 | Live tracking (`/orders/:id/track`): loading, error, polling fallback, socket session scope | `apps/api/src/realtime/realtime.gateway.spec.ts` | `connects limited customer to session:<sid> + customers only, never user:<id>` |
| Stage 8 | Handover (Customer OTP card & cash shortage notice) | `apps/customer/src/components/track/TrackStatusDetails.spec.tsx` | `renders OTP card when PICKED_UP and open cash exception warning` |
| Stage 8 | Handover (Rider OTP lockout, offline deliver block, handover footer, failed modal) | `apps/rider/src/rider-coverage.spec.tsx` | `sanitizes 6-digit OTP input, renders OTP lockout alert, and keeps offline delivery blocked cleanly` |
| Stage 8 | Handover (Rider sticky actions, pickup checklist, duty & screen states) | `apps/rider/src/rider-coverage.spec.tsx` | `handles Stage 8 handover sticky footer (pickup, offline deliver disabled/cash-shortage/open-exception, failed modal)` |
| Stage 8 | Handover (Rider dispatch & screens coverage) | `apps/rider/src/rider-screens.spec.tsx` | `renders Rider LoginScreen, DashboardScreen, EarningsScreen, ProfileScreen, and OrderAssignedScreen` |
| Stage 9 | Rating queue offline flush & 409 already-rated handling | `apps/customer/src/lib/checkout-helpers.spec.ts` | `queues offline ratings, flushes when back online, and drops 409 already-rated items (Stage 9)` |
| Stage 9 | Reorder diff against live menu stock & options | `apps/customer/src/lib/checkout-helpers.spec.ts` | `reorders available items with size/addOn fallback and skips sold-out items cleanly (Stage 9)` |

---

## 4. Admin Operations & Money-Path Verification

| Domain | Spec File | Exact Test Name |
|---|---|---|
| Session-scope fail-closed matrix | `apps/api/src/common/guards/session-scope.matrix.spec.ts` | `fails closed (403 VERIFY_REQUIRED) for limited customer tokens on every non-public non-@AllowLimited route` |
| Ownership & raw `.customerId` lint guard | `apps/api/src/modules/orders/order-owner.spec.ts` | ``forbids raw `.customerId` reads across non-exempt order source files`` |
| Rider settlement atomic `$gte` & QR HMAC | `apps/api/src/modules/riders/riders.module.spec.ts` | `deducts partial settlement atomically and records audit entry` |
| Admin Store Settings & Promos | `apps/admin/src/admin-ui-and-drawer.spec.tsx` | `renders StoreAndPromosPage and submits settings update cleanly` |
| Admin Live Board, Drawer & Pages | `apps/admin/src/admin-screens.spec.tsx` | `renders DashboardPage, OrdersPage, MenuPage, RidersPage, CustomersPage, AnalyticsPage, and LoginPage` |

---

## 5. Phase 3 Operational Scale Verification (`WP-21`–`WP-26`)

| Work Package | Scope | Mapped Spec File | Exact Test Name |
|---|---|---|---|
| `WP-21` SLO & Prometheus metrics | Burn-rate budgets & error-budget freeze recommendations | `apps/api/src/common/metrics/slo-metrics.spec.ts` | `computes SLO summaries accurately for healthy and breached windows` |
| `WP-22` Smart dispatch & rider shifts | GPS proximity/fairness scoring & rollback switch | `apps/api/src/modules/orders/smart-dispatch.spec.ts` | `scores closer, idle, on-shift, fair riders ahead of busy or over-offered riders` |
| `WP-23` PaymentProvider abstraction | COD default when digital wallets flag disabled | `apps/api/src/modules/payments/payments.spec.ts` | `defaults strictly to COD when ONLINE_PAYMENTS_ENABLED is false and blocks digital intents` |
| `WP-24` Rider offline tile cache | Bounded 40-tile/order corridor prefetch & LRU limit | `apps/rider/src/lib/tile-cache.spec.tsx` | `computes slippy tile X/Y coordinates and caps corridor tiles at 40` |
| `WP-26` Customer loyalty & referrals (API) | Idempotent referral code binding & bonus credit | `apps/api/src/modules/users/loyalty-referrals.spec.ts` | `applies referral code idempotently and credits both accounts` |
| `WP-23` & `WP-26` Customer Checkout & Profile UI | Wallet selector toggle, tier progress & favourite toggle | `apps/customer/src/customer-checkout-profile.spec.tsx` | `supports WP-23 wallet selector, WP-26 tier/referral claim, and favourite order toggle` |
