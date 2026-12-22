## 3. Target customer experience

This is the section that matters most. It describes the ideal journey after the plan is implemented, step by step, including every non-happy state. The four guarantees that every step must preserve:

- **G1 — The order is never lost.** Once the server returns an order number, the order exists in MongoDB and appears in the customer's Orders screen even if the app crashes immediately.
- **G2 — The order is never charged twice.** One idempotency key per unchanged payload, persisted across reloads, and a unique `(customerId, idempotencyKey)` index on the server.
- **G3 — The displayed total equals the cash collected.** The checkout preview comes from a server quote, and the rider collects the order's `totalPaisa`, not a client value.
- **G4 — Tracking survives.** Network loss, backgrounding, app kill and API restart all end in the same place: the latest server state, with a visible connection state in between.

### 3.1 Open the app

**The customer sees:** the home screen with a greeting ("Hi, there" or "Hi, [Name]"), cart badge, search entry, active-order banner and favourites. The maintenance screen or the update screen replaces everything when the server says so.

**States:**
- *Loading:* skeleton cards under "Menu Favourites", never a blank white screen.
- *Empty:* no favourites renders an invitation to open the menu, not an empty grid.
- *Offline:* a red banner ("You're offline"), the last cached menu stays readable, and actions that need the network are disabled with an explanation.
- *Error:* "Could not load menu items" with a Retry button.
- *Maintenance / update required:* full-screen gate before the router; no browsing UI is reachable.

**Backend and sockets:** `GET /v1/app-config` (5-minute `staleTime`, refetch on resume), `GET /v1/menu`, `GET /v1/menu/categories`. The boot refresh is one single-flight call shared by the app and the Axios interceptor; screens wait for `bootStatus` before firing requests. A customer socket connects to `user:<id>` and listens for `store:config:updated` (after IN-01 is fixed, this event reaches customers).

**Problems closed:** CQ-13 (multi-tab refresh), IN-01 (config push not reaching customers), PF-12 (splash and fonts), and the `bootStatus` drift noted in CQ-19.

### 3.2 Browse and search

**The customer sees:** the board or Focus accordion on `/menu`, the search screen on `/search`, and item detail on `/menu/:id`. Out-of-stock and disabled items are visible with a "Sold out" chip, never silently missing.

**States:**
- *Loading:* menu skeleton with `aria-busy`.
- *Empty:* "The menu is empty right now. Please check back soon."
- *No search results:* "Nothing matches that" with Clear search.
- *Offline:* "You're offline. Showing the last menu we loaded." Stale cache wins over an error state.
- *Error:* "Couldn't load the menu" + Try again.

**Backend and sockets:** `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/menu/search?q=`. The menu is cached in Redis for 60 seconds with an `ETag`, and admin writes invalidate the cache. Search is Atlas Search autocomplete over item name, description and category name, so "chick" matches "Chicken Burger" and "1042" matches "FD-1042".

**Problems closed:** CQ-07, customer problem #8 (sold-out visibility), PF-04 (unindexed search), PF-05 (uncached menu).

### 3.3 Customise

**The customer sees:** the item sheet or page with hero image, rating, prep time, "Only X left" when stock is low, size radios (first preselected), add-on checkboxes and a quantity stepper capped by the remaining room for that exact line.

**States:** loading detail (skeleton), item not found (with Go Back and Retry), sold out (CTA disabled with reason), quantity limit reached (stepper explains why), offline add (queued? no: blocked with a toast, because prices must be live).

**Backend and sockets:** `GET /v1/menu/:id`. Prices are display-only; the server re-prices the whole cart at checkout.

**Problems closed:** CQ-07 (stock-aware sold out), CQ-06 (double back navigation), customer problem #9.

### 3.4 Cart

**The customer sees:** distinct lines by item + size + sorted add-ons, quantity steppers, subtotal, delivery fee, free-delivery progress and an estimated total. On a laptop the same content is in the 360 px `CartPanel`.

**States:**
- *Empty:* "Your cart is empty" + Browse Menu.
- *Drift:* a banner lists lines that sold out or changed price, with one-tap **Sync Cart**; checkout is disabled until the customer accepts the new prices.
- *Offline:* quantities can be edited locally, but checkout is disabled with "Reconnect to place your order".
- *Store closed:* checkout is disabled with the closed reason, in both `CartScreen` and `CartPanel`.

**Backend and sockets:** `GET /v1/menu?includeUnavailable=true` for the sync check; local `fastfood-cart` v3. The server is still authoritative at `POST /v1/orders`.

**Problems closed:** customer problem #10 (CartPanel had no store-closed guard and no sync check), CQ-08 (releaseStock re-enabling an 86'd item), CQ-07.

### 3.5 Checkout with map pin

**The customer sees:** contact fields, saved-address chips, a Leaflet map with a draggable pin, a GPS button, the distance readout, ETA, street address, landmark, notes, "Save this address", promo and loyalty inputs, COD card and the order breakdown.

