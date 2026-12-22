
---

## 3. Target customer experience (the most important section)

This is the ideal journey from the customer's phone. Each stage lists what the customer sees, every non-ready state, the backend calls and socket events behind it, and the problems the plan closes.

### 3.0 The four promises and the mechanisms that keep them

The task names four failure modes that must never happen. Each one gets a mechanism, not a wish:

| Promise | Mechanism |
|---|---|
| **The order is never lost** | The order document is saved before the HTTP 201 is sent. The `(customerId, idempotencyKey)` unique index returns the existing order on any retry. Tracking always re-reads state from `GET /orders/:id/tracking` and never depends on a socket message having arrived. The active-order banner on Home is fed from `GET /orders/my`. |
| **The customer is never charged twice** | One idempotency key per payload signature, persisted on the device, plus server-side dedupe by key *and* by a 10-minute payload fingerprint. Double-tap disables the button and a 409/200 replay returns the same order. The 2-active-COD cap is the backstop. |
| **The door total equals the app total** | The total shown on checkout comes from the server's own pricing response, not client arithmetic. Loyalty is sent as a number of points. Promo consumption is atomic with the order. The rider sees `order.totalPaisa` and the collected amount; any difference is written to `cashDiscrepancyPaisa` and shown to the admin. |
| **Tracking survives the network** | Socket.IO with polling fallback, JWT refresh on reconnect, 10 s polling while the tracking screen is open, last rider position cached for 60 s with a "last seen" label, and app-resume refetch. Push (FCM) covers the killed app; tapping it opens the tracking screen. The API is stateless, so a server restart only means a reconnect. |

A fifth promise is added because the customer journey needs it: **the rider can always finish the job.** If the rider's app dies, the network drops or the OTP counter locks, the admin can unassign, re-dispatch or override, and the customer sees an honest state rather than a stuck spinner.

### 3.1 Stage 1 — Open the app

**What the customer sees.** An instant shell: greeting ("Hi, there" or "Hi, [First name]"), the store banner (open, closed, busy with "+X min", or a full-screen maintenance/update screen), category pills, up to 10 favourites, and an active-order banner if a delivery is in flight.

**Loading, empty, offline, error.**
- Loading: four skeleton cards under "Menu Favourites"; the shell and navigation render immediately.
- Empty: no favourites means the grid is simply absent; categories still show.
- Offline: a red `ConnectionBanner` ("You're offline"), stale cached menu stays readable, and the app never shows "menu is empty" when it is only offline.
- Error: "Could not load menu items" with Retry.
- Maintenance/update: full-screen gate before the router, so no browsing UI is reachable.
- Store-closed: red banner; cart and checkout submit are disabled.

**Backend calls and socket events.** `GET /v1/app-config` on boot (5-minute stale time, refetch on resume), `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/orders/my` when signed in. Socket connects to `user:<id>` and listens for `store:config:updated` and `order:status`.

**Problems closed.** `IN-01` (store config never reaches customers), customer problem #7 (same), `PF-12` (splash and CDN fonts), `PF-02` (eager bundles). The web app also gets a service worker in `P3-03` so the shell opens offline.

### 3.2 Stage 2 — Browse and search

**What the customer sees.** The menu in Board or Focus mode, a live search box, sold-out chips that are honest (unavailable **or** zero stock), category deep links that flash/open the right category, and search results after 2 characters with recent searches.

**Loading, empty, offline, error.**
- Loading: `MenuSkeleton` with `aria-busy`.
- Empty: "The menu is empty right now."
- Offline: "You're offline. Showing the last menu we loaded." Stale menu is preferred over an error.
- Error: "Couldn't load the menu" + Try again.
- No search matches: "Nothing matches that" + Clear search.
- Search error: "Search failed" + Retry.

**Backend calls.** `GET /v1/menu`, `GET /v1/menu/categories`, `GET /v1/menu/search?q=` (debounced 300 ms). Menu responses are cached in Redis for 30–60 s server-side and by TanStack Query on the device.

