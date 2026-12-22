# FastFood Customer Experience & Functional Overview (Draft)

## Assumptions & Scope Interpretation
- "Customer's point of view and imagination" is interpreted as two complementary layers:
  1. A concrete, sensory, real-world walkthrough of how a customer in Chiniot actually experiences, expects, and thinks about the website/app (from craving to hot food at the door, without hand-waving marketing claims).
  2. An exact, verifiable specification of every screen, button, form field, rule, fallback, and edge case grounded in the repository source (`apps/customer`, customer-facing routes in `apps/api`, `packages/shared-types`, `packages/utils`, `packages/ui`, `render.yaml`, and test suites).
- Where runtime behavior depends on environment variables, admin store settings, network quality, or device type (web browser vs Android Capacitor APK, phone vs laptop >= 900px), this document distinguishes **guaranteed code rules** from **conditional/likely runtime behavior** and notes confidence where relevant.
- Sample items like burgers, pizza, drinks, and desserts mentioned in search placeholders or `apps/api/seed.mjs` are illustrative; the live menu and categories are dynamically managed by the restaurant via the admin dashboard.

---

## 1. What the Website/App Is For & Who It Serves
FastFood is a single-restaurant online food ordering and live delivery platform serving customers in **Chiniot, Punjab** within a **15 km radius** of the restaurant's fixed coordinates (`31.72, 72.9789`).
- **Who it serves**: Hungry local diners in Chiniot ordering on a mobile phone browser, desktop/laptop browser, or the Android Capacitor app (`com.fastfood.customer`)—especially customers who prefer **Cash on Delivery (COD)**, hate mandatory account registration or SMS OTP delays, and want to drop a map pin on neighborhoods/streets where street numbering alone can be ambiguous for riders.
- **How they reach it**: Deployed customer web app (`fastfood-customer` static site on Render with SPA routing) calling the `/v1` NestJS API (`fast-food-management-system.onrender.com`), plus an Android APK wrapper (`FastFood`).

---

## 2. As Imagined by a Customer: The Concrete Picture
Imagine it is 8:30 PM on a Thursday in Chiniot. You want food without calling a busy landline, repeating your address three times, or typing debit card details.

You open FastFood on your phone. There is **no login wall** blocking you. Right at the top it says *"Hi, there"* (or *"Hi, Ali"* if you ordered before), with a big search bar and rounded category pills. If the restaurant is closed or the kitchen is slammed, you see a clear banner right away before wasting time building a cart—e.g., *"Kitchen is busy right now — delivery may take +15 min."*

You tap into **Menu**. Instead of scrolling endlessly down a long page, your phone lays out the entire menu like a clean two-column printed board on a single screen—or, if the restaurant has lots of items on a small phone screen, collapses into neat category accordions you can swipe through. Sold-out dishes are still visible with a grey **"Sold out"** badge so you aren't tricked into wanting something unavailable. Items with sizes or add-ons show a tinted `+` button and open a clean bottom sheet where you pick Regular vs. Double, tick Extra Cheese, see the exact updated price in `Rs.`, and tap **"Add to cart · Rs. 600"**. Plain items add in one tap with a gentle vibration on Android, and a bright orange pill bar rises at the bottom: *"2 items · Rs. 950 — View Cart →"*. (On a laptop screen, you don't even switch pages—the cart sits right next to the menu with a live progress bar telling you how many rupees away you are from free delivery.)

You open **Cart**, tweak quantities, and check the free-delivery meter (*"Add Rs. 50 more for free delivery"*). You proceed to **Checkout**, which gives you an estimated total delivery time right in the header. You type your name and Pakistani mobile number (`0300...`), tap **"Use my location"** (or drag the 📍 pin directly onto your gate/street corner on the OpenStreetMap map), type a street address and a helpful landmark like *"Near Madina Mosque"*, and double-check the breakdown—everything is **Cash on Delivery (COD)**, with exact Rs. totals.

When you tap **"Place Order"**, a quick popup asks you to confirm your name and phone number with **no SMS code to wait for** (unless the restaurant specifically enables SMS/WhatsApp verification in the future). Within a second, you're looking at your **Live Tracking** map: three pins (the kitchen, your home pin, and soon the rider's motorbike moving on the map), a 5-step progress tracker, a dynamic ETA, and—once the kitchen starts preparing—a bold 6-digit **Doorstep Delivery Code** (e.g., `482910`).

