---

## 3. Target customer experience (the most important section)

### 3.1 Worked example: one real order, end to end

Before generalising, here is one concrete instance with real values. Everything in the rest of this plan is generalised from what this example actually breaks.

**The customer:** Ayesha, a returning customer in Chiniot, 50 loyalty points, orders at 20:12 on a Friday. She has 2× Zinger Burger (Rs. 450 each) and 1× Fries (Rs. 250) in the cart, uses promo `SAVE10` (10 % off the subtotal) and ticks "redeem my points".

**The arithmetic:**

| Line | Paisa | Rupees |
|---|---|---|
| Subtotal (2 × 45,000 + 25,000) | 115,000 | 1,150 |
| Promo SAVE10 (10 % of subtotal) | −11,500 | −115 |
| Loyalty (50 points × 100 paisa) | −5,000 | −50 |
| Delivery (free because pre-discount subtotal ≥ 100,000) | 0 | 0 |
| **Total the server must charge** | **98,500** | **985** |

**What happens today, step by step, and what it teaches:**

| Step | Expected | Today (with the finding) | Lesson for the plan |
|---|---|---|---|
| 1. Checkout preview | Shows Rs. 985 | Shows Rs. 985, but the checkbox sends `redeemPoints: true` and the API's implicit conversion turns it into `1`, so the server charges 103,400 paisa (Rs. 1,034) — the door price is Rs. 49 higher (CQ-03) | The preview must be a **server quote**, not a client calculation, and the placed order must echo it. |
| 2. Tap Place Order | One order, ever | A 15 s client timeout plus a reload generates a new idempotency key, so a retry creates a second COD order (bounded only by the 2-active-order cap) (#13) | Idempotency must be **persisted per intent**, not held in a component ref. |
| 3. Pin the address | Green pin only when inside 15 km | Green "Pin set" at 79 km; rejected only on submit (#6) | Validate on pin move, not only on submit. |
| 4. Order accepted, rider re-dispatched | A fresh rider can deliver | The OTP attempt counter stays locked after `DELIVERY_FAILED → READY` (CQ-12), so an admin override is needed | Re-dispatch must reset the delivery attempt state. |
| 5. Track in the background | Status and rider keep updating | Socket drops; the free Render instance sleeps; with the app killed there is no push because `google-services.json` is missing (PF-01, ST-04, IN-02) | Tracking must be a **rebuildable projection**: REST snapshot first, socket as an optimisation, polling fallback, push to wake. |
| 6. Rider enters the OTP | Delivered + cash ledger + points, all or nothing | The order is set `DELIVERED` first; the ledger and loyalty are written afterwards, so a crash in between loses rider cash or customer points (CQ-11) | The handover is **one atomic fact**, plus a reconciliation job. |
| 7. Cash at the door | Ledger credits Rs. 985 | The rider types any amount; the ledger credits the order total, and the difference is stored but never shown to the admin (CQ-09) | Show the discrepancy; never let the typed amount change the ledger. |
| 8. Next day | The order appears in history | "Load more" disappears after 50 orders (CQ-05); a submitted rating keeps asking to be rated (CQ-04) | History is paginated by a real cursor; delivered state is read from the same shape it is written in. |

The example reduces the whole task to five invariants, and every work package in section 5 exists to make one of them true:

1. **One total.** The preview, the placed order, the receipt and the cash collected are the same number, computed once on the server.
2. **Exactly one order per intent.** A double tap, a timeout or a reload never creates a second order.
3. **Tracking is a projection that can always be rebuilt.** The REST snapshot is the truth; the socket is a fast path; polling is the fallback; push wakes the app.
4. **Handover is one atomic fact.** Delivered + rider ledger + loyalty + discrepancy succeed or fail together, and a reconciliation job proves it.
5. **Every screen tells the truth.** Online means online, an OTP lock is cleared on re-dispatch, a terminal status looks terminal.

### 3.2 The ideal flow, step by step

For each step: what the customer sees, the loading/empty/offline/error states, the backend calls and socket events behind it, and the problems it closes. "Today" items are the gaps this plan must fix; everything not listed already exists and must be preserved.

#### Step 1 — Open the app

- **Sees:** last-known home content instantly (menu skeleton at most), a store banner only if the store is really closed or busy, and a resume banner if an active order exists.
- **States:** *loading* → skeleton cards, never a blank screen; *offline* → cached menu with "You're offline. Showing the last menu we loaded."; *error* → "Could not load menu items" + Retry; *maintenance* → full-screen maintenance page (existing).
- **Backend/socket:** `GET /v1/app-config` (shared query, cached), `GET /v1/menu` (Redis-cached), session restore via `POST /v1/auth/refresh`, then `GET /v1/users/me`; joins `user:<id>`; `store:config:updated` must reach customers.
- **Closes/fixes:** IN-01 (store config pushed to a `customers` room as well as `restaurant:main`), PF-05 (menu cache), PF-12 (local fonts, splash hidden when ready instead of a fixed 2 s), IN-12 in Phase 3 (web push + app shell). Preserves the existing maintenance/force-update gates.

#### Step 2 — Browse and search

- **Sees:** categories, favourites, sold-out chips that are truthful, and search results after 2 characters.
- **States:** *empty menu* → "The menu is empty right now"; *no search match* → "Nothing matches that" + Clear; *offline* → stale menu kept, never a false "empty"; *error* → "Couldn't load the menu" + Try again.
- **Backend/socket:** `GET /v1/menu/categories`, `GET /v1/menu`, `GET /v1/menu/search?q=` (debounced 300 ms). No socket events are needed here; the queries refetch on focus and after an admin invalidation.
- **Closes/fixes:** CQ-07 (one shared `isSoldOut = !isAvailable || stockCount === 0` helper used by `MenuRow`, `FocusMode`, `AddButton`, cart and search), PF-04 (indexed search: Atlas Search or a denormalised normalised name/phone field; the unused text index is removed if regex stays), PF-02 (lazy map/heavy routes), PF-05.

#### Step 3 — Customise an item

- **Sees:** sizes (first preselected), add-ons with live price, quantity capped by `min(20, remaining stock)` and low-stock warnings.
- **States:** item sold out → sheet shows "Sold out" and the add button is disabled with a reason; stock changed while open → the add fails with a clear toast, not silence.
- **Backend/socket:** `GET /v1/menu/:id`; `MAX_LINE_QTY` from `@fastfood/shared-types`. No socket events; stock errors come back on the add/order calls.
- **Closes/fixes:** CQ-07 (silent no-op removed), CQ-06 (Product Detail fires one navigation callback, not two).

#### Step 4 — Cart

- **Sees:** lines, steppers, subtotal, delivery fee, free-delivery progress, and a sync warning if a line sold out or changed price.
- **States:** *empty* → "Your cart is empty" + Browse Menu; *drifted* → warning + "Sync Cart"; *store closed* → checkout disabled; offline → cart still editable, checkout waits for reconnect.
- **Backend/socket:** `GET /v1/menu?includeUnavailable=true` for the drift check. No socket events; the drift check runs when the cart screen opens.
- **Closes/fixes:** #10 (the laptop `CartPanel` gets the same drift check and the same store-closed guard as `CartScreen`).

#### Step 5 — Checkout with the map pin

- **Sees:** the saved address chips, a Leaflet map, "Use my location", a distance readout that turns red the moment the pin leaves 15 km, the delivery ETA, the promo/loyalty section, COD card, and a **server-calculated breakdown**.
- **States:** *no pin* → submit disabled with "Tap the map to set your delivery point"; *out of radius* → red "12.4 km away — maximum is 15 km" and disabled submit; *below minimum* → amber banner; *offline* → submit disabled, "Reconnect to place your order"; *error* → field-level message, never a silent failure.
- **Backend/socket:** `POST /v1/orders/quote` (new: returns `subtotalPaisa`, `promoDiscountPaisa`, `loyaltyDiscountPaisa`, `deliveryFeePaisa`, `totalPaisa`, `maxRedeemablePoints`, `etaMinutes`) called debounced on every cart/promo/points/pin change; `POST /v1/promos/validate`; GPS via browser or Capacitor. `store:config:updated` on the `customers` room keeps the store-open state fresh.
- **Closes/fixes:** #2/CQ-03 (quote is server-authoritative; the checkbox sends a point count), #6 (radius check on pin move), #14/CQ-15 (one shared phone normaliser), #3 (promo validation signs the customer in first or the endpoint accepts an anonymous quote), SEC-08 (no implicit conversion; explicit `@Type(() => Number)`), #10 (saved-address dedupe by coordinates + line).
- **Preserves:** Haversine radius enforcement in `OrdersService.create`, COD-only, 15 km pinned default.

#### Step 6 — Identity check

- **Sees:** one modal, "Confirm your phone", with the normalised number and whatever the owner chose in section 11 (device trust, OTP or PIN).
- **States:** *new customer* → name + phone, no code (first order only, limited data); *returning on an unknown device* → OTP or PIN before history, points or saved addresses are shown; *rate-limited* → "Too many tries, wait 60 s"; *bad number* → inline "That doesn't look like a Pakistani mobile number".
- **Backend/socket:** `POST /v1/auth/guest`, `POST /v1/auth/otp/request`, `POST /v1/auth/otp/verify`, `POST /v1/auth/refresh`; device-token cookie/localStorage; `GET /v1/users/me`. On success the app-level socket joins `user:<id>`.
- **Closes/fixes:** SEC-01/#4, SEC-13 (HMAC the OTP with a pepper), SEC-15 (per-identifier backoff), CQ-15, #5/IN-04/IN-05 (the authenticated user's identity is what gets written and used for the order), CQ-13 (multi-tab refresh via a shared lock / BroadcastChannel).
- **Preserves:** zero-friction checkout for a first-time guest; the existing OTP endpoints; rate limits.

#### Step 7 — Place the order

- **Sees:** a "Placing order…" button that cannot double-fire, then the order number and a redirect to tracking.
- **States:** *success* → cart cleared, `#FD-1042`, tracking; *timeout/unknown* → "Checking whether your order went through…" and the same idempotency key retried until a definite answer; *rejected* → the server's real reason (out of radius, store closed, stock gone, active-order cap, minimum order) with a way to fix it; *offline* → queued message, never a fake success.
- **Backend/socket:** `POST /v1/orders` with a persisted `Idempotency-Key`; the response is the order; emits `order:new` to `restaurant:main` and `order:status` to the customer.
- **Closes/fixes:** #13 (key persisted in session storage keyed by the payload hash and surviving reloads; a 15 s timeout no longer loses the answer), CQ-03 (response total must equal the quote), PF-07/PF-15 (bulk stock reservation, fewer round trips), CQ-10 (promo consumed in the same transaction).
- **Preserves:** server re-pricing, the partial unique index `(customerId, idempotencyKey)`, the 2-active-COD cap, the 50-line/20-qty caps.

#### Step 8 — Live tracking

- **Sees:** a map with store, home and rider pins, a 5-step tracker, the ETA, the rider card with a Call button, and the 6-digit doorstep code from `PREPARING` to `PICKED_UP`.
- **States:** *live* → green "Live" chip; *socket down* → amber "Reconnecting… updating every 10 s" and polling; *server restart/sleep* → the screen keeps the last snapshot and retries with backoff, never a dead spinner; *app backgrounded/killed* → FCM notification with deep link to tracking; *order terminal* → a clear terminal banner including `REJECTED`, `CANCELLED`, `DELIVERY_FAILED`; *error* → "Could not load order" + Retry + My Orders.
- **Backend/socket:** `GET /v1/orders/:id`, `GET /v1/orders/:id/tracking`, `GET /v1/orders/:id/otp`; rooms `order:<id>` and `user:<id>`; events `order:status`, `rider:location:update` (≤ 1 per 3.5 s per rider, 60 s TTL), `delivery:unassigned` (new). One app-level socket shared by all screens.
- **Closes/fixes:** IN-09 (one socket), IN-06 (unassign emits a real event), IN-11 (server accepts polling fallback), PF-03 (fit the map once, then follow the rider), PF-01 (always-on host), IN-13 (push deep-links to tracking), #11 (REJECTED is terminal, `vehicleInfo` real or removed, restaurant phone shown after `PLACED`, OTP visibility documented), PF-16 (leave rooms on unmount, throttled `join:order`).
- **Preserves:** ownership checks on the order room and OTP, the 60 s location TTL, polling fallback already on the screen (10 s/30 s).

#### Step 9 — Handover

- **Sees:** the dashed code, and after the rider confirms: a green completion banner with the receipt and rating.
- **States:** *wrong OTP* → "Invalid code, 4 attempts left"; *5 failures* → "Contact the restaurant" + an admin override path; *cash mismatch* → the rider sees the expected amount; the admin sees the discrepancy; *offline at the door* → the rider app retries and never marks delivered locally.
- **Backend/socket:** `POST /v1/orders/:id/deliver` (OTP + cash) or the admin override; one Mongo transaction over the order, the rider ledger and loyalty, plus an outbox event; emits `order:status` to customer, rider and restaurant.
- **Closes/fixes:** CQ-11 (atomic), CQ-09 (discrepancy shown in `OrderDrawer` from the top-level field), CQ-12 (attempt reset on re-dispatch), SEC-14 (settlement nonce bound to the amount).
- **Preserves:** the 5-attempt cap, the authoritative order total credited to the ledger, `payment.status: collected`, admin override.

#### Step 10 — Rating

- **Sees:** one rating sheet after delivery; afterwards the stars are shown, not another "Rate" button.
- **States:** *already rated* → read-only stars + comment; *error* → "Couldn't save your rating, retry"; *offline* → queued locally with a retry.
- **Backend/socket:** `POST /v1/orders/:id/rate`, `GET /v1/orders/:id` (reads `order.rating.*`).
- **Closes/fixes:** #1/CQ-04 (read the shape that is written; disable after submit).

#### Step 11 — Reorder

- **Sees:** "Reorder" refills the cart with live prices and tells her what changed.
- **States:** *items gone* → "We removed 1 item that is no longer available"; *price changed* → shown before checkout; *empty* → back to menu.
- **Backend/socket:** `GET /v1/orders/:id`, `GET /v1/menu`.
- **Closes/fixes:** CQ-05 (real pagination so old orders are reachable), #11.

### 3.3 The failure cases the flow must survive (acceptance list)

These are the "never" statements from the brief, each written as a test:

1. **Never lost:** kill the API between order save and promo consume → the outbox/transaction finishes the promo; kill it between delivered and ledger → reconciliation finds and fixes it; the customer's order exists exactly once.
2. **Never charged twice:** double tap, 15 s timeout + retry, reload + retry, two tabs → one order, one ledger entry.
3. **Never a different total:** quote = placed order = receipt = cash expected = ledger credit, for every combination of promo, points, delivery fee and rounding.
4. **Tracking survives network loss:** airplane mode for 60 s → screen shows the last state and reconnects; 5 minutes → polling still updates.
5. **Tracking survives background/kill:** app in background 10 minutes → socket resumes or polling catches up; app killed → push notification opens the right order.
6. **Tracking survives server restart:** deploy in the middle of an order → clients reconnect with backoff; the order state is unchanged in Mongo; no duplicate rider assignment.
7. **Dispatch is honest:** a rider who is offline never receives an offer; an offer expires at the same TTL the rider sees; a rider who disappears goes offline after the presence timeout; a re-dispatched order is deliverable.
8. **Cash agrees:** rider ledger + settlements + outstanding balance reconcile to zero every night; every discrepancy is visible to the admin.