**Problems closed.** `CQ-07` (stock-aware sold-out), `PF-04` (indexed search), `PF-05` (menu cache), customer problem #8.

### 3.3 Stage 3 — Customise an item

**What the customer sees.** A bottom sheet (phone) or centred dialog (laptop) with the hero image or emoji, rating, prep time, size radios (first preselected), add-on checkboxes, a quantity stepper capped by remaining stock and the 20-per-line limit, a low-stock warning and a live price button.

**Loading, empty, offline, error.**
- Loading: sheet skeleton, never a blank dialog.
- Sold out: the button is disabled with "Sold out", never a silent no-op.
- Low stock: "Only X left."
- Error adding: toast with the reason; the sheet stays open.

**Backend calls.** `GET /v1/menu/:id` for the direct page; otherwise local data. The cart is stored locally in `fastfood-cart` (v3) keyed by item + size + sorted add-ons.

**Problems closed.** `CQ-06` (double back on the product page), customer problem #9, plus the shared `isSoldOut` helper that also serves stage 2.

### 3.4 Stage 4 — Cart

**What the customer sees.** Distinct lines with steppers, a free-delivery progress strip, subtotal, delivery fee (Rs. 100 or FREE), an estimated total, and a clear warning if an item's price changed or it sold out since it was added. `Sync Cart` repairs stale lines. On desktop the `CartPanel` behaves the same as the full cart page.

**Loading, empty, offline, error.**
- Empty: "Your cart is empty" + Browse Menu.
- Sync warning: amber banner + Sync Cart; checkout disabled until resolved.
- Offline: cart is still editable; checkout is disabled with an explanation.
- Store closed: checkout disabled (including the desktop panel, which today does not check it).

**Backend calls.** `GET /v1/menu?includeUnavailable=true` for the drift check; no write until checkout.

**Problems closed.** Customer problem #10 (desktop panel has no guard, duplicate saved addresses are created later at checkout; `Clear Saved Data` now clears cart and recent searches too). This is a `P2-01` item.

### 3.5 Stage 5 — Checkout with the map pin

**What the customer sees.** Contact fields prefilled from the profile, saved-address chips, an interactive Leaflet map, "Use my location", a distance readout that turns **red** outside the 15 km area, street address, landmark, notes, "Save this address", promo and loyalty controls, the COD badge, and a breakdown whose total is the server's.

**Loading, empty, offline, error.**
- Loading: the checkout renders from the local cart immediately; the pin area has its own skeleton.
- No pin: submit blocked with a toast, and the map is scrolled into view.
- Pin outside radius: the readout is red, the message says how far and the maximum, and Place Order is disabled (today it stays green and enabled until submit).
- Empty cart: redirect to `/cart`.
- Offline: submit disabled; "You're offline. Reconnect to place your order."
- Promo error: a clear message, and if the customer is not signed in, the sign-in sheet opens *before* calling validate (today a first-time guest gets a 401 that reads as "invalid promo").
- Server price changed: the checkout shows the server total and asks the customer to confirm before retrying.
- Field errors: name ≥ 2 characters, one shared phone validator, address ≥ 10 characters.

**Backend calls.** `GET /v1/app-config`, `POST /v1/promos/validate`, `GET /v1/menu?includeUnavailable=true` (implicit through cart sync), `GET /v1/users/me`.

**Problems closed.** Customer problem #6 (green pin outside radius), #14 (phone formats), `CQ-15`, `IN-04`/`IN-05` (identity edits), `SEC-08` (implicit conversion), `CQ-03` (loyalty preview). `P1-10`, `P1-04`.

### 3.6 Stage 6 — Identity check