If you change your mind immediately while it still says **Order Placed**, you can cancel right inside the app with one tap. Once the kitchen accepts it, the self-cancel button disappears and the app gives you the restaurant's phone link to call directly. When the rider arrives at your gate with your food, you hand over the exact COD cash, read out your 6-digit Doorstep Delivery Code, the rider enters it into their app, and your order snaps to **Delivered**. Later, you tap **Orders** anytime—even on a new browser by just entering your name and phone—to see past orders, reorder your favourites in one tap, or leave a star rating.

---

## 3. Complete End-to-End Customer Journey (Step-by-Step)

### Step 1: Landing & Opening the App (`/`)
- **What happens automatically behind the scenes**:
  - Theme (`system`, `light`, or `dark`) is applied before React mounts (`ff-customer-theme`) to prevent white flash.
  - If a persisted `refreshToken` exists in `localStorage` (`fastfood-auth`), the app silently calls `POST /v1/auth/refresh` and `GET /v1/users/me` to restore the session, connects a Socket.IO client, and on Android registers the FCM push token (`POST /v1/users/me/fcm-token`).
  - Fetches `GET /v1/app-config` to check maintenance mode, minimum supported app version (`CURRENT_VERSION = '1.0.0'`), store open/hours status, busy mode, delivery fees, minimum order, and loyalty settings.
- **What the customer sees**:
  - If `maintenanceMode` is true: full-screen **"Under Maintenance"** block.
  - If `minVersion` > `1.0.0`: full-screen **"Update Required"** block.
  - Otherwise, **HomeScreen**:
    - Offline/reconnect banner (`ConnectionBanner`) if network drops.
    - Closed banner (red) if `acceptingOrders === false`, or Busy Kitchen banner (amber) if `busyMode === true`.
    - Greeting (`Hi, <First Name>` if signed in, `Hi, there` otherwise) and Cart icon button with badge count.
    - Search bar button (`"Search burgers, pizza, drinks..."`) navigating to `/search`.
    - Live **Active Order Strip** (shown only when signed in and an order is in an active state) displaying `#FD-xxxx`, status badge, item summary, and `"Track →"`.
    - Horizontal **Categories** pill strip (`icon + name`) + `"See all"` link to `/menu`.
    - **Menu Favourites** grid (up to 10 available items from `GET /v1/menu`), showing image or emoji, `"Sold out"` tag if `stockCount === 0`, `★ rating` badge if rated, price (prefixed with `"from "` if sizes exist), and `+` button.

### Step 2: Browsing the Full Menu (`/menu` or `/menu?cat=<id>`)
- Fetches `GET /v1/menu/categories` (active categories sorted by `sortOrder`) and `GET /v1/menu?includeUnavailable=true` (all items including sold-out items).
- **Adaptive Layout (`chooseLayout`)**:
  - **Board mode**: Splits categories contiguously across 2 balanced columns on one non-scrolling screen when every row fits at `>= 52px` (to fit 44px tap targets comfortably; returns from Focus to Board at `>= 56px` hysteresis).
  - **Focus mode**: Used when menus are too dense for the viewport height; collapses categories into an accordion where one category opens at a time into a 2/3/4-column grid (`<600px` = 2 cols, `600-899px` = 3 cols, `>=900px` = 4 cols) and supports horizontal swipe (`>=50px`) to step between categories.
  - **Phone (<900px) vs Laptop (>=900px)**: Phones show a `BottomNav`, compact `FreeDeliveryStrip`, and floating sticky `CartBar`. Laptops show a fixed `TopNav` (with embedded menu search bar) and a persistent right-side `CartPanel` alongside the menu.
- **In-page Menu Search**: Filters across item name and description, highlights matching text, dims non-matching items, shows per-category match count badges, auto-opens the first matching category in Focus mode, or displays `"Nothing matches that"` with `"Clear search"`.
- **Resilient Data States (`deriveMenuState`)**: Separates `loading` (skeletons), `offline` (banner/message, while keeping stale cached menu visible if already loaded), `error` (`"Try again"` button), `empty`, and `ready`.

### Step 3: Searching & Viewing Item Details (`/search`, `ItemDetailSheet`, `/menu/:id`)
- **Dedicated Search (`/search`)**:
  - Auto-focused input, 300ms debounce, minimum 2 characters triggers `GET /v1/menu/search?q=...` (searches item name, description, AND matching active category names; capped at 25 available items).
  - Persists up to 6 recent queries in `localStorage` (`ff-recent-searches`) with a `"Clear"` action.
  - Tapping a result opens `ItemDetailSheet` right over the search page.
