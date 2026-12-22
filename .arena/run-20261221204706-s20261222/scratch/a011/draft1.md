# FastFood Customer Experience & Functional Reference (Chiniot, Punjab)

## 1. Assumptions & Scope

- **Interpreting "customer's point of view and imagination"**: Because this document must stay strictly grounded in what the codebase actually implements without inventing unbuilt features, "from the customer's point of view and imagination" is interpreted as a concrete, scenario-driven walkthrough of how a hungry resident in Chiniot perceives, navigates, decides on, trusts, and interacts with every screen, map pin, price rule, status change, and doorstep handoff.
- **Scope**: Covers the customer web application (`apps/customer`, served as a static SPA at `https://fastfood-customer.onrender.com` and locally at `http://localhost:5173`), its Capacitor Android wrapper (`com.fastfood.customer`, `apps/customer/capacitor.config.ts`), shared domain packages (`packages/utils`, `packages/shared-types`, `packages/ui`), and all customer-facing REST/Socket.IO contracts in `apps/api`. Admin and rider internals are referenced only where they directly explain what the customer sees or experiences (e.g., store settings, stock reservation, dispatch timeouts, rider location privacy, and delivery OTP handoff).
- **Codebase snapshot note**: `PROJECT.md` notes an earlier commit (`78dd6e0`) that removed SMS login OTP in favor of guest sign-in. In the current repository state (`HEAD`), `AuthController` still exposes `/v1/auth/otp/request` and `/v1/auth/otp/verify` and `GuestSignInModal.tsx` still includes the conditional two-step OTP UI, while `AppConfigService.isOtpRequired()` defaults to `false` whenever no SMS/WhatsApp provider (`TWILIO_*` or `SMS_WEBHOOK_URL`) or `REQUIRE_CUSTOMER_OTP=true` is configured. This document describes both the default live guest behavior and that conditional OTP branch accurately as implemented.

---

## 2. What the Platform Is & Who It Serves

FastFood is a single-restaurant, Cash-on-Delivery (COD) fast-food ordering and live-tracking platform built specifically for **Chiniot, Punjab** (`31.72, 72.9789`, `15 km` delivery radius). It operates across both mobile/desktop web browsers (React 18 + Vite SPA) and a Capacitor-packaged Android app (`com.fastfood.customer`).

It serves three overlapping customer groups in Chiniot:
1. **First-time impulse browsers** who want to inspect real menu prices in Pakistani Rupees (`Rs.`), check customizations (sizes and add-ons), and browse without hitting a login wall.
2. **Repeat household/office buyers** on smartphones or laptops who want saved delivery addresses (`Home`, `Work`, `Other`), a quick one-screen menu or instant search, one-tap reordering, and loyalty point balances without remembering passwords.
3. **Doorstep-cautious COD customers** who want live kitchen progress, real-time rider GPS on an OpenStreetMap view, direct call access to the assigned rider, a 6-digit doorstep delivery code to prevent misdelivery, and itemized digital receipts.

---

## 3. Website & App Overview — As Imagined by a Customer

Picture a hungry customer in Chiniot at 8:30 PM (`Asia/Karachi`, UTC+5) opening FastFood on their phone—or on a laptop at work:

1. **Zero Friction at the Door**: Opening `/` (`HomeScreen`) drops the customer straight into food, not a sign-up screen. If they have ordered before on this device, the top-left greets them by first name (`Hi, Ali`); otherwise it says `Hi, there`. Before anything renders, a script in `index.html` reads `ff-customer-theme` so light, dark, or system appearance loads cleanly with zero white-screen flash, while `App.tsx` checks `GET /v1/app-config` in the background to ensure the app isn't in maintenance mode (`Under Maintenance`) or outdated (`Update Required` when app version `1.0.0` is below `minVersion`).
2. **Immediate Awareness of Store Reality**: If the restaurant has paused online orders (`acceptingOrders === false`) or is outside opening hours in PKT, a red notice banner immediately warns the customer instead of letting them build an un-orderable cart. If the kitchen is slammed (`busyMode: true`), an amber notice warns upfront that delivery estimates include an extra buffer (default `+15 min`). If they already have an active order in progress, a highlighted tracking card sits near the top of `HomeScreen` with a single `Track` tap, and a dot glows on the `Orders` tab.
3. **Two Ways to Shop—Board vs. Discovery**:
   - On `/`, they see a prominent search bar (`Search burgers, pizza, drinks...`), horizontal category chips (`Burgers`, `Pizza`, `Drinks`, `Desserts`, etc.), and up to 10 `Menu Favourites` cards with photos or emojis, star ratings (`★ 4.5`), `"from Rs. ..."` pricing for sized items, `"Sold out"` badges, and round `+` buttons.
   - Tapping `See all` or a category chip opens `/menu` (`MenuScreen`), which is designed as a single-viewport board that **never scrolls the page**. On screens with enough vertical space (so every item row stays at least `52 px` tall for clean tapping), all categories sit side-by-side in two order-preserving columns (`Board` mode). On smaller screens or longer menus where rows would shrink below `52 px`, it automatically switches to `Focus` mode—an accordion where one category opens at a time into a 2-, 3-, or 4-column card grid, and the customer can swipe horizontally (`>= 50 px`) between categories.
   - On a laptop (`>= 900 px` wide), the bottom navigation bar disappears and transforms into a fixed top navigation bar with an inline search input, while a `360 px`-wide `Your cart` panel docks permanently alongside the menu so the customer sees their subtotal, free-delivery progress bar, and line items update in real time without leaving the menu.