**What the customer sees.** For a first order: a short sheet asking for name and phone, with the explanation of why. For a returning customer on a known device: nothing, they continue straight through. For a returning customer on a new device, or before viewing order history: a 6-digit code sent by SMS or WhatsApp, with "resend in 60 s", a clear expiry message and a lockout message after repeated failures.

**Loading, empty, offline, error.**
- Sending: spinner on the button, 60-second cooldown.
- Wrong code: "Incorrect code. 4 attempts left."
- Expired: "This code expired. Send a new one."
- No SMS provider configured: the owner decision (section 11) applies; the app falls back to a PIN or a limited first-order session with a visible explanation.
- Offline: cannot verify; the order is kept on the device and the customer is told to reconnect.

**Backend calls and socket events.** `POST /v1/auth/guest` (first order, bounded), `POST /v1/auth/otp/request`, `POST /v1/auth/otp/verify`, `GET /v1/users/me`, `POST /v1/users/me/address`, `POST /v1/orders/:id/...` later. Tokens: 15-minute access JWT in memory, 7-day opaque refresh token in `fastfood-auth`, rotated on use.

**Problems closed.** `SEC-01` (account takeover by phone number), customer problem #4, `SEC-15` (per-account lockout), `SEC-13` (peppered OTP hashes), `CQ-15` (shared validator). `P0-03`.

### 3.7 Stage 7 — Place the order

**What the customer sees.** A disabled-while-submitting button ("Placing order…"), then either the tracking screen with the order number (`FD-1042`) or a clear, recoverable error.

**Loading, empty, offline, error.**
- Double tap: second tap is ignored; the server also dedupes.
- Timeout (the client times out at 15 s, the request may have succeeded): on retry with the same payload the customer gets the same order, not a second one. The idempotency key is persisted, so even a reload keeps it for the same cart signature.
- Out of radius / store closed / below minimum / promo gone: the exact reason from the server, with the field highlighted.
- Stock changed: "Chicken Burger is sold out" and the cart line is marked.
- Offline: the order is not sent; the cart stays intact and a retry banner appears.
- 2 active orders: the server message explains it and links to the active order.

**Backend calls.** `POST /v1/orders` with `Idempotency-Key`, then `GET /v1/orders/:id/tracking` and the socket `join:order`.

**Problems closed.** Customer problem #13 (idempotency only within a mounted session), `CQ-10` (promo consumed after save), `CQ-11` (money finalisation is stage 9). `P1-11`, `P1-01`, `P1-03`.

### 3.8 Stage 8 — Live tracking

**What the customer sees.** Status bar with a live dot, the 5-step tracker, ETA, the map with store, home and rider markers, a connection chip ("Live rider GPS connected" or "Waiting for live rider GPS · last seen 12 s ago"), the rider card with Call, the dashed **6-digit Doorstep Delivery Code** from `PREPARING` onward, and Cancel while `PLACED`.

**Loading, empty, offline, error.**
- Loading: "Loading live tracking…".
- Error: "Could not load order" + Retry + My Orders.
- Socket down: a quiet "reconnecting" chip and 10 s polling; the screen never freezes on stale data.
- Rider GPS stale: the marker dims and shows "last seen Xs ago" after 30 s, disappears after 60 s.
- App backgrounded/killed: FCM notification on status changes; tapping opens `/orders/:id/track`.
- Server restart: the socket reconnects with a refreshed JWT and the screen re-reads the snapshot.
- Terminal states: CANCELLED, REJECTED and DELIVERY_FAILED all show a terminal banner with a next action (Reorder, Call restaurant, or "We are re-dispatching").
- Rider reassigned: a dedicated event updates the card; the old rider never sees "cancelled" for an order that is still live.

**Backend calls and socket events.** `GET /v1/orders/:id/tracking`, `GET /v1/orders/:id/otp` (owner only), `GET /v1/orders/:id`, `join:order`; events `order:status`, `rider:location:update`, `delivery:unassigned`. Rider positions are rate-limited to one per 3.5 s and cached for 60 s.

