
---

# 3. Target customer experience

This is the most important section. It describes the ideal journey, step by step, with the states that usually get forgotten (loading, empty, offline, error) and the backend calls and socket events behind each screen. It is written to survive the edge cases first, because that is what determines whether a customer trusts the app.

**Three invariants the whole journey must keep:**
1. **No lost orders.** If the customer tapped "Place Order", the order exists exactly once, even through timeouts, reloads and retries.
2. **No double charge.** A retry returns the same order; the cash ledger is credited once; loyalty is credited once.
3. **One number.** The total previewed on the phone equals the total the server stored, equals the cash collected at the door (or the difference is shown and explained).

## 3.0 Opening the app

**The customer sees:** the app shell immediately (no white screen), then the home screen. Greeting is "Hi, there" or "Hi, <first name>". A live order banner appears if an order is active. If the store is closed, a banner says so but browsing still works. If under maintenance, a full-screen message instead of browsing. If a newer minimum version is required, an update screen with a link.

**States:**
- *Loading:* skeleton cards for favourites, category chips; never a blank page.
- *Empty:* favourites grid empty with "Menu is being updated" (today it renders nothing).
- *Offline:* cached menu is shown with the red offline bar ("Showing the last menu we loaded"); cart and checkout remain usable but submitting is disabled until online (a COD order cannot be safely queued offline).
- *Error:* "Could not load menu" + Retry.
- *Cold start vs warm start:* warm start renders from cache first, then revalidates.

**Backend calls & socket events:** `GET /v1/app-config` (5-minute stale time, refetch on resume/reconnect), `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/users/me` when a session exists. After auth: socket connect, join `user:<id>`; `store:config:updated` (a new emit to a `customers` room, or all customer sockets) invalidates the config query immediately.

**Problems closed:** `IN-01`, `PF-12` (local fonts, splash hidden when ready), `CX-7`, plus the boot gating in `CQ-19`/`CQ-20`.

## 3.1 Browse and search

**The customer sees:** a menu board (2 balanced columns) or focus accordion, category pills, a search box, and a cart badge. Search is debounced 300 ms and starts at 2 characters. Matching text is highlighted. Sold-out items still appear with a "Sold out" chip (never silently vanish). Prices are in rupees, formatted from paisa.

**States:**
- *Loading:* menu skeleton with `aria-busy`.
- *Empty:* "The menu is empty right now. Please check back soon."
- *No search results:* "Nothing matches that" + Clear search.
- *Offline:* stale cached menu + offline bar; search runs on the cached list (client-side) instead of failing.
- *Error:* "Couldn't load the menu" + Try again. Offline is ranked above error, never shown as "empty".

**Backend calls & socket events:** `GET /v1/menu?includeUnavailable=true` (customer board needs sold-out items to show chips), `GET /v1/menu/categories`, `GET /v1/menu/search?q=` for the dedicated search page (max 25). Menu responses get an `ETag`; unchanged menu returns `304`.

**Problems closed:** `CQ-07` (stock-aware sold-out), `PF-04`/`CQ-14` (indexed, paginated search), `PF-05` (menu cache), `CX-8`.

## 3.2 Customise an item

**The customer sees:** a bottom sheet (phone) or dialog (desktop) with photo/emoji, rating, prep time, low-stock warning, size radio (first selected), add-on checkboxes with live price, quantity stepper capped by `min(20, stock)` minus what is already in the cart for that exact line, and one CTA showing the line price.

**States:**
- *Loading:* only if opened from a direct URL (`/menu/:id`); skeleton card.
- *Sold out:* size/add-on controls disabled; CTA says "Sold out".
- *Error (direct URL):* "Couldn't load this item" + Retry + Go Back (today network errors show "Item not found" with no retry).
- *Offline:* item comes from the cached menu if available; otherwise a clear message.

**Backend calls & socket events:** `GET /v1/menu/:id` for the direct page; the sheet uses the menu already loaded. No sockets.

**Problems closed:** `CQ-06` (one back navigation, not two), `CQ-07`, `CX-9`, direct-route error states.

## 3.3 Cart

**The customer sees:** line items with size/add-ons, quantity steppers, remove, clear with confirmation, subtotal, delivery fee (Rs. 100 or FREE), a progress strip to the Rs. 1,000 free-delivery threshold, and "Proceed to Checkout · Rs. X". The laptop cart panel behaves like the cart page.

**States:**
- *Empty:* "Your cart is empty" + Browse Menu.
- *Drift:* if an item sold out or the price changed since it was added, a warning banner lists the lines and a **Sync Cart** button repairs them. Checkout is disabled until synced.
- *Store closed:* checkout button disabled with a reason on both the cart page **and** the laptop cart panel (today the panel ignores it).
- *Offline:* cart is local and always readable; checkout is disabled.

