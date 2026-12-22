# Skeleton Outline — FastFood Customer Experience & Functional Reference

## 1. Document Purpose & Assumptions
- Clarify interpretation of "customer's point of view and imagination" (concrete, scene-by-scene experience grounded strictly in implemented UI/API behavior—zero invented dishes, prices, or features).
- Clarify scope: `apps/customer` (responsive web + Android Capacitor wrapper), shared UI/rules (`@fastfood/ui`, `@fastfood/utils`, `@fastfood/shared-types`), and customer-facing `/v1` API + Socket.IO + FCM paths in `apps/api`.
- Note on codebase vs legacy config: Chiniot service area (`31.72, 72.9789`, 15 km) and default guest sign-in (`otpVerificationRequired: false`) verified against runtime code.

## 2. What the Website/App Is For & Who It Serves
- Single-restaurant direct ordering and delivery platform for **Chiniot, Punjab** (PKR currency, Asia/Karachi timezone, Cash on Delivery).
- Target users: local hungry customers on mobile phones (web browser or Android app `com.fastfood.customer`) and desktop/laptop browsers (`>= 900px` layout), wanting fast frictionless ordering without creating passwords.
- Platform-level gates & resilience: public `/v1/app-config` checks `maintenanceMode`, `minVersion` (`1.0.0`), store open/hours status, busy mode buffer, theme persistence (`system`/`light`/`dark`), offline `ConnectionBanner`, `ErrorBoundary`.

## 3. Website Overview — As Imagined by a Customer
- Concrete, sensory-practical walkthrough of how a Chiniot customer experiences the app across phone and laptop:
  - Opening the site/app: instant open browsing with no login wall, warm Ember palette (or dark mode), personal greeting (`Hi, there` or first name), store open/busy status banners, live active-order strip if an order is running.
  - Browsing & picking food: Home favorites & category pills vs the "no-scroll" one-screen Menu Board (2-column balanced board or swipeable Focus accordion) and instant search; laptop side-by-side Cart Panel vs mobile floating Cart Bar.
  - Customizing & checking out: bottom-sheet / modal item picker (sizes, add-ons, stock/20-per-line limit), smart Cart sync check, single-page Checkout with OpenStreetMap Leaflet pin drop + GPS, saved Home/Work chips, promo & loyalty points, Cash on Delivery confirmation, zero-friction Name + Phone guest sign-in.
  - Waiting & doorstep handoff: live `FD-xxxx` order tracking on the map (store, home, live rider bike), 5-step progress tracker, dynamic ETA, 6-digit Doorstep Delivery Code revealed during active prep/delivery, calling the rider, handing over exact cash + reading out the 6-digit OTP, rating food & rider afterwards, and finding past orders on any device with name + phone.

## 4. Complete End-to-End Customer Journey (Step by Step)
For each stage: **What the Customer Sees**, **What They Enter / Choose**, **What They Receive / Happens Behind the Scenes**, **Hostile/Edge Failure Behavior**:
- Stage 1: Landing & Store Status Check (`/`, `App.tsx`, `useAppConfig`)
- Stage 2: Discovering & Searching Food (`/`, `/menu`, `/menu/:id`, `/search`)
- Stage 3: Customizing Items & Managing the Cart (`ItemDetailSheet`, `CartBar`, `CartPanel`, `/cart`)
- Stage 4: Checkout & Delivery Point Selection (`/checkout`, Leaflet map, GPS, Saved Addresses, Promos & Loyalty)
- Stage 5: Frictionless Guest Sign-In (`GuestSignInModal`, `POST /auth/guest`, legacy OTP fallback path)
- Stage 6: Order Placement & Idempotent Protection (`POST /orders`, `FD-xxxx`, server pricing, stock & loyalty reservation)
- Stage 7: Live Order Tracking & Status Updates (`/orders/:id/track`, Socket.IO, polling fallback, FCM push)
- Stage 8: Doorstep Cash Payment & 6-Digit Delivery OTP Handoff (`GET /orders/:id/otp`, rider `/deliver` verification)
- Stage 9: Order Details, Cancellation, Reordering & Rating (`/orders/:id`)
- Stage 10: Finding Past Orders & Managing Profile (`/orders`, `/profile`, theme, saved addresses, clear data)

