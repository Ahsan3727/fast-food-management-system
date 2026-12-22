---

## 4. Rider, admin and backend flows

Same template as section 3: what the person sees, the states, what runs behind it, the problems closed and the acceptance test.

### 4.1 Rider app

#### R-1 Sign in and go online

**Rider sees.** Login with phone/password, then a two-state switch: "You are offline" or "You are online and receiving orders". Going online shows the current shift's deliveries, unsettled cash and the fixed salary summary.

**States.** Wrong password, suspended account (clear message), offline, online, reconnecting, GPS permission denied (offers Settings), background location denied (explains that deliveries cannot be accepted without it).

**Behind it.** `POST /v1/auth/login`, `POST /v1/auth/refresh`, `POST /v1/riders/status { isOnline }`, socket join/leave of `riders:available`, `GET /v1/riders/dashboard`, FCM token registration, `@capacitor-community/background-geolocation` watcher. Presence is written to `lastSeenAt` on every socket ping or GPS update.

**Problems closed.** IN-10 (stale presence), IN-02 (push), ST-04 (Gradle/Firebase), PF-10 (location map bounded).

**Acceptance.** Kill the rider app: within 3 minutes the admin sees the rider as offline and dispatch stops offering to them. Go online with the app killed: an FCM push wakes the app for a new offer.

#### R-2 Receive an offer

**Rider sees.** A full-screen offer sheet: pickup address, delivery pin and short address, distance to pickup and to the customer, item count, COD amount to collect, and a countdown. Decline or Accept.

**States.** Countdown from the server's `expiresAt`, expired (sheet closes with "Offer expired"), already taken ("Another rider accepted this order"), no GPS (accept disabled until a location is available), offline, reconnecting.

**Behind it.** `delivery:request` event with `expiresAt` (one constant, 45 s, shared by the server timeout and the UI), BullMQ `rider-dispatch` timeout, `POST /v1/orders/:id/accept` (atomic `{ status: READY, riderId: null }` claim, online check, no other active order).

**Problems closed.** IN-03 (TTL mismatch), CQ-12 (counter reset comes with re-dispatch), PF-16 (only one offer per rider).

**Acceptance.** The countdown always equals the server deadline. Two riders accepting at once: exactly one gets the order, the other sees a friendly "just taken" message.

#### R-3 Pickup and navigate

**Rider sees.** Active order card, pickup details, a map with the restaurant and the delivery pin, "Slide to confirm pickup".

**States.** No active order, navigation unavailable (open the platform maps app), order cancelled while riding (terminal card), location stale.

**Behind it.** `GET /v1/orders/rider/active`, `PATCH /v1/orders/:id/status` (`RIDER_ASSIGNED → PICKED_UP`), `rider:location` emits every ~4 s while assigned.

**Acceptance.** The rider's pin is visible on the customer's map within 500 ms of an update, and the customer's exact address is only revealed after acceptance.

#### R-4 Deliver with OTP and cash

**Rider sees.** The amount to collect (server total), a cash input, the 6-digit OTP keypad, and "Complete delivery". Wrong codes show attempts remaining. A cash shortage shows "Collect Rs. X more" or requires a reason.

**States.** Wrong OTP, locked, network error (the delivery is retried with the same order id and is idempotent), already delivered, cash mismatch recorded.

**Behind it.** `POST /v1/orders/:id/deliver { otp, cashCollectedPaisa }` → the transaction in step 9, then `order:status` to the customer, admin and rider, and a ledger update.

**Acceptance.** A double tap never credits the ledger twice. The rider's unsettled balance always equals the sum of delivered orders minus settlements (proved by the reconciliation report).

#### R-5 Cash ledger and settlement

**Rider sees.** Unsettled cash, deliveries, fixed salary, settlement history, and a settlement QR valid for 30 minutes.

**States.** QR expired (refresh), already settled, admin offline, disputed amount.

**Behind it.** `GET /v1/riders/dashboard`, `GET /v1/riders/settlement-qr`, admin `POST /v1/riders/settlement-qr/preview` and `/settle`, or `POST /v1/riders/:userId/settle`. The QR is signed with a dedicated `SETTLEMENT_QR_SECRET`, carries a `jti`, and the settlement is one atomic `$gte` deduction that also writes `PaymentStatus.SETTLED` on the covered orders.

**Problems closed.** SEC-07 (separate key), SEC-14 (single-use QR), CQ-24 (settlement history is dated correctly in the admin UI).

**Acceptance.** A re-scanned QR after settlement returns `alreadySettled: true` (not a 400). A tampered QR is rejected. The rider's dashboard and the admin ledger agree to the paisa.

#### R-6 Failed delivery and re-dispatch

**Rider sees.** "Mark failed" with reasons (customer unreachable, wrong address, refused). After that the order leaves the rider's screen and the cash is untouched.

**Behind it.** `PICKED_UP → DELIVERY_FAILED`, then admin options: re-dispatch (`DELIVERY_FAILED → READY`, resetting `deliveryOtpAttempts` and emitting `delivery:unassigned` to the old rider), cancel with a reason, or an override delivery with an audit record.

**Problems closed.** IN-06 (the old rider gets a truthful event, not a fake CANCELLED), CQ-12.

**Acceptance.** A re-dispatched order can be delivered by a new rider without an admin OTP override.

### 4.2 Admin panel

#### A-1 Live order board

**Admin sees.** Columns for new, accepted, preparing, ready, assigned, in transit, plus an **Exceptions** column for `DELIVERY_FAILED`, unassigned-ready orders older than N minutes, and orders with cash discrepancies. Each card shows the age, total, customer, rider and a clear next action. A chime and a browser notification fire for new orders (with the known Chrome audio caveat handled by a one-time "Enable sound" button).