**Backend calls & socket events:** `GET /v1/menu?includeUnavailable=true` to reconcile. No sockets.

**Problems closed:** `CX-10` (cart panel guard, duplicate saved addresses later at checkout), `CQ-08` (a cancelled order must not re-enable a deliberately disabled item).

## 3.4 Checkout with the map pin

**The customer sees:** contact fields, saved-address chips, a Leaflet map, "Use my location", a distance readout, address/landmark/notes, save-address toggle, promo field, loyalty redemption, COD badge, ETA, and an order breakdown. The pin starts **unconfirmed** unless a real saved address with real coordinates was chosen.

**States:**
- *Pin unconfirmed:* CTA disabled with "Pin your delivery location".
- *Inside radius:* green "Pin set (12.4 km away)".
- *Outside radius:* **red** "Outside delivery area (17.3 km, max 15 km)" and CTA disabled **immediately** on pin move or GPS fix, not only on submit. The rounded-distance confusion ("15 km away, max is 15 km") is removed by showing one decimal.
- *Below minimum order:* amber banner + disabled CTA.
- *Promo:* applying while not signed in must not return a misleading 401. Either the promo field triggers sign-in first, or it validates against a server endpoint that only needs the cart (recommended: keep it authenticated and open the sign-in modal on Apply, then retry the promo automatically).
- *Address list:* saved addresses are unique (same `addressLine` + `lat`/`lng` updates the existing entry instead of adding a duplicate).
- *Offline:* fields readable; CTA disabled.
- *Error:* field-level messages; server errors shown as toasts with the server's message.

**Backend calls & socket events:** `GET /v1/users/me`, `PATCH /v1/users/me` when the name changed, `POST /v1/users/me/address` (upsert, max 10), `POST /v1/promos/validate`. No sockets.

**Problems closed:** `CX-6`, `CX-10`, `CQ-15` (shared phone normaliser), `IN-04`, `CX-3`.

## 3.5 Identity check

