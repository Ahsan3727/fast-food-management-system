---

## 3. Target customer experience

This is the section that matters most. It describes the ideal journey from opening the app to reordering, and for every step: what the customer sees, the loading/empty/offline/error states, the backend calls and socket events behind it, and the problems it closes. New server behaviour is marked **[new]**, so the developer knows what is a fix and what is a small addition.

### 3.0 The one idea behind reliable tracking: the order snapshot

Today the tracking screen depends on a stream of socket events plus polling. Any missed event leaves the screen wrong until the next poll. The target is a single, versioned source of truth:

- **`GET /v1/orders/:id/tracking`** returns a compact snapshot: `orderId`, `orderNumber`, `status`, `statusVersion` (incremented on every change), `updatedAt`, `rider { name, phone, currentLocation, locationUpdatedAt }`, `etaMinutes`, `canCancel`, `cancelReason`, `otpVisible` (never the OTP itself), `totals { subtotalPaisa, deliveryFeePaisa, discountPaisa, totalPaisa }`.
- **`order:status`** carries the same `status` and `statusVersion`. When the customer app receives it, it updates the cache immediately and re-fetches the snapshot only if the version is newer.
- On every socket **connect or reconnect**, and on app **resume** from background, the screen re-joins `order:<id>` and re-fetches the snapshot. A server restart therefore costs one reconnect, not a wrong screen.
- Polling stays as a fallback: every 10 s while disconnected or while an update is overdue, every 30 s as a heartbeat when connected. The UI shows "Live" only when the socket is connected *and* the snapshot is fresh (< 60 s); otherwise it shows "Reconnecting…" with the last known status and time.
- The 6-digit OTP is fetched separately (`GET /v1/orders/:id/otp`, owner only) and cached for the lifetime of the screen. It is shown from `PREPARING` until handover (the rider needs it).

This is deliberately simpler than event sourcing or a real-time database: one snapshot endpoint, one version number, one reconnect rule.

### 3.1 Step 1 — Open the app

**Customer sees.** A skeleton home within one screen of opening: greeting, store banner if closed/busy, category pills, up to 10 favourites. Maintenance mode replaces the whole UI with "Under Maintenance". A force-update check shows "Update Required" when the installed version is below `minVersion`.

**States.**
- Loading: skeleton cards, never a blank white screen.
- Empty: "No favourites yet" with a link to the full menu.
- Offline: cached shell + the last menu from the TanStack Query cache, with the offline banner.
- Error: "Could not load menu items" + Retry.

**Behind it.** `GET /v1/app-config`, `GET /v1/menu/categories`, `GET /v1/menu`, socket connect to `user:<id>`, FCM token registration on Android (`POST /v1/users/me/fcm-token`). On resume or reconnect, `useAppConfig` refetches; the store-config socket event invalidates it immediately.

**Problems closed.** IN-01 (store changes pushed to customers), IN-11 (polling fallback allowed), PF-12 (local fonts, splash hidden when ready), CQ-20 (customer boot gated on `bootStatus`), IN-09 (one app-level socket).

**Acceptance.** With the API killed and restarted, the app reconnects and shows correct store state within 30 s without a manual reload. With the device offline, the last menu is still readable.

### 3.2 Step 2 — Browse and search

**Customer sees.** The Menu Board (2 balanced columns, zero scroll) or the Focus accordion on small screens, the search box, and a "Sold out" chip on every item that cannot be ordered. Search filters as you type on Menu; the dedicated Search screen debounces 300 ms and shows recent searches, results, and a clear "Nothing found" state.

**States.** Loading skeleton; offline banner with stale menu; error + Try again; empty menu; nothing matches; sold-out items visible but not addable.

**Behind it.** `GET /v1/menu`, `GET /v1/menu/categories`, `GET /v1/menu/search?q=` (≥ 2 characters), all cached in Redis for 60 s with invalidation on admin writes. Images fall back to an emoji tile when missing or offline.

**Problems closed.** CQ-07 (stock-aware sold-out everywhere), PF-05 (menu cache), PF-04 (indexed search), CQ-14 (search correctness), IN-12 (offline app shell in Phase 2).

**Acceptance.** An item with `isAvailable: true` and `stockCount: 0` shows "Sold out" and its add button is disabled with an explanation. Search for a partial word ("chick") still finds "Chicken Burger".

