---

## 3. Target customer experience (most important section)

This is the ideal flow after the plan is implemented, written for each of the 10 customer stages. Every stage states what the customer sees, the loading/empty/offline/error states, the backend calls and socket events behind it, the problems it closes, and the failure cases it survives. Files are named where the work happens.

### Stage 1 · Open the app → Home

- **Customer sees:** the last cached shell instantly, then the greeting, cart badge, search, active-order banner, category chips and the first menu favourites. If the kitchen is closed, a red banner; if busy, an amber banner with the extra minutes; maintenance mode or a required update replaces the whole screen.
- **States:**
  - *Loading:* skeleton cards under "Menu Favourites" (exists today).
  - *Offline:* a red "You're offline" bar; cached menu and cached app config stay readable; no false "menu is empty".
  - *Empty:* a friendly empty favourites card with a "Browse menu" button (today the grid is just blank).
  - *Error:* "Could not load menu items." + Retry (exists today); store-config errors never block browsing.
- **Calls and events:** `GET /v1/app-config` (5-minute cache, pushed updates via `store:config:updated` once IN-01 is fixed), `GET /v1/menu/categories`, `GET /v1/menu`. Socket `order:status` drives the active-order banner through the `user:<id>` room.
- **What changes in the target:** app config is cached in `localStorage` with a version and revalidated on resume; the customer socket is created once in `App.tsx` and listens for store config; the Home favourites list respects stock-aware sold-out state.
- **Problems closed:** CE#7 (store changes not pushed), CQ-07 (sold-out detection), IN-01.
- **Failure cases survived:** cold start with no network (cached shell + banner); API restart (query retry + socket reconnect); stale app config (server rejects orders with a clear message, never a silent wrong fee).

### Stage 2 · Browse menu and search

- **Customer sees:** the one-screen menu board or focus accordion, a search box, the free-delivery strip, and `Sold out` chips for unavailable items. Search shows recent searches and live results after 2 characters.
- **States:** skeleton board; offline message with the last menu; error + "Try again"; empty menu; "Nothing matches that" with Clear search (all exist today and stay).
- **Calls and events:** `GET /v1/menu`, `GET /v1/menu/search?q=`, `GET /v1/menu/:id`. The menu response is cached in Redis for 30–60 s and invalidated on admin writes (PF-05).
- **What changes in the target:** one shared `isSoldOut(item)` helper (`!isAvailable || stockCount === 0`) used by `MenuRow`, `FocusMode`, `AddButton`, `ItemDetailContent` and Home; search uses indexed matching instead of an unindexed regex (PF-04); the menu payload is a lean DTO.
- **Problems closed:** CE#8 (sold-out visibility), CQ-07, PF-04, PF-05.
- **Failure cases survived:** 25-character junk input (validated, parameterised); 500 results (paged/limited); menu changed while browsing (Cart screen re-checks against the live menu before checkout).

### Stage 3 · Customise an item → Cart

- **Customer sees:** the bottom sheet with sizes (first preselected), add-ons, quantity capped by stock and line limit, "Only X left", live price. The cart shows lines, steppers, the fee, free-delivery progress and a total.
- **States:** add button disabled with an explicit "Sold out" label when stock is 0; cart empty state; a sync warning banner with "Sync Cart" when an item sold out or its price changed; checkout disabled when the store is closed.
- **Calls and events:** `GET /v1/menu?includeUnavailable=true` for the cart sync check; all money is recomputed by the server later.
- **What changes in the target:** the laptop `CartPanel` gets the same live-sync check and the same store-closed guard as `CartScreen`; the cart persists a `menuVersion` so it can warn on any change; `MAX_LINE_QTY = 20` stays.
- **Problems closed:** CE#10 (CartPanel guard), CQ-08 (stock release re-enabling an item).
- **Failure cases survived:** item removed while in cart (sync warning, not a silent checkout failure); price changed (shown before checkout); stock 0 after add (server rejects with a specific error and the UI offers Sync).

### Stage 4 · Checkout with map pin

