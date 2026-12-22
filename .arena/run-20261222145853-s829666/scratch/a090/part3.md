---

## 4. Rider, admin and backend flows

Same style as Section 3: what exists now (from the code/review), the target behaviour, the failure cases it must survive, and the packages that do the work.

### 4.1 Dispatch (order → rider offer)

- **Now:** when an order becomes `READY`, `orders.service.ts` emits `delivery:request` to the `riders:available` room and adds a 60 s BullMQ timeout job (`rider-dispatch` queue, `apps/api/src/jobs/rider-dispatch.processor.ts`). If nobody accepts, `order:no-rider` alerts admin. Riders claim atomically with a conditional update `{ status: READY, riderId: null }`. Offers reach every online rider, with no nearest-first ordering, no per-rider queue and no shift model.
- **Target:**
  1. Keep the atomic claim (it is correct) and the BullMQ timeout.
  2. Rank candidates nearest-first using the rider's last known location (Redis) and current load (at most one active delivery), and offer in small waves (3 riders at a time) instead of broadcasting to all.
  3. Send the offer payload with an explicit `expiresAt` from the server, so every client shows the same countdown (IN-03).
  4. If a rider declines, move to the next candidate without waiting 60 s; if the queue empties, alert admin immediately with the reason.
  5. Manual assign from admin stays as the override and must be able to replace a rider who is not moving.
- **Edge cases:** rider accepts on two devices (atomic filter means one wins); rider goes offline mid-offer (offer cancelled); rider app killed (push + re-offer after timeout); no riders online (admin alert + option to call the rider); order cancelled while an offer is open (`delivery:request:cancelled`); Redis down (offer still emitted from Mongo state, timeout job skipped with a warning, admin alerted).
- **Packages:** P1-11, P3-02.

### 4.2 Offer expiry

- **Now:** server 60 s (`orders.service.ts` `expiresAt` and BullMQ `delay: 60_000`), rider sheet 30 s and auto-declines (`DeliveryRequestSheet.tsx`). A rider can dismiss at 30 s and still accept from the list for 30 s.
- **Target:** one TTL owned by the server, sent in the payload; the sheet counts down from it; the accept endpoint rejects after expiry with a clear "offer expired" response; declines are recorded per rider per order so the same rider is not re-offered the same order.
- **Edge cases:** clock skew between phone and server (countdown from `expiresAt` compared to server time returned in the payload, not device time); offer accepted at the last second (server is authoritative); app backgrounded during the countdown (push notification + list state on resume).
- **Packages:** P1-11.

### 4.3 Rider online/offline presence

- **Now:** riders join `riders:available` on socket connect; `handleDisconnect` only logs (`realtime.gateway.ts:136`), so a killed app stays "online" forever and keeps receiving pushes (IN-10).
- **Target:**
  1. Add `lastSeenAt` on the rider record, updated by socket pings and GPS.
  2. A scheduled sweep (every 60 s) marks riders offline after 3 minutes with no ping, emits `rider:status:changed` to admin and removes them from the available room.
  3. `setOnlineStatus` joins/leaves the room explicitly; a suspended rider is never in it.
  4. Admin board shows online / busy / stale (last seen) with a manual force-offline button.
- **Edge cases:** phone loses network in a lift (stale, not instantly offline); rider on a delivery with the app killed (must not be force-offlined mid-delivery; use the active-order flag); two devices for one rider (last ping wins, sockets tracked per device).
- **Packages:** P1-11.

### 4.4 Failed delivery and re-dispatch

- **Now:** `DELIVERY_FAILED → READY` clears only `riderId`; `deliveryOtpAttempts` stays, so the next rider is blocked by the `$lt: 5` filter and needs an admin override (CQ-12). Unassign emits `ORDER_STATUS` with `CANCELLED` to the old rider even though the order returns to `READY` (IN-06).
- **Target:** on failure or unassign: clear rider, reset OTP attempts, rotate the OTP (and notify the customer that the code changed), emit a dedicated `delivery:unassigned` event to the old rider and `order:status READY` to the customer, and re-enter dispatch. Admin gets an exception card with a reason and the previous rider's note. A delivery can only be marked failed with a reason from a fixed list (customer unreachable, wrong address, customer refused, other).
- **Edge cases:** rider marks failed after collecting cash (cash must stay pending and be investigated, never silently zeroed); customer cancels during re-dispatch; OTP rotated while the customer still shows the old one (push + polling refresh); repeated failures on the same order (after 3, admin must decide).
- **Packages:** P1-11, P2-04.