### 3.3 Step 3 — Customise an item

**Customer sees.** A bottom sheet (phone) or dialog (laptop): hero image or emoji, rating, prep time, "Only X left" when stock is low, size radios with the first pre-selected, add-on checkboxes with live prices, a quantity stepper capped by `min(20, stock) − quantity already in the cart for that exact line`, and a live price on the add button.

**States.** Sold out (button disabled with a reason), stock changed since the menu loaded (inline warning and a capped quantity), image failed (emoji), add failed (toast + retry).

**Behind it.** `GET /v1/menu/:id` for the direct page; otherwise the cached menu item. Cart is local (`localStorage`, versioned), priced again by the server at checkout.

**Problems closed.** CQ-07, CQ-06 (single back navigation from the product page).

**Acceptance.** Adding from `/menu/:id` navigates back exactly one screen. An item that sold out in another session cannot be added.

### 3.4 Step 4 — Review the cart

**Customer sees.** Distinct lines with quantity steppers, a live "menu changed" warning with **Sync Cart** when a line sold out or changed price, the free-delivery progress strip ("Add Rs. X more for free delivery"), subtotal, delivery fee and an estimated total. On desktop, the same panel sits beside the menu.

**States.** Empty ("Your cart is empty" + Browse Menu), drifted (warning + Sync), store closed (checkout disabled with a reason), quantity capped by stock, clear-cart confirmation.

**Behind it.** `GET /v1/menu?includeUnavailable=true` to sync; the cart stays local and display-only. The server remains authoritative at checkout.

**Problems closed.** Customer #10 (the desktop panel gets the same drift check and the store-closed guard as the cart page).

**Acceptance.** If an item is removed from the menu while in the cart, the cart shows it and Sync removes it. Checkout cannot start while the store is closed.

### 3.5 Step 5 — Checkout with the map pin

**Customer sees.** Contact fields, saved addresses, an interactive Leaflet/OSM map, a "Use my location" button, a distance readout, address/landmark/instructions fields, "Save this address", promo and loyalty controls, a COD badge, and the order breakdown.

**Pin truthfulness.** The green "Pin set (X.X km away)" appears only when the pin is inside the configured 15 km radius. Outside it, the readout is amber/red ("X.X km away — outside our 15 km delivery area"), the Place Order button is disabled, and the message never says "15 km away, max is 15 km". The server re-checks with the same Haversine function.

**Totals truthfulness.** Checkout no longer computes the final total itself. It calls **[new] `POST /v1/orders/quote`** with the cart, pin, promo and requested points. The endpoint is public and rate-limited: it prices a cart and creates nothing, so a guest can see the true total before signing in. Loyalty is only included once the customer is signed in, because points belong to an identity. The response is the authoritative breakdown: items, promo discount, loyalty discount, delivery fee, total, points earned, and a signed `quoteToken` with a 10-minute expiry. The screen shows those numbers. If anything changed before the order is placed, the server says so (step 7) instead of surprising the customer at the door.

**States.** No pin (submit blocked with a clear message), out of radius, below minimum order (amber banner + disabled button), invalid phone (inline), promo invalid ("This code is not valid for this order"), loyalty exceeding the total (clamped), store closed, quote expired (silent re-quote), network error on quote (inline retry, cart untouched).

**Behind it.** `GET /v1/app-config`, **[new] `POST /v1/orders/quote`** (public), `POST /v1/promos/validate` (authenticated, so applying a promo while signed out opens the identity modal inline; see step 6), `GET /v1/users/me` for saved addresses and points.

**Problems closed.** Customer #6 (green pin outside radius), #2 (loyalty preview), #3 (promo before sign-in), #10 (duplicate saved addresses are de-duplicated by map pin + address line), CQ-15 (one phone validator), CQ-03, SEC-08.

**Acceptance.** At 15.4 km the button is disabled and the message names the distance and the 15 km limit. The breakdown equals the quote response byte for byte, and the quote equals what the order records.

### 3.6 Step 6 — Identity check

**Customer sees.** If this phone is already known on this device: nothing, just the name and phone prefilled. If it is a new device or the phone was changed: a "Confirm it's you" modal with a 6-digit code sent by SMS or WhatsApp, a resend timer, and "Use another number". Applying a promo while signed out opens this modal inline and validates the code right after sign-in. A first-time customer may continue as a guest, but an unverified session is deliberately limited: it can place and track this order, but it cannot show order history, saved addresses or spend loyalty points.

