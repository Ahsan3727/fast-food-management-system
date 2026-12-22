
---

## 3. Target customer experience (the most important section)

This is the finished journey, written step by step. For each step I list what the customer sees, the loading/empty/offline/error states, the backend calls and socket events behind it, and the problems it closes. File names are where the change lives.

**The three promises, and how they are kept**

1. **The order is never lost.** An order exists in Mongo from the moment it is accepted and is always reachable by the customer (`/orders/my`), by the admin board (server-side active query, not the newest 100), and by a watchdog job that flags any active order that stops moving. Every terminal state is visible in the customer app and on the board, including `REJECTED` and `DELIVERY_FAILED`.
2. **The customer is never charged twice.** One idempotency key per payload, persisted so a reload cannot create a second order; the server returns the existing order for a duplicate; the delivery ledger is idempotent per order, so even a retried finalisation cannot credit rider cash or loyalty twice; COD is collected once against a single order total.
3. **The door total always equals the preview.** The server is the only price authority. Checkout calls a read-only quote endpoint that runs the same pricing code as order creation and shows *that* breakdown. Promo, loyalty and delivery fee are applied on the server; the client never computes the payable total.

**Tracking under failure** (detailed in 3.12): one app-level socket with a token that refreshes on reconnect; a polling fallback; a persisted query cache so a killed app shows the last known state; push for status changes; and a map that degrades from "live rider" to "last seen 42 s ago" instead of showing a wrong pin.

### 3.1 Open the app

**What the customer sees.** The app shell and a skeleton appear immediately (local fonts bundled, not a Google Fonts CDN), then the home screen: greeting, cart badge, search, category chips, favourites, and any active-order banner. The native splash is hidden when the first screen is ready, not after a fixed 2 s. Maintenance mode replaces everything with one full-screen page; closed and busy states are banners with the reason and the hours.

**States.**
- *Loading:* skeleton cards and a quiet top bar; no blank white screen.
- *Offline:* last cached menu and orders remain readable; the red `ConnectionBanner` explains what is stale; queries pause instead of erroring.
- *Error:* "Could not load" with Retry, plus the cached content if there is any.
- *Maintenance / force update:* one clear screen with a button; version comparison uses `compareSemver` (already in `App.tsx`).

**Behind it.** `GET /app-config` (5 min cache, pushed on change after WP-2.7), `GET /menu/categories`, `GET /menu`, `GET /orders/my`. Session restore uses `POST /auth/refresh` once per boot through a single-flight promise shared by every caller, across tabs (`BroadcastChannel`/localStorage lock, CQ-13). The customer app gates screens on `bootStatus` like rider/admin already do (CQ-20). One socket for the whole app (`App.tsx`), not a second one in `TrackOrderScreen` (IN-09).

**Problems closed.** CP #7 (store changes arrive live), CQ-20, CQ-13, IN-01, IN-09, PF-12.

### 3.2 Browse and search

**What the customer sees.** The Menu board (or Focus accordion), category deep links that flash or open the right category, and search with debounced results. Sold-out items stay visible with a "Sold out" chip. The free-delivery strip shows real rupees. Prices are formatted from integer paisa.

**States.**
- *Loading:* menu skeleton, `aria-busy`.
- *Empty:* "The menu is empty right now"; search: "Nothing matches that" with Clear.
- *Offline:* "You're offline. Showing the last menu we loaded." A stale cached menu is never shown as empty.
- *Error:* "Couldn't load the menu" with Try again.
- *Sold out:* one shared helper `isSoldOut(item) = !item.isAvailable || item.stockCount === 0` used by `MenuRow`, `FocusMode`, `AddButton`, Home and Search, so the chip and the disabled `+` always agree (CQ-07).

**Behind it.** `GET /menu`, `GET /menu/categories`, `GET /menu/search?q=` (≥ 2 chars), `GET /menu/:id`. Menu responses get `ETag`/`Cache-Control` and a Redis cache with explicit invalidation on admin writes (PF-05). Search moves from unindexed regex to an indexed path/Atlas Search (PF-04).

**Problems closed.** CP #8, PF-04, PF-05.

