## 4. Rider, admin and backend flows

The customer journey only works if the three internal apps and the backend handle the exceptions correctly. Each flow below is written to the same standard as section 3: normal path, every failure state, the calls and events involved, and the findings it closes.

### 4.1 Dispatch and offer expiry

**Normal path:** the kitchen moves an order to READY. The API emits `delivery:request` to the `riders:available` room with `orderId`, `orderNumber`, `totalPaisa`, `itemCount`, `pickupAddress`, `restaurantLat/Lng`, `deliveryAddress.{lat,lng}` and **`expiresAt` from the server** (60 s). It sends FCM to online riders and enqueues a BullMQ delayed job for the same 60 s. The first rider to accept wins an atomic `findOneAndUpdate({ _id, status: READY, riderId: null })`; everyone else gets `delivery:request:cancelled`.

**Failure states:**
- *No rider accepts in 60 s:* the worker emits `order:no-rider` to `restaurant:main`; the order stays READY and appears in the admin exceptions with an audible escalation. Staff can assign a rider manually.
- *Offer sheet dismissed:* the rider sees the same countdown as the server (derived from `expiresAt`, not a hard-coded 30 s). A decline is recorded with a reason, and the same order is not re-offered to that rider for 10 minutes.
- *Rider accepts from the available list after the sheet expired:* the atomic claim rejects it with "Order already taken or not available", and the app clears the stale card.
- *Redis is down:* `dispatchQueue.add` is already wrapped and logs; the offer still goes out over sockets and the admin can assign manually. The worker is a timeout aid, not the source of truth.
- *Admin assigns a rider while the offer is open:* the offer is cancelled to all riders first, then the assignment is written.

**Calls and events:** `POST /v1/orders/:id/accept`, `POST /v1/orders/:id/assign-rider`, `POST /v1/orders/:id/decline` (new, records the reason), `delivery:request`, `delivery:request:cancelled`, `delivery:unassigned`, `order:no-rider`, FCM `DELIVERY_REQUEST`.

**Problems closed:** IN-03 (30 s vs 60 s), IN-10 (offers to dead apps), CQ-12 (OTP counter on re-dispatch), PF-11 (paid Redis), part of PF-16 (fan-out).

### 4.2 Rider online/offline presence

**Normal path:** a rider toggles online in the rider app. `POST /v1/riders/status` writes `isOnline` on the rider record, joins or leaves `riders:available`, and the admin fleet view updates.

**Failure states:**
- *App killed, phone dead or network gone:* the rider has a `lastSeenAt` updated by a 60 s heartbeat (socket ping or a lightweight `POST /v1/riders/heartbeat`). A scheduled job marks riders offline after 5 minutes without a heartbeat or GPS update and emits `riders:presence` to `restaurant:main`. Dispatch stops offering them orders.
- *Duplicate socket connections:* the rider is in the room once; leaving is idempotent.
- *Suspended rider:* cannot go online and is removed from the room immediately.
- *Admin view:* shows online, offline and "last seen 4 min ago" instead of a binary lie.

**Calls and events:** `POST /v1/riders/status`, `POST /v1/riders/heartbeat`, `riders:presence`, `syncRiderAvailabilityRoom()`.

**Problems closed:** IN-10, part of IN-09 (one socket), PF-10 (unbounded in-memory locations).

### 4.3 Failed delivery and re-dispatch

**Normal path:** a rider cannot complete a delivery (customer unreachable, wrong address, refused cash). The rider marks DELIVERY_FAILED with a reason, and the order moves to an **Exceptions** column in the admin board with a red timer.

**Admin actions:** re-dispatch (order returns to READY, riderId cleared, `deliveryOtpAttempts` reset, OTP rotated), unassign before pickup (RIDER_ASSIGNED → READY with a `delivery:unassigned` event to the old rider, not a fake CANCELLED), cancel with a reason, or complete by override after verifying the situation (audited).

**Failure states:**
- *The old rider app receives a CANCELLED event and navigates away:* fixed by the dedicated event with a message.
- *Re-dispatch keeps a locked OTP counter:* fixed by the reset and rotation.
- *The order disappears from the board:* fixed by the exception column and per-status queries.
- *Admin override abused:* every override writes an audit record with actor, amount and note.

**Calls and events:** `PATCH /v1/orders/:id/status` (DELIVERY_FAILED), `POST /v1/orders/:id/unassign-rider` (exists), `POST /v1/orders/:id/admin-deliver-override`, `delivery:unassigned`, `order:status`.

**Problems closed:** CQ-12, IN-06, IN-07, and the unrecoverable-state family from the earlier audit (H5, mostly fixed already).

### 4.4 Cash ledger

**The rule:** the rider's unsettled cash is increased by the **order's authoritative total**, never by the amount the rider types. The rider's typed amount is recorded for reconciliation only.