4. **Customizing Without Losing Context**: Tapping any item—or tapping `+` on an item with sizes or add-ons—opens `ItemDetailSheet` (a swipe-to-dismiss bottom sheet on phones, a centered `440 px` dialog on laptops). The customer sees the item photo/emoji, star rating, approximate prep time (`~15 min prep`), urgent low-stock warning (`Only 3 left` when stock is `1–5`), size radio cards (showing exact prices), optional add-on checkboxes (`+Rs. 50`), and a quantity stepper capped cleanly at available stock or `20` per line.
5. **Watching the Free-Delivery Goal**: Every addition updates a sticky pill bar (`CartBar` on phones, `CartPanel` on laptops) and a `FreeDeliveryStrip` progress bar showing how many rupees remain to unlock free delivery (default threshold `Rs. 1,000`, waiving the `Rs. 100` delivery fee).
6. **Map-Pinned COD Checkout & No-Code Sign-In**: On `/checkout`, the customer sees an estimated delivery time (`Est. delivery 25 min · FastFood`), enters name and Pakistani mobile number, picks a saved address chip or taps/drags a `📍` pin on an interactive OpenStreetMap map (or taps `Use my location` for GPS), verifies they are within `15 km` of Chiniot (`31.72, 72.9789`), optionally applies a promo code or loyalty points, confirms `Cash on Delivery (COD)`, and taps `Place Order`. Only at this moment—if they aren't signed in or changed their phone number—does `GuestSignInModal` slide up asking for Name and Phone with **no SMS verification code** (under default configuration), immediately placing the order and opening live tracking.
7. **Live Tracking & Safe Doorstep Handoff**: On `/orders/:id/track`, the customer watches a 5-step progress bar (`Placed` → `Accepted` → `Preparing` → `On the way` → `Delivered`), sees a live map with three icons (Store `🏪`, Home `🏠`, and moving Rider `🏍️` updated over Socket.IO), gets a `Call` button for their assigned rider, and sees a large monospace **6-digit Doorstep Delivery Code** once preparation begins. When the rider arrives, the customer hands over cash and reads the 6-digit code; the rider enters it to close the order, triggering a final receipt, loyalty points credit, and star-rating prompt.

---

## 4. Complete End-to-End Customer Journey

### Step 1: Landing, App Boot & Global Gates (`App.tsx`, `HomeScreen.tsx`)
1. **Before React mounts (`index.html`, `main.tsx`)**: Reads `localStorage['ff-customer-theme']` (`system`, `light`, or `dark`) and sets `data-theme` on `<html>` so dark-mode users aren't blinded.
2. **Session restoration (`App.tsx`)**: If `localStorage['fastfood-auth']` holds a `refreshToken`, the app executes a single-flight `POST /v1/auth/refresh`, fetches `GET /v1/users/me` to refresh name, phone, loyalty balance, and saved addresses, opens an authenticated Socket.IO connection, and on Android Capacitor builds registers Firebase Cloud Messaging (`POST /v1/users/me/fcm-token`).
3. **Public Store Config (`useAppConfig.ts`, `GET /v1/app-config`)**: Loads store identity, open/closed hours (`Asia/Karachi`), maintenance flag, minimum app version (`1.0.0`), fees, Chiniot center coordinates, radius, and loyalty rules.
   - If `maintenanceMode === true`, all routes display an **Under Maintenance** screen.
   - If `minVersion` is newer than `'1.0.0'`, all routes display an **Update Required** screen.
4. **Connectivity monitoring (`ConnectionBanner.tsx`, `lifecycle.ts`)**: Offline events show a red banner (`"You're offline. Showing your last saved data."`); reconnecting briefly flashes a green `"Back online"` banner for `2.2 s`, reconnects Socket.IO, and invalidates active orders and store config queries.

### Step 2: Browsing & Searching the Menu (`HomeScreen`, `MenuScreen`, `SearchScreen`)
- **Home (`/`):**
  - Fetches active categories (`GET /v1/menu/categories`, ordered by `sortOrder`) and currently available items (`GET /v1/menu`).
  - Displays store closed/busy banners, greeting, cart icon with badge count, search trigger button (`/search`), live active-order banner (if `status` is active), scrollable category pills (`/menu?cat=<categoryId>`), and up to **10** `Menu Favourites` cards (`menuItems.slice(0, 10)`).
  - Plain items (`sizes.length === 0 && addOns.length === 0`) add directly via `+`; customizable items open `ItemDetailSheet`.
- **Full Menu (`/menu`):**
  - Fetches categories and **all** menu items including unavailable ones (`GET /v1/menu?includeUnavailable=true`) so sold-out items remain visible with a `"Sold out"` chip rather than vanishing mysteriously.
  - Evaluates `deriveMenuState`: clearly distinguishes `loading` (skeleton cards), `offline` (paused queries with no cached data), `error` (`Try again` button), `empty`, and `ready`. Stale cached data remains visible if a background refresh fails or goes offline.
  - Measures actual viewport/container CSS geometry (`readBoardChrome` reading `--board-cat-h`, `--board-gap`, and vertical padding) and calls `chooseLayout`:
    - **Board Mode**: Splits categories contiguously into 2 balanced columns (`partitionCategories` weighted by `itemCount + 0.6`) while every row stays `>= 52 px` tall (`56 px` hysteresis to return from Focus). Phone rows show Name + Price; Laptop rows (`>= 900 px`) add `48 px` thumbnails and a secondary line (`"2 sizes · 2 add-ons"` or description).
    - **Focus Mode**: Renders an accordion with one expanded category at a time (`2` columns `< 600 px`, `3` columns `600–899 px`, `4` columns `>= 900 px`). Closed bars preview up to 3 item names. Touch users can swipe left/right `>= 50 px` to switch categories.
  - Inline `"Search the menu"` bar filters locally across item names and descriptions, highlights matching substrings (`<mark>`), dims non-matching rows (`opacity: 0.35`), updates category match badges, auto-opens the first matching category in Focus mode, and announces match counts via an ARIA live region.
  - Deep link `/menu?cat=<id>` opens that category in Focus mode or highlights its card border for `1.5 s` in Board mode.
- **Dedicated Search (`/search`):**
  - Auto-focuses input, waits `300 ms` debounce after typing `>= 2` characters, queries `GET /v1/menu/search?q=<term>` (server matches item `name`, `description`, and active `Category.name`, returning up to `25` available items sorted alphabetically).
  - Saves up to `6` recent searches in `localStorage['ff-recent-searches']` with one-tap reuse and `Clear`.
  - Tapping a result opens `ItemDetailSheet` right inside `/search`. (Direct navigation to `/menu/:id` also renders standalone `ProductDetailScreen` via `GET /v1/menu/:id`.)

### Step 3: Customizing Items & Building the Cart (`ItemDetailSheet`, `ItemDetailContent`, `CartScreen`, `CartPanel`)
1. **Item Customization**:
   - **Sizes**: Radio group defaulting to the first size (`sizes[0]?.label`). Choosing a size replaces `basePrice` with `size.price`.
   - **Add-ons**: Multi-select checkboxes (`0..N`); each checked add-on adds `addOn.price` to `unitPrice`.
   - **Quantity & Stock Caps**: Each unique combination `(menuItemId, sizeLabel, sorted addOns)` forms an independent `lineKey` in `useCartStore`. Quantity per line is capped at `effectiveMax = min(MAX_LINE_QTY (20), stockCount)` minus units of that exact variation already in the cart.
   - **Haptics & Feedback**: Fires light haptic impact on native Android (`@capacitor/haptics`), shows a toast, bumps the mobile `CartBar`, and updates `CartPanel` immediately.
