
---

## 4. Rider, admin and backend flows

The customer promise in section 3 only holds if the other three surfaces are equally honest. These are the target flows at the same level of detail.

### 4.1 Dispatch and the offer lifecycle

**Today.** On `READY` the API emits `delivery:request` to the `riders:available` room, sends FCM, and queues a BullMQ timeout (`orders.service.ts:1271`, `1292-1298`). The server's offer lives 60 s and the BullMQ job waits 60 s; the rider sheet counts down from 30 s and auto-declines at zero (`DeliveryRequestSheet.tsx:31-32`, `72-87`). A rider who dismisses can still accept from the list for another 30 s, and the admin is only warned at 60 s (IN-03).

**Target.**
- **One TTL, owned by the server.** The `delivery:request` payload carries `expiresAt` and `offerId`. The sheet renders the countdown from that timestamp (clock-skew safe: use the server time in the payload), never from a local constant. The BullMQ timeout is `TTL + 5 s` so the admin alert fires after the offer really expired.
- **One offer per rider, tracked.** A rider who declines is recorded (`declinedBy` on the dispatch attempt) and not re-offered the same order for 10 minutes. The offer is a small state machine (`OFFERED → ACCEPTED | DECLINED | EXPIRED | CANCELLED`) with a unique index on `(orderId, riderId, attempt)`.
- **Dispatch picks the right riders.** Only riders whose user record is online, active and not suspended, with no active delivery, and whose `lastSeenAt` is fresh (4.2) receive the offer. Nearest idle rider first once the fleet map gives reliable coordinates; until then, all eligible riders with fair rotation.
- **No offer is lost.** If Redis/BullMQ is down, the order stays `READY` and the admin board shows it in "Waiting for rider" with the age; the in-process fallback timer still expires the offer. The admin can always assign manually.
- **Admin visibility.** "No rider accepted after 60 s" is an alert row on the board, with Assign rider, Increase radius? (no — radius is fixed), Call riders, and Cancel. A persistent sound/chime escalation until acknowledged (browser audio unlocked by the first interaction).

**Files.** `apps/api/src/jobs/rider-dispatch.processor.ts`, `apps/api/src/modules/orders/orders.service.ts` (dispatch section), `apps/api/src/realtime/realtime.gateway.ts`, `apps/rider/src/components/DeliveryRequestSheet.tsx`, `apps/rider/src/screens/DashboardScreen.tsx`, `apps/admin/src/pages/DashboardPage.tsx`.

**Problems closed.** IN-03, IN-06, IN-10 (partly), and the "offer lost" class.

### 4.2 Rider online/offline and presence

**Today.** `POST /riders/status` updates the user and rider records and syncs the `riders:available` room (`riders.module.ts:104-117`). But nothing marks a rider offline when the app is killed or the network drops: `handleDisconnect` only logs (`realtime.gateway.ts:136-138`), so the admin sees them online and dispatch keeps pushing (IN-10).

**Target.**
- **Heartbeat.** The rider app sends a heartbeat every 30 s (socket `rider:heartbeat` or a lightweight HTTP call) and on reconnect; the server writes `lastSeenAt` in Redis with a 90 s TTL and mirrors it to the rider record every minute.
- **Automatic offline.** A scheduled sweep (BullMQ repeatable job or `@nestjs/schedule`) marks a rider offline when `lastSeenAt` is older than 90 s and they have no active order; if they have an active order, they stay "on delivery" and the admin is warned instead. Manual online/offline still wins.
- **Room correctness.** The `riders:available` room is joined only while online and left on offline/disconnect (already wired for status changes via `syncRiderAvailabilityRoom`; extend it to the sweep).
- **Grace on reconnect.** A network blip shorter than 90 s does not flip the rider offline.
- **Admin fleet list** shows Online (green, last seen), On delivery (amber), Offline (grey), and Stale (orange) with a last-seen age.

**Files.** `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/redis/redis.service.ts`, `apps/rider/src/App.tsx`, `apps/rider/src/lib/socket.ts`, `apps/admin/src/pages/RidersPage.tsx`.

**Problems closed.** IN-10.

### 4.3 Accept, pickup, failed delivery, re-dispatch