**Target implementation:** the delivery write (order → DELIVERED, `deliveredAt`, payment collected), the rider ledger `$inc`, the loyalty credit and the audit record run in one Mongo transaction. If anything fails, nothing is committed and the rider sees an error with a retry; the order is not left delivered without cash. After commit, notifications are sent via an outbox record so a replay customer can be told again without double-crediting.

**Failure states and controls:**
- *Crash between writes:* impossible after the transaction; today the integration test with an injected failure proves it.
- *Cash collected ≠ total:* `cashDiscrepancyPaisa` is stored on the order and shown in the admin order drawer and the settlement dialog with expected vs collected.
- *Ledger drift:* a nightly reconciliation job compares, per rider, `sum(DELIVERED order totals) − settled cash` against `riders.unsettledCashPaisa` and alerts on any mismatch above 0 paisa; a report is written for the admin.
- *Duplicate delivery call:* the OTP conditional update plus the delivery status guard makes the second call a 409, and the ledger is credited once.

**Calls and events:** `POST /v1/orders/:id/deliver`, `GET /v1/riders/dashboard`, `POST /v1/orders/:id/admin-deliver-override`, `order:status` DELIVERED.

**Problems closed:** CQ-11, CQ-09, and part of SEC-03 (the ledger is the business record that must be backed up).

### 4.5 Settlement

**Normal path:** the rider opens Settlement QR. The server returns a short-lived signed token containing the rider, the expiry and a single-use nonce `jti`. The admin scans or pastes it, previews (rider name, outstanding amount), and confirms. The server settles the exact outstanding balance atomically with a `$gte` guard, writes a settlement record with the admin id, the amount and the time, marks the nonce used, updates the orders' payment status to SETTLED, and returns the new balance.

**Failure states:**
- *Double tap:* the second call returns `alreadySettled: true` with the new balance instead of a 400.
- *Expired/tampered QR:* rejected with a clear message.
- *Nonce reused within 30 minutes:* rejected.
- *Settlement while new cash is arriving:* the `$gte` guard prevents settling more than the balance; the remainder stays outstanding.
- *Different secret rotation:* rotating the settlement secret invalidates old QR codes without logging every user out.

**Calls and events:** `GET /v1/riders/settlement-qr`, `POST /v1/riders/settlement-qr/preview`, `POST /v1/riders/settlement-qr/settle`, `POST /v1/riders/:userId/settle`, `GET /v1/riders/:userId/settlements`.

**Problems closed:** SEC-07, SEC-14, the `PaymentStatus.SETTLED` gap noted in the audit, and the concurrent-settle 400.

### 4.6 Live board exceptions

**Normal path:** the admin board groups orders by status from a server query, with a light projection (order number, status, total, customer name, rider, age) and 15 s refetch plus socket invalidation. It never loads full order documents for 100 rows.

**Columns and exceptions:** PLACED, ACCEPTED/PREPARING (kitchen), READY (unassigned + offer countdown), RIDER_ASSIGNED/PICKED_UP, **DELIVERY_FAILED**, **REJECTED**, and stale unassigned READY over 10 minutes. Each exception card has the action (re-dispatch, assign, cancel, open drawer). The board is independent of history size because each active status is queried with its own limit.

**Failure states:**
- *An active order older than the newest 100:* still visible because the query is by status, not "newest 100".
- *Realtime drops:* 15 s polling keeps the board current.
- *KOT printing:* the order ticket prints to 80 mm, with a retry and a clear browser error when the printer dialog is blocked.

**Calls and events:** `GET /v1/orders/active` (new, grouped), `GET /v1/orders?status=`, `order:new`, `order:status`, `order:no-rider`, `riders:presence`.

**Problems closed:** IN-07, IN-08, PF-06.

### 4.7 Store settings

**Normal path:** an admin opens Store & Promos, changes fees, hours, busy mode, maintenance, loyalty or the closed reason, and saves. Every field in the form is in the DTO, so the save succeeds. The new public config is pushed to admin and customer sockets and cached for at most 15 s per API instance.

**Rules:**
- The delivery radius is **pinned at 15 km**: the DTO accepts at most 15 (`@Max(MAX_DELIVERY_RADIUS_KM)`), the admin shows the pinned value, and the server rejects 16 km with 400. The restaurant coordinates stay editable only for a genuine move and are displayed with a warning.
- `otpVerificationRequired` is derived from provider configuration and is shown read-only in the form (removing CQ-01 rather than inventing a stored override).
- Maintenance mode gates all customer browsing; closed-hours block order creation; busy mode only adds ETA minutes.

**Failure states:** validation error (field-level message), save conflict (reload), stale other instance (Redis invalidation channel), customer app offline (last cached config plus the order-time rejection).

**Calls and events:** `PATCH /v1/app-config`, `GET /v1/app-config`, `store:config:updated` (to customers too), Redis `config:invalidate`.

**Problems closed:** CQ-01, ST-11, IN-01, PF-08, customer problem #7.

### 4.8 Promos