2. **Cart Review (`/cart`) & Live Menu Sync**:
   - Shows item thumbnail/emoji, name, selected size, add-ons, line total, and `-`/`+` (or `trash` at quantity `1`) pill controls, plus a `Clear` button in the header (`confirm` prompt).
   - Queries `GET /v1/menu?includeUnavailable=true` in the background (`liveMenu`). If an item became unavailable (`!isAvailable || stockCount === 0`) or its price changed, a warning banner offers **`Sync Cart`**, which drops unavailable lines, strips removed add-ons, updates prices to live menu values, and clamps quantities to `min(20, stockCount)`.
   - While `hasUnavailable` or `storeClosed` is true, `Proceed to Checkout` is disabled (`Sync Cart Before Checkout` / `Store Closed`).
   - Displays Subtotal, Delivery Fee (`FREE` once `subtotal >= freeDeliveryOverPaisa`, otherwise `Rs. 100` default), progress bar to free delivery, Estimated Total, and disclaimer: *"Final price and delivery confirmed at checkout."*

### Step 4: Checkout, Map/GPS Pinning, Offers & Guest Sign-In (`CheckoutScreen`, `GuestSignInModal`)
1. **Pre-flight Guards**: Empty cart redirects back to `/cart`. Red banner blocks checkout if `acceptingOrders === false`; amber banner warns if `busyMode === true` or `subtotal < minOrderPaisa` (disabling submit).
2. **Contact Information**:
   - **Full Name \***: Required, minimum `2` characters. Pre-filled from `useAuthStore.customerName`.
   - **Phone Number \***: Required, validated client-side against `/^(\+92|0)?3\d{9}$/` (11-digit Pakistani mobile format like `03001234567` or `+923001234567`). Pre-filled from `useAuthStore.customerPhone`.
3. **Delivery Point Selection (`Deliver to`)**:
   - **Saved Address Chips**: If signed in with saved addresses (`profile.savedAddresses` or legacy `profile.savedAddress`), `CheckoutScreen` auto-selects the default saved address on load and displays clickable pills (`Home`, `Work`, `Other`) that populate address, landmark, and map pin.
   - **Interactive Leaflet Map (OpenStreetMap)**: Initializes centered on Chiniot (`31.72, 72.9789`) or the default saved address. Customer can **tap anywhere on the map** or **drag the `📍` marker** to pinpoint their house/shop.
   - **Device GPS (`Use my location`)**: Uses `@capacitor/geolocation` on Android (requesting location permission) or `navigator.geolocation` on web (`enableHighAccuracy: true`, `10 s` timeout). On success, moves the pin, displays `"Pin set (X.X km away)"`, and if the Street Address box is empty, fills `'Current GPS Location'`.
   - **Distance Check**: Computes Haversine distance from Chiniot restaurant (`31.72, 72.9789`). If `> 15 km`, checkout rejects submission with `"Selected location is outside our delivery area (X km away, max is 15 km)"`.
   - **Address & Instructions Fields**: `Street Address *` (`>= 10` chars on client; `>= 3` chars on API), optional `Landmark`, optional `Order Instructions` (`maxLength={300}` UI / `500` API), and `"Save this address"` checkbox (default checked) with label selector (`Home` / `Work` / `Other`).
4. **Offers & Rewards**:
   - **Promo Code**: Input auto-uppercased; tapping `Apply` calls `POST /v1/promos/validate` with `{ code, subtotalPaisa }`. Valid promos show green savings (`CODE applied — saving Rs. X`) and a `Remove` button.
   - **Loyalty Points**: Shown only when `loyaltyEnabled !== false` and `profile.loyaltyPointsBalance > 0`. Checkbox lets customer toggle redeeming points (`worth Rs. X`). *(See Section 8 for an important code gap on loyalty submission and pre-sign-in promo validation.)*
5. **Payment Method & Order Breakdown**:
   - Single selected card: **Cash on Delivery (COD)** (`Pay Rs. X in cash upon delivery`).
   - Itemized breakdown: items with sizes/add-ons, promo deduction, loyalty deduction, delivery fee (`FREE` or `Rs. 100`), and `Total to Pay`.
6. **Guest Sign-In Gate on Submit (`GuestSignInModal`)**:
   - When the customer taps `Place Order · Rs. X`, `CheckoutScreen` checks whether an `accessToken` exists AND the normalized checkout phone matches `user.phone`.
   - If not signed in (or if they changed the phone number), `GuestSignInModal` opens (`"Confirm Phone to Place Order"`), pre-filled with their name and phone:
     - **Default behavior (`otpVerificationRequired === false`)**: Clicking `Continue` calls `POST /v1/auth/guest` with `{ phone, name }`. No SMS code is sent or asked for. The server normalizes the phone to `+923XXXXXXXXX`, checks the `BlockedPhone` table and staff/admin collision rules, creates or loads the customer user, returns a 15-minute JWT `accessToken` + 7-day `refreshToken`, and `CheckoutScreen` immediately submits the order.
     - **Conditional OTP behavior**: Only if the backend has SMS/WhatsApp configured (`otpVerificationRequired === true` or `/auth/guest` returns `403` requesting OTP), the modal calls `POST /v1/auth/otp/request` and shows a 6-digit verification input with a `60 s` resend countdown (`POST /v1/auth/otp/verify`, max `5` wrong attempts, `5 min` code expiry, `5` codes/hour limit).