- **Item Detail (`ItemDetailSheet` dialog or standalone `/menu/:id` `ProductDetailScreen`)**:
  - Displays photo (with emoji fallback on error/missing), title, `"Sold out"` badge if unavailable or `stockCount === 0`, optional rating/prep-time/`"Only X left"` line (when `1 <= stockCount <= 5`), description.
  - **Choices**: Radio cards for `Size` (defaults to first size when present), checkboxes for optional `Add-ons`, quantity stepper (`1` up to `min(20, stockCount) - alreadyInCartForSameVariant`), and dynamic total button `"Add to cart · Rs. X"`.
  - **Cart merging**: Line identity (`lineKey`) is `menuItemId | sizeLabel | sorted(addOns)`. Adding the same combo increments quantity (capped at `MAX_LINE_QTY = 20`); different sizes or add-ons remain separate cart lines. Cart persists in `localStorage` (`fastfood-cart`, version 3).

### Step 4: Reviewing Cart (`/cart` or Laptop `CartPanel`)
- `CartScreen` validates local cart items against live `GET /v1/menu?includeUnavailable=true`:
  - Detects sold-out/removed items (`hasUnavailable`) and price changes (`hasPriceChange`).
  - Shows a warning banner with **"Sync Cart"** button, which strips unavailable items, removes invalid add-ons, clamps quantities to live stock/max 20, and updates displayed prices.
  - Shows `+/-` (or trash at qty 1) quantity steppers, `"Clear"` cart button (with confirmation prompt), store-closed warning, free-delivery progress bar, and `"Proceed to Checkout · Rs. X"` button (disabled if store closed or cart has unavailable items).
- Laptop `CartPanel` mirrors live subtotal, delivery fee, `FreeDeliveryStrip`, and checkout button directly on `/menu`.

### Step 5: Checkout, Map Pinning, Guest Sign-In & Order Placement (`/checkout`)
- Redirects back to `/cart` if cart is empty.
- **What the customer enters/chooses**:
  1. **Contact Info**: `Full Name *` (min 2 chars), `Phone Number *` (Pakistani mobile regex `/^(\+92|0)?3\d{9}$/`, e.g. `03001234567`).
  2. **Delivery Pin on Leaflet + OpenStreetMap**:
     - Auto-populates default saved address + coordinates if signed in and saved addresses exist.
     - Customer can tap any saved-address pill, tap anywhere on the map, drag the `📍` pin, or tap **"Use my location"** (browser Geolocation or `@capacitor/geolocation`, 10s timeout; fills `"Current GPS Location"` if address field is empty).
     - Live indicator shows `"✓ Pin set (X.X km away)"` or prompts to confirm location before submit.
  3. **Address Details**: `Street Address *` (min 10 chars in form), optional `Landmark`, optional `Order Instructions` (up to 300 chars in input), and `"Save this address"` toggle (default ON) with label chips (`Home`, `Work`, `Other`).
  4. **Offers & Rewards**: Promo code box (`POST /v1/promos/validate`) and Loyalty Points redeem checkbox (shown if `loyaltyEnabled` and signed-in user has points > 0). *(See Gaps & Cautions for current limitations here.)*
  5. **Payment Method**: Single locked option — **Cash on Delivery (COD)**.
  6. **Order Breakdown**: Itemized lines, promo/loyalty discounts if applied, Delivery Fee (`FREE` if pre-discount subtotal >= `freeDeliveryOverPaisa`, else `deliveryFeePaisa`), and `Total to Pay`, plus live ETA in the checkout header.
- **Client-side pre-checks on submit**:
  - Store accepting orders (`acceptingOrders !== false`)
  - Subtotal `>= minOrderPaisa`
  - Map/GPS location confirmed (`locConfirmed`)
  - Haversine distance from `(restaurantLat, restaurantLng)` `<= maxDeliveryRadiusKm` (15 km around Chiniot `31.72, 72.9789`)
- **Guest Sign-In Gate (`GuestSignInModal`)**:
  - Triggered only if the customer has no active `accessToken` OR the entered phone differs (after Pakistani phone normalization) from the currently signed-in customer's phone.
  - **Normal flow (no SMS code)**: Calls `POST /v1/auth/guest` with `{ phone, name }`. Returns JWT `accessToken` + `refreshToken` and creates or reuses the customer record.
  - **Conditional SMS/WhatsApp OTP flow**: Only activates if server config sets `otpVerificationRequired: true` (when Twilio/SMS webhook env vars are configured or `REQUIRE_CUSTOMER_OTP=true`), switching the modal to a 6-digit code input (`POST /v1/auth/otp/request` -> `POST /v1/auth/otp/verify`).