### 4.5 Rider cash ledger

- **Now:** `riders.module.ts` `recordDelivery` does `$inc unsettledCashPaisa` and `totalDeliveries`; delivery finalisation updates the order first and the ledger second, in separate writes (CQ-11). `payment.status` stays `collected` after settlement. The authoritative order total is credited, not the rider-entered cash, and the difference is stored as `cashDiscrepancyPaisa` on the order.
- **Target:**
  1. Order, ledger and loyalty update in one transaction (or an outbox processed idempotently with a `ledgerEntryId` unique key).
  2. Every ledger change is an immutable entry (`riderLedger` collection: riderId, orderId, type `delivery|settlement|adjustment`, amount, balanceAfter, actor, at), and the rider's `unsettledCashPaisa` is the sum (kept as a cached field with a reconciliation job).
  3. `payment.status` moves to `settled` when the cash is settled, and the settlement is linked to the orders it covers.
  4. A nightly reconciliation compares orders `DELIVERED` with cash collected against ledger entries and reports any gap.
  5. Admin and rider both see expected vs collected vs discrepancy.
- **Edge cases:** crash mid-finalisation (transaction/outbox, no half state); double delivery call (OTP consumed once, ledger entry unique); rider collects more/less cash (discrepancy recorded, settlement blocked until an admin resolves); manual adjustment (audited, never edits history); rider deleted or suspended with unsettled cash (settlement still possible).
- **Packages:** P1-04, P2-04.

### 4.6 Settlement (manual and QR)

- **Now:** admin settles with an atomic `$gte` update (`riders.module.ts:207`), which is the right primitive; QR is an HMAC token keyed with `JWT_SECRET`, 30 min TTL, no nonce (SEC-07, SEC-14); a concurrent QR settle can return 400 instead of `alreadySettled`.
- **Target:** a dedicated `SETTLEMENT_QR_SECRET` (rotatable), a `jti`/nonce per QR marked used on first settle, a QR bound to the outstanding balance at issue time (settle only the amount previewed), `alreadySettled` for races, a settlement receipt (PDF/print) and a settlement record linked to the orders covered. Manual settlement requires a reason and writes an audit entry.
- **Edge cases:** rider shows an old QR after collecting more cash (amount-bound, rejected with "balance changed, refresh QR"); double scan (nonce used); settlement larger than the balance (`$gte` filter fails safely); admin settles twice (idempotent by nonce/record).
- **Packages:** P0-03, P2-04, P2-17.

### 4.7 Admin live board and exceptions

- **Now:** `DashboardPage.tsx` fetches 100 orders and groups them client-side; `DELIVERY_FAILED` and `REJECTED` appear in no column; older active orders can fall out of the newest 100 (IN-07, IN-08). `OrderDrawer` reads the cash discrepancy from the wrong path (CQ-09).
- **Target:** a server endpoint `GET /v1/orders/board` returning active orders grouped by lane with a slim projection and a separate exceptions lane (delivery failed, unassigned > 10 min, rider stale, OTP locked, cash discrepancy, order stuck in a state > N min). The board subscribes to socket events and refetches only the changed lane; the drawer shows discrepancy, failure reason and re-dispatch actions.
- **Edge cases:** more than 100 active orders (server-side per-lane limits); a stuck order (age badge + alert); two admins acting on the same order (state machine + optimistic UI); socket disconnected (poll every 15 s and show a "live paused" chip).
- **Packages:** P2-04 (and P1-04 for the drawer discrepancy).

### 4.8 Store settings