### Step 5: Order Creation, Pricing Authority & Idempotency (`POST /v1/orders`)
When `POST /v1/orders` runs on the NestJS server (`OrdersService.create`):
1. **Idempotency Replay Protection**: `CheckoutScreen` attaches an `idempotency-key` header (UUID v4) tied to `JSON.stringify(payload)`. If the exact same payload is retried (double-tap, slow 3G/4G retry, Render wake-up retry), MongoDB's unique index on `(customerId, idempotencyKey)` ensures the existing order document is returned without creating a duplicate order, reserving stock twice, or burning promo/loyalty twice. Editing anything changes the signature and generates a fresh UUID.
2. **Store & Risk Checks**: Verifies store is open/within PKT hours/not in maintenance, customer is not suspended/blocked, and active orders for that customer are below `maxActiveCodOrders` (default `2`).
3. **Authoritative Geofence & Pricing**: Re-checks Haversine distance (`<= 15 km`), ignores all client prices, fetches live item/size/add-on prices from MongoDB (`MenuService.validateCartAndPrice`), enforces `minOrderPaisa`, applies promo (`PromosService.validateAndCompute`), checks `deliveryFeePaisa` against **pre-discount** `subtotalPaisa >= freeDeliveryOverPaisa`, and computes `totalPaisa` in integer paisa.
4. **Stock Reservation & Order Number**: Atomically decrements finite `stockCount` (setting `isAvailable: false` if it hits `0`, rolling back on failure), generates sequential `FD-1001+` order number via `order_counters`, generates a random 6-digit `deliveryOtp` (`100000–999999`, hidden via `select: false`), calculates dynamic ETA (`estimateDeliveryEtaMinutes` factoring distance, active kitchen orders, item prep time, and `busyMode`), and saves the order in `PLACED` state.
5. **Post-Placement**: Optionally saves the delivery address (`POST /users/me/address`), clears `useCartStore`, invalidates `myOrders` & `profile`, shows `"Order #FD-XXXX placed!"`, and navigates straight to `/orders/:id/track`.

### Step 6: Live Order Tracking & Doorstep OTP Handoff (`TrackOrderScreen`, `App.tsx`)
1. **Live Map (`TrackOrderScreen`)**: Displays OpenStreetMap via Leaflet auto-fitted (`MapFitBounds`) to Restaurant (`🏪`), Delivery Pin (`🏠`), and Live Rider (`🏍️`, once assigned and emitting GPS). Badge indicates `Live Rider GPS Connected` vs `Waiting for live rider GPS`.
2. **Real-Time Transport + Polling Fallback**:
   - Global socket (`App.tsx`) connects with JWT auth, auto-refreshes expired 15m JWTs on `connect_error`, receives `order:status` and `store:config:updated`, shows toast banners, and invalidates queries.
   - `TrackOrderScreen` additionally emits `join:order` (server verifies `order.customerId === userId`) to join `order:<id>` and receive `rider:location:update` (server-throttled to `>= 3.5 s`, cached `60 s` in Redis or in-memory fallback).
   - If Socket.IO disconnects, `GET /v1/orders/:id` polling tightens from `30 s` to `10 s` and `GET /v1/orders/:id/tracking` polls every `12 s` (vs `30 s` connected).
   - On Android native builds, FCM push notifications (`fastfood_orders` high-priority channel) alert the customer even when the app is backgrounded; tapping a notification deep-links directly to `/orders/:orderId`.
3. **5-Step Visual Tracker & Status Descriptions**:
   - `1. Placed` → `2. Accepted` → `3. Preparing` (also covers `READY`: *"Your order is packed. We are finding a rider."*) → `4. On the way` (`RIDER_ASSIGNED` & `PICKED_UP`) → `5. Delivered`.
   - ETA card counts down `~N min` (`Arriving soon` when `<= 5 min`).
4. **Doorstep Delivery OTP Card**:
   - Fetches `GET /v1/orders/:id/otp` once order reaches `PREPARING`, `READY`, `RIDER_ASSIGNED`, or `PICKED_UP`.
   - Renders the 6-digit code in bold spaced monospace with the instruction: *"Show this code to the rider at delivery. Don't share it with anyone else."*
5. **Rider Info Card**: Appears once `order.rider` is attached (`getById` enriches rider `name` and `phone` for the owning customer). Includes a one-tap `Call` (`tel:`) button.
6. **Self-Service Cancellation**: Available while status is `PLACED` (`Cancel order...` bottom sheet with preset reasons). Once the kitchen accepts (`ACCEPTED`), self-cancellation locks to prevent wasted food; `OrderDetailScreen` displays the restaurant's phone number (`tel:`) instead.
7. **Doorstep Completion**: Customer pays cash (`COD`) and gives the 6-digit code to the rider. Rider submits `POST /v1/orders/:id/deliver` with OTP + cash collected (capped at `5` wrong OTP attempts; admin override exists if locked out). Order transitions atomically to `DELIVERED`, credits loyalty points (`loyaltyPointsEarned`) to the customer's account, and triggers push/socket celebration (`Order delivered — enjoy your meal!`).

### Step 7: Finding Past Orders, Receipts, Reordering & Ratings (`OrdersScreen`, `OrderDetailScreen`, `ProfileScreen`)
- **My Orders (`/orders`)**:
  - **Signed-out state**: Shows `"Find Your Orders"` prompt + `Find My Orders` button opening `GuestSignInModal`. Entering the same phone number recovers all active and past orders tied to that number.
  - **Signed-in state**: Two tabs (`Active (N)` and `Past (N)`), instant search bar filtering by `#orderNumber` or item name, `Load more orders` pagination (+20 per tap, up to API max 50/page), and `Track` shortcut buttons on active cards.
- **Order Detail (`/orders/:id`)**:
  - Full 7-step vertical timeline (`PLACED`, `ACCEPTED`, `PREPARING`, `READY`, `RIDER_ASSIGNED`, `PICKED_UP`, `DELIVERED`) or red cancellation/rejection/failure banner with recorded reason.
  - Full itemized receipt (thumbnails, sizes, add-ons, subtotal, promo discount, loyalty discount, delivery fee, total paid), delivery address + landmark, and instructions.
  - **One-Tap Reorder**: Fetches current `/menu`, skips sold-out/unavailable items with per-item error toasts, matches current sizes/add-ons and prices, clamps quantities to live stock/`20`, adds to cart, and navigates to `/cart`.
  - **Rate Order (when `DELIVERED`)**: Modal for 1–5 stars on **Food quality**, 1–5 stars on **Rider service** (if rider assigned), and optional comment (`maxLength={300}` UI / `400` API) via `POST /v1/orders/:id/rate`. Updates menu item average ratings (`ratingAvg`, `ratingCount`) and rider rating.
- **Profile (`/profile`)**:
  - Displays customer avatar initial, name, phone, loyalty points balance and rupee value, saved addresses list with delete (`DELETE /v1/users/me/address/:addressId`), inline profile name edit (`PATCH /v1/users/me`), **`Switch Phone` / `Sign In with Phone`**, 3-way Theme switcher (`system` / `light` / `dark`), link to `My Orders`, and **`Clear Saved Data`** (`POST /auth/logout`, revoking server refresh tokens, clearing React Query cache, and wiping local auth/profile state).

