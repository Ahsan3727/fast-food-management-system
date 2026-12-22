---

## 3. Target customer experience (the most important section)

### 3.1 Worked example first: one real order, end to end

Before generalising, here is one concrete order solved all the way through. Every number is real arithmetic; every layer is named.

**The customer.** Amina Khan, phone `+923001234567`, delivers to House 14, Street 3, Nizamabad, Chiniot, pin `31.7352, 72.9821`. The restaurant is at `31.72, 72.9789`. Haversine distance ≈ **1.7 km**, inside the 15 km radius.

**The cart.** 2 × Chicken Zinger Burger @ 45,000 paisa = 90,000; 1 × Large Fries @ 25,000; 1 × Cola @ 12,000. **Subtotal = 127,000 paisa (Rs. 1,270).** 127,000 ≥ the 100,000 free-delivery threshold, so **delivery fee = 0**. Promo `CHINIOT10` = 10% → **discount 12,700**. Amina redeems **50 loyalty points** @ 100 paisa → **5,000**. **Total = 127,000 − 12,700 − 5,000 + 0 = 109,300 paisa = Rs. 1,093.** Points she will earn on delivery: `floor(((127000 − 12700) × 5 / 100) / 100) = 57`.

**The ETA.** Largest item prep 18 min, 4 active kitchen orders → +12, base 15 → prep = 30 min. Travel = `max(8, round(6 + 1.7 × 3.5)) = 12` min. 42 min, rounded up to 5 → **45 min**.

**The order.** `FD-1042`, delivery OTP **482910**, rider **Bilal**, status timeline: 19:02 PLACED → 19:03 ACCEPTED → 19:05 PREPARING → 19:18 READY → 19:19 RIDER_ASSIGNED → 19:26 PICKED_UP → 19:37 DELIVERED.

**What each layer does:**

| Moment | Client | API (Mongo/Redis) | Socket event |
|---|---|---|---|
| Checkout submit | `POST /orders` with `Idempotency-Key: 4f1c…` and no prices | Re-prices from the menu, validates promo/points/radius, reserves stock, writes order `totalPaisa: 109300`, `deliveryOtp: 482910` (`select:false`), `checkoutSessionId` | `order:new` → `restaurant:main` |
| Kitchen accepts | Admin board | `PLACED → ACCEPTED` conditional update | `order:status` → `user:<customer>`, `order:<id>`, `restaurant:main` |
| Ready | Admin board | `PREPARING → READY`, dispatch offer created with `expiresAt = now + 45 s`; BullMQ delayed job 45 s | `delivery:request` → `riders:available` (payload has `pickupAddress`, `deliveryAddress.{lat,lng}`, `totalPaisa`, `expiresAt`) |
| Rider accepts | Rider sheet | Atomic claim `{status: READY, riderId: null}` | `delivery:request:cancelled` → riders; `order:status` → customer/rider/admin |
| Rider moves | `rider:location` every ≥ 3.5 s | Validates assignment, writes `rider:loc:<riderId>` in Redis (60 s TTL) | `rider:location:update` → `order:<id>`; fleet snapshot → `restaurant:main` |
| Doorstep | Rider enters `482910` + cash `109300` | Atomic OTP check, then **one transaction**: order DELIVERED + rider ledger +109,300 + loyalty +57 | `order:status` DELIVERED → all rooms |
| Settlement | Admin scans rider QR | HMAC token (30 min, single-use) → atomic `$gte` deduction | `settlement:updated` → admin board |

**What the example teaches (and what the rest of this section generalises):**

1. **The total must be computed once, by the server, and displayed as returned.** Amina saw Rs. 1,093; the rider must collect Rs. 1,093. There are currently three places that can compute a total (checkout preview, API create, admin drawer) and they can disagree (CQ-03 is exactly that). The plan adds a server quote and makes every screen show the server number.
2. **The order write and the money side effects are one unit.** The DELIVERED write and the rider ledger are separate today (CQ-11). A crash between them loses cash. The plan makes them one transaction.
3. **The tracking session must outlive the page.** A refresh, a backgrounded Android app or a server restart must not lose the order. That needs a real token, a socket that reconnects, polling fallback and Mongo as the source of truth.
4. **The rider needs the order total, not a free-text amount.** Cash input is a confirmation; the ledger credits the authoritative total (already correct today) and the discrepancy is shown (CQ-09).
5. **Every failure needs a recorded state somebody can act on.** A failed delivery, a stuck order, a locked OTP: each must appear on an admin exceptions board, not vanish.