**Normal path:** an admin creates a promo with code, discount type/value, minimum order, usage limit, per-user limit and expiry. The form, the DTO and the schema all use `usageLimit`. The table shows used/limit from the same field. A customer applies it at checkout after sign-in (the validate endpoint stays authenticated so per-user limits are real), and the discount appears in the server quote.

**Failure states:**
- *Race on the last use:* `consume` runs in the order transaction with a filter on `usedCount < usageLimit` and the per-user count via `$expr`.
- *Order cancelled/rejected:* the promo use is refunded.
- *Expired/inactive:* a clear message, no silent removal.
- *Guest before sign-in:* Apply triggers sign-in first.
- *Admin edits a promo:* the table refreshes from the same field names.

**Calls and events:** `POST /v1/promos/validate`, `POST /v1/promos`, `PATCH /v1/promos/:id`, `DELETE /v1/promos/:id`, `GET /v1/promos`.

**Problems closed:** CQ-02, CQ-10, CQ-28 (naming), customer problem #3.

### 4.9 Analytics

**Normal path:** the dashboard shows today's orders, delivered count, revenue, active orders and average order value in PKT; the analytics page shows the revenue trend, status breakdown, hourly orders, top items and ratings for 1–365 days.

**Rules:** revenue is grouped by `deliveredAt` (new timestamp written on delivery), not `createdAt`, so an order placed at 23:50 and delivered at 00:10 belongs to the delivery day. All aggregation uses `Asia/Karachi`. The admin labels "lifetime" correctly or removes the week label on the rider earnings screen.

**Failure states:** an empty day shows zero, not a gap; a large range is capped at 365 days; the board no longer computes revenue in the browser from 100 rows.

**Calls and events:** `GET /v1/orders/today-summary` (existing), `GET /v1/orders/analytics?days=`.

**Problems closed:** CQ-24, the audit's browser-timezone revenue item.

### 4.10 Backend platform flows

**Auth and roles.** Access JWT 15 minutes, refresh token 7 days, opaque, hashed, single-use, rotated, in a family that is revoked on reuse. Roles: customer, rider, staff, admin. The JWT strategy re-reads the user on every request, so suspension is immediate. Device trust for customers, OTP for a new device, change/reset password for staff and riders. Admin cannot suspend themselves or the last admin.

**Money invariants.** Integer paisa everywhere; the server re-prices the cart; the quote endpoint and the order endpoint share one pricing function; the rider collects the order total; the ledger credits the order total; a discrepancy is recorded, never hidden.

**Order state machine.** The existing state machine stays the single authority. DELIVERED is reachable only through the OTP delivery endpoint or the audited admin override. Re-dispatch and unassign are explicit transitions with their own events.

**OTP.** Six digits generated with `crypto.randomInt`, stored as an HMAC with a server pepper, five attempts, reset and rotated on re-dispatch, admin override audited. The customer never sees the rider's input attempts, only the code.

**Sockets.** JWT handshake with a live DB check; rooms `user:<id>`, `order:<id>`, `restaurant:main`, `riders:available`, `customers`; polling fallback enabled; `join:order` ownership-checked and throttled; `leave:order` on unmount; Redis adapter when configured; fleet updates batched to at most 1/s.

**Jobs and queues.** BullMQ on paid Redis: dispatch timeout, FCM retries, ledger reconciliation (nightly), settlement export (on demand), stale-rider presence sweep (every minute), app-config cache invalidation via pub/sub.

**Rate limits.** Redis-backed storage so limits are global across instances and survive restarts: auth 5/min and 30/hour per IP plus a per-identifier backoff, order create 10/min per user, OTP request 1/min and 5/hour per phone, promo validate 20/min per user.

**Idempotency.** Unique partial index `(customerId, idempotencyKey)`; the key is derived from a payload signature and persisted in `sessionStorage` for 30 minutes; a retry returns the existing order with 200/201.

**Logging.** pino JSON with request id, route, status, duration and user id; phone, address, token and password fields redacted; Sentry captures 5xx with the request id.

### 4.11 Admin permissions and audit

| Action | Admin | Staff | Rider | Customer |
|---|---|---|---|---|
| View all orders / board | yes | yes | own only | own only |
| Change order status | yes | yes | assigned delivery steps | cancel while PLACED |
| Assign / unassign rider | yes | yes | accept only | no |
| Admin OTP override | yes | no | no | no |
| Store settings | yes (radius pinned) | limited non-admin fields | no | no |
| Create staff / riders | yes | no | no | no |
| Suspend users | yes (not self, not last admin) | no | no | no |
| Settle cash / edit salary | yes | no | see own | no |
| Create promos | yes | no | no | no |

Every privileged action writes an append-only `AuditLog` record `{ actorId, action, targetId, before, after, at, ip }`: salary change, staff creation, suspension/reactivation, settlement, store-settings update, promo create/update, admin delivery override. The admin has a read-only audit page with a date/actor filter. This closes SEC-09 and makes an insider incident reconstructable.