- **Server Order Creation (`POST /v1/orders`)**:
  - Sends `idempotency-key` header (UUID v4 tied to payload signature so retries return the original order rather than creating duplicates).
  - Server re-validates everything authoritatively: store open/hours/maintenance, user not suspended, phone not on `BlockedPhone` list, active COD order cap (`maxActiveCodOrders`, default 2), 15 km Chiniot radius, live item prices/sizes/add-ons/availability/stock/category status, `minOrderPaisa`, promo code rules & atomic usage increment, loyalty deduction, dynamic ETA (`prep + travel` rounded up to 5-min steps), finite stock reservation, 6-digit `deliveryOtp` generation, and atomic `FD-1001+` `orderNumber`.
  - Optionally saves the delivery address (`POST /v1/users/me/address`, max 10 saved addresses per user), clears the cart, toasts `"Order #FD-xxxx placed!"`, and navigates to `/orders/:id/track`.

### Step 6: Live Tracking & Delivery OTP Handoff (`/orders/:id/track`)
- **Live Map**: OpenStreetMap showing 🏪 Restaurant (`31.72, 72.9789`), 🏠 Customer pin, and live 🏍️ Rider pin (fetched initially via `GET /v1/orders/:id/tracking` from Redis/memory cache, then streamed via Socket.IO `rider:location:update` in room `order:<id>`).
- **Progress Tracker & Status**: 5-step tracker (`Placed`, `Accepted`, `Preparing`, `On the way`, `Delivered`) + status badge + plain-English description (`STATUS_META[status].customerDescription`).
- **Estimated Delivery / Terminal Card**: Shows `~X min` or `"Arriving soon"` (<=5 min), or terminal card for Delivered / Cancelled / Delivery Failed linking to receipt/rating.
- **6-Digit Doorstep Delivery Code**: Fetched via `GET /v1/orders/:id/otp` and displayed in a dashed highlight box during `PREPARING`, `READY`, `RIDER_ASSIGNED`, and `PICKED_UP`. Customer reads/shows this 6-digit code to the rider at the door while paying COD cash; the rider submits `otp` + `cashCollectedPaisa` (`POST /v1/orders/:id/deliver`, max 5 invalid attempts). Successful verification marks order `DELIVERED`, payment `collected`, and awards earned loyalty points (`loyaltyEarnRatePercent` of pre-loyalty subtotal, default 5%).
- **Rider Card**: Once assigned, shows rider name, `"FastFood Delivery Partner"`, and a `"Call"` (`tel:`) button.
- **Self-Service Cancel**: Available while order status is still `PLACED`.

### Step 7: Finding Past Orders, Reordering, Cancelling & Rating (`/orders`, `/orders/:id`)
- **My Orders (`/orders`)**:
  - Unsigned visitors see **"Find Your Orders"** -> `GuestSignInModal` (name + phone) to retrieve all orders linked to that phone number.
  - Signed-in customers see search filter (`order #` or item name), `Active` vs `Past` tabs, order cards with quick `"Track"` button on active orders, `"Load more orders"` pagination (20 per batch, server cap 50/page), and 10s polling + socket refresh.
- **Order Details (`/orders/:id`)**:
  - 7-step granular tracker (`Order Placed`, `Accepted`, `Preparing`, `Ready`, `Rider Assigned`, `Picked Up`, `Delivered`), or cancellation/rejection/failure banner with reason.
  - Full itemized pricing breakdown, instructions, and delivery address.
  - **Reorder**: Refreshes live menu, adds available items (adjusting removed sizes/add-ons and clamping to live stock) to cart, warns about any skipped sold-out items, and navigates to `/cart`.
  - **Cancel**: Works via `POST /v1/orders/:id/cancel` strictly while `PLACED` (releases reserved stock and refunds redeemed loyalty points). Once `ACCEPTED` or beyond, displays `"Order is being prepared..."` with a clickable restaurant phone link.
  - **Rate Order** (when `DELIVERED`): Submits 1–5 star food rating, optional 1–5 star rider rating, and optional comment (`POST /v1/orders/:id/rate`), updating menu item and rider average ratings.