- **Customer sees:** contact fields, saved addresses, a Leaflet map with a draggable pin and "Use my location", a distance readout that turns **red when outside the 15 km radius** (green only inside), ETA, address/landmark/notes, promo and loyalty, COD badge, and a server-derived order breakdown.
- **States:** no async gate; field errors inline; no pin → clear error; GPS denied → tap-the-map fallback with a message; outside radius → pin indicator red and Place Order disabled with "15 km is the maximum"; saved address chips; offline → submit disabled with an offline notice.
- **Calls and events:** `GET /v1/app-config` (radius and fee), `POST /v1/promos/validate` (after sign-in), `POST /v1/users/me/address` when the customer saves an address, `POST /v1/auth/guest` or OTP endpoints, `PATCH /v1/users/me` when the profile changed.
- **What changes in the target:**
  - The pin indicator checks the radius live (`CheckoutScreen.tsx` `setCoordinates`), not only on submit (CE#6).
  - Phone input is normalised by the shared `normalizePakistaniPhone` and validated as `+923XXXXXXXXX` everywhere: checkout, guest modal and API (CQ-15).
  - Promo **Apply** triggers sign-in first instead of returning 401 for a first-time guest (CE#3).
  - Editing the name or phone in checkout or in the guest modal persists to the server and the order is built from the authenticated user, never stale local values (IN-04, IN-05).
  - Saved addresses are de-duplicated by coordinates + line (CE#10).
  - The loyalty checkbox sends a numeric point count and the breakdown is the server's number (CQ-03).
- **Problems closed:** CE#2, #3, #5, #6, #10 (addresses), #14; CQ-03, CQ-15, IN-04, IN-05.
- **Failure cases survived:** GPS drift outside the radius (clear message, no order); a phone in any accepted format (normalised, one account); map tiles unavailable (text address still works, pin keeps its last value); app closed mid-form (cart and form draft restored from `localStorage`).

### Stage 5 · Identity check

- **Customer sees:** a first-time customer enters name + phone and continues (no code) or, when the owner enables verification, a 6-digit SMS/WhatsApp code; a returning customer proves ownership of the phone (OTP, PIN or trusted device) before seeing history, addresses or points.
- **States:** sending, code sent with a resend timer, wrong code with remaining attempts, locked with a support message, offline.
- **Calls and events:** `POST /v1/auth/guest` (new customers only), `POST /v1/auth/otp/request` and `/auth/otp/verify` (returning customers, when enabled), `POST /v1/auth/refresh` on session restore.
- **What changes in the target:** the existing dormant OTP endpoints become the returning-customer path (SEC-01); guest sign-in keeps working for a first order but returns a limited profile until the phone is verified. OTP codes are hashed with a server pepper (SEC-13), attempts are capped, and login has per-account lockout (SEC-15).
- **Problems closed:** CE#4 (phone privacy), SEC-01, SEC-13, SEC-15.
- **Failure cases survived:** SMS provider down (PIN or "trusted device" fallback, Section 11); shared phone (the verified session wins, the other device is asked to verify again); token theft (refresh-token family revocation, SEC-06).

### Stage 6 · Place order

- **Customer sees:** "Placing order…" with the button locked, then the order number and a redirect to tracking. The page shows the exact server total that the rider will collect.
- **States:** double-tap (one request), 15-second timeout (a retry screen that reuses the same idempotency key, not a second order), price/stock changed (a "review your order" screen with the server's new total), store closed, minimum order not met, out of radius, active COD limit reached (a clear message).
- **Calls and events:** `POST /v1/orders` with `Idempotency-Key`; socket `order:new` to the admin room and `order:status` to the customer room; FCM push to the admin.
- **What changes in the target:** the idempotency key is stored in `sessionStorage`/`localStorage` together with the payload hash, so a reload or a network retry after a timeout still returns the **same** order instead of creating a second COD order (CE#13); `enableImplicitConversion` is removed so booleans can no longer become `1` (SEC-08); the order is created in a transaction with stock, loyalty and promo reservation (CQ-10); the response contains the full priced order so the UI never recomputes the total.
- **Problems closed:** CE#13, SEC-08, CQ-10.
- **Failure cases survived:** response lost after the server committed (retry with the same key returns the existing order); two taps (one order); process crash between writes (transaction, or outbox + reconciliation); duplicate promo use (atomic filter); stock race with another customer (reserve fails cleanly and releases).

### Stage 7 · Live tracking

- **Customer sees:** the map with store, home and rider markers, a connection chip, a 5-step tracker with a plain-language explanation, ETA, rider name and Call, the 6-digit doorstep code from `PREPARING` onward, and cancel while `PLACED` (after that, the restaurant's phone link).
- **States:** loading skeleton; "Could not load order" + Retry + My Orders; offline → cached order + "reconnecting" chip; terminal states (delivered, cancelled, rejected, failed) show a clear banner and a receipt link; no separate empty state (missing or unauthorised orders share the error view).
- **Calls and events:** `GET /v1/orders/:id` and `/tracking`; room `order:<id>` via `join:order`; events `order:status` and `rider:location:update`; 10–30 s polling fallback; FCM push on status changes.
- **What changes in the target:**
  - One app-level socket for the whole customer app (IN-09), with room re-join on reconnect and on JWT refresh.
  - The order snapshot includes `statusChangedAt`, rider location and OTP, so a reconnect shows the truth without waiting for the next event.
  - `REJECTED` is a terminal state in the UI; the rider vehicle line comes from a real projected field or is removed; OTP is visible whenever the server allows it; the restaurant phone link appears after `PLACED` (CE#11, CQ-23).
  - The map fits bounds once and then follows the rider smoothly (PF-03).
- **Problems closed:** CE#11 (tracking part), IN-09, PF-03, CQ-23 (vehicle).
- **Failure cases survived:**
  - *Network loss:* polling fallback plus re-join on reconnect; the last order snapshot is cached.
  - *App backgrounded or killed:* FCM notification opens `/orders/:id/track` (IN-13); on cold start the order is fetched from the server, not from memory.
  - *Server restart / deploy:* clients reconnect with backoff, re-join the room and fetch the snapshot; the order state lives in Mongo, so nothing is lost.
  - *JWT expiry:* the socket reconnects with a refreshed token (single-flight refresh).
  - *Rider app dead:* admin sees presence timeouts (IN-10) and can re-dispatch (CQ-12).

### Stage 8 · Handover with the delivery code

- **Customer sees:** the dashed 6-digit code, the cash total, and after the rider enters the code, a green "Delivered" confirmation with the receipt and a Rate button.
- **States:** code hidden if the server says so; wrong-code attempts never reveal the code; order locked after 5 rider attempts → "Please contact support" + restaurant phone; rider at the door but the app has no network → the rider can retry, the customer can read the code from the cached tracking screen.
- **Calls and events:** `GET /v1/orders/:id/otp`, `POST /v1/orders/:id/deliver` (rider), then `order:status` to the customer room and FCM.
- **What changes in the target:** delivery completion, rider ledger and loyalty points are one atomic unit (Mongo transaction or outbox), and any cash discrepancy is recorded and shown to admin and rider (CQ-11, CQ-09); a failed delivery resets the OTP attempt counter on re-dispatch (CQ-12).
- **Problems closed:** CQ-11, CQ-09, CQ-12.
- **Failure cases survived:** crash between order and ledger (no delivered order without cash, or the outbox retries); rider enters a wrong cash amount (discrepancy visible, settlement blocked until resolved); customer has no code (support can re-send/verify with audit).

### Stage 9 · Rating and order history

- **Customer sees:** after delivery, a rate sheet (food, rider, comment ≤ 300 chars). Orders shows Active/Past with a real "Load more", and the order detail shows the submitted rating instead of asking again.
- **States:** loading rows, error + retry, empty tabs, "Find my orders" for signed-out visitors.
- **Calls and events:** `GET /v1/orders/my?page=&limit=`, `POST /v1/orders/:id/rate`.
- **What changes in the target:** the UI reads `order.rating.{foodRating,riderRating,comment}` and disables the form once rated (CQ-04); pagination uses a real page cursor with the server's 50-item cap (CQ-05); reorder checks the live menu and warns about unavailable lines.
- **Problems closed:** CE#1, CQ-04, CQ-05.

### Stage 10 · Profile and reorder

- **Customer sees:** name, phone, loyalty balance, saved addresses, theme, and "Clear saved data".
- **What changes in the target:** editing the name calls `PATCH /v1/users/me` (IN-04); switching phone goes through identity verification; saved addresses can be added/edited, not only deleted; Clear saved data clears auth **and** cart and recent searches with one confirmation (CE#10).
- **Problems closed:** CE#10, IN-04.

### 3.1 The four hard guarantees and how the plan enforces them

| Guarantee | Mechanism | Where |
|---|---|---|
| **The order is never lost** | Order creation and all money side effects are transactional (or an outbox with an idempotent consumer); the response is only sent after commit; a retry with the same idempotency key returns the committed order. Unknown outcomes are reconciled nightly against the rider ledger and loyalty. | P1-04, P1-14, P2-09 |
| **The customer is never charged twice** | A persistent idempotency key per payload, a unique partial index `(customerId, idempotencyKey)`, a retry UI that reuses the key after a timeout or reload, and a max of 2 active COD orders. | P1-13 |
| **The door total equals the shown total** | The server computes the total; the customer UI displays only the server response; the cash collected at delivery is compared with the order total and a discrepancy is recorded and shown. | P1-04, P1-13 (loyalty), P1-03 |
| **Tracking survives loss, background, kill, restart** | One socket with re-join on reconnect, polling fallback, a full order snapshot on every fetch, FCM deep link to the tracking route, and all state in Mongo/Redis (nothing only in memory). | P2-03, P1-12 |