**The customer sees:** if the phone is already known and the device is trusted, nothing (silent). If the phone is known but the device is new, a modal: "Confirm it's you" with an OTP sent by SMS/WhatsApp (or the customer's PIN as an alternative). If it is a first order, a short form: name + phone, with a note that the account will be created. The modal never shows someone else's name as editable truth, and the values it authenticates are the values used to place the order.

**States:**
- *Sending OTP:* button spinner, 30 s resend timer, max 5 attempts.
- *Wrong code:* inline error with attempts left.
- *Expired code:* "Code expired, send a new one".
- *Provider down:* fallback message with the restaurant phone number.
- *Offline:* cannot sign in; the cart is preserved.
- *Rate limited:* clear message with the wait time.

**Backend calls & socket events:** `POST /v1/auth/guest` (first order only), `POST /v1/auth/otp/request`, `POST /v1/auth/otp/verify`, `POST /v1/auth/refresh` (rotating, single-use), `GET /v1/users/me`. Device-trust token is stored with the refresh token.

**Problems closed:** `SEC-01`, `CX-4`, `IN-05` (the authenticated identity is the ordered identity), `CQ-15` (one normaliser).

## 3.6 Place the order

**The customer sees:** the CTA becomes "Placing order…" and is disabled. On success: a toast with `#FD-1042`, the cart clears, and the app goes to the tracking screen. On a timeout: "Still confirming your order…" and a retry that is safe. On a business error (store closed, radius, stock, cap of 2 active COD orders): the exact reason and the cart stays intact.

**States:**
- *Double tap:* the same idempotency key; the second request returns the first order.
- *Reload after an ambiguous timeout:* the key is persisted in `sessionStorage` keyed by the canonical payload hash, so a retry of the same payload reuses it. If the payload changed, the server's short-window duplicate guard (same customer + same total + same address within 5 minutes) returns the existing order with a "we already have this order" message instead of creating a second COD order.
- *Server 5xx:* cart intact, retry offered.
- *Offline:* CTA disabled.

**Backend calls & socket events:** `POST /v1/orders` with `Idempotency-Key` (unique partial index on `customerId + idempotencyKey`). The response includes the server total. Events: `order:new` to `restaurant:main`; `order:status` to `user:<customerId>`.

**Problems closed:** `CX-13`, `CX-2` (server total is displayed), `CQ-10` (promo consumed atomically), `CQ-11` (no half-finalised order).

## 3.7 Live tracking

**The customer sees:** a status timeline, a map with store, home and rider markers, a connection chip ("Live rider GPS connected" / "Waiting for rider GPS"), an ETA countdown ("Arriving soon" at ≤ 5 min), the rider card with a Call button, and the dashed 6-digit **Doorstep Delivery Code** from `PREPARING` onward. Terminal orders show a clear banner with the right next action (Cancel/Rejected/Failed → Reorder, Call restaurant, Back to menu).

**States:**
- *Loading:* "Loading live tracking…" with a skeleton.
- *Not found / not authorised:* "Could not load order" + Retry + My Orders.
- *Offline / socket down:* HTTP polling continues (10 s → 30 s backoff); a chip says "Reconnecting…"; the screen never goes blank.
- *App backgrounded or killed:* on resume the screen refetches the snapshot, reconnects, and re-joins the order room; native push opens the tracking screen directly.
- *Server restart:* socket reconnects with exponential backoff and refreshes the JWT on `connect_error` auth failures; the snapshot catches anything missed.
- *Rider reassigned:* the old rider marker disappears; a status message explains the delay.
- *Map:* fits bounds once when the order loads; afterwards the rider marker updates smoothly without the map jumping every GPS tick.

**Backend calls & socket events:** `GET /v1/orders/:id/tracking` (order + cached rider GPS in one snapshot), `GET /v1/orders/:id/otp`, socket `join:order` (throttled, room left on unmount), `order:status`, `rider:location:update`, `delivery:unassigned` (new, replaces the misleading CANCELLED emit to the old rider). One app-level socket per user, passed through context.

**Problems closed:** `IN-09`, `PF-03`, `PF-16` (leave rooms, throttle join), `IN-06`, `CX-11`, `IN-13` (push opens tracking).

## 3.8 Handover at the door

**The customer sees:** the rider arrives; the customer reads the 6-digit code aloud; pays the exact cash total shown on the screen. After the rider submits, the screen turns to "Delivered" with a receipt link.

**States:**
- *Wrong OTP 5 times:* the customer sees "Call support to complete delivery" and the restaurant can override after checking.
- *Cash mismatch:* the rider enters what was collected; the difference is recorded and shown to the admin, never silently lost.
- *Rider marks failed:* the customer sees "Delivery failed" with reason and a contact option; the order returns to dispatch or is cancelled with a refund decision.
- *Network loss during submit:* the rider can retry; the server's atomic status filter makes delivery idempotent (retry returns "already delivered").

**Backend calls & socket events:** `POST /v1/orders/:id/deliver { otp, cashCollectedPaisa }`; `order:status` to customer, order room and restaurant; ledger and loyalty updates are in the same transaction (or outbox).

**Problems closed:** `CQ-11`, `CQ-09`, `CQ-12`.

## 3.9 Rating

**The customer sees:** a delivered order shows a rating panel with stars for food and rider and an optional comment. After submit, the stars are shown read-only. The panel never offers to rate twice.

**States:** *loading* on submit; *error* keeps the input; *already rated* shows the existing rating instead of a 409.

**Backend calls & socket events:** `POST /v1/orders/:id/rate`. No sockets.

**Problems closed:** `CQ-04`.

## 3.10 Reorder and history

**The customer sees:** Active/Past tabs, search by order number or item, a real "Load more" that reaches past 50 orders, and a Reorder button that repopulates the cart from the live menu. Missing items are flagged before checkout, not silently dropped.

**States:** *empty* per tab; *error* + retry; *offline* cached list; *reorder with changed menu* shows a "some items changed" summary.

**Backend calls & socket events:** `GET /v1/orders/my?page=N&limit=50` (real page cursor/infinite query), `GET /v1/menu?includeUnavailable=true`.

**Problems closed:** `CQ-05`, `CX-11`.

## 3.11 The failure-mode matrix (the part that earns trust)

| Failure | What must happen | Where it is implemented |
|---|---|---|
| Network drops while placing the order | The request may have succeeded. Retry with the same idempotency key returns the same order. No second COD order. | P1-14 |
| App killed mid-tracking | On reopen, the snapshot is fetched and the room re-joined. Push opens the tracking screen. | P1-12, P1-07 |
| Server restarts during delivery | Sockets reconnect with backoff; polling covers the gap; the order state is in Mongo. | P1-09, P1-12 |
| Rider app killed after accepting | Presence heartbeat auto-offlines the rider; admin sees the order as assigned-but-stale and can unassign/re-dispatch. | P1-09 |
| Rider cannot reach the address | `DELIVERY_FAILED` appears in the admin Exceptions column, the OTP attempt counter resets on re-dispatch, and the customer is told. | P1-09, P2-01 |
| Promo or points change the total | The server's total is what is displayed and collected; the checkout preview is rendered from the server response. | P1-02 |
| Two tabs open | Both tabs share one refresh token safely; no tab logs the other out. | P2-18 |
| Store closes mid-checkout | The server rejects with a clear message; the cart is preserved. | P1-04 |
| Price/stock changes after adding to cart | Cart drift banner + Sync Cart before checkout. | P2-03 |
| Pin outside 15 km | Immediate red state and disabled CTA, plus the server check. | P1-10 |
| Cash collected ≠ order total | `cashDiscrepancyPaisa` recorded, shown in the admin drawer, reconciled nightly. | P1-03 |
