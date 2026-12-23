# FastFood Platform — Historical Pre-Hardening Audit & Initial Roadmap

> **Status:** Historical baseline audit recorded prior to implementing [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) (`WP-01` through `WP-20b`). Retained for traceability; see [`README.md`](./README.md), [`PROJECT.md`](./PROJECT.md), and [`docs/`](./docs/OPERATIONS.md) for current architecture and verification docs.
> **Companion to:** [`PROJECT.md`](./PROJECT.md)  
> **Audited commit:** Local `main` (`78dd6e0`), with spot-checks against `origin/main` (`11d5076`)  
> **Scope:** Full read-only source audit of `apps/api`, `apps/customer`, `apps/admin`, `apps/rider`, `packages/shared-types`, `packages/utils`, and `render.yaml`

This document explains **how all four applications connect to each other**, **which features work vs. break in real usage**, **every bug and contract mismatch found in code**, and **the step-by-step plan to make this system market-leading**.

---

## Contents

- [1. Executive Summary](#1-executive-summary)
- [2. How the Applications Connect (Architecture & Contracts)](#2-how-the-applications-connect-architecture--contracts)
  - [2.1 High-Level Data & Realtime Flow](#21-high-level-data--realtime-flow)
  - [2.2 REST API Surface (`/v1`)](#22-rest-api-surface-v1)
  - [2.3 Socket.IO Rooms & Events](#23-socketio-rooms--events)
- [3. End-to-End Operational Lifecycle (Step-by-Step Verdict)](#3-end-to-end-operational-lifecycle-step-by-step-verdict)
- [4. Concrete Bugs & Contract Mismatches Found](#4-concrete-bugs--contract-mismatches-found)
  - [4.1 Critical (Launch Blockers — Fix Before Going Live)](#41-critical-launch-blockers--fix-before-going-live)
  - [4.2 High (Reliability, Security & Operations Risks)](#42-high-reliability-security--operations-risks)
  - [4.3 Medium & Low Issues Summary](#43-medium--low-issues-summary)
- [5. Real-Market Readiness Assessment](#5-real-market-readiness-assessment)
- [6. Phased Roadmap to Top-of-Market Quality](#6-phased-roadmap-to-top-of-market-quality)
- [7. Strong Foundations to Keep](#7-strong-foundations-to-keep)

---

## 1. Executive Summary

- **What this platform is:** A single-restaurant fast-food ordering, kitchen management, and own-fleet COD delivery platform tailored for **Chiniot, Punjab** (`31.72, 72.9789`, fixed **15 km** radius), operating in **PKR** (integer **paisa**, `100 paisa = Rs. 1`), **Asia/Karachi** timezone, and **100–500 orders/day** scale.
- **Architectural quality:** The core backend domain rules—integer paisa math, server-side price recalculation, Haversine radius validation, atomic rider claim, doorstep OTP verification, and HMAC-SHA256 QR cash settlement—are well designed.
- **Why it is NOT ready for live orders today:** While individual pieces compile and unit tests pass in the recorded `.turbo` logs (Dec 14–15: `76` API, `175` Customer, `5` Admin, `2` Rider; note `node`/`pnpm` were not on this shell's `PATH` to re-run live, and `apps/api/test/contract.e2e-spec.ts` mocks outdated service method names), **cross-app integration bugs break the live order loop**:
  1. Customers **never see their 6-digit delivery OTP** on the tracking screen (type mismatch between API string and Axios JSON-parsed number).
  2. Creating a **new rider** from Admin crashes MongoDB with HTTP `500`.
  3. Marking an order **`READY`** returns HTTP `500` when Redis is unavailable.
  4. **Customer and Rider cold-start reloads** trigger a race on single-use refresh tokens and log users out.
  5. **Rider dispatch offers** go to offline riders, read wrong payload field names, vanish when the rider opens Salary/Profile, and have zero Android FCM push or background GPS support.
  6. **Editing menu items** in Admin multiplies size and add-on prices by **100×** every save.
- **Current market readiness:**
  - **Right now (with broken wiring):** ~**65–70%** functionally usable.
  - **After Phase 1 fixes (single-restaurant COD):** ~**75–80%** (ready for a supervised real-world pilot on always-on hosting).
  - **After Phase 2 + Phase 3:** **95%+** (competitive with top direct-ordering & dispatch systems in Pakistan).

---

## 2. How the Applications Connect (Architecture & Contracts)

### 2.1 High-Level Data & Realtime Flow

```mermaid
flowchart LR
    C["Customer App<br/>(apps/customer · React/Vite + Capacitor)"]
    A["Admin Dashboard<br/>(apps/admin · React/Vite Web)"]
    R["Rider App<br/>(apps/rider · React/Vite + Capacitor)"]
    API["NestJS API /v1 + Socket.IO<br/>(apps/api)"]
    DB[("MongoDB<br/>Users, Orders, Menu, Counters, Tokens")]
    RD[("Redis + BullMQ<br/>Rider Live GPS + Dispatch Timeout")]
    FCM["Firebase Cloud Messaging<br/>(Push Alerts)"]
    CLD["Cloudinary<br/>(Menu Images)"]

    C -- "REST /v1 + WS (order:<id>, user:<id>)" --> API
    A -- "REST /v1 + WS (restaurant:main)" --> API
    R -- "REST /v1 + WS (riders:available, user:<id>, order:<id>)" --> API
    API --> DB
    API --> RD
    API --> FCM
    API --> CLD
```

**Shared workspace packages tying everything together:**
- `packages/shared-types`: Shared enums (`Role`, `OrderStatus`, `PaymentMethod`, `PaymentStatus`), `SocketEvents` constants, `STATUS_META` UI metadata, `MAX_LINE_QTY` (`20`), and Zod schemas.
- `packages/utils`: Integer paisa helpers (`toP`, `toR`, `formatMoney`, `formatMoneyCompact`), date helpers, and authoritative Chiniot coordinates (`RESTAURANT_LAT = 31.72`, `RESTAURANT_LNG = 72.9789`, `MAX_DELIVERY_RADIUS_KM = 15`).
- `packages/ui` *(added on `origin/main`)*: Shared UI components (`Icon`, `StatusBadge`, `ConnectionBanner`, `EmptyState`, `Skeleton`) and theme tokens.

**Environment & URL attachment:**
- All three frontends resolve `VITE_API_URL` and automatically ensure a `/v1` suffix (`https://fast-food-management-system.onrender.com/v1` in `.env.production`, or `http://localhost:5000/v1` locally).
- Socket connections target `VITE_SOCKET_URL` over WebSocket-only transport (`transports: ['websocket']`) using `auth: { token: accessToken }`.

---

### 2.2 REST API Surface (`/v1`)

| Domain | Method & Path | Allowed Roles | Frontend Consumer(s) | Current Status |
|---|---|---|---|---|
| **System** | `GET /v1/health` | Public | Render / Docker healthcheck | Works (`503` if Mongo down) |
| **System** | `GET /v1/app-config` | Public | Customer (`useAppConfig`, `CheckoutScreen`) | Works (`minVersion` comparison buggy in Customer) |
| **Auth** | `POST /v1/auth/login` | Public (5/min, 30/hr) | Admin `LoginPage`, Rider `LoginScreen` | Works (email lookup case-sensitive) |
| **Auth** | `POST /v1/auth/guest` | Public (10/min, 60/hr) | Customer `GuestSignInModal` | Partial (no phone verification, no normalization) |
| **Auth** | `POST /v1/auth/refresh` | Public (global throttle) | Customer, Admin, Rider boot & 401 retry | Broken race in Customer & Rider on reload |
| **Auth** | `POST /v1/auth/logout` | Any JWT | Customer, Admin, Rider | Works (doesn't mark rider offline or clear FCM) |
| **Users** | `GET /v1/users/me`, `PATCH /v1/users/me` | Any JWT | Customer, Admin, Rider | Works |
| **Users** | `POST /v1/users/me/address` | Any JWT | **None (unused)** | Dead endpoint; Checkout uses local string + fake chips |
| **Users** | `POST / DELETE /v1/users/me/fcm-token` | Any JWT | Customer `lib/push.ts` only | Missing in Rider app |
| **Users** | `POST /v1/users/staff` | `ADMIN` | Admin `RidersPage` | **Broken (`500`) when creating `Role.RIDER`** |
| **Users** | `GET /v1/users?role=&page=&limit=` | `ADMIN`, `STAFF` | Admin (`Dashboard`, `OrderDrawer`, `Riders`, `Customers`) | Partial (no UI for `staff`/`admin`; customer address field mismatch) |
| **Users** | `PATCH /v1/users/:id` | `ADMIN` | Admin `RidersPage`, `CustomersPage` | Partial (Customer table cache invalidation bug) |
| **Menu** | `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/menu/search`, `GET /v1/menu/:id` | Public | Customer (`Home`, `Menu`, `Search`, `ProductDetail`), Admin `MenuPage` | Works (Mongo `$text` won't match partial words) |
| **Menu** | Category & Item CUD + `reorder` + `toggle` | `ADMIN`, `STAFF` (`DELETE` = `ADMIN`) | Admin `MenuPage` | **Broken 100× price bug on edit** + UI blocks `STAFF` |
| **Uploads** | `POST /v1/uploads/image` | `ADMIN`, `STAFF` | Admin `MenuPage` | Partial (`500` if Cloudinary env vars missing) |
| **Orders** | `POST /v1/orders` | Any JWT | Customer `CheckoutScreen` | Partial (client `idempotencyKey` regenerated on retry; coordinate bugs) |
| **Orders** | `GET /v1/orders/my`, `GET /v1/orders/:id` | Owner / Assigned / Staff | Customer, Rider | Works |
| **Orders** | `GET /v1/orders/:id/otp` | Customer owner | Customer `TrackOrderScreen` | **Broken end-to-end (number vs string mismatch)** |
| **Orders** | `POST /v1/orders/:id/cancel` | Customer owner (`PLACED` only) | Customer `OrderDetail`, `TrackOrder` | Works (missing `myOrders` cache invalidation) |
| **Orders** | `GET /v1/orders/available` | `RIDER` | **None (unused)** | Unused; Rider relies only on live socket push |
| **Orders** | `POST /v1/orders/:id/accept` | `RIDER` | Rider `DashboardScreen` | Partial (doesn't check `isOnline` or existing active job) |
| **Orders** | `GET /v1/orders/rider/active` | `RIDER` | Rider `DashboardScreen` | Works (returns `findOne`; riders can accept multiple) |
| **Orders** | `POST /v1/orders/:id/deliver` | `RIDER` (10/min, 60/hr) | Rider `OrderAssignedScreen` | Works atomically (blocked end-to-end by OTP display bug) |
| **Orders** | `POST /v1/orders/:id/assign-rider` | `ADMIN`, `STAFF` | Admin `OrderDrawer` | Works (cannot reassign once `RIDER_ASSIGNED`) |
| **Orders** | `GET /v1/orders`, `PATCH /v1/orders/:id/status`, `GET /v1/orders/analytics` | `ADMIN`, `STAFF` (`PATCH` also `RIDER`) | Admin, Rider `OrderAssignedScreen` | **READY fails 500 without Redis**; analytics works (`Asia/Karachi`) |
| **Riders** | `GET /v1/riders/dashboard`, `POST /v1/riders/status`, `GET /v1/riders/settlement-qr` | `RIDER` | Rider `Dashboard`, `Earnings` | Partial (`status` doesn't update `riders:available` socket room) |
| **Riders** | `POST /v1/riders/settlement-qr/preview`, `.../settle`, `GET .../settlements`, `POST .../:userId/settle`, `PATCH .../:userId/salary` | `ADMIN` | Admin `RidersPage`, `SettleDialog`, `ScanSettlementDialog` | Works (concurrent QR settle returns 400 instead of `alreadySettled`) |

---

### 2.3 Socket.IO Rooms & Events

**Rooms joined automatically on JWT handshake (`RealtimeGateway.handleConnection`):**
- `customer` -> `user:<userId>`
- `rider` -> `riders:available` *(bug: joined even if offline/suspended)* and `user:<userId>`
- `admin` / `staff` -> `restaurant:main`
- Explicit client event `join:order` (`{ orderId }`) -> `order:<orderId>` (verified owner, assigned rider, or `admin`/`staff`)

| Event Name | Direction | Room(s) | Trigger | Frontend Listener Status |
|---|---|---|---|---|
| `order:new` | Server -> Admin | `restaurant:main` | New order placed | Admin `AdminLayout` listens, shows toast & chime |
| `order:no-rider` | Server -> Admin | `restaurant:main` | BullMQ 60s dispatch timeout while still `READY` | Admin `AdminLayout` listens & warns |
| `order:status` | Server -> All | `user:<customerId>`, `order:<id>`, `restaurant:main`, `user:<riderId>` (varies by endpoint) | Status changes, rider assign/accept, cancel, deliver | Admin & Customer `TrackOrder` & Rider `OrderAssigned` listen; **Rider `DashboardScreen` does not**; Admin doesn't refresh `riders` ledger |
| `delivery:request` | Server -> Riders | `riders:available` | Order transitions to `READY` | Rider `DashboardScreen` listens (**field name mismatch**; missed on other tabs) |
| `delivery:request:cancelled` | Server -> Riders | `riders:available` | Accepted, assigned, or cancelled from `READY` | Rider `DashboardScreen` listens (clears popup without checking `orderId`) |
| `join:order` | Client -> Server | — | TrackScreen / OrderAssignedScreen connect | Works (crashes global `ThrottlerGuard` if payload omitted) |
| `rider:location` | Rider -> Server | — | Rider GPS watch while `RIDER_ASSIGNED` / `PICKED_UP` | Works in web foreground only; **dead in Android background** |
| `rider:location:update` | Server -> Customer | `order:<orderId>` | Validated `rider:location` (rate-limited 4s, stored in Redis 60s) | Customer `TrackOrderScreen` listens |

---

## 3. End-to-End Operational Lifecycle (Step-by-Step Verdict)

1. **Menu Browse & Cart (`Customer App` -> `API`):**
   - **How it works:** Customer fetches categories and menu items (`GET /v1/menu/categories`, `GET /v1/menu`), picks sizes/add-ons, and adds to persisted Zustand cart (`MAX_LINE_QTY = 20`).
   - **Status:** **Partially.** `MenuScreen` + `ItemDetailSheet` handle options and error/offline states well, but `HomeScreen`'s quick `+` bypasses size/add-on selection, `ProductDetailScreen` caps qty at `50` and drops kitchen notes, and cached cart items are never revalidated for sold-out status or price changes before checkout.
2. **Checkout & Guest Sign-In (`Customer App` -> `API` -> `MongoDB`):**
   - **How it works:** Customer enters contact details + delivery pin within 15 km of Chiniot, confirms guest sign-in (`POST /v1/auth/guest` with phone + name), and sends `POST /v1/orders` with `Idempotency-Key`. Server calculates item totals and delivery fee (`Rs. 100`, free over `Rs. 1,000`), generates a 6-digit `deliveryOtp` (`select: false`), and creates an `FD-XXXX` order number.
   - **Status:** **Partially Broken.** Returning customers and hardcoded "Home"/"Work" chips accidentally submit the **restaurant's coordinates** instead of a delivery pin, `idempotencyKey` is regenerated on every retry click, and guest login has no SMS/WhatsApp verification.
3. **Kitchen Queue & Prep (`API` -> `Admin Dashboard`):**
   - **How it works:** API emits `order:new` to `restaurant:main`. Kitchen/Admin clicks through `PLACED -> ACCEPTED -> PREPARING -> READY`.
   - **Status:** **Partially Broken.** Works up to `PREPARING`, but moving to `READY` **returns HTTP 500 when Redis is unset/down**. Chrome also silently drops audio chimes until Admin interacts with the page, and `OrderDrawer` hides customer `notes`.
4. **Rider Dispatch & Acceptance (`API` -> `BullMQ` -> `Rider App`):**
   - **How it works:** On `READY`, API pushes `delivery:request` to `riders:available` (30s offer UI) + FCM push, and queues a 60s BullMQ timeout job to emit `order:no-rider` if unclaimed. First rider to hit `POST /v1/orders/:id/accept` atomically claims `{ status: READY, riderId: null }`.
   - **Status:** **Broken.** Offline riders still receive offers, `DashboardScreen` reads undefined address/distance fields (`restaurantAddress`, `dropArea`), switching away from the Rider Dashboard disconnects the socket, `/orders/available` is never polled, and Rider app has zero FCM integration for background/killed apps.
5. **Pickup & Live Tracking (`Rider App` -> `API/Redis` -> `Customer App`):**
   - **How it works:** Rider slides to `PICKED_UP`, emits GPS every ~4s via `rider:location`, API verifies assignment, caches in Redis (60s TTL), and emits `rider:location:update` to `order:<id>`.
   - **Status:** **Broken on Android / Partially on Web.** Rider uses foreground browser `watchPosition` (`lib/location.ts` background service is dead code and permissions are missing from `AndroidManifest.xml`), Customer `TrackOrderScreen` never auto-centers the map on the order pin, and socket auth breaks after 15m JWT expiry.
6. **Doorstep OTP & COD Delivery (`Customer App` -> `Rider App` -> `API`):**
   - **How it works:** Customer displays the 6-digit OTP from `GET /v1/orders/:id/otp`; Rider collects cash, enters OTP + `cashCollectedPaisa` (`POST /v1/orders/:id/deliver`), and API atomically transitions to `DELIVERED` (max 5 wrong OTP attempts) while crediting authoritative `order.totalPaisa` to `rider.unsettledCashPaisa`.
   - **Status:** **Broken End-to-End.** Customer `TrackOrderScreen` fails to display the OTP because Axios converts the raw string response `"482910"` to number `482910`.
7. **Cash Ledger & Settlement (`Rider App` <-> `Admin Dashboard` <-> `API`):**
   - **How it works:** Rider shows an HMAC-SHA256 signed QR (`GET /v1/riders/settlement-qr`, 30m TTL) or settles manually with Admin (`POST /v1/riders/:userId/settle`, `POST /v1/riders/settlement-qr/settle`). Admin can also update `fixedSalaryPaisa` and inspect settlement history.
   - **Status:** **Works (with gaps).** Core math and atomic deduction work well, though Admin `RidersPage` does not live-refresh on `DELIVERED`, `Order.payment.status` stays `collected` instead of updating to `settled`, and Rider `EarningsScreen` has no copyable QR token string.

---

## 4. Concrete Bugs & Contract Mismatches Found

### 4.1 Critical (Launch Blockers — Fix Before Going Live)

| # | Bug / Mismatch | Location (`file:line`) | Why It Happens & Real Impact | Recommended Fix |
|---|---|---|---|---|
| **C1** | **Customer Delivery OTP Never Renders** | `apps/api/src/modules/orders/orders.service.ts:589-594`<br>`apps/customer/src/screens/TrackOrderScreen.tsx:62-70, 123` | `getOtpForCustomer()` returns a raw string (`"482910"`). Express sends `text/html`, Axios runs `JSON.parse()` -> JS **number** `482910`, and `typeof otpData === 'string'` evaluates to `false`. Also `OrderStatus.READY` is excluded from `enabled`. **Riders cannot complete OTP-verified deliveries.** | Return `{ otp: order.deliveryOtp ?? '' }` from `OrdersController.getOtp()` and accept `String(otpData?.otp ?? otpData ?? '')` on Customer, including `OrderStatus.READY`. |
| **C2** | **Creating a Rider Always Crashes (`500`)** | `apps/api/src/modules/users/users.service.ts:61-79` | `createStaff()` sets `fixedSalaryPaisa` in both `$setOnInsert` and `$set` inside `collection('riders').updateOne(...)`. MongoDB rejects conflicting operators on the same field after already inserting the `User` record. **Admins cannot onboard new riders.** | Remove `fixedSalaryPaisa` from `$setOnInsert` (keep it only in `$set`), or write both atomically / clean up on error. |
| **C3** | **Cold-Start `/auth/refresh` Race Logs Customers & Riders Out** | `apps/customer/src/App.tsx:45-55`, `lib/api.ts:40-75`, `store/auth.store.ts:71-78`<br>`apps/rider/src/App.tsx:25-31`, `lib/api.ts:38-64`, `store/auth.store.ts:34` | `isAuthenticated: true` persists without `accessToken`. On reload, mounted screens fire API calls with `accessToken: null`, get `401`, and call `/auth/refresh` **at the exact same time** `App.tsx` calls `/auth/refresh`. Single-use atomic rotation (`findOneAndDelete`) rejects the second call and logs the user out. Failed refreshes also leave `refreshQueue` hanging forever. | Copy Admin's pattern (`bootStatus` gate + single-flight `refreshAccessToken()` promise shared by `App.tsx` and Axios interceptor + reject queued promises on error + bail out early if `refreshToken` is null or request is `/auth/login` or `/auth/refresh`). |
| **C4** | **Menu Edit Multiplies Variant Prices by 100×** | `apps/admin/src/pages/MenuPage.tsx:91-125` | `openEdit` divides `basePrice` by `100` but passes `sizes` and `addOns` directly in paisa; `saveItem` multiplies all three by `100`. **Rs. 650 becomes Rs. 65,000 -> Rs. 6,500,000 on edits.** | Divide `s.price / 100` and `a.price / 100` inside `openEdit`. |
| **C5** | **`READY` Order Status Throws `500` Without Redis** | `apps/api/src/app.module.ts:65-93`<br>`apps/api/src/modules/orders/orders.service.ts:789-795` | `dispatchQueue` is injected even when `REDIS_URL` is unset, and `await this.dispatchQueue.add(...)` has no `try/catch` after `READY` was already written to MongoDB. | Wrap `dispatchQueue.add` in `try/catch` (log warning and continue, or skip if Redis client isn't ready). |
| **C6** | **Offline Riders Get Dispatch Offers + `delivery:request` Payload Mismatch** | `apps/api/src/realtime/realtime.gateway.ts:69-72`<br>`apps/api/src/modules/riders/riders.module.ts:89-96`<br>`apps/rider/src/screens/DashboardScreen.tsx:76-78, 433-438` | `handleConnection` joins every rider to `riders:available` without checking `isOnline`/`isSuspended`, `POST /riders/status` never updates socket rooms, and `DashboardScreen` reads `restaurantAddress`, `dropArea`, `pickupDistance`, `dropoffDistance` instead of API's `pickupAddress` and `deliveryAddress.{lat,lng}`. | Check DB `isOnline && !isSuspended` on socket connect, join/leave `riders:available` in `setOnlineStatus`, validate `isOnline` in `riderAccept`, and map `DeliveryRequestDto` fields accurately. |
| **C7** | **Rider App Missing FCM Push & Background GPS** | `apps/rider/src/lib/location.ts:20-96`<br>`apps/rider/src/screens/OrderAssignedScreen.tsx:97-116`<br>`apps/rider/android/app/src/main/AndroidManifest.xml` | `apps/rider` has no push token registration (`POST /users/me/fcm-token`), `lib/location.ts` is unused and calls wrong `@capacitor-community/background-geolocation` methods (`addListener`/`start` instead of `registerPlugin` + `addWatcher`), and both Android manifests lack location, background-location, foreground-service, and `POST_NOTIFICATIONS` permissions (`google-services.json` is also absent). | Port & fix push registration for Rider, rewrite `lib/location.ts` using `registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation')` + `addWatcher`, and add required Android permissions + `google-services.json`. |
| **C8** | **Customer Push Tap & Nested-Route Reload Broken** | `apps/customer/src/lib/push.ts:47-52`<br>`apps/customer/vite.config.ts:12` | `push.ts` sets `window.location.hash = '#/orders/...'` on a `<BrowserRouter>` app (no-op). `vite.config.ts` uses `base: './'`, causing browser refreshes on `/orders/:id/track` or `/menu/:id` to request relative `/orders/assets/...` and render a blank page. | Use router navigation (`navigate`) or `window.location.assign('/orders/...')` in `push.ts`, and change Vite `base` to `'/'` for web/SPA hosting (or use `HashRouter` only in Capacitor). |

---

### 4.2 High (Reliability, Security & Operations Risks)

| # | Issue | Location (`file:line`) | Impact & Fix |
|---|---|---|---|
| **H1** | **Global `ThrottlerGuard` runs on WebSockets** | `apps/api/src/app.module.ts:124`, `realtime.gateway.ts:91-168` | All WS clients share one `undefined`-IP throttle bucket, and empty socket payloads crash `res.header`. Subclass `ThrottlerGuard` to skip `'ws'` contexts (use dedicated WS rate limiting instead). |
| **H2** | **Wrong Checkout Coordinates & Duplicate Order Retry Bug** | `apps/customer/src/screens/CheckoutScreen.tsx:42-43, 75-78, 114-117, 186` | Returning users (`locConfirmed = Boolean(defaultAddress)`) and fake "Home"/"Work" chips leave `lat`/`lng` at the **restaurant's coordinates**; `idempotencyKey = uuidv4()` regenerates inside `placeOrder()`. Store real coords per saved address (`POST /users/me/address`), force map pin confirmation when coords are unverified, and generate `idempotencyKey` once per checkout session. |
| **H3** | **Tracking Map Pan, Z-Index, Terminal UI & 15m JWT Expiry** | `apps/customer/src/screens/TrackOrderScreen.tsx:86-121, 204-253` | Map never re-centers from restaurant to customer pin when `order` loads; GPS pill sits behind Leaflet panes (`zIndex: 1`); `CANCELLED`/`REJECTED`/`DELIVERY_FAILED` map `step: 0 || 1` to active Step 1 "Placed"; sockets die on 15m JWT expiry with no token refresh (`App.tsx:34` `reconnectSocket` is empty). |
| **H4** | **Rider Socket Disconnects Off-Dashboard & Misses Manual Assigns** | `apps/rider/src/screens/DashboardScreen.tsx:67-88` | Leaving `/` for Salary/Profile disconnects `delivery:request`; `/orders/available` is never queried on mount; `ORDER_STATUS` isn't listened to on Dashboard (manual assignment waits up to 8s poll). Move Rider socket to an app-level provider and query `/orders/available` when online. |
| **H5** | **Unrecoverable Order States** | `apps/api/src/modules/orders/order.state-machine.ts:31-37`, `orders.service.ts:369, 496-515` | Orders locked by 5 wrong OTP attempts cannot be completed by Admin/Support; `DELIVERY_FAILED` has zero outgoing transitions; `RIDER_ASSIGNED` cannot be unassigned/reassigned without cancelling the customer's order. Add Admin OTP-override / re-dispatch / unassign endpoints. |
| **H6** | **Passwordless Customer Takeover & Phone Format Mismatch** | `apps/api/src/modules/auth/auth.service.ts:83-112` | Any caller knowing a customer's phone receives full JWT access to their orders, addresses, and OTPs; `+92300...` vs `0300...` creates split accounts; concurrent first sign-ins throw `409`. Normalize Pakistani phone numbers and add SMS/WhatsApp OTP verification. |
| **H7** | **Socket `CORS_ORIGINS` Timing & Admin Reconnect Bug** | `apps/api/src/realtime/realtime.gateway.ts:26-37`, `apps/admin/src/App.tsx:192-254` | `RealtimeGateway` reads `process.env.CORS_ORIGINS` at import time before `.env` loads; `AdminLayout` listens to removed Socket.IO v2 `'reconnecting'`, stops after 10 reconnect attempts, never refreshes expired 15m JWTs, and tears down the socket on mute toggle. |
| **H8** | **Admin Customer Suspend Stale Cache & Missing Staff Management UI** | `apps/admin/src/pages/CustomersPage.tsx:29, 49, 180`, `RidersPage.tsx` | `CustomersPage` invalidates the wrong query key after suspend and reads `c.address` instead of `c.savedAddress`. Admins can create `staff` accounts in `RidersPage` (`POST /users/staff`), but there is **zero UI anywhere** to list or suspend `staff` / `admin` accounts. |
| **H9** | **Order Number Cold-Start Race** | `apps/api/src/modules/orders/orders.service.ts:50-88` | Concurrent orders on an empty `order_counters` doc can generate `FD-2` or crash with `11000` (`409`). Seed the counter once on app bootstrap (`onModuleInit`) or retry inside an atomic loop. |
| **H10** | **Render Free Plan & Static Build Configuration** | `render.yaml:10, 94-140` | `plan: free` sleeps when idle and drops WebSockets; static sites run `npm install` inside `apps/<app>` (which fails once `@fastfood/ui` or workspace links require root `pnpm install` + prebuilt packages on `origin/main`). Upgrade API + Redis to always-on tiers and build frontends from workspace root with `pnpm`. |

---

### 4.3 Medium & Low Issues Summary

- **Customer App:**
  - `HomeScreen`, `SearchScreen`, `OrdersScreen`, `OrderDetailScreen`, and `TrackOrderScreen` hide or misclassify API errors as empty/"Not found"; `OrdersScreen` only loads page 1 (`20` orders).
  - `OrderDetailScreen` hides `rejectionReason`, `failureReason`, and `config.restaurantPhone`; Reorder keeps deleted sizes/add-ons; `OrderDetail`/`TrackOrder` don't invalidate `QK.myOrders` on cancel.
  - `CheckoutScreen` key `menuItemId:sizeLabel` collides when add-ons differ, lacks `CreateOrderDto.notes` input, and `addressLine`/`landmark`/`customerName` lengths drift from API DTOs.
  - `ProfileScreen` phone editing doesn't switch sessions or clear `queryClient`; `GuestSignInModal` overwrites typed name with old DB name and renders a `minus` icon for Close.
  - `App.tsx:83` uses lexicographical string comparison for `minVersion` (`'1.0.2' > '1.0.10'` is `true`).
  - `initPush()` stacks duplicate listeners on every refresh; foreground pushes are ignored outside `TrackOrderScreen`; `fastfood_orders` Android notification channel is never created; 6 screens omit safe-area padding needed for Android `targetSdk 36`; external CDN fonts/CSS in `index.html` fail offline.
- **Admin Dashboard:**
  - `AdminLayout` doesn't invalidate `riders` cache when orders complete; `DashboardPage` calculates "Today's Revenue" client-side from the latest `100` orders using browser timezone instead of PKT.
  - `OrdersPage` ignores header `?search=...` and `/orders/:id` route params, searches only the active page slice, and computes status filter counts only from the active page.
  - `MenuPage` blocks `STAFF` from editing menu/categories despite backend permitting `STAFF`, hides inactive categories, and upload lacks preview/spinner/clear controls; `AnalyticsPage` ignores `statusBreakdown`; `SettleDialog` omits optional `note`; `OrderDrawer` hides `order.notes`, `failureReason`, and `payment.status`; `ReasonDialog`/`SuspendDialog` retain stale inputs on reopen.
- **Rider App:**
  - `OrderAssignedScreen` lacks an error state, shows "Slide to Confirm Pickup" on terminal orders, traps riders from accessing Salary/Profile via Back redirect loop, omits `item.addOns` and `order.notes`, never uses `platform.ts` Google Maps helpers, and its 4000ms location throttle races the server's 4000ms drop threshold.
  - `ProfileScreen` logout skips `POST /riders/status { isOnline: false }` and `queryClient.clear()` (risking leaked cached QR/dashboard on shared devices).
  - `DeliveryRequestSheet` calls `onDecline` inside `setTimeLeft` updater; `EarningsScreen` displays lifetime metrics under `"Week: Mon–Sun"` and shows no copyable token text; `index.html` loads Leaflet CSS from `unpkg.com` CDN.
- **Backend API:**
  - `JWT_REFRESH_SECRET` and `JWT_REFRESH_EXPIRES_IN` are validated/configured in `app.module.ts` but unused; `@socket.io/redis-adapter` is installed but never wired up; secondary port `5000`/`8080` lacks WebSocket upgrade handling.
  - `AuthService.login` doesn't lowercase/trim emails; `login`/`guestSignIn`/`refresh` don't check `isActive === false`; `logout`/`suspendUser` don't disconnect sockets or set `isOnline = false`.
  - `RidersService`: `POST /riders/settlement-qr/settle` double-tap returns `400` instead of `alreadySettled: true`, QR tokens have no single-use `jti`, `PaymentStatus.SETTLED` is never written to settled orders, and `verifyOtpAndDeliver` writes `orders` + `riders` without a DB transaction.
  - `MenuService` allows ordering items in inactive categories (`isActive: false`), `updateMenuItem` saves `null` on empty image strings (`MenuItemSchema` expects string URL), and `NotificationsService` stores only one `fcmToken` per user and ignores multicast failures.
  - `dispatch-offer` UI expires in `30s` while BullMQ waits `60s` and uses stale rider FCM tokens.

---

## 5. Real-Market Readiness Assessment

| Dimension | Current Score | Why |
|---|---|---|
| **Core Backend Logic & Money Safety** | **80%** | Integer paisa everywhere, server-authoritative pricing, atomic state machine, OTP delivery cap, and signed QR settlement are genuinely production-grade; dragged down by Rider creation 500, Redis-less `READY` 500, and no store open/closed switch. |
| **Cross-App Wiring & Reliability** | **50%** | Broken OTP display, auth refresh boot race in Customer/Rider, offline riders in dispatch room, `delivery:request` field mismatch, and Menu 100× variant edit bug block real-world use until patched. |
| **Customer Experience** | **60%** | Clean Menu UI & Leaflet pin flow, but lacks phone verification, real saved address book, delivery ETA, promo codes, online payments, ratings, and global status notifications. |
| **Admin & Kitchen Operations** | **65%** | Good Kanban/Queue/Analytics foundation and QR cash scanner, but lacks persistent unaccepted-order alarm, KOT/thermal printing, live fleet map, staff management page, store hours/busy toggle, and phone-in POS. |
| **Rider Fleet & Android Native** | **45%** | Foreground web UI is clean, but lacks Android FCM, background GPS service, manifest permissions, Google Maps launch button, and shift/auto-offline tracking. |

### How This Compares to Top Real-Market Systems (Foodpanda Direct, Blink Co, Indolj, Toast)
- **Where you already compete well:** Zero third-party marketplace commission (keeps 25–35% margin in-house), strong COD theft/discrepancy controls (OTP + authoritative ledger + QR handover), and clean mobile-first UI.
- **What separates a hobby/pilot app from a market leader:**
  1. **Zero-failure operations:** Never crashing on Redis hiccups, never dropping sound alerts, never letting riders stay "online" with dead apps, and always letting staff recover failed deliveries or print kitchen tickets.
  2. **Trust & Conversion:** Verified phone numbers, accurate live ETAs, promo/combo engines, Easypaisa/JazzCash/card checkout alongside COD, and saved addresses.
  3. **Multi-outlet scalability:** Moving branch coordinates, delivery zones/polygons, menus, and hours into database config instead of hardcoded constants in `packages/utils`.

---

## 6. Phased Roadmap to Top-of-Market Quality

### Phase 1 — Fix Broken Cross-App Wiring (1–2 Days · Launch Blockers)
Must be completed before accepting a single real customer order:
- [ ] **OTP end-to-end:** Return `{ otp }` JSON from `GET /v1/orders/:id/otp` and parse robustly on Customer (`TrackOrderScreen`), including `READY` status.
- [ ] **Rider onboarding:** Fix `$set`/`$setOnInsert` conflict on `fixedSalaryPaisa` in `users.service.ts`.
- [ ] **Session stability:** Implement `bootStatus` + single-flight token refresh + reject-on-fail in Customer and Rider `api.ts` / `App.tsx`.
- [ ] **Menu pricing:** Fix `sizes` and `addOns` `/ 100` conversion in Admin `MenuPage.tsx` `openEdit`.
- [ ] **Redis resilience & WS guards:** Wrap `dispatchQueue.add` in `try/catch`; exempt WebSockets from HTTP `ThrottlerGuard`; load Socket `CORS_ORIGINS` via `ConfigService`.
- [ ] **Rider dispatch & GPS:** Sync `riders:available` with `isOnline` + DB check, fix `delivery:request` fields in `DashboardScreen`, move Rider socket to app root, query `/orders/available`, implement Rider FCM (`POST /users/me/fcm-token`), rewrite `lib/location.ts` with `registerPlugin` + `addWatcher`, and add Android permissions + `google-services.json`.
- [ ] **Customer checkout & tracking:** Stop defaulting returning users/preset chips to `RESTAURANT_LAT/LNG`, preserve `idempotencyKey` per checkout attempt, auto-center `TrackOrderScreen` map, fix `base: '/'`, and fix push notification navigation.

### Phase 2 — Real-Market Reliability & Operations (3–5 Days · Safe for Public Traffic)
- [ ] **Store & Inventory Control:** Admin toggle for **Store Open / Closed / Busy**, operating hours, category `isActive` check at checkout, and item stock / "Sold out today" counters.
- [ ] **Order & Kitchen Recovery:** Admin OTP-override / `DELIVERY_FAILED` re-dispatch / `RIDER_ASSIGNED` reassignment, persistent unaccepted-order chime escalation, `80mm` thermal KOT/receipt printing, and Admin **Staff Management** table.
- [ ] **Customer Verification & Address Book:** WhatsApp/SMS OTP for new phones (with repeat-customer trust & blocklist) + real saved addresses UI wired to `POST /users/me/address`.
- [ ] **Production Infrastructure:** Upgrade Render API + Redis off `plan: free`, wire `@socket.io/redis-adapter`, refresh Socket JWT on `connect_error`, bundle Leaflet CSS locally for offline APK use, and align `render.yaml` static builds to root `pnpm`.

### Phase 3 — Top-of-Market Differentiation (Beat Aggregators & Generic POS)
- [ ] **Admin Live Fleet Map & Smart Dispatch:** Plot live Redis rider coordinates on an Admin map, auto-offline inactive/disconnected riders, and assign nearest idle rider automatically.
- [ ] **Dynamic ETA & Kitchen Pacing:** Calculate real-time prep + travel ETA from active kitchen queue size and distance.
- [ ] **Revenue & Retention Engine:** Promo codes/vouchers, combo meals, cart upsells, loyalty points/cashback wallet, post-delivery ratings, and 1-tap reorder with live price/stock validation.
- [ ] **Digital Payments + Multi-Branch:** Add **JazzCash / Easypaisa / Card** payment gateways alongside COD, and move restaurant coordinates, radii/polygons, and operating hours into a `Branch` MongoDB model so the platform scales across outlets and cities.

---

## 7. Strong Foundations to Keep

While fixing the items above, preserve these well-built parts of the codebase:
- **Integer paisa invariant** (`packages/utils/src/money.ts`) across schemas, DTOs, and UI formatting.
- **Server-authoritative pricing & Haversine area checks** (`orders.service.ts`, `menu.service.ts`).
- **Atomic concurrency primitives:** compare-and-swap order transitions, atomic rider claim (`{ status: READY, riderId: null }`), 5-attempt OTP lock, single-use refresh token rotation (`findOneAndDelete`), and `$gte` atomic cash deduction.
- **Rider & Customer privacy:** `deliveryOtp` hidden (`select: false`), customer PII stripped from `delivery:request` and `/orders/available` until accepted, and DB-backed suspension check on every HTTP request (`JwtStrategy`).
- **Signed QR settlement crypto:** HMAC-SHA256 with `timingSafeEqual`, 30-minute expiry, and immutable settlement audit records.
- **Analytics timezone correctness:** accurate `Asia/Karachi` (`UTC+5`) day boundaries and hourly aggregations.