---

## 5. Customer-Visible Screens, Components & Actions

| Route / Component | What Customer Sees | Interactive Controls & Actions | Backend / State Behavior |
|---|---|---|---|
| **Global Shell** (`App.tsx`, `AppNav`, `TopNav`, `BottomNav`, `ConnectionBanner`, `ErrorBoundary`) | Bottom 4-tab bar (`Home`, `Menu`, `Orders` with active dot, `Profile`) on `<900 px`; fixed TopNav on `>=900 px`; offline/online status strip; Maintenance or Force-Update gate if active. | Tap nav tabs; tap `Reload App` on crash fallback; tap push notification to jump to `/orders/:id`. | `GET /v1/app-config`; `POST /v1/auth/refresh`; Socket.IO `order:status`, `store:config:updated`; Capacitor lifecycle + FCM registration. |
| **Home** (`/`, `HomeScreen.tsx`) | Closed/busy store banners, `"Hi, <name>"`, cart badge button, search bar, active-order tracking card, category pills, and up to 10 `Menu Favourites` cards (`★` rating, price, `"Sold out"` chip). | Tap search bar → `/search`; tap category pill → `/menu?cat=<id>`; tap `+` to quick-add or open sheet; tap card → `ItemDetailSheet`; tap active order → `/orders/:id/track`. | `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/orders/my`, `useCartStore.addItem`. |
| **Menu** (`/menu`, `MenuScreen.tsx`) | Non-scrolling viewport (`100dvh`) in **Board** (2-column cards) or **Focus** (accordion + 2/3/4-col grid) mode; `FreeDeliveryStrip`; `CartPanel` on laptop (`>=900 px`); `CartBar` on phone; sold-out rows preserved. | Type in `"Search the menu"` (live highlight + dim + ARIA count); swipe left/right `>=50 px` or tap accordion bars in Focus mode; tap item row/card → `ItemDetailSheet`; tap `+`/count button. | `GET /v1/menu/categories`, `GET /v1/menu?includeUnavailable=true`, `chooseLayout` (`52/56 px` hysteresis), `useCartStore`. |
| **Search** (`/search`, `SearchScreen.tsx`) | Sticky search input, up to 6 recent searches, skeleton rows, result count, item cards with `"Sold out"` / `"from Rs. X"`. | Type query (`>=2` chars, `300 ms` debounce); tap recent search chip; `Clear` recent searches; tap result → `ItemDetailSheet`. | `GET /v1/menu/search?q=`, `localStorage['ff-recent-searches']`. |
| **Item Customization** (`ItemDetailSheet`, `ProductDetailScreen` `/menu/:id`) | Bottom sheet (phone) / `440 px` dialog (laptop) / standalone page (`/menu/:id`); hero image/emoji, rating, prep min, `"Only N left"` warning, sizes, add-ons, qty stepper. | Drag handle down `>60 px` / `Esc` / backdrop click to close; choose 1 size radio; toggle add-on checkboxes; step qty `1..min(20, stock)`; tap `Add to cart · Rs. X`. | `GET /v1/menu/:id` (standalone route only), `useCartStore.addItem` keyed by `(menuItemId, sizeLabel, sorted addOns)`. |
| **Cart** (`/cart`, `CartScreen.tsx`) | Empty state (`Browse Menu`) or line list with thumbnails, options, line totals, `-`/`+`/trash steppers, `Clear` header button, live sync warning banner, fee breakdown & free-delivery bar. | Adjust qty (`1..20` or stock); remove line; `Clear` cart; tap `Sync Cart` to reconcile price/stock changes; tap `Proceed to Checkout`. | `GET /v1/menu?includeUnavailable=true`, `computeDelivery`, `useCartStore`. |
| **Checkout** (`/checkout`, `CheckoutScreen.tsx`) | Estimated delivery time, Name & Phone inputs, saved address pills, interactive Leaflet OSM map + `Use my location`, distance indicator, Street Address, Landmark, Order Notes, Save Address toggle, Promo & Loyalty section, COD badge, Order Breakdown. | Tap/drag map pin; click GPS `Use my location`; tap saved address pill; enter/apply/remove promo; toggle loyalty points; check/label Save Address; submit `Place Order · Rs. X`. | `GET /v1/users/me`, `POST /v1/promos/validate`, `POST /v1/orders` (with `idempotency-key`), `POST /v1/users/me/address`. |
| **Guest Sign-In Modal** (`GuestSignInModal.tsx`) | Modal dialog with Name + Phone fields (or 6-digit OTP step if server enables `otpVerificationRequired`). | Enter Name (`1–60` chars) & Phone (`>=10` normalized chars); submit `Continue`; (if OTP enabled: enter 6-digit code, `Change phone`, `Resend in 60s`). | `POST /v1/auth/guest` (or `/auth/otp/request` + `/auth/otp/verify`), stores tokens in `useAuthStore`. |
| **My Orders** (`/orders`, `OrdersScreen.tsx`) | Search bar (`#orderNumber` or item), `Active (N)` / `Past (N)` tabs, order cards with status badge & `timeAgo`, `Load more orders`, or `Find My Orders` sign-in card if unauthenticated. | Switch tabs; filter locally; tap card → `/orders/:id`; tap `Track` → `/orders/:id/track`; tap `Find My Orders` → `GuestSignInModal`. | `GET /v1/orders/my?page=1&limit=20..` (`10 s` refetch interval). |
| **Live Tracking** (`/orders/:id/track`, `TrackOrderScreen.tsx`) | Leaflet map (`🏪`, `🏠`, live `🏍️` + GPS status badge), ETA/terminal banner, dashed **6-digit Doorstep Delivery Code** box, 5-step tracker, rider card + `Call` link, `Cancel order...` (when `PLACED`). | Pan/zoom map; tap `Call` rider (`tel:`); tap `Cancel order...` + pick reason + confirm; follow receipt link when terminal. | `GET /v1/orders/:id`, `GET /v1/orders/:id/tracking`, `GET /v1/orders/:id/otp`, Socket.IO `join:order`, `order:status`, `rider:location:update`, `POST /v1/orders/:id/cancel`. |
| **Order Detail** (`/orders/:id`, `OrderDetailScreen.tsx`) | 7-step vertical timeline or cancellation/rejection/failure banner, itemized receipt, fee breakdown, instructions, address, feedback card, actions. | Tap `Track Order`; tap `🔁 Reorder`; tap `Cancel Order` (when `PLACED`) or tap restaurant phone link after `ACCEPTED`; tap `Rate Food & Delivery` (when `DELIVERED`). | `GET /v1/orders/:id` (`8 s` refetch), `POST /v1/orders/:id/cancel`, `POST /v1/orders/:id/rate`, `GET /v1/menu` (for reorder). |
| **Profile** (`/profile`, `ProfileScreen.tsx`) | Customer card (`Edit`), loyalty points card + `Sign In` button if guest, Saved Addresses list with trash icon, `My Orders` row, `Theme Appearance` (`system`/`light`/`dark`), `Clear Saved Data`. | Edit name; tap `Switch Phone` / `Sign In with Phone`; delete saved address; switch theme; tap `Clear Saved Data`. | `GET /v1/users/me`, `PATCH /v1/users/me`, `DELETE /v1/users/me/address/:addressId`, `POST /v1/auth/logout`. |