### 3.3 Customise an item

**What the customer sees.** A bottom sheet (or centred dialog on a laptop) with image, rating, prep time, low-stock warning, size radios (first selected), add-ons with live price, quantity capped by remaining stock and the 20-per-line rule, and a live total. Adding gives haptic feedback on Android and a cart badge.

**States.** Loading the item, not found ("Item not found" with Go back), sold out (CTA disabled with a reason), and an error with retry instead of pretending the item does not exist (the current `/menu/:id` route treats a network failure as not found).

**Behind it.** Shared `MAX_LINE_QTY` from `packages/shared-types`; cart in Zustand persisted to `fastfood-cart`. Adding from the product page navigates back once, not twice (CQ-06: pass only one of `onClose`/`onAdded`, or call `onAdded ?? onClose`).

**Problems closed.** CP #9, CQ-06, CQ-07.

### 3.4 Cart

**What the customer sees.** Distinct item/size/add-on lines, quantity steppers, subtotal, delivery fee and free-delivery progress, and a single "Proceed to checkout" button. A sync banner appears when a line sold out or changed price, with one-tap **Sync cart**. The laptop `CartPanel` behaves exactly like `/cart` (same live check, checkout disabled when the store is closed). Saved addresses never duplicate: saving the same address updates it instead of appending; "Save this address" is unchecked when an identical address already exists. "Clear saved data" says what it clears and clears the cart and recent searches too, or is renamed "Sign out" with a separate "Clear cache".

**States.** Empty ("Your cart is empty" + Browse menu), sync warning, store closed (checkout disabled with the reason), and stale-cart offline (readable, checkout blocked until validated).

**Behind it.** `GET /menu?includeUnavailable=true` for the drift check; cart is local; no price is trusted from the cart at checkout. Address book via `POST/DELETE /users/me/address`.

**Problems closed.** CP #10.

### 3.5 Checkout with the map pin

**What the customer sees.** Contact fields, saved-address chips, a 200 px Leaflet map, a "Use my location" button, a pin the customer can drag, a distance readout, street address, landmark, notes, offers, and a COD badge.

**The pin rule.** A pin counts as confirmed only after a real interaction (tap, drag, GPS, or a saved address with real coordinates). The readout is green only when the distance is inside the configured radius. Outside it, the pin is red, the exact distance is shown, and **Place order is disabled** with "You are X km away; we deliver up to 15 km". The confusing "15 km away, max is 15 km" rounding message is fixed by comparing unrounded distances. Saved address chips apply their stored `lat`/`lng`; they never fall back to the restaurant's coordinates.

**States.** No pin yet (neutral, CTA disabled), GPS denied (manual pin instructions), GPS slow (spinner with a manual fallback), offline (map tiles may fail: pin still placeable on the grey map, address still typed), and an out-of-radius pin (red, disabled).

**Behind it.** `calculateHaversineDistanceKm`, `estimateDeliveryEtaMinutes` from `packages/utils`; `GET /app-config` for the radius; the server re-checks the same rule in `OrdersService.create` (`orders.service.ts:149-155`).

**Problems closed.** CP #6, and the address half of CP #10.

### 3.6 Identity check

**What the customer sees.** First order: a short "Your name and phone" sheet, no password. Returning customer on a known device: already signed in. Returning customer on a new device: a 6-digit code step, with "Use WhatsApp/SMS", a resend timer, and the phone number shown. Never: "enter any phone number and see its orders".

**Rules.**
- Phone is normalised by the one shared function `normalizePakistaniPhone` in `packages/utils/src/phone.ts` in the checkout field, the modal and the API (CQ-15); the checkout regex is deleted.
- Guest sign-in without OTP is allowed only for a **first order with limited data**: no order history, no saved addresses, no spending loyalty points, until verified.
- Verification uses the existing `/auth/otp/request` and `/auth/otp/verify` endpoints and `phone-otp.schema.ts`, with the OTP hash upgraded to HMAC with a server pepper (SEC-13).
- The identity used to place the order is the identity the server authenticated: after the modal succeeds, the order payload is rebuilt from the returned user, not from stale pre-modal values (IN-05). If the name changed while signed in, `PATCH /users/me` runs before the order (IN-04).
- Blocklisted phones, rider/staff/admin numbers and suspended accounts are rejected (already in `findOrCreateCustomer`).