**States.** Loading, error, empty per column, socket disconnected ("Board may be stale"), stale order highlight.

**Behind it.** A **[new]** server-side active query `GET /v1/orders?status=active&limit=…` per status (or one endpoint returning all active orders grouped), socket `order:new` and `order:status`, no client-side slicing of the newest 100.

**Problems closed.** IN-07 (failed deliveries vanish), IN-08 (active order falls out of the newest 100), PF-06 (light board DTO).

**Acceptance.** With 5,000 historical orders, the board still shows every active order. A failed delivery appears in Exceptions within one second.

#### A-2 Order drawer and kitchen transitions

**Admin sees.** Full order: items, notes (never hidden), customer, address, pin, payment, status history, rider, cash discrepancy, and the allowed next actions (`Accept`, `Reject`, `Start preparing`, `Ready`, `Assign rider`, `Unassign`, `Re-dispatch`, `Cancel`, `Override delivery`). Every destructive action needs a reason.

**States.** Loading, stale (another staff member changed it: the action returns 409 and the drawer refreshes), optimistic update then rollback on error.

**Behind it.** `PATCH /v1/orders/:id/status` guarded by the state machine, `POST /v1/orders/:id/assign-rider`, unassign/re-dispatch endpoints, `POST /v1/orders/:id/admin-deliver-override` (audited), `GET /v1/orders/:id`.

**Acceptance.** No order can reach a state with no available action. A 409 never leaves the drawer showing a wrong status.

#### A-3 Riders and presence

**Admin sees.** Each rider's online/offline state with the last heartbeat, active order, unsettled cash, fixed salary, settlement history and actions (settle, salary, suspend).

**Problems closed.** IN-10, SEC-05 (cannot suspend yourself or the last admin), SEC-09 (audit trail).

**Acceptance.** A rider whose app died shows "offline (last seen 3 min ago)" and is not offered orders.

#### A-4 Store settings and promos

**Admin sees.** Every setting that the API actually accepts: store identity, open/closed, hours, busy mode, delivery fee, free-delivery threshold, minimum order, active COD cap, prep time, loyalty rates, maintenance mode, and the **radius shown read-only at 15 km** with the explanation that widening it is a business change, not a setting. Promo creation shows the real usage limit and used count.

**Problems closed.** CQ-01, CQ-02, ST-11.

**Acceptance.** Every field on the page saves (200) and survives a reload. A payload with 16 km is rejected by a controller test. Creating a capped promo works and the table shows "3 / 10 used".

#### A-5 Menu, customers, staff, analytics

**Admin sees.** Menu CRUD with images and stock, customers with suspension, staff/admin accounts with roles, and analytics (revenue by delivery day in Asia/Karachi, hours, payment mix, top items). Revenue is attributed to `deliveredAt`, not `createdAt`.

**Problems closed.** CQ-24, CQ-23 (duplicate menu route removed), plus the small admin gaps noted in the review.

**Acceptance.** An order placed at 23:50 and delivered at 00:10 counts on the delivery day. A staff member can edit the menu (the backend already allows it).

### 4.3 Backend flows

#### B-1 Order creation (`POST /v1/orders`)

The single transaction: validate customer and blocklist; enforce the 2-active-COD cap; price the cart from the database (never client prices); validate the promo and points; check the kitchen queue; reserve stock with a conditional `bulkWrite`; debit loyalty; increment `order_counters`; save the order; consume the promo; write the outbox row. After commit, publish events and return `201` with the order. The quote token is compared before writing.

**Failure behaviour.** Any error rolls the whole thing back; no half-order exists. A duplicate key on idempotency returns the existing order. A stock failure names the item.

#### B-2 Dispatch (`READY` → offer → accept)

`READY` writes the status, enqueues a 45 s BullMQ timeout, emits `delivery:request` to `riders:available` (online riders only) and sends FCM. Accept is an atomic findOneAndUpdate; timeout emits `order:no-rider` to the admin. Any rider list is filtered by presence.

#### B-3 Delivery finalisation

As specified in 3.9: one transaction (order, ledger, loyalty, outbox), then idempotent side effects (socket, FCM, analytics). A nightly job compares, per rider, delivered order totals vs ledger and reports any mismatch to the admin; a second job re-drives stuck outbox rows.

#### B-4 Settlement

Atomic `$gte` deduction, settlement record, covered orders marked `settled`, audit log, and a single-use signed QR with its own secret.

#### B-5 Real-time layer

Socket.IO with the Redis adapter, polling fallback enabled, JWT refreshed on reconnect, rooms `user:<id>`, `restaurant:main`, `riders:available`, `order:<id>`. A `join:order` throttle, room leave when a tracking screen unmounts, one batched fleet snapshot every 1–2 s for the admin map, and a `order:status` payload carrying `statusVersion`.

**Problems closed.** PF-16, IN-11, IN-01.

#### B-6 Auth

Access 15 min, refresh 7 days, single-use rotation, family/jti tracking with reuse detection (a reused token revokes the family and alerts), password change/reset, account lockout by identifier, HMAC-peppered OTP storage, and no last-admin self-lockout.

**Problems closed.** SEC-02, SEC-05, SEC-06, SEC-13, SEC-15.

#### B-7 Store config and cache

`GET /v1/app-config` served from a Redis cache with explicit invalidation on write and a broadcast to all customer sockets. The app-config cache is no longer per-process with a blind 15 s TTL.

**Problems closed.** IN-01, PF-08.