---

## 6. Practical Rules Grounded in Code

1. **Service Area (`packages/utils/src/restaurant.ts`, `orders.service.ts`, `app-config.module.ts`)**:
   - Single restaurant anchored at **Chiniot, Punjab** (`31.72, 72.9789`) with **`MAX_DELIVERY_RADIUS_KM = 15`** (Haversine great-circle distance).
   - Legacy `RESTAURANT_LAT`, `RESTAURANT_LNG`, `MAX_DELIVERY_RADIUS_KM` environment variables are explicitly ignored at startup; only Admin `PATCH /v1/app-config` database updates can override them.
   - Orders outside the radius are blocked both client-side (`CheckoutScreen`) and server-side (`400 BadRequestException`).
2. **Money, Payment & Delivery Fee Rules (`money.ts`, `delivery.ts`, `orders.service.ts`)**:
   - **Currency**: PKR stored and calculated strictly as integer **paisa** (`100 paisa = Rs. 1`), formatted without decimals on customer screens (`Rs. 350`).
   - **Payment Method**: **Cash on Delivery (`cod`) only**. DTOs (`PaymentDto`) reject any method other than `'cod'`.
   - **Delivery Fee**: Default **`10,000 paisa` (`Rs. 100`)**, waived (`Rs. 0` / `FREE`) when **pre-discount** item subtotal is **`>= 100,000 paisa` (`Rs. 1,000`)**. Promo and loyalty discounts do not strip away free delivery.
   - **Server Price Authority**: Client `unitPricePaisa` is display-only; `OrdersService.create()` recomputes every item, size, add-on, promo discount, loyalty redemption, and delivery fee from live MongoDB records.
   - **Minimum Order & Active Order Limit**: Optional `minOrderPaisa` (default `0`). Active COD orders per customer are capped by `maxActiveCodOrders` (default **`2`** across `PLACED`, `ACCEPTED`, `PREPARING`, `READY`, `RIDER_ASSIGNED`, `PICKED_UP`).
   - **Cart Limits**: Maximum **`20`** units per distinct cart line (`MAX_LINE_QTY = 20`) and maximum **`50`** line items per order (`@ArrayMaxSize(50)`). Finite item `stockCount` is enforced across all lines sharing the same `menuItemId` and reserved atomically at checkout.
3. **Customer Identity & Guest Sign-In (`auth.controller.ts`, `auth.service.ts`, `phone.ts`, `GuestSignInModal.tsx`)**:
   - Pakistani phone formats (`03001234567`, `3001234567`, `923001234567`, `00923001234567`, `+923001234567`) normalize to `+923XXXXXXXXX`; lookup matches normalized and legacy un-normalized records.
   - Default sign-in uses `POST /v1/auth/guest` (name + phone, **no SMS code**). Rate-limited to `10` requests/min and `60`/hr per IP.
   - Phone numbers belonging to `rider`, `staff`, or `admin` accounts, suspended accounts, or entries in `BlockedPhone` are rejected (`403 Forbidden`).
   - JWT `accessToken` expires in **`15m`**; rotating `refreshToken` expires in **`7d`** (`RefreshToken` TTL index). `JwtStrategy` re-checks `isSuspended` and `isActive` in MongoDB on every authenticated API call.
4. **Order Numbering & Idempotency (`orders.service.ts`, `order.schema.ts`, `CheckoutScreen.tsx`)**:
   - Order numbers increment atomically as `FD-1001`, `FD-1002`, ... via `order_counters`.
   - `CheckoutScreen` sends an `idempotency-key` UUID v4 per unique payload signature (`items`, `deliveryAddress`, `payment`, `notes`, `promoCode`, `redeemPoints`). Server enforces uniqueness via a partial index on `(customerId, idempotencyKey)` and max header length `128` characters.
5. **Order State Machine, Cancellation & 6-Digit Delivery OTP (`order.state-machine.ts`, `orders.service.ts`)**:
   - Customer cancellation is allowed **only while status is `PLACED`**. Once `ACCEPTED`, customers must contact `restaurantPhone` directly. Cancelling or rejecting restores reserved `stockCount` and refunds `loyaltyPointsUsed`.
   - **6-digit numeric `deliveryOtp`** (`100000–999999`) is created on order placement, hidden from general order queries (`select: false`) and completely stripped from rider open-pool queries (`getAvailableOrders()`), visible only to the owning customer via `GET /v1/orders/:id/otp` during `PREPARING`, `READY`, `RIDER_ASSIGNED`, and `PICKED_UP`.
   - Order cannot be marked `DELIVERED` via status patch; the assigned rider must submit `POST /v1/orders/:id/deliver` with the 6-digit OTP (`5`-attempt limit; admin override fallback).
6. **Live Updates, Rider Privacy & ETA (`realtime.gateway.ts`, `redis.service.ts`, `restaurant.ts`)**:
   - Socket.IO requires a valid JWT handshake and re-validates ownership on `join:order`.
   - Rider GPS updates are accepted only from the currently assigned rider during `RIDER_ASSIGNED` or `PICKED_UP`, throttled to `>= 3.5 s`, and stored ephemerally for `60 s` (Redis or in-memory fallback).
   - ETA formula (`estimateDeliveryEtaMinutes`): `prepMinutes = max(10, round(max(itemPrep, basePrep) + min(25, activeKitchenOrders * 3) + (busyMode ? busyExtraMinutes : 0)))`; `travelMinutes = max(8, round(6 + distanceKm * 3.5))`; rounded up to the nearest `5` minutes.