### Step 8: Managing Profile, Saved Addresses & Theme (`/profile`)
- View/edit display name (`PATCH /users/me`), sign in or switch phone number (`GuestSignInModal`), view Loyalty Points balance and approximate Rs. value, view/delete Saved Addresses (`DELETE /users/me/address/:addressId`), jump to My Orders, switch Theme (`System` / `Light` / `Dark`), or **"Clear Saved Data"** (calls `POST /auth/logout`, clears FCM token on native, clears auth state and query cache).

---

## 4. Practical Domain Rules (Code-Verified)
- **Service area**: Fixed in `packages/utils/src/restaurant.ts` (`31.72, 72.9789`, `Chiniot, Punjab`, `MAX_DELIVERY_RADIUS_KM = 15`). Stale env vars like old Lahore coordinates are intentionally ignored in code; Haversine straight-line distance > 15 km is rejected both in Checkout UI and on the server.
- **Currency & pricing**: PKR everywhere, stored/transmitted as integer paisa (`100 paisa = Rs. 1`), formatted compactly (`Rs. 1,234`). Client prices are display estimates only; the server always recalculates item prices, discounts, delivery fees, and totals from MongoDB records.
- **Delivery fee defaults**: `Rs. 100` (`10000` paisa) standard fee; **free** when pre-discount item subtotal `>= Rs. 1,000` (`100000` paisa) — configurable by admin via `StoreSettings`.
- **Payment method**: Strictly Cash on Delivery (`cod`). No card, wallet, or online gateway exists.
- **Active COD limit**: Maximum `2` concurrent active orders per customer by default (`maxActiveCodOrders`, admin-configurable `1..10`) to prevent fake-order flooding.
- **Guest sign-in & phone normalization**: Pakistani mobile numbers (`03001234567`, `3001234567`, `923001234567`, `00923001234567`, `+923001234567`) normalize to `+923XXXXXXXXX`. Default mode uses name + phone with **no SMS verification code**. Returning customers with the same phone keep their stored account name until updated on `/profile`. Staff/rider/admin/suspended/blocked phones cannot use guest sign-in.
- **Delivery OTP**: 6-digit numeric code generated at order creation, hidden from riders, shown to customer on `/orders/:id/track` during `PREPARING`–`PICKED_UP`, required for rider delivery completion (`POST /v1/orders/:id/deliver`), capped at 5 wrong attempts (after 5 failures, only an admin override can mark delivered).
- **Order number & idempotency**: Sequential `FD-1001+` order numbers via atomic counter; `idempotency-key` UUID scoped to `(customerId, idempotencyKey)` guarantees safe network retries without duplicate orders.
- **Live updates**: Authenticated Socket.IO (`user:<id>` and `order:<id>` rooms) + FCM push on Android + automatic React Query polling fallback.

---

## 5. Customer Benefits & Trust Points
- Zero friction browsing and checkout (no mandatory password or email; optional saved details).
- Exact doorstep pinning in Chiniot using OpenStreetMap + GPS + landmark note.
- No payment risk: Cash on Delivery only, with transparent server-verified totals.
- Theft/misdelivery protection: 6-digit doorstep OTP means a rider cannot mark an order delivered without meeting the customer (unless admin intervenes).
- Double-order protection: Idempotency keys protect against flaky Chiniot mobile data retries.
- Direct rider contact (`tel:`) and live map tracking + dynamic ETA.
- Graceful offline/error handling: Clear connection banners, preserved stale menu while offline, cart sync alerts when prices or stock change.

---