## 5. Customer-Visible Screens, Navigation & Components Reference
- Global Navigation & Chrome (`AppNav`, `BottomNav`, `TopNav`, `ConnectionBanner`, `FreeDeliveryStrip`, `CartBar`, `CartPanel`, `ErrorBoundary`, Maintenance & Force-Update Gates)
- Screen-by-screen table/breakdown of all 10 routes (`/`, `/menu`, `/menu/:id`, `/search`, `/cart`, `/checkout`, `/orders`, `/orders/:id`, `/orders/:id/track`, `/profile`) + legacy auth redirects (`/auth/*`, `/login`, `/signup`, `*`).
- Modal sheets (`ItemDetailSheet`, `GuestSignInModal`, Cancel Modal, Rating Modal).

## 6. Practical Rules & Business Logic (Customer-Facing)
- Service Area & Radius (Chiniot `31.72, 72.9789`, 15 km Haversine check client + server, store hours in PKT).
- Payment & Pricing Rules (COD only, integer paisa displayed via `formatMoneyCompact`, delivery fee Rs. 100 default, free delivery >= Rs. 1,000 calculated on pre-discount subtotal, optional min order, server price authority).
- Quantity, Cart & Order Limits (`MAX_LINE_QTY = 20`, max 50 lines/order, `maxActiveCodOrders = 2`, stock reservation & release).
- Identity & Guest Sign-In Rules (`POST /auth/guest`, Pakistani phone normalization to `+923XXXXXXXXX`, no SMS code by default, staff/blocked phone rejection, JWT 15m + 7d refresh rotation).
- Order Numbering, Idempotency & Lifecycle (`FD-1001+`, UUID `idempotency-key`, 10 statuses & customer-visible 5-step tracker, PLACED-only customer cancel).
- Delivery OTP Rules (6-digit random code, displayed on `/orders/:id/track` during PREPARING..PICKED_UP, max 5 wrong rider attempts, admin override fallback).
- Promos, Loyalty Points & Ratings (promo validation/caps/per-user limits, loyalty earn % on delivered + point redemption, 1-5 star food + rider rating).
- Live Updates & Saved Data (`fastfood-auth`, `fastfood-cart`, `ff-customer-theme`, `ff-recent-searches`, server saved addresses up to 10, Socket.IO + polling + Android FCM).

## 7. Customer Benefits & Trust Points
- Grounded in verified code: no login wall before browsing, instant guest checkout, transparent pre-discount free delivery & live cart sync, server-authoritative pricing & double-submit idempotency, real-time map & rider identity/call link, 6-digit doorstep OTP proof, privacy/safety protections (token rotation, Mongo sanitization, rate limiting, no client-side price trust).

## 8. Customer-Facing Gaps, Edge Cases & Cautions (Code-Grounded)
- Identity / privacy tradeoff of passwordless phone-based lookup (anyone entering a phone number sees that phone's orders & OTPs).
- Returning guest name overwrite caveat (`allowRename = false` on `/auth/guest`).
- Rating display bug on `OrderDetailScreen` (`order.foodRating` vs nested `order.rating.foodRating` -> repeated button + 409 error).
- `TrackOrderScreen` `REJECTED` terminal banner gap (not in `isTerminal` array).
- `MenuScreen` `stockCount === 0` with `isAvailable: true` visual badge gap (`AddButton`/`MenuRow`/`FocusMode`).
- `"Current GPS Location"` auto-fill caveat on `CheckoutScreen` (passes 10-char validation without street/house number) + saved-address race overwriting typed address before pin confirmation.
- No map address text search / geocoder (must tap/drag pin, use GPS, or pick saved address); offline OpenStreetMap tiles gap.
- No customer self-service cancellation after `PLACED`, and no order editing after placement.
- Unauthenticated deep-links to `/orders/:id` or `/orders/:id/track` fail with 401 screen instead of prompting GuestSignInModal.
- `Orders` active dot query key split (`['my-orders']` vs `['my-orders', limit]`).
- Free Render tier cold-start / WebSocket drop risk vs 15s Axios timeout (`render.yaml` + `api.ts`).
- Web browser lacks push notifications (FCM is Android Capacitor-only); laptop CartPanel omits live sync/unavailable warning until `/cart` or `/checkout`.
- Legacy unused fields/routes (`CartItemSchema.notes` unused in UI, `ProductDetailScreen` back navigation, `GuestSignInModal` legacy OTP code vs `otpVerificationRequired`).

## 9. Complete Customer Capability Inventory (Screen × Action × Backend Mapping)
- Comprehensive structured table mapping every customer capability to Route/Screen, UI Control/Input, Client Validation/State, and Backend Endpoint/Socket/DB Behavior.