7. **Saved Addresses & Loyalty (`users.service.ts`, `orders.service.ts`)**:
   - Up to `10` saved addresses per customer (`Home`, `Work`, `Other`); deleting the default promotes the next saved address to default.
   - Loyalty points (when `loyaltyEnabled` is true) are awarded **on delivery** (`floor(((subtotalPaisa - discountPaisa) * loyaltyEarnRatePercent) / 100 / loyaltyPointValuePaisa)` — default `5%` earn rate at `Rs. 1` per point), not when the order is placed.

---

## 7. Customer Benefits & Trust Points

- **Zero-account browsing & frictionless COD checkout**: Customers never face a mandatory signup wall before checking prices or building a cart, and no bank card or digital wallet is required.
- **Transparent, server-authoritative pricing**: Prices cannot silently jump between menu, cart, and bill without explicit warning (`Sync Cart` on `/cart`), and pre-discount subtotal rules protect free delivery even when promo codes are applied.
- **Duplicate-order immunity**: UUID `idempotency-key` scoped to the customer means flaky Chiniot mobile connections or accidental double-taps cannot generate two COD bills or double-deduct loyalty points.
- **Address privacy before dispatch**: Unassigned riders scanning `READY` deliveries see only restaurant coordinates and approximate dropoff coordinates—street address (`addressLine`) and `landmark` remain hidden until a rider actually accepts the order.
- **6-digit Doorstep Delivery Code**: Prevents riders from falsely marking orders delivered or handing food to the wrong person without the customer present; caps brute-force guessing at `5` attempts.
- **Real-time clarity + graceful fallbacks**: Socket.IO updates, HTTP polling fallback, offline `ConnectionBanner`, `localStorage` cart persistence, and Android FCM push notifications keep customers informed across unstable connections.
- **Accessibility & thoughtful mobile ergonomics**: WCAG-AA contrast tokens (`--action-bg` `#C2410C` in light mode, `#F97316` in dark mode), `44 px+` tap targets, `16 px` mobile input sizing (preventing iOS Safari auto-zoom), focus trapping in `<dialog>`, keyboard shortcuts, ARIA live announcements, and instant dark/light/system themes.

---

## 8. Customer-Facing Gaps & Cautions (Grounded in Code)

1. **Loyalty Points Redemption Mismatch (`CheckoutScreen.tsx` vs `OrdersController` / `OrdersService`)**:
   - In `CheckoutScreen.tsx` (lines 116–121, 368), checking `"Redeem {availablePoints} points"` subtracts the full rupee value of all `availablePoints` from the displayed `Total to Pay`, **but sends `redeemPoints: true` (a boolean)** in `POST /v1/orders`.
   - On the backend, `CreateOrderDto` (`orders.controller.ts` lines 112–115) defines `redeemPoints?: number` with `@IsInt() @Min(0)` (under `ValidationPipe` with `enableImplicitConversion: true` in `main.ts`), and `OrdersService.create()` reads `body.redeemPoints` as an integer point count (`Math.floor(body.redeemPoints ?? 0)`). As a result, the customer never actually redeems their full balance—`true` either coerces to `1` point (`Rs. 1`) or fails validation—creating a mismatch between the displayed checkout total and the server-billed COD total.
2. **Promo Validation Fails for Unauthenticated Guests Before "Place Order" (`CheckoutScreen.tsx` + `PromosController`)**:
   - `PromosController` (`promos.module.ts` line 186) guards `POST /v1/promos/validate` with `JwtAuthGuard`, while `CheckoutScreen` only opens `GuestSignInModal` *after* the customer clicks `Place Order`.
   - Consequently, a first-time guest who enters a valid promo code and taps `Apply` before signing in receives a `401 Unauthorized` response, which `CheckoutScreen` displays as `"Invalid or expired promo code"`.
3. **Submitted Order Ratings Do Not Display in Order Details (`OrderDetailScreen.tsx` vs `OrderSchema`)**:
   - `OrdersService.rateOrder()` saves feedback inside a nested object `order.rating = { foodRating, riderRating, comment, ratedAt }` (`order.schema.ts` lines 94–99).
   - However, `OrderDetailScreen.tsx` (lines 363–376) checks top-level `order.foodRating`, `order.riderRating`, and `order.ratingComment`. Because those top-level fields are `undefined`, the screen keeps showing `"Rate Food & Delivery"` even after a successful rating, and tapping it again triggers `409 Conflict: Order has already been rated`.
4. **Rejected Orders Miss the Terminal Banner on Live Tracking (`TrackOrderScreen.tsx`)**:
   - `TrackOrderScreen.tsx` (lines 197–200) defines `isTerminal` for `DELIVERED`, `CANCELLED`, and `DELIVERY_FAILED`, omitting `OrderStatus.REJECTED`. If the restaurant rejects an order while the customer is watching `/orders/:id/track`, the red terminal banner and `rejectionReason` do not appear; the page instead shows the step-1 tracker (`OrderDetailScreen` and `OrdersScreen` handle `REJECTED` properly).
5. **No SMS Ownership Verification by Default (`AuthService.guestSignIn`, `GuestSignInModal.tsx`)**:
   - With no SMS provider configured (default), anyone who knows or guesses a Chiniot phone number can sign in via `POST /v1/auth/guest` and view that phone's past/active orders, saved addresses, and loyalty points. Furthermore, because `findOrCreateCustomer(..., allowRename=false)` ignores new names for existing phones, entering a different name on an already-registered phone keeps the original name in the database.
6. **Offline Boot Wipes Persisted Login (`api.ts`, `App.tsx`)**:
   - `useAuthStore` does not persist the 15-minute `accessToken`; on boot, `App.tsx` calls `refreshAccessToken()`. In `api.ts` (lines 48–57), *any* failure on `POST /v1/auth/refresh` (including being offline or hitting a Render cold-start timeout) runs `logout()`, clearing `refreshToken` and `user` from `localStorage`. Customers launching offline must re-enter their phone number when back online to see `/orders` again.