- **Now:** `PATCH /v1/app-config` rejects the admin form because the payload sends `otpVerificationRequired` which is not in `UpdateStoreSettingsDto` (CQ-01, verified). The radius is admin-editable up to 100 km (ST-11, verified). Changes are not pushed to customers (IN-01) and the per-process cache can be stale for 15 s (PF-08).
- **Target:**
  1. One DTO, shared with the admin form via the generated client (P2-01); every field on the screen saves or is read-only.
  2. `maxDeliveryRadiusKm` is clamped to ≤ 15 km (the constant is the ceiling) and the UI explains why; a test rejects 16.
  3. Opening hours are validated in `Asia/Karachi`, with a clear "closed now" preview.
  4. A settings change emits to `restaurant:main` **and** a `customers` room, invalidates the Redis app-config cache, and writes an audit entry with before/after.
  5. Maintenance mode is a two-step confirm with a preview of what customers see.
- **Edge cases:** invalid timezone/hours (rejected with a field error); maintenance flipped while orders are active (existing orders continue, new ones blocked with a clear message); two admins saving at once (last write wins but audited); stale client config (server re-validates every order).
- **Packages:** P1-01, P2-05, P2-12.

### 4.9 Promos

- **Now:** the admin form sends `maxUses` while the DTO expects `usageLimit`, and the table displays `maxUses` (CQ-02, verified); promo consumption happens after the order save and is not rolled back on cancel (CQ-10); the per-user limit is not enforced atomically.
- **Target:** canonical `usageLimit` everywhere (form, DTO, schema, display, generated types); validation (`POST /v1/promos/validate`) returns the computed discount and the reason when it fails; consumption is an atomic conditional update inside the order transaction (`usedCount < usageLimit` and `usedBy.<user> < perUserLimit`) and is refunded on cancel/reject; the customer sees why a code failed (expired, limit reached, minimum not met).
- **Edge cases:** two orders racing for the last use (one wins); promo deactivated mid-checkout (clear error); customer cancels (use restored exactly once); promo applies to delivery fee or not (explicit rule, tested).
- **Packages:** P1-02, P1-14.

### 4.10 Analytics and reporting

- **Now:** `getTodaySummary` and `getAnalytics` group `DELIVERED` orders by `createdAt`, so an order placed before midnight and delivered after is counted on the wrong day (CQ-24); the rider earnings screen labels lifetime totals as "Week: Mon–Sun".
- **Target:** add `deliveredAt` on delivery, group revenue by it, show "orders placed" and "orders delivered" separately, use `Asia/Karachi` boundaries everywhere, and provide a CSV export reconciled with the cash ledger. Fix or remove the week label.
- **Edge cases:** DST (Pakistan has none, but the code should use the timezone library, not offsets); orders delivered without cash collected (flagged); historical backfill (`deliveredAt` = last `statusHistory` entry for `DELIVERED`).
- **Packages:** P2-16 (analytics) with the ledger reconciliation in P2-04.

### 4.11 Kitchen queue (admin/staff)

- **Now:** the state machine is explicit and correct (`order.state-machine.ts`), admin moves `PLACED → ACCEPTED → PREPARING → READY`, and the board shows the queue. KOT printing is browser-based.
- **Target:** keep the machine; add a "kitchen ticket" that prints on `ACCEPTED`, an audible alert that works after a user gesture (documented), a per-order prep timer with an overdue badge, and a reject-with-reason flow that refunds stock, points and promo.
- **Edge cases:** reject after stock reserved (refund), reject after rider assigned (unassign + notify rider), printer offline (fallback to the on-screen ticket + retry).
- **Packages:** P3-04 (printer), with reject/refund in P1-14.

### 4.12 Backend resilience

- **Now:** Redis is optional for the API (good), health checks report DB and Redis, graceful shutdown is enabled, the socket adapter is wired, but the server only accepts WebSocket (IN-11) and binds a pointless secondary port (PF-14).
- **Target:** polling fallback enabled; one public port; the health endpoint reports version, uptime and dependency latency; a `/v1/health/ready` for deploy gates; the API tolerates Redis loss for non-dispatch paths (already partly true) and reconnects the adapter; graceful shutdown drains sockets and the queue.
- **Edge cases:** Redis restart (adapter reconnects, in-memory rider location fallback), Mongo failover (driver retries, health goes 503), deploy during an active order (socket reconnect + snapshot).
- **Packages:** P1-11, P2-13.