### 3.2 The ideal flow, step by step

Each step lists what the customer sees, the loading/empty/offline/error states, the backend calls and socket events behind it, and the problems it closes. "CE #n" is a problem from `CUSTOMER_EXPERIENCE.md` §8.

#### Step 1 — Open the app

- **Sees:** the home screen with greeting, categories, favourites. Under maintenance → full-screen maintenance view; force update → update view; store closed → red banner.
- **States:** *loading* skeleton cards under "Menu Favourites"; *offline* "You're offline. Showing the last menu we loaded." with stale data kept; *empty* a quiet "No favourites right now" (today it silently shows nothing); *error* "Could not load menu items." + Retry.
- **Behind it:** `GET /app-config` (5 min cache), `GET /menu/categories`, `GET /menu`; session restore through `POST /auth/refresh` (single-flight). Socket connects and joins `user:<id>` (+ a new `customers` room for store config).
- **Closes:** IN-01/CE #7 (store changes pushed live), PF-05 (menu cached), PF-02/PF-12 (fast first screen).

#### Step 2 — Browse and search

- **Sees:** menu board or focus accordion, sold-out chips, search with recent searches.
- **States:** *loading* skeleton board; *offline* stale menu + banner; *empty* "The menu is empty right now."; *search empty* "Nothing matches that" + Clear; *search error* "Search failed" + Retry.
- **Behind it:** `GET /menu`, `GET /menu/search?q=` (debounced 300 ms, ≥ 2 chars). Menu responses are cached 60 s in Redis with an ETag.
- **Closes:** CQ-07/CE #8 (stock-aware sold-out chips), PF-04 (indexed search), PF-05.

#### Step 3 — Customise an item

- **Sees:** sheet or page with sizes, add-ons, quantity, "Only X left", live price.
- **States:** stock exhausted → "Sold out" and a disabled Add with an explanatory toast (today the `+` silently does nothing); image error → emoji fallback.
- **Behind it:** `GET /menu/:id`; client-side validation only for display, the server re-validates at order time.
- **Closes:** CQ-07, CQ-08 (staff-disabled items stay disabled after a cancel), CE #8/#9.

#### Step 4 — Cart

- **Sees:** lines, steppers, subtotal, delivery fee/free-delivery progress, total (estimated), Proceed button.
- **States:** *empty* "Your cart is empty" + Browse; *drift* "Prices changed / item sold out" + **Sync Cart**; *store closed* disabled checkout with the reason on **both** the full cart and the laptop `CartPanel`.
- **Behind it:** local cart (Zustand + localStorage) cross-checked against `GET /menu?includeUnavailable=true`.
- **Closes:** CE #10 (CartPanel guard), CQ-08.

#### Step 5 — Checkout with the map pin