**States.** Sending, code sent, wrong code (attempts remaining), expired code (resend), rate-limited ("Try again in 60 s"), offline (the modal explains and keeps the cart), blocked phone.

**Behind it.** `POST /v1/auth/guest` (rate limited), the existing dormant OTP endpoints `POST /v1/auth/otp/request` and `/verify`, then the normal access/refresh token pair. A trusted-device token (90 days, revocable from Profile) lets the same device skip the code. `PATCH /v1/users/me` is called when the name changed, so the server and the UI agree.

**Problems closed.** SEC-01, Customer #4 (phone privacy), #5 (modal edits and name edits persisted), #14 (same normaliser everywhere), IN-04, IN-05.

**Acceptance.** A new device asking for a known phone cannot see orders, addresses or points before entering a valid code. The name shown on the order is the name on the server. The checkout phone field accepts exactly what sign-in accepts.

### 3.7 Step 7 — Place the order

**Customer sees.** "Placing order…" on the button, then the order number (`#FD-1042`) and a redirect to tracking. If the request times out, the button becomes "Retry safely" and no second order is created.

**How the three failures are prevented.**
- **Never lost.** The order is written inside one transaction, and the response is only returned after it is committed. If the response is lost, retrying with the same key returns the existing order.
- **Never charged twice.** The idempotency key is generated from the cart signature and kept in `sessionStorage` for that payload, so a reload or a retry after a 15 s timeout reuses it. The existing unique index on `(customerId, idempotencyKey)` is the backstop. **[new]** A short duplicate guard also returns the existing order when the same customer submits the same items and total within 10 minutes while the first is still active (this covers "reload created a new key").
- **Same total.** The order carries the `quoteToken`. The server recomputes everything (it always did). If the total differs from the quote, it returns **409 `PRICE_CHANGED`** with the new quote and creates nothing; checkout shows "The price changed: old → new. Review and confirm." Only an explicit confirm places the order.

**States.** Store closed, out of radius, insufficient stock (names the item), promo no longer valid, too many active COD orders (2), network timeout, server 5xx (retry with the same key), success.

**Behind it.** `POST /v1/orders` (10/min) with `Idempotency-Key`; inside the API: one transaction that reserves stock, increments the order counter, applies the promo, debits loyalty, and writes the `Order` plus an outbox row. After commit: `order:new` to `restaurant:main`, `order:status` to `user:<customerId>`, and FCM to staff.

**Problems closed.** Customer #13 (idempotency across reload), CQ-10 (promo atomic), CQ-11 (delivery side is step 9), CQ-08 (stock release), PF-07/PF-15 (the round-trip reduction is a later optimisation; correctness comes first).

**Acceptance.** Killing the API between commit and response, then retrying, produces exactly one order. Two rapid taps produce one order. A changed menu price produces a 409 and no order until confirmed.

### 3.8 Step 8 — Live tracking

**Customer sees.** A map with the restaurant, the delivery pin and the rider; a five-step progress tracker; the rider card with a call button; the ETA; the cancellation option while `PLACED`; and the 6-digit Doorstep Delivery Code from `PREPARING` onward. Terminal states (`DELIVERED`, `CANCELLED`, `REJECTED`, `DELIVERY_FAILED`) show a clear closing card with next steps, and after `PLACED` the restaurant's phone link replaces the cancel button.

**States.** Loading skeleton, "Could not load order" + Retry + My Orders, socket reconnecting ("last update 34 s ago"), rider GPS waiting ("Waiting for live rider GPS"), rider offline (pin hides after 60 s, status continues), OTP locked after five wrong rider attempts (shows "Call the restaurant"), cancelled/rejected/failed.

**Behind it.** `GET /v1/orders/:id/tracking`, `GET /v1/orders/:id/otp`, socket `join:order` and `order:status`, `rider:location:update` (rider position, 60 s TTL in Redis), polling fallback. The map fits its bounds once when the order loads and afterwards only pans if the rider leaves the visible area (PF-03).

**Problems closed.** IN-09 (one socket), IN-11 (polling fallback), IN-13 (push opens tracking), PF-03 (map jumps), Customer #7 (store config), #11 (REJECTED terminal, rider vehicle line, OTP timing, restaurant phone).