7. **Minor Cart & Checkout UX Edges**:
   - **Desktop `CartPanel` bypasses Cart Sync check**: Mobile `CartScreen` warns and disables checkout when live menu items sell out or change price, whereas laptop `CartPanel` (`CartPanel.tsx`) navigates straight to `/checkout` without checking live stock/availability (caught later at `POST /v1/orders`).
   - **`MenuScreen` `AddButton` vs `stockCount === 0`**: `AddButton.tsx` checks `!item.isAvailable`, not `item.stockCount === 0` (unlike `HomeScreen`, `SearchScreen`, and `ItemDetailContent`). Normally `reserveStock` toggles `isAvailable: false` at zero stock, but if an admin manually sets `stockCount: 0` with `isAvailable: true`, `MenuScreen` shows an active `+` button that silently no-ops for plain items.
   - **GPS Auto-Fill & Duplicate Saved Addresses (`CheckoutScreen.tsx`)**: Tapping `Use my location` when Street Address is blank sets `addressLine` to `'Current GPS Location'` (20 chars, passing the 10-char minimum), letting customers accidentally submit orders without house/street details. Also, `"Save this address"` defaults to checked and omits an `id`, so repeat orders create duplicate saved-address entries (up to `10`) unless unchecked.
   - **Clear Saved Data Leaves Cart & Searches (`ProfileScreen.tsx`)**: `Clear Saved Data` clears auth, profile, and React Query cache, but leaves `fastfood-cart` and `ff-recent-searches` in `localStorage`.

---

## 9. Customer Capability Inventory Matrix

| Capability | Customer Screen & Action | Frontend Implementation | Backend Route / Mechanism |
|---|---|---|---|
| **Store Status & Version Gate** | Automatic on launch; closed/busy banners on Home, Menu, Cart, Checkout | `App.tsx`, `useAppConfig.ts` (`QK.appConfig`) | `GET /v1/app-config`, Socket `store:config:updated` |
| **Offline Detection** | Top red/green connectivity strip across all screens | `ConnectionBanner.tsx`, `lifecycle.ts` | Browser `online`/`offline` + Capacitor `@capacitor/network` |
| **Home Discovery** | View greeting, active order strip, category pills, top 10 favourites | `HomeScreen.tsx` | `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/orders/my` |
| **One-Screen Adaptive Menu** | Browse all categories/items (Board vs Focus accordion), swipe categories, highlight `?cat=` | `MenuScreen.tsx`, `chooseLayout.ts`, `CatBlock.tsx`, `FocusMode.tsx`, `MenuRow.tsx` | `GET /v1/menu/categories`, `GET /v1/menu?includeUnavailable=true` |
| **In-Menu Local Filtering** | Type in `"Search the menu"` to highlight/dim rows & count matches | `MenuScreen.tsx`, `menu.utils.ts` | Client-side substring match on `name` + `description` |
| **Full Catalog Search** | Search by item name, description, or category; reuse up to 6 recent queries | `SearchScreen.tsx` (`300 ms` debounce, `>=2` chars) | `GET /v1/menu/search?q=`, `localStorage['ff-recent-searches']` |
| **Item Customization** | Pick size, toggle optional add-ons, set qty `1..min(20, stock)` | `ItemDetailSheet.tsx`, `ItemDetailContent.tsx`, `ProductDetailScreen.tsx` | `GET /v1/menu/:id` (direct route), `useCartStore.addItem` |
| **Cart Management & Live Sync** | View/edit/remove/clear cart lines, see free-delivery progress, tap `Sync Cart` | `CartScreen.tsx`, `CartPanel.tsx`, `CartBar.tsx`, `FreeDeliveryStrip.tsx`, `cart.store.ts` | `localStorage['fastfood-cart']` (v3), `GET /v1/menu?includeUnavailable=true` |
| **Map & GPS Delivery Pin** | Tap/drag OpenStreetMap pin, tap `Use my location`, pick saved address pill | `CheckoutScreen.tsx` (Leaflet + `@capacitor/geolocation` / browser GPS) | `calculateHaversineDistanceKm` (`<=15 km` from `31.72, 72.9789`) |
| **Promo & Loyalty Preview** | Apply/remove promo code; toggle loyalty points checkbox | `CheckoutScreen.tsx` | `POST /v1/promos/validate` (JWT required); `GET /v1/users/me` |
| **Guest Sign-In / Phone Switch** | Enter Name + Phone (no SMS code by default) on Checkout, Orders, or Profile | `GuestSignInModal.tsx`, `useAuthStore` (`fastfood-auth`) | `POST /v1/auth/guest` (or conditional `/auth/otp/request` + `/auth/otp/verify`) |
| **COD Order Placement** | Submit `Place Order · Rs. X` (idempotent) | `CheckoutScreen.tsx` (`uuid` `idempotency-key`) | `POST /v1/orders` (`OrdersService.create`), atomic `FD-XXXX` counter, stock & price validation |
| **Save / Manage Addresses** | Auto-save on checkout (`Home`/`Work`/`Other`); delete in Profile | `CheckoutScreen.tsx`, `ProfileScreen.tsx` | `POST /v1/users/me/address` (max 10), `DELETE /v1/users/me/address/:addressId` |
| **Order History & Lookup** | View `Active` / `Past` tabs, search `#orderNumber`/item, paginate, recover via phone | `OrdersScreen.tsx` | `GET /v1/orders/my?page=&limit=` (`10 s` poll) |
| **Live Tracking & Rider Map** | Watch 5-step progress, live rider GPS pin, ETA countdown, call rider | `TrackOrderScreen.tsx`, `App.tsx`, `push.ts` | `GET /v1/orders/:id`, `GET /v1/orders/:id/tracking`, Socket.IO `join:order`, `order:status`, `rider:location:update`, Android FCM |
| **Doorstep Delivery Code** | View 6-digit OTP when `PREPARING`..`PICKED_UP` | `TrackOrderScreen.tsx` | `GET /v1/orders/:id/otp` (owner-only; verified by rider at `POST /v1/orders/:id/deliver`) |
| **Cancel Order** | Cancel with preset reason while status is `PLACED` | `OrderDetailScreen.tsx`, `TrackOrderScreen.tsx` | `POST /v1/orders/:id/cancel` (restores stock + refunds redeemed loyalty points) |
| **Reorder & Rate** | One-tap reorder into cart; rate food (1–5), rider (1–5), & comment after `DELIVERED` | `OrderDetailScreen.tsx` | `GET /v1/menu`, `POST /v1/orders/:id/rate` |
| **Profile, Theme & Clear Data** | Edit display name, switch `system`/`light`/`dark` theme, log out & wipe device session | `ProfileScreen.tsx`, `index.html` | `PATCH /v1/users/me`, `POST /v1/auth/logout`, `DELETE /v1/users/me/fcm-token` |