**States.** Code sent, wrong code with attempts remaining, rate-limited ("wait 42 s"), expired code with resend, provider down ("verification unavailable, try again"), and offline (sign-in blocked with a clear message; cart preserved).

**Problems closed.** CP #4, CP #5, CP #14, SEC-01, SEC-13, CQ-15, IN-04, IN-05.

### 3.7 Place the order

**What the customer sees.** A server quote (items, promo, loyalty, delivery fee, total) that matches the "Place order" button, then a loading button, then the tracking screen with an order number. If the request times out, the app does not silently create a second order: it checks whether the first one exists.

**The mechanism.**
- `POST /orders/quote` (new, read-only) returns the exact server breakdown for the current cart, address, promo and points; checkout displays it.
- The idempotency key is stored in `sessionStorage` with the payload signature and a timestamp, so a page reload or an immediate retry reuses it for the same payload (CP #13). A payload edit creates a new key by design.
- After a 15 s Axios timeout, the app calls `GET /orders/my?limit=5` and, if the order exists, navigates to it; otherwise it offers Retry with the same key.
- The server's unique partial index `(customerId, idempotencyKey)` makes double-taps harmless (`order.schema.ts:131-134`).
- Stock, promo usage and loyalty are reserved in one transaction (WP-1.3), so a failed order leaves no half-used promo or stock.
- The 2-active-COD cap stays as a business guard, with a clear message and a link to the active order.

**States.** Below minimum order (amber banner, CTA disabled), store closed between quote and submit (server rejects with the reason; the app shows it and re-enables after refresh), stock changed (server returns which line), out of radius, rate-limited, and offline (CTA disabled; cart kept).

**Problems closed.** CP #13, CQ-03 (the payable total), CQ-10, CQ-11.

### 3.8 Live tracking

**What the customer sees.** The map with store, home and rider pins; a 5-stage tracker; the rider card with a Call button; an ETA that counts down ("Arriving soon" under 5 minutes); the bold dashed 6-digit doorstep code from `PREPARING` through `PICKED_UP`; and, when it applies, a cancel button (only while `PLACED`) or the restaurant's phone link once the kitchen has the order.

**States.**
- *Loading:* "Loading live tracking…" with the last cached order visible if there is one.
- *Offline / network loss:* the map and code stay readable from cache; a banner says updates are paused; the screen reconnects automatically and refetches. No spinner forever.
- *Rider GPS stale:* the rider pin shows "last seen 42 s ago" (the Redis/memory entry has a 60 s TTL) instead of a wrong position.
- *No rider yet:* "Finding a rider" and the ETA from the kitchen queue.
- *Terminal:* `DELIVERED`, `CANCELLED`, `REJECTED` and `DELIVERY_FAILED` all show a clear, final panel with the reason and a way forward (home, retry, call). `REJECTED` is added to `isTerminal` (CP #11).
- *Unauthorised / not found:* "Could not load order" with Retry and My orders, not an empty screen.

**Behind it.** `GET /orders/:id` and `GET /orders/:id/tracking`; socket events `order:status` (rooms `user:<id>` and `order:<id>`) and `rider:location:update`; `join:order` with ownership verification; polling fallback every 10 s on the tracking screen while disconnected, 30 s elsewhere, with exponential backoff and pause when the tab is hidden; FCM push for status changes with a deep link to `/orders/:id/track` (IN-13).

**Resilience, by failure:**
- *Network loss:* socket reconnect + polling + cached query. The customer can still read the code and status.
- *App backgrounded or killed:* TanStack Query persisted to localStorage/IndexedDB; on resume, refetch; FCM wakes the app for status changes. On Android the tracking notification opens the right screen.
- *Server restart / deploy:* clients reconnect with a fresh JWT (socket auth callback calls `refreshAccessToken()`), rejoin `order:<id>`, refetch once. No state lives only in the socket.
- *Redis loss:* the API keeps running (already true for `READY`); rider locations fall back to in-memory; the customer sees "waiting for rider GPS" and the order status still updates from Mongo.
- *Rider phone dies:* the admin can unassign or re-dispatch; the customer sees "finding a new rider", not a stuck map.

**Problems closed.** CP #11, CQ-13 (socket token), IN-09, IN-11, IN-13, PF-16 (room leave).

### 3.9 Handover and doorstep OTP

**What the customer sees.** The rider arrives; the customer reads the 6-digit code; the rider enters it and the cash amount; the screen flips to Delivered with a receipt link. If the rider enters a wrong code, nothing changes for the customer. If five wrong attempts happen, the customer sees "delivery needs support" with the restaurant's number, and an admin can complete it with an override that is written to the audit log.

**Rules.** The OTP is never sent to the rider, never logged, and is hidden from any rider-facing projection (`select: false`). Delivery is atomic: the order, the rider ledger and loyalty commit together or not at all (WP-1.3). The rider collects the **server total**; a mismatch is recorded as `cashDiscrepancyPaisa` and shown to the admin, not hidden in `order.payment`.

**States.** Wrong OTP with attempts left, locked after five, rider offline, customer not answering (rider marks failed → order goes to the admin's exceptions column, not into a black hole), and a crash between steps (reconciled, never silently lost).

**Problems closed.** CQ-11, CQ-09, CQ-12, CP #11.

### 3.10 Rating

**What the customer sees.** After delivery, one card: food stars, rider stars, an optional comment (≤ 300 chars), Submit. Once submitted it shows the submitted stars, not the form again.

**Root cause today.** The API stores `order.rating.{foodRating,riderRating,comment}` but `OrderDetailScreen` reads top-level fields, so the form never reflects the submission and a second submit returns 409 (CQ-04, CP #1). The fix reads `order.rating` and disables the form when it exists.

**States.** Not delivered (no form), already rated (read-only), error (retry, no duplicate submit), offline (queued or disabled with a message).

**Problems closed.** CP #1, CQ-04.

### 3.11 Reorder

**What the customer sees.** Reorder refills the cart from the **live** menu: available lines are added with current prices, unavailable ones are listed with a choice to remove or keep browsing. It never adds a deleted item or a stale price.

**Behind it.** `GET /menu` at tap time, matching item + size + add-ons; the cart is re-priced by the server at checkout anyway.

**States.** Some items unavailable (summary), menu offline (use last cache with a warning), all unavailable (empty message).

### 3.12 The failure matrix (the part that makes tracking trustworthy)

| Failure | What the customer sees | What the system does |
|---|---|---|
| Wi-Fi/mobile drops while tracking | Last status, map and OTP stay readable; "Updates paused" banner | Socket reconnect with backoff, polling fallback, refetch on reconnect |
| App backgrounded | Nothing is lost | Query cache persisted; FCM status notification; refetch on resume |
| App killed | Reopening shows the last state in < 1 s, then refreshes | Persisted query cache + push deep link |
| Server deploy/restart | A brief "Reconnecting" chip | Socket reconnects with a fresh JWT, rejoins the order room, one refetch |
| Redis down | Rider pin may be stale or absent | API stays up (`READY` already survives Redis); in-memory location fallback; status from Mongo |
| Rider GPS stops | "Waiting for live rider GPS · last seen 42 s" | 60 s TTL, timestamped last-known position, no fake movement |
| Rider abandons the delivery | "Finding a new rider" | Admin unassign/re-dispatch; OTP attempts reset; the customer is notified |
| Double tap / retry after timeout | One tracking screen, one order | Persisted idempotency key + server unique index + post-timeout reconciliation |
| Price or promo changes mid-checkout | The new server quote, clearly | Quote endpoint re-runs pricing; the order can only be created at the quoted total |
| Store closes mid-checkout | "The restaurant just closed" with the reason | Server `assertStoreAcceptingOrders` on quote and create; the UI shows the rejection |
| Admin board is busy | Nothing disappears | Server-side active-status queries + exceptions column + watchdog alert |
| Mongo write fails during delivery | Delivered is complete or not at all | Mongo transaction/outbox + nightly reconciliation report |
