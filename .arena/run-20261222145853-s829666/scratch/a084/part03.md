---

## 4. Rider, admin and backend flows

### 4.1 Rider flow

**Goals:** a rider is either honestly online or offline, receives an offer exactly once with a TTL that matches the screen, can deliver after a re-dispatch, and ends the day with a cash ledger that matches the cash in his pocket.

1. **Sign in / resume.** Phone + password (existing argon2 + refresh rotation). *States:* wrong password → "5 attempts, wait a minute" (per IP and per identifier after P1-1); expired session → refresh or login screen; offline → "No connection" but the last route is kept. *Calls:* `POST /v1/auth/login`, `POST /v1/auth/refresh`, `GET /v1/users/me`, `GET /v1/riders/dashboard`. *Closes:* SEC-02 (a rider who forgot his password can reset it), CQ-13 (multi-tab).
2. **Go online/offline.** Toggle calls `POST /v1/riders/status`; the server records `isOnline` **and `lastSeenAt`**; a heartbeat every 60 s while the app is alive keeps it fresh; after 3 minutes with no heartbeat or GPS the server marks the rider offline (IN-10). The admin board shows the same truth. *Closes:* IN-10.
3. **Receive an offer.** The dispatch worker picks online, idle riders; the offer payload carries `expiresAt` (server time), the order summary and distance. The sheet counts down from `expiresAt`, not from a hard-coded 30 s (IN-03). *States:* expired → "Offer expired" and the order returns to the pool; app killed → FCM high-priority notification; socket down → rider list `GET /v1/orders/available` still works. *Events:* `dispatch:offer` to `user:<riderId>`, `dispatch:expired` on timeout. *Closes:* IN-03, IN-02 (push), PF-16 (no per-rider broadcast to staff).
4. **Accept.** `POST /v1/orders/:id/accept` is atomic (conditional claim, existing). Two riders tapping at once → one wins, the other gets "Someone else took it" and the sheet closes. The rider can no longer accept an expired offer. *Preserves:* the existing claim filter and the online/active-order checks.
5. **Navigate to pickup.** Map with the store pin, a call button, and the order number. *States:* GPS denied → a clear prompt and manual map; offline → cached map area if possible, otherwise a message; background → foreground service keeps the location stream (P1-7). *Calls:* `GET /v1/orders/rider/active`, rider location events `rider:location` → `rider:location:update` to `order:<id>` and the batched fleet topic. *Closes:* PF-16 (batch to admin), PF-03 (map does not re-fit on every ping).
6. **Mark picked up.** `PATCH /v1/orders/:id/status` guarded by the state machine. The customer sees `PICKED_UP` and the OTP stays visible.
7. **Deliver at the door.** Rider enters OTP + cash collected. `POST /v1/orders/:id/deliver`. *States:* wrong OTP → attempts remaining; 5 failures → admin override; cash differs → the rider sees expected vs entered before confirming; offline → a pending state that retries, never a local "delivered". *Closes:* CQ-11 (atomic finalisation), CQ-12 (counter reset on re-dispatch), CQ-09 (discrepancy visible).
8. **Failed delivery.** `DELIVERY_FAILED` with a reason; the admin sees it in an Exceptions column and re-dispatches, which resets the OTP attempts (optionally rotates the OTP) (IN-07, CQ-12).
9. **Cash ledger and settlement.** Dashboard shows unsettled cash, deliveries and fixed salary. Settlement is either a manual admin action or the signed QR: rider QR (30 min, bound to the amount and a nonce), admin preview, admin confirm, atomic `$gte` settle. *Closes:* SEC-14 (single-use/amount-bound QR), SEC-07 (separate key).
10. **Logout / app killed.** Presence goes offline after the timeout; FCM token is removed on logout (`DELETE /v1/users/me/fcm-token`).

### 4.2 Admin flow

**Goals:** the live board never hides an order that needs a human, every form saves, and the money screens show the truth.