**Acceptance.** With the network toggled off for two minutes and back, the screen converges to the true status without a reload. With the API restarted, it reconnects and shows the same status. The map does not re-zoom on every GPS tick.

### 3.9 Step 9 — Doorstep handover

**Customer sees.** The OTP card is prominent, with "Do not share this code with anyone except your rider". When the rider arrives, the customer reads the code and pays the exact amount shown on the screen.

**Behind it.** The rider enters the OTP and the cash collected (`POST /v1/orders/:id/deliver`, 5 attempts). The API verifies atomically (`order.status = PICKED_UP`, `riderId` matches, `deliveryOtpAttempts < 5`), then in **one transaction** sets `DELIVERED`, `deliveredAt`, `payment.status = collected`, `amountCollectedPaisa`, increments the rider's `unsettledCashPaisa` and delivery count, credits loyalty, and writes the outbox row. A discrepancy (`cashCollectedPaisa` ≠ `totalPaisa`) is stored on the order and shown to the admin and the rider ledger report.

**States.** Wrong OTP (attempts remaining), locked (admin override available), cash short (the rider sees the difference before confirming; the ledger still credits the authoritative total), already delivered (idempotent receipt).

**Problems closed.** CQ-11 (atomic finalisation), CQ-09 (discrepancy shown), CQ-12 (re-dispatch resets attempts), Customer #11 (OTP visibility).

**Acceptance.** A simulated Mongo failure between the order update and the ledger update leaves both unchanged (test in P2-02). The delivered order, the ledger and the loyalty balance always agree, and the nightly reconciliation proves it.

### 3.10 Step 10 — Rating

**Customer sees.** After delivery, a rate card for food and rider with an optional comment (≤ 300 characters). Once submitted it shows the stars and comment, not the form again.

**States.** Submitting, submitted, already rated (disabled), error + retry.

**Behind it.** `POST /v1/orders/:id/rate` (delivered only, once), which updates menu item and rider averages. `GET /v1/orders/:id` now returns `rating { foodRating, riderRating, comment }` and the screen reads exactly that shape.

**Problems closed.** CQ-04 / Customer #1.

**Acceptance.** After a rating, reopening the order shows the stars. A second submit is not offered, and no 409 is reachable from the UI.

### 3.11 Step 11 — History and reorder

**Customer sees.** Orders split into Active and Past, searchable, with a real "Load more" that pages through the server (50 per page) until the history ends. Reorder refills the cart, warns about items that no longer exist or are sold out, and uses live prices.

**States.** Loading rows, error + Retry, empty per tab, unauthenticated ("Find My Orders"), reorder with removed items (summary of what could not be added).

**Behind it.** `GET /v1/orders/my?page=N&limit=50`, `GET /v1/menu` for live prices.

**Problems closed.** CQ-05 / Customer #11.

**Acceptance.** With 120 past orders, the customer can reach order 120. Reorder never silently adds a stale price.

### 3.12 The four promises, and the failure matrix

| Failure | Order lost? | Charged twice? | Wrong total? | Tracking wrong? | How the target design answers it |
|---|---|---|---|---|---|
| **Network drops during checkout** | No | No | No | n/a | Same idempotency key on retry; server returns the existing order; quote token makes a price change explicit. |
| **15 s client timeout after the server committed** | No | No | No | n/a | Retry with the same key; the duplicate guard covers a reload. |
| **App backgrounded or killed** | No | No | No | Briefly | FCM data push + deep link to tracking; on resume, snapshot refetch. |
| **Server restarts / deploy** | No | No | No | Briefly | Client reconnects, re-joins the room, refetches the snapshot; polling covers the gap. |
| **Redis down** | No | No | No | Degraded | Order writes do not depend on Redis; dispatch falls back (as `READY` already does); location falls back to memory; the queue retries. |
| **Mongo fails mid-delivery** | No | No | Ledger consistent | No | One transaction; outbox retried; nightly reconciliation reports any mismatch. |
| **Rider crashes / phone dies** | No | No | No | Yes, until re-dispatch | Rider presence times out; admin sees the stale rider; unassign/re-dispatch resets the OTP attempts. |
| **Customer enters the wrong OTP** | No | No | No | No | Five attempts, then admin override; the order is never falsely delivered. |
| **Admin widens the radius by mistake** | No | No | No | No | The DTO is capped at 15 km and a 16 km payload is rejected with a test (ST-11). |