**Problems closed.** `PF-03` (map re-fit on every GPS update), `PF-16` (room leaks, unthrottled join, fleet fan-out), `IN-06` (wrong unassign event), `IN-09` (two sockets), customer problem #11, `IN-11` (polling fallback).

### 3.9 Stage 9 — Handover and the doorstep OTP

**What the customer sees.** The rider arrives; the customer reads the 6 digits; the rider enters them; the screen turns green ("Delivered") with the receipt link. The exact cash total is the one shown in the app.

**Loading, empty, offline, error.**
- Wrong OTP: the rider sees attempts remaining; the customer's code does not change.
- 5 wrong attempts: the rider is told to contact support; the admin gets an alert and can override with a recorded reason.
- Rider app offline: the admin can re-dispatch; the customer sees "Finding a new rider".
- Customer unreachable: `DELIVERY_FAILED` with a reason, then re-dispatch or cancel; the customer sees the reason and can call the restaurant.
- Cash mismatch: the rider enters what was collected; the difference is stored and shown to the admin, never hidden.

**Backend calls.** `POST /v1/orders/:id/deliver` (rider, OTP + cash), `POST /v1/orders/:id/admin-deliver-override` (admin), `PATCH /v1/orders/:id/status` for `DELIVERY_FAILED`, `POST /v1/orders/:id/unassign-rider`, `POST /v1/orders/:id/assign-rider`, `order:status` events to customer, rider and restaurant rooms.

**Problems closed.** `CQ-11` (order marked DELIVERED before ledger/loyalty), `CQ-09` (discrepancy never shown), `CQ-12` (OTP counter not reset on re-dispatch), `IN-07` (failed deliveries vanish from the board).

### 3.10 Stage 10 — Rating and reorder

**What the customer sees.** After delivery, one rating card (food stars, rider stars, optional comment). Once submitted it shows the stars, not another form. `Reorder` refills the cart from the live menu with the current prices and availability, and tells the customer about any line that changed.

**Loading, empty, offline, error.**
- Loading: skeleton block.
- Error: "Could not load order details" + Retry + Back to Orders.
- Not found: "Order not found" + Back to Orders.
- Already rated: stars are shown; the form is gone (no 409 on a second submit).
- Reorder with a deleted or sold-out item: a clear list of skipped lines; the rest still fills the cart.
- Offline: rating is queued or blocked with a message; reorder still uses the cached menu.

**Backend calls.** `GET /v1/orders/:id`, `POST /v1/orders/:id/rate`, `GET /v1/menu?includeUnavailable=true`, `GET /v1/orders/my?page=&limit=` with real pagination.

**Problems closed.** `CQ-04` (rating never appears), `CQ-05` (history unreachable past 50), `CQ-23` (phantom rider vehicle field), customer problem #1 and #11.

### 3.11 The full journey as a reliability matrix

| Failure | Stage 1–4 (browse) | Stage 5–7 (checkout) | Stage 8–9 (tracking) |
|---|---|---|---|
| Phone loses network | Cached menu, offline banner | Submit disabled, cart kept, idempotency key kept | Polling stops, "reconnecting" chip, last state stays visible |
| App backgrounded | Resume refetch | Pending order recovered from the persisted key | FCM status push; resume refetches |
| App killed | Cart persists | Order exists on the server; active banner on next open | FCM tap → tracking; `GET /orders/my` recovers |
| API restarts | Retry via query | Retry replays the idempotent request | Socket reconnects with a refreshed token |
| Mongo slow/down | Cached menu still shows | Order fails cleanly, nothing half-saved (transaction) | Status reads fail, retry; no phantom "delivered" |
| Rider disappears | — | Admin re-dispatch; OTP counter reset | Customer sees "finding a new rider", never a fake ETA |
| Rider and customer disagree on cash | — | The server total is authoritative at the door | Discrepancy recorded and shown to the admin |