**States:**
- *Pin not set:* submit disabled, with an inline explanation.
- *Pin outside the radius:* the readout turns red immediately ("16.2 km away, maximum is 15 km"), submit stays disabled. It is not discovered only after tapping Place Order.
- *Below minimum order:* amber banner, submit disabled.
- *Store closed / kitchen busy:* the closed banner blocks submit; busy adds the extra minutes to the ETA.
- *Promo before sign-in:* tapping Apply opens the sign-in modal first, then validates.
- *Loyalty:* the checkbox shows a numeric point amount, and the breakdown shows the server quote.
- *Offline:* submit disabled, form state kept.

**Backend and sockets:** `GET /v1/app-config` (radius, fees, hours), `POST /v1/promos/validate`, `POST /v1/orders/quote` (new: same pricing pipeline, no writes), Haversine via `packages/utils/src/restaurant.ts`.

**Problems closed:** customer problem #6 (green pin outside radius), #2 (loyalty), #3 (promo 401), #5 (identity edits), #14 (phone regex), CQ-15, ST-11 (the radius displayed is the pinned one).

### 3.6 Identity check

**The customer sees:** the guest modal, titled "Confirm Phone to Place Order", with name and mobile.

**Target behaviour:**
- The phone is normalised by the same function in the modal, the checkout field and the API (`packages/utils/src/phone.ts`).
- A first-time customer can place one order with name + phone (no code), but sees only that order afterwards.
- A returning customer on a known device continues without a code. A returning customer on a new device must pass SMS/WhatsApp OTP (or a PIN) before seeing history, saved addresses or loyalty.
- The modal returns the authenticated user, and the checkout rebuilds the payload from that user, never from stale pre-modal values.

**States:** invalid phone (inline), blocked phone (clear message with support number), OTP required (code input, resend countdown), OTP failed (attempts remaining), offline (cannot verify).

**Backend and sockets:** `POST /v1/auth/guest`, `POST /v1/auth/otp/request`, `POST /v1/auth/otp/verify`, `POST /v1/auth/refresh`, `GET /v1/users/me`; device trust is a hashed device id on the user record.

**Problems closed:** SEC-01, customer problems #4 and #5, CQ-15, IN-04, IN-05.

### 3.7 Place order

**The customer sees:** "Placing order..." on the button, then a success screen with the order number, then the tracking screen.

**States:**
- *Offline:* the button is disabled and the cart is untouched.
- *Server validation error:* the message is shown next to the field that caused it (radius, minimum, sold out, store closed, active-order cap), with a way to fix it.
- *Timeout after the server may have succeeded:* the customer can retry safely with the same idempotency key; the retry returns the existing order instead of creating a second one.
- *Duplicate tab / double tap:* the second request returns the same order.
- *Active order cap:* "You already have 2 active orders" with links to them.

**Backend and sockets:** `POST /v1/orders` with `Idempotency-Key`; the server reserves stock, debits loyalty, creates the order and consumes the promo. On success it emits `order:new` to `restaurant:main` and `order:status` to the customer. The customer navigates to `/orders/:id/track`.

**Guarantees:** the unique partial index on `(customerId, idempotencyKey)` enforces G2; the order number comes from the atomic counter; the response body contains the server total (G3).

**Problems closed:** customer problem #13, CQ-10 (promo consumed after save), CQ-11 (loyalty/stock compensation).

### 3.8 Live tracking: status

**The customer sees:** a top status bar, the 5-step tracker, the delivery code, the rider card and a connection chip ("Live", "Reconnecting", "Polling").

**States:**
- *Loading:* "Loading live tracking…" skeleton.
- *Error:* "Could not load order" + Retry + My Orders; a 403/404 is not disguised as a network error.
- *Reconnecting:* the last known status stays visible with a "Reconnecting" chip; no spinner replaces the order.
- *Terminal:* DELIVERED, CANCELLED, REJECTED and DELIVERY_FAILED all show a terminal banner with the reason and the next action (receipt, reorder, call the restaurant).
- *Server restart:* the socket reconnects with backoff and the tracking snapshot is refetched; the order is never "lost" because it lives in MongoDB, not in the socket.

**Backend and sockets:** `GET /v1/orders/:id`, `GET /v1/orders/:id/tracking`, socket `join:order` → room `order:<id>`, events `order:status`, `delivery:unassigned` (new), `rider:location:update`. Polling fallback every 10 s while disconnected and 30 s while connected.

**Problems closed:** customer problem #11 (REJECTED not terminal, OTP visibility, restaurant phone), IN-06 (unassign emits CANCELLED), IN-09 (two customer sockets), IN-13 (push deep link), PF-03 (map re-fits on every GPS update).

### 3.9 Live tracking: rider on the map, ETA and OTP