1. **Live board.** Columns for `PLACED`, `ACCEPTED`, `PREPARING`, `READY`, `RIDER_ASSIGNED`, `PICKED_UP`, **Exceptions** (`DELIVERY_FAILED`, `REJECTED`, stale unassigned) and today's summary. The board is fed by `GET /v1/orders/active` (new, per-status limits) instead of the newest 100 orders, so an old active order cannot fall off (IN-08), and the Exceptions column gives failed deliveries an action (IN-07). Socket `order:new`/`order:status` invalidate the board; a 15 s fallback poll keeps it fresh if the socket drops.
2. **Order detail and actions.** Accept/reject with a reason, assign/unassign/redispatch, admin OTP override (with a note), cancel (admin only after rider assignment). The drawer shows the **cash discrepancy** from `order.cashDiscrepancyPaisa` (CQ-09), the status history, the address, the call links and the payment state. Every privileged action writes an `AuditLog` entry (P1-15).
3. **Dispatch.** Assign a specific rider or let the worker offer it. The board shows which rider has an offer and when it expires. Unassign returns the order to READY and emits `delivery:unassigned` (IN-06).
4. **Menu management.** Categories and items, reorder, toggle availability, stock. *Invariant:* setting a stock of 0 must not leave an item looking buyable (CQ-07), and a cancel must not re-enable an item staff disabled on purpose (CQ-08). Image upload validates magic bytes (SEC-16).
5. **Riders and cash.** Rider list with honest presence, salary (audited), unsettled cash, settlement history, QR scan dialog. Settlement is idempotent; a second scan after settling returns `alreadySettled`.
6. **Store settings.** Every field saves (CQ-01). The delivery radius is **displayed as pinned** and the DTO rejects anything above 15 km (ST-11); the restaurant coordinates are not editable from the panel (they change only in code/config). Maintenance mode, open hours, busy mode, fees and minimum order are editable with validation.
7. **Promos.** Create/edit with `usageLimit` and `perUserLimit`; the table shows the real values (CQ-02); usage is reserved and refunded with the order (CQ-10).
8. **Analytics and printing.** Revenue grouped by `deliveredAt` (CQ-24), the week label corrected (CQ-24), and the kitchen ticket print flow preserved. The date range is Asia/Karachi.
9. **Users and staff.** Create staff, suspend/reactivate. The server refuses self-suspension and the removal of the last active admin (SEC-05).

### 4.3 Backend flows

**Order state machine (keep as is):** `PLACED → ACCEPTED | REJECTED | CANCELLED`, `ACCEPTED → PREPARING | CANCELLED`, `PREPARING → READY | CANCELLED`, `READY → (rider assignment endpoints)`, `RIDER_ASSIGNED → PICKED_UP | CANCELLED (admin)`, `PICKED_UP → DELIVERY_FAILED`, and `DELIVERED` only through `POST /orders/:id/deliver` (or the admin override). Every new flow must go through it; no new status is introduced.

**Money writes (new):** `OrderService.create`, `verifyOtpAndDeliver`, `adminDeliverOverride`, cancel/reject refunds, promo consume/refund and loyalty debit/award run in a Mongo session transaction where they touch more than one document. Where a transaction is not practical (third-party calls, FCM), an `OutboxEvent` is written in the same transaction and processed by a BullMQ worker with retries and idempotent handlers. A nightly `reconciliation` job compares: order totals vs rider ledger credits vs settlements vs outstanding balance vs loyalty awarded, and writes a report that is zero-diff or alerts.

**Dispatch worker:** BullMQ `rider-dispatch`. Offer TTL is one server constant sent in the payload; timeout emits an admin alert and returns the order to the pool; no offer to an offline rider (already fixed); presence is checked against `lastSeenAt`, not only `isOnline`.

**Realtime:** Socket.IO with the Redis adapter, WebSocket preferred and polling allowed (IN-11). Rooms: `restaurant:main`, `riders:available`, `user:<id>`, `order:<id>`, plus `customers` for store-config broadcasts (IN-01). `join:order` is ownership-checked (keep), throttled and paired with a `leave:order` handler (PF-16). Fleet locations are batched every 1–2 s for the admin map instead of one emit per rider ping (PF-16).

**Auth:** JWT access (15 min) + opaque refresh rotation (7 days) with family reuse detection (SEC-06); login lockout per identifier (SEC-15); OTP HMAC with a pepper (SEC-13); settlement QR signed with its own key (SEC-07); password reset/change (SEC-02).

**Caching:** menu categories/items in Redis with 60 s TTL and invalidation on admin writes (PF-05); app config cache with a Redis pub/sub invalidation across instances (PF-08); throttler storage in Redis (PF-09); rider locations in Redis with a bounded map fallback (PF-10).

**Jobs:** dispatch timeout, FCM retries (outbox), nightly reconciliation, settlement export (later), and the stale-rider presence sweep. Queue depth and failures are exported to metrics (P1-9).

**Payments (rule):** COD remains the only method. `PaymentProvider` is an interface with a `CodProvider` implementation; a later Easypaisa/JazzCash/card provider must implement the same interface without touching the order state machine. No online payment work is in this plan's launch phases.