**Today.** Accept is atomic (`{ status: READY, riderId: null }`, `orders.service.ts:790-801`) and checks online + no active job (`769-788`). Re-dispatch from `DELIVERY_FAILED → READY` clears `riderId` but not `deliveryOtpAttempts` (`orders.service.ts:596-599`), so the new rider can be locked out (CQ-12). Unassigning emits `ORDER_STATUS` with `CANCELLED` to the old rider although the order returns to `READY` (IN-06). A failed delivery disappears from the board (IN-07).

**Target.**
- **Accept:** first rider wins; the loser gets a friendly "already taken" and the offer is removed everywhere.
- **Pickup:** the rider slides to confirm `PICKED_UP`; the customer sees "On the way" and the rider map starts.
- **Failed delivery:** the rider must pick a reason (customer unreachable, wrong address, refused, cash issue). The order moves to `DELIVERY_FAILED`, stays on the board in an **Exceptions** column, and the customer is notified with a next step. Stock and cash stay untouched.
- **Re-dispatch:** admin selects "Return to kitchen / re-dispatch". The order goes `DELIVERY_FAILED → READY`, `riderId` is cleared, **`deliveryOtpAttempts` is reset to 0**, and the OTP is rotated (the customer sees the new code after a refetch; the old rider can never complete it). A statusHistory note records the reason and the admin.
- **Unassign:** a dedicated `delivery:unassigned` event (or `order:status` with `READY` and a message) goes to the old rider; never `CANCELLED`.
- **Admin override:** completing a delivery after 5 bad OTPs is possible with a note, writes an audit entry, and records the discrepancy like a normal delivery.

**Files.** `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/orders/order.state-machine.ts`, `apps/api/src/modules/orders/orders.controller.ts`, `apps/rider/src/screens/OrderAssignedScreen.tsx`, `apps/admin/src/components/OrderDrawer.tsx`, `apps/admin/src/pages/DashboardPage.tsx`, `apps/customer/src/screens/TrackOrderScreen.tsx`.

**Problems closed.** CQ-12, IN-06, IN-07, CP #11.

### 4.4 Cash ledger and settlement

**Today.** On delivery the rider ledger is credited with the authoritative order total (`riders.module.ts:148-154`), settlement uses a `$gte` conditional `$inc` (`200-226`), and the QR is HMAC-signed with `JWT_SECRET`, 30-minute TTL, no single-use nonce (SEC-07, SEC-14). The order is marked delivered before the ledger write (CQ-11), the discrepancy is written but not shown (CQ-09), and `payment.status` becomes `settled` only when the whole rider balance reaches zero.

**Target.**
- **One ledger entry per order.** A `riderLedger` collection (or an array with a unique `orderId`) records `{ riderId, orderId, type: DELIVERY | SETTLEMENT | ADJUSTMENT, amountPaisa, at, by }` with a unique index on `(orderId, type)`. Retrying finalisation cannot double-credit, and the balance is always the sum of entries.
- **Atomic delivery.** The order `DELIVERED` write, the ledger entry and the loyalty award commit in one Mongo transaction (Atlas replica set), or through an outbox record written in the same update. Socket/push emits happen after commit.
- **Visible discrepancy.** The admin drawer reads `order.cashDiscrepancyPaisa` (top-level) and shows expected vs collected vs difference in red. A daily report lists all non-zero discrepancies.
- **Settlement.** `SETTLEMENT_QR_SECRET` (separate from JWT), a `jti` nonce stored and marked used, and the amount bound into the token. A double scan returns `alreadySettled: true`. Settlement entries are in the ledger, so the history and the balance always agree.
- **Reconciliation job.** Nightly: for every delivered COD order, `order.totalPaisa` = ledger credit; `rider.unsettledCashPaisa` = sum of unsettled entries; the report is emailed/alerted if not.
- **Payout status.** When a rider's balance is settled, the covered orders move from `payment.status: collected` to `settled` (already attempted in `riders.module.ts:228-243`; make it part of the same atomic operation).

**Files.** `apps/api/src/modules/riders/riders.module.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/orders/order.schema.ts`, `apps/admin/src/components/OrderDrawer.tsx`, `apps/admin/src/components/ui/SettleDialog.tsx`, `apps/admin/src/components/ui/ScanSettlementDialog.tsx`, `apps/rider/src/screens/EarningsScreen.tsx`.