- **Sees:** contact fields, saved-address chips, Leaflet map with a draggable pin, "Use my location", distance readout, address/landmark/notes, promo + loyalty, COD badge, order breakdown.
- **States:** pin outside radius → **amber/red** "Outside delivery area (X km, max 15 km)" and a disabled Place Order (today it stays green and only fails on submit, CE #6); GPS denied → explanatory inline message + manual pin; below minimum → amber banner and disabled button; closed store → banner and disabled; phone invalid → the *same* validator as the modal (CE #14); offline → banner + submit blocked with a clear message.
- **Behind it:** `GET /app-config`, `POST /promos/validate` (opens sign-in if not authenticated, CE #3), `POST /orders/quote` (new: the server returns the exact breakdown), `GET /users/me` saved addresses.
- **Closes:** CE #3, #6, #14, CQ-15, CQ-03, ST-11.

#### Step 6 — Identity check

- **Sees:** "Confirm Phone to Place Order" modal with name and phone. Returning customer on a new device: "Verify your number" with a 6-digit code. Trusted device: no code.
- **States:** code wrong → "X attempts left"; code expired → resend with a 60 s cooldown; SMS provider down → clear message + fallback (device trust if the phone is already trusted, otherwise "try again in a minute"); offline → blocked with a message.
- **Behind it:** `POST /auth/guest` (returns a **scoped** token or `OTP_REQUIRED`), `POST /auth/otp/request`, `POST /auth/otp/verify`. Device id in an `X-Device-Id` header; 90-day trust stored hashed on the user.
- **Closes:** SEC-01/CE #4 (account takeover by phone number), CQ-15, IN-05 (the modal's identity is the one used for the order).

#### Step 7 — Place the order

- **Sees:** "Placing order…" spinner, then the tracking screen with the order number and the total.
- **States:** *double tap* → one order (button disabled + idempotency key); *timeout* → "We're not sure it went through" + Retry (same key) and a "check my orders" link; *out of radius / closed / price changed* → explicit message, cart preserved; *server error* → Retry, cart preserved.
- **Behind it:** `POST /orders` with `Idempotency-Key` persisted in `localStorage` until success (P1-21), the server's unique `(customerId, idempotencyKey)` partial index, and the response's `totalPaisa`. If the quote and the final total differ, a confirmation dialog shows both numbers before the order is accepted.
- **Closes:** CE #13 (idempotency across reloads), CQ-15, CQ-03, CQ-11 (the order is never half-written).

#### Step 8 — Live tracking: status

- **Sees:** 5-step tracker, status explanation, order number, total, cancel while PLACED, restaurant call button after acceptance.
- **States:** *terminal* REJECTED/CANCELLED/DELIVERY_FAILED → reason banner + call + reorder (today REJECTED is not terminal, CE #11); *loading* "Loading live tracking…"; *error* "Could not load order" + Retry + My Orders; *offline* last known status + "reconnecting" chip, never a blank screen.
- **Behind it:** `GET /orders/:id`, `GET /orders/:id/tracking`; socket room `order:<id>` (join on mount, **leave on unmount**); `order:status` events; 10 s polling while the screen is open and the socket is down.
- **Closes:** IN-09 (one socket), IN-13 (deep link), CE #11.

#### Step 9 — Live tracking: rider on the map + ETA

- **Sees:** store, home and rider markers, "Live Rider GPS Connected" or "Waiting for live rider GPS", ETA countdown ("Arriving soon" ≤ 5 min), rider name and Call.
- **States:** no rider yet → "A rider will be assigned when your food is ready"; rider GPS stale > 60 s → "Waiting for live rider GPS" (the Redis TTL is 60 s, so the UI must not claim live when the data is stale); socket lost → polling continues, map keeps the last position; app backgrounded → FCM notification; app killed → reopening refetches.
- **Behind it:** `rider:location` (rider) → Redis `rider:loc:<id>` 60 s TTL → `rider:location:update` to `order:<id>`; reconnection with JWT refresh; `join:order` throttled and ownership-checked.
- **Closes:** PF-03 (map fits once), PF-16 (room leave, throttle), IN-10 (stale GPS is not shown as live).

#### Step 10 — Doorstep handover

- **Sees:** the bold dashed 6-digit "Doorstep Delivery Code" from PREPARING onward, with "do not share except with the rider". Rider screen: order summary, total to collect, OTP input, cash confirmation.
- **States:** wrong OTP → "X attempts left"; 5 wrong → "Contact support", rider gets a call-support action, admin board shows the order as an exception with an override button; cash mismatch → the rider must confirm the expected total; the order cannot be marked delivered without a valid OTP (or a logged admin override).
- **Behind it:** `GET /orders/:id/otp` (owner only), `POST /orders/:id/deliver {otp, cashCollectedPaisa}`, the atomic OTP filter `deliveryOtpAttempts < 5`, the delivery transaction, `POST /orders/:id/admin-deliver-override` (audited).
- **Closes:** CQ-11, CQ-09, CQ-12 (attempts reset on re-dispatch), SEC-09 (override audited).

#### Step 11 — Rating

- **Sees:** delivered banner, rate food/rider stars and a comment, then the submitted stars stay visible.
- **States:** already rated → read-only stars (today it keeps offering Rate and returns 409, CE #1); network error → retry without losing the entered stars.
- **Behind it:** `POST /orders/:id/rate`; `order.rating.{foodRating,riderRating,comment,ratedAt}` read back by the detail screen.
- **Closes:** CQ-04/CE #1.

#### Step 12 — History and reorder

- **Sees:** Active/Past tabs, search, "Load more", order detail with receipt, Reorder.
- **States:** *empty* per tab; *error* Retry; *more pages* real cursor pagination until the server is exhausted (today stops at 50, CE #11); reorder checks live availability and shows what changed.
- **Behind it:** `GET /orders/my?page=&limit=50`; `GET /menu` for reorder validation.
- **Closes:** CQ-05, CE #11 (history part).

### 3.3 The four promises, and the mechanism that keeps each

| Promise | Mechanism (design) | Proof (test) |
|---|---|---|
| **The order is never lost.** | The order document is written before the HTTP response; the idempotency key survives reloads (P1-21) and the unique partial index returns the same order on retry; the tracking screen always refetches from Mongo; a missed socket is recovered by polling. | Integration: submit, force a client timeout after the server commit, reload, retry → exactly one order, same `_id`; kill the API mid-request → no half order (single document write). |
| **The customer is never charged twice.** | One `(customerId, idempotencyKey)` order; COD cash is collected once because DELIVERED is a single conditional transition; the rider ledger is credited once inside the delivery transaction; settlement uses `$gte` and a single-use QR. | Integration: two concurrent `POST /orders` with the same key → one order; two concurrent `deliver` calls → one ledger credit; replayed QR → rejected. |
| **The door total equals the screen total.** | The server prices every line, promo and point; a server quote is what the customer sees; the order stores `totalPaisa`; the rider sees `totalPaisa` (not a free-text amount); a discrepancy is recorded and shown in admin. | Unit + e2e: quote == create response == tracking total == rider screen total for the worked example; a tampered client price is ignored. |
| **Tracking survives network loss, background/kill and server restart.** | Mongo is the source of truth; the API is stateless; Socket.IO reconnects with a refreshed JWT; polling fallback (10 s on screen); Redis rider location has a 60 s TTL so stale data is labelled; FCM wakes a killed app; resume refetches. | Manual + automated: airplane mode 2 min → statuses catch up; kill the app → reopen → correct status; restart the API → client reconnects and polls; Redis down → tracking still shows status, rider pin labelled stale. |

### 3.4 Tracking under failure, concretely

- **Network loss on the customer phone.** The socket disconnects; `TrackOrderScreen` keeps the last status and shows "Reconnecting…"; a 10 s poll of `GET /orders/:id` continues while online; on reconnect the socket re-joins `order:<id>` and invalidates the order queries. Rider GPS stops arriving (Redis TTL 60 s) and the rider chip switches to "Waiting for live rider GPS" instead of showing a frozen pin as live.
- **App backgrounded.** Android pauses the socket; FCM data messages deliver status changes; on resume `registerAppLifecycle` reconnects the socket and invalidates queries. The tracking screen never relies on the socket alone.
- **App killed.** FCM shows a notification; tapping it deep-links to `/orders/:id/track`; the screen refetches from the API. No state was only in memory.
- **Server restart / deploy.** The API is stateless; Socket.IO clients reconnect (the Redis adapter is re-established); the order room is re-joined by the client; polling covers the gap. In-flight `POST /orders` either committed (retry returns the same order) or did not (retry creates it once).
- **Redis down.** Order status and OTP still work (Mongo). Rider GPS falls back to in-memory on a single instance and is labelled stale; the dispatch-timeout job is skipped with a warning (already handled in `handlePostTransition`), and an admin alert reminds staff to assign manually.
- **Mongo primary failover.** Mongoose retries reads/writes; the delivery transaction retries on transient errors or aborts whole, so no partial money state. The customer sees a short spinner, not a wrong state.

### 3.5 Hostile scenarios: build it, then break it

I attacked the plan above with five hostile inputs. What broke, and the patch that is now in the packages:

| # | Hostile scenario | What breaks in the current system | Patch in this plan |
|---|---|---|---|
| 1 | Customer submits, network drops after the server committed, then reloads and resubmits. | The idempotency key lives only in the mounted component (`idempotencyRef`), so a reload creates a second COD order (CE #13; capped only by the 2-active-order limit). | **P1-21**: persist `{key, sig, at}` in localStorage for 10 min, reuse on identical payload, keep the key on timeout, clear only on 201; server returns the existing order with `Idempotent-Replay: true`. |
| 2 | Rider's app is killed mid-delivery; the order sits in PICKED_UP; customer tracking shows a frozen rider. | Rider stays "online" forever (IN-10), the customer map keeps the last pin without a staleness label, and the order can stay stuck with a locked OTP counter (CQ-12). | **P1-14** (heartbeat + auto-offline + OTP reset on re-dispatch), **P1-15** (stale-GPS label + polling), **P1-17** (exceptions board shows the stuck order with re-dispatch/override actions). |
| 3 | Mongo primary fails exactly between the DELIVERED write and the rider ledger update. | Order is DELIVERED, rider cash is missing, loyalty may be missing; nothing detects it (CQ-11). | **P1-03**: one transaction (order + ledger + loyalty); on abort nothing is written; a nightly reconciliation compares order totals to ledger deltas and alerts; **P1-19** crash-injection test. |
| 4 | An admin widens the radius to 100 km or moves the restaurant pin. | `UpdateStoreSettingsDto` accepts 1–100 km and any lat/lng, and order creation prefers the stored settings (ST-11). | **P1-04**: DTO `@Max(15)`, a service-level clamp to the code constant, the admin field disabled with "Pinned at 15 km", and a test that 16 km is rejected and a 100 km stored value is ignored at order time. Changing the radius becomes a code change + test + deploy. |
| 5 | Two orders race for the last stock unit, the last promo use and the last loyalty points. | Stock reservation is per-item round trips; promo consumption is after the order save and never refunded; loyalty is deducted before the order exists (CQ-10, PF-07). | **P1-06** (promo redemption collection + transaction + refund on cancel), **P2-03** (`bulkWrite` stock with conditional filters + compensating release), **P1-07** (loyalty is part of the order transaction, refunded on failure), **P1-19** concurrency tests. |

A sixth scenario, two browser tabs refreshing the same single-use token, is covered by the client-side lock (**P2-06**) plus refresh-family detection (**P1-13**).

### 3.6 What changes in the customer code (summary)

| File | Change | Package |
|---|---|---|
| `apps/customer/src/screens/CheckoutScreen.tsx` | shared phone validator, numeric `redeemPoints`, server quote, persisted idempotency key, red out-of-radius pin, persist name, cart-panel guard | P1-02, P1-07, P1-16, P1-21 |
| `apps/customer/src/components/GuestSignInModal.tsx` | returns the authenticated user; OTP state machine; device id | P1-01, P1-16 |
| `apps/customer/src/screens/TrackOrderScreen.tsx` | app socket, join/leave, terminal REJECTED, stale-GPS label, rating read-back | P1-15, P1-20 |
| `apps/customer/src/screens/OrdersScreen.tsx` | real page cursor | P1-20 |
| `apps/customer/src/screens/OrderDetailScreen.tsx` | read `order.rating.*`, disable the form after rating | P1-20 |
| `apps/customer/src/screens/ProductDetailScreen.tsx` | one back callback, error Retry, ConnectionBanner | P1-20 |
| `apps/customer/src/screens/menu/*`, `SearchScreen.tsx`, `HomeScreen.tsx` | shared `isSoldOut`, sold-out chips in search/home | P1-20 |
| `apps/customer/src/App.tsx` | lazy routes, one socket, `customers` room, boot gate | P1-15, P1-22, P2-06 |
| `apps/customer/src/screens/ProfileScreen.tsx` | clear cart/recent searches with a clear label; address edit | P1-16 |