## 6. Code-Grounded Customer-Facing Gaps & Cautions
1. **Guest sign-in privacy tradeoff (High confidence — architectural choice in `auth.service.ts`)**: Because `POST /auth/guest` requires only a phone number and no SMS verification by default, anyone who knows or guesses a customer's phone number can sign in as that customer and view their order history, saved addresses, and loyalty points.
2. **Loyalty points redemption payload mismatch at Checkout (High confidence — bug in `CheckoutScreen.tsx` vs `orders.controller.ts`)**: `CheckoutScreen.tsx` displays a discount equal to `availablePoints * pointValuePaisa`, but submits `redeemPoints: true` (a boolean) instead of the numeric point count. `CreateOrderDto` validates `@IsInt() @Min(0) redeemPoints?: number` with `enableImplicitConversion: true`. Under NestJS/class-transformer conversion, `true` either coerces to `1` (redeeming only **1 point** instead of the customer's full displayed balance, causing the final COD total to exceed what Checkout displayed) or fails DTO validation with `400`.
3. **Promo code validation fails before sign-in (High confidence — `PromosController` vs `CheckoutScreen.tsx`)**: `POST /v1/promos/validate` requires a valid JWT (`@UseGuards(JwtAuthGuard)`), yet the promo box appears on `CheckoutScreen` *before* `GuestSignInModal` runs. An unsigned or newly visiting customer tapping `"Apply"` receives a 401 failure, which the UI surfaces misleadingly as `"Invalid or expired promo code"`.
4. **Submitted order rating is not shown on Order Detail reload (High confidence — bug in `OrderDetailScreen.tsx` vs `order.schema.ts`)**: The API saves ratings nested at `order.rating.{foodRating, riderRating, comment}`, while `OrderDetailScreen.tsx` reads top-level `order.foodRating`, `order.riderRating`, and `order.ratingComment`. After rating a delivered order, reloading the page still displays the `"Rate Food & Delivery"` button, and trying to submit again hits a `409 Order has already been rated` error.
5. **WebSocket transport & free-tier hosting reliability (Medium-high confidence — `realtime.gateway.ts` & `render.yaml`)**: Server gateway sets `transports: ['websocket']` only (no HTTP long-polling upgrade fallback even though client lists `['websocket', 'polling']`), and Render free tier sleeps on idle and drops WebSockets. Customers on restrictive mobile networks or after backend idle periods may temporarily miss real-time socket pushes until the 8–30s React Query polling interval refreshes data.
6. **Web browser push notifications are inactive (High confidence — `push.ts`)**: `initPush()` only runs inside the native Capacitor Android app (`isNative()`); mobile/desktop web customers do not receive background push notifications when the tab is closed.
7. **Minor UI/UX edge-case inconsistencies (High confidence — verified in screen code)**:
   - **Laptop `CartPanel` bypasses Cart checks**: `CartPanel.tsx` lets laptop users click `"Checkout"` even when the store is closed or cart items became unavailable (unlike `CartScreen.tsx`, which blocks and offers `"Sync Cart"`), though Checkout and the API still prevent placing the order.
   - **Rejected order banner omission on `TrackOrderScreen`**: `isTerminal` checks `DELIVERED`, `CANCELLED`, and `DELIVERY_FAILED`, omitting `REJECTED`, so a rejected order hides the red terminal banner (though status badge and description still show `"Rejected"`).
   - **Address validation min-length gap & GPS placeholder**: Checkout form requires `minLength: 10` on Street Address (while API allows 3 chars); tapping `"Use my location"` when blank inserts the literal string `"Current GPS Location"`, which passes validation if the customer forgets to add house/street details.
   - **Active-order nav dot cache key split**: `BottomNav`/`TopNav` reads `QK.myOrders` (`['my-orders']`, populated by `HomeScreen`), whereas `OrdersScreen` queries `['my-orders', limit]`. Jumping straight to `/orders` without visiting `/` won't light the nav dot until `HomeScreen` loads or a socket event invalidates `QK.myOrders`.
   - **`stockCount === 0` with `isAvailable: true` on `MenuScreen`**: `MenuScreen` row/button badges check `!item.isAvailable`, whereas `HomeScreen`, `SearchScreen`, and `ItemDetailContent` check `!item.isAvailable || item.stockCount === 0`. (Normally server stock reservation flips `isAvailable` to `false` at 0, so this only manifests if an admin sets `stockCount = 0` manually without toggling availability.)
   - **Returning guest name behavior & Clear Data scope**: Signing in via guest sign-in with an existing phone number keeps the account's previously saved name unless updated in `/profile`; `"Clear Saved Data"` logs out and clears auth/profile storage but leaves local cart items (`fastfood-cart`) and recent searches (`ff-recent-searches`) intact.
   - **OTP visibility window**: Customer only sees the 6-digit delivery OTP on `/orders/:id/track` once status reaches `PREPARING`–`PICKED_UP` (hidden during `PLACED`/`ACCEPTED`), and `vehicleInfo` on the Rider Card always defaults to `"FastFood Delivery Partner"` because `/orders/:id` only selects rider `_id`, `name`, `phone`.

---

## 7. Feature & Function Inventory Table
(Map every customer capability -> Screen/UI -> Customer action/inputs -> Backend endpoint/socket/model behavior.)