**Problems closed.** CQ-09, CQ-11, SEC-07, SEC-14.

### 4.5 The live board and exceptions

**Today.** `DashboardPage` fetches 100 orders and groups them client-side; `PLACED`, kitchen, `READY` and transit get columns, but `DELIVERY_FAILED` and `REJECTED` appear nowhere (IN-07); an older active order can fall out of the newest 100 (IN-08); each refresh downloads full order documents (PF-06).

**Target.**
- **Server-side active query.** `GET /orders/active` returns one small board DTO per active order (id, number, status, age, customer name, rider name, total, flags) grouped by bucket; the board never depends on history size.
- **Exceptions column** for `DELIVERY_FAILED`, stuck `PLACED` > 10 min, `READY` > 15 min with no rider, `RIDER_ASSIGNED` > 45 min without movement, and orders with a cash discrepancy. Each row has the next action (assign, unassign, re-dispatch, cancel, override) and an age colour.
- **Aging and alarms.** Every card shows the age; the header shows counts and the oldest order. A chime escalates for unaccepted orders until acknowledged.
- **Projections.** The board endpoint selects only board fields; the drawer fetches the full order on demand.
- **Watchdog job.** Every minute, flag stale orders (same rules) into an alert log and emit `order:stale` to `restaurant:main`; nothing active is ever invisible.

**Files.** `apps/admin/src/pages/DashboardPage.tsx`, `apps/admin/src/components/OrderDrawer.tsx`, `apps/api/src/modules/orders/orders.controller.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/realtime/realtime.gateway.ts`.

**Problems closed.** IN-07, IN-08, PF-06.

### 4.6 Store settings, hours and maintenance

**Today.** Every admin save on the Store & Promos page fails with HTTP 400 because the form sends `otpVerificationRequired` and the DTO forbids unknown fields (CQ-01). The 15 km rule is admin-editable up to 100 km (ST-11). The customer app does not receive settings updates over the socket (IN-01), and changes can be stale for 15 s across API instances (PF-08).

**Target.**
- **The form saves.** `otpVerificationRequired` becomes a real `StoreSettings` field and DTO field (it drives `isOtpRequired()`), or it is removed from the payload and shown read-only. A controller test with the real `ValidationPipe` covers every field on the page.
- **The radius is pinned.** The DTO uses `@Max(MAX_DELIVERY_RADIUS_KM)` (15) and the service clamps; a 16 km payload returns 400. The admin UI shows "15 km (fixed by the service area rule)" and cannot edit it. Restaurant coordinates stay editable but are clearly labelled as the restaurant location, not the service-area limit.
- **Live updates.** `updateSettings` publishes an invalidation on the Redis channel and emits `store:config:updated` to a `customers` room (or all sockets) as well as `restaurant:main`; every instance busts its 15 s cache. The customer app reacts immediately (open/closed, busy, maintenance, fee).
- **Hours and timezone.** `isWithinStoreHours` is evaluated in Asia/Karachi; the admin shows the current "open/closed because…" reason before saving.
- **Maintenance and force update** are tested end to end: a customer socket gets the change and the full-screen state appears without a reload.

**Files.** `apps/api/src/modules/app-config/app-config.module.ts`, `apps/api/src/modules/app-config/store-settings.schema.ts`, `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/customer/src/App.tsx`, `apps/customer/src/hooks/useAppConfig.ts`.

**Problems closed.** CQ-01, ST-11, IN-01, PF-08.

### 4.7 Promos

**Today.** Admin promo creation always fails: the form sends `maxUses` while the DTO is `usageLimit`, and the table reads `p.maxUses` which the API never returns (CQ-02). Usage is consumed after the order is saved and only logs failure; cancelling does not restore it, and the per-user limit is not enforced atomically (CQ-10).