**The customer sees:** store, home and rider markers; the rider moves smoothly; the ETA counts down from the server's `estimatedDeliveryAt`; the 6-digit Doorstep Delivery Code appears from PREPARING through PICKED_UP with a warning not to share it.

**States:**
- *No rider yet:* "Finding a rider" with an average wait hint; the admin has an exception entry if it takes too long.
- *Rider assigned but no GPS yet:* "Waiting for live rider GPS" chip, not a broken map.
- *Rider GPS stale (>60 s):* show "Last seen X seconds ago" instead of a frozen pin pretending to be live.
- *OTP fetch fails:* the card shows a retry, never a blank code.
- *Offline:* the map keeps the last marker, the chip says offline, and the OTP stays available if it was already fetched (it is needed at the door).

**Backend and sockets:** `GET /v1/orders/:id/otp` (owner only), `GET /v1/orders/:id/tracking`, `rider:location` from the rider, `rider:location:update` to the order room, Redis location with a 60 s TTL. The map fits bounds once on order load and afterwards updates only the rider marker.

**Problems closed:** PF-03, customer problem #11, IN-13.

### 3.10 Handover

**The customer sees:** the rider at the door, the delivery code on screen, the cash amount from the order total, and after confirmation a green completion banner with the receipt.

**The rider side:** enters the 6-digit code and the cash collected. Five wrong attempts lock the order for rider entry; an admin override exists and is audited. On success the server, in one transaction, marks the order DELIVERED with `deliveredAt`, credits the rider's unsettled cash with the authoritative total, records any cash discrepancy, and awards loyalty points.

**States:** wrong code (attempts remaining), locked (contact support), cash mismatch (rider sees expected vs collected and must confirm), customer phone unreachable (rider marks DELIVERY_FAILED with a reason, which returns the order to an admin exception queue).

**Backend:** `POST /v1/orders/:id/deliver`, `POST /v1/orders/:id/admin-deliver-override`, `PATCH /v1/orders/:id/status` to DELIVERY_FAILED.

**Problems closed:** CQ-11 (non-atomic finalisation), CQ-09 (discrepancy hidden), CQ-12 (locked OTP counter after re-dispatch), H5-class unrecoverable states (already partly fixed).

### 3.11 Rating

**The customer sees:** after delivery, "Rate Food & Delivery" with 1–5 stars for food, 1–5 for the rider, an optional comment (≤300 characters), and afterwards the submitted rating in place of the form.

**States:** submitting spinner; success state; already-rated (the form is gone, not a 409); offline (queued locally? no: disabled with a retry).

**Backend:** `POST /v1/orders/:id/rate` (delivered only, once), updates the menu item and rider averages. The detail screen reads `order.rating.*`.

**Problems closed:** CQ-04, customer problem #1.

### 3.12 Reorder

**The customer sees:** a Reorder button on a past order. Tapping it refills the cart with live prices, drops unavailable items with an explanation, and shows the cart.

**States:** some items unavailable (banner listing them), price changed (cart shows the new price), empty menu (nothing to reorder).

**Backend:** the menu is read live; no order is created until the customer checks out again.

**Problems closed:** part of customer problem #11 (history), CQ-05 (history pagination).

### 3.13 Failure matrix

| Failure | Customer experience | Server/system behaviour | Test that proves it |
|---|---|---|---|
| Network loss during tracking | "Reconnecting" chip, last status visible | Socket reconnect with backoff; 10 s polling fallback | Playwright/Vitest with socket mocked offline; device airplane-mode test |
| App backgrounded or killed | FCM notification opens `/orders/:id/track`; snapshot loads | Push payload carries order id; no state depends on the JS process | Two-device Android test |
| API restart | Brief reconnect, then same order | State in Mongo; socket clients reconnect; snapshot refetch | `docker restart` during a tracking session |
| Double tap Place Order | One order | Same idempotency key; unique index returns the existing order | Integration test, two parallel POSTs |
| Timeout after a successful POST | Safe retry | Same key persisted per payload signature in `sessionStorage` | E2E with a delayed response |
| Reload, then retry | One order | Key survives reload because it is keyed by a hash of the payload, not the mounted component | E2E reload-and-retry |
| Cart price changed | Sync Cart banner | Server re-prices; mismatch rejected with the new total | Cart sync component test |
| Item sold out | Warning + Sync Cart | Server rejects the line with a clear code | Integration test |
| Promo no longer valid | Inline error, total recalculated | Validation and consumption are transactional | Promo integration test |
| Rider cannot be found | "Finding a rider", support link | Admin exception after the offer timeout | Dispatch worker test |
| Delivery OTP locked | "Contact support" | Admin override audited | OTP integration test |
| Cash collected ≠ total | Rider confirms discrepancy; customer pays the stated total | Discrepancy recorded and shown to admin | Finalisation integration test |
| Rider app dead / offline | Customer sees stale-GPS timestamp | Heartbeat marks the rider offline; dispatch stops offering | Presence integration test |