**Target.**
- **One name.** `usageLimit` in the form state, payload, table, DTO and schema (CQ-02, CQ-28).
- **Atomic usage.** A promo reservation is part of the order transaction: `usedCount < usageLimit` and `usedBy.<userId> < perUserLimit` in the update filter; on cancel/reject the reservation is released inside the same transaction.
- **Honest display.** The table shows used/limit, per-user limit, expiry and active state; the create form validates `expiry > now`, `usageLimit ≥ 1`, discount bounds.
- **Customer preview.** Applying a promo before sign-in opens the identity step instead of a misleading 401 "invalid code" (CP #3); after sign-in, validation is retried.
- **Server-only discount.** The quote endpoint applies the promo exactly as create does.

**Files.** `apps/api/src/modules/promos/promos.module.ts`, `apps/api/src/modules/promos/promo.schema.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/admin/src/pages/StoreAndPromosPage.tsx`, `apps/customer/src/screens/CheckoutScreen.tsx`.

**Problems closed.** CQ-02, CQ-10, CP #3.

### 4.8 Analytics and reporting

**Today.** Revenue is attributed to order creation time rather than delivery, so an order placed before midnight and delivered after is counted on the wrong day (`orders.service.ts:519-570`, `1110-1122`), and the rider earnings screen labels lifetime totals as "Week: Mon–Sun" (CQ-24). The admin dashboard computes "today's revenue" client-side from the latest 100 orders in the browser timezone.

**Target.**
- Add `deliveredAt` on delivery and group revenue by it, with Asia/Karachi day boundaries (already correct for aggregation).
- The admin dashboard uses the server summary (`GET /orders/summary` or analytics), not a client-side sum of 100 orders.
- Metrics: orders by status, revenue (delivered), average prep and delivery time, dispatch wait, cancellation and failure rate, cash discrepancy, top items, rider deliveries and cash. Each is defined in a short metrics dictionary (so two people cannot mean different things by "revenue").
- The rider earnings screen shows today / this week / lifetime with the correct labels.
- A daily 06:00 PKT report (email or admin page): yesterday's delivered orders, revenue, COD collected, settlements, discrepancies, failed deliveries, average times.

**Files.** `apps/api/src/modules/orders/orders.service.ts`, `apps/admin/src/pages/AnalyticsPage.tsx`, `apps/admin/src/pages/DashboardPage.tsx`, `apps/rider/src/screens/EarningsScreen.tsx`.

**Problems closed.** CQ-24.

### 4.9 Backend platform: durability, jobs and audit

**Idempotency and transactions.** Order creation, promo usage, stock and loyalty become one unit. Delivery completion, ledger and loyalty become one unit. Use Mongo sessions (`withTransaction`) with a retry helper (Atlas is a replica set), or an outbox collection written in the same update and processed by a BullMQ worker. Rule: **no money mutation outside a transaction or an idempotent outbox consumer.** The existing atomic primitives (rider claim, OTP `$lt` cap, settlement `$gte`) stay.

**Outbox / reconciliation.** `OutboxEvent { _id, type, payload, status, attempts, availableAt }` with a unique key per business event (`delivery-finalized:<orderId>`). A worker processes with retries and alerts after N failures. A nightly reconciliation script checks order totals vs ledger entries vs loyalty vs promo counters and writes a report.

**Watchdog.** A scheduled job every minute marks stale active orders and dispatch timeouts; it alerts the admin and never mutates the order silently.

**Audit log.** `AuditLog { actorId, actorRole, action, targetType, targetId, before, after, ip, userAgent, at }`, append-only, 2-year TTL, written by salary, settlement, suspension, settings, promo, menu delete, rider assign/unassign, admin delivery override and password reset. An admin page filters by actor, action and date.

**Rate limits across instances.** Throttler storage moves to Redis (PF-09). Per-account login lockout (SEC-15) is identifier-based, not only per IP.

**Logging.** pino with request IDs (`x-request-id` reused from the proxy), structured fields (`orderId`, `riderId`, `route`, `status`, `durationMs`), no phone/address/OTP in logs. Sentry captures the exception with the same request ID.

**Backpressure.** BullMQ queue depth is a monitored metric with an alert; the dispatch worker tuning stays but on a paid Redis (PF-11).

**Files.** `apps/api/src/app.module.ts`, `apps/api/src/modules/orders/orders.service.ts`, `apps/api/src/modules/riders/riders.module.ts`, new `apps/api/src/common/transaction.ts`, `apps/api/src/jobs/`, new `apps/api/src/modules/audit/`.

**Problems closed.** CQ-11, SEC-09, PF-09, and it underpins WP-1.8's reconciliation.
