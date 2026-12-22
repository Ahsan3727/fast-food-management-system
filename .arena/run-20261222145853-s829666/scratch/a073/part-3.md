
---

# 4. Rider, admin and backend flows

## 4.1 Rider app (`apps/rider`)

**Stages**

1. **Login** (`LoginScreen.tsx`, `POST /v1/auth/login`): phone/password; errors are specific (wrong password vs suspended); no email case issues.
2. **Online/offline** (`POST /v1/riders/status`): going online joins `riders:available`, going offline leaves it immediately. The socket joins only when the DB says online, and the DB is the source of truth. A heartbeat (`rider:heartbeat` every 30 s or a `lastSeenAt` update) auto-offlines a rider after 3 missed minutes, so a dead app cannot stay "online" forever (`IN-10`).
3. **Offer** (`delivery:request`, `DeliveryRequestSheet.tsx`): the payload carries `expiresAt`; the sheet counts down from the server's value (60 s), not a hard-coded 30 s (`IN-03`). At zero it auto-declines and disappears. `delivery:request:cancelled` is checked against `orderId` so a stale cancel does not clear a new offer.
4. **Accept** (`POST /v1/orders/:id/accept`): atomic claim `{ status: READY, riderId: null }`; rejected if the rider is offline or already has an active order. The loser of a race gets "Order taken by another rider" and the sheet closes.
5. **Pickup** (`SlideToConfirm` → `PATCH /v1/orders/:id/status { PICKED_UP }`): items and notes are visible; the slide does not appear on terminal orders.
6. **Navigate** (`lib/platform.ts`): Google Maps/geo intent to pickup and dropoff, with the customer's approximate pin before pickup and the exact pin after.
7. **Live location** (`lib/location.ts`, `rider:location`): foreground watcher plus a real background watcher (`registerPlugin` + `addWatcher`) with a foreground-service notification. Sends every 4 s while `RIDER_ASSIGNED`/`PICKED_UP`; the server rate-limits at 3.5 s and ignores other riders.
8. **Deliver** (`DeliveryOtpInput.tsx` → `POST /v1/orders/:id/deliver`): 6-digit OTP, cash collected (pre-filled with the order total), 5 attempts. A network retry after a successful submit returns "already delivered", not a duplicate ledger entry.
9. **Failed delivery** (`PATCH /status { DELIVERY_FAILED }` with a reason): the reason is shown to the admin and the customer; the rider is freed.
10. **Earnings and settlement** (`EarningsScreen.tsx`, `GET /v1/riders/dashboard`, `GET /v1/riders/settlement-qr`): fixed salary, deliveries, unsettled cash, settlement history, and a QR with a visible/copyable token text fallback. The QR is single-use (`jti`) and 30 minutes.

**Rider failure modes**

| Failure | Expected behaviour |
|---|---|
| App killed after accept | Heartbeat auto-offlines; admin sees a stale assignment and can unassign. |
| GPS permission denied | Clear prompt; order still completable with OTP; admin sees no live location. |
| Battery optimisation kills the watcher | Foreground service + "Don't optimise battery" guidance on first run; test on real devices. |
| Two offers at once | One active offer maximum; the second is queued or dropped with a server-side rule. |
| Order unassigned while rider is en route | `delivery:unassigned` event + message; rider returns to dashboard. |
| Socket disconnected | Dashboard polls `GET /v1/orders/available` and `GET /v1/orders/rider/active` every 20 s while disconnected. |
| OTP locked after 5 attempts | Rider sees "Contact support"; admin override exists. |

## 4.2 Admin / kitchen app (`apps/admin`)

**Live board (`DashboardPage.tsx`)**
- Columns for `PLACED`, `ACCEPTED`, `PREPARING`, `READY`, in-transit (`RIDER_ASSIGNED`/`PICKED_UP`), and an **Exceptions** column for `DELIVERY_FAILED`, `REJECTED`, stale unassigned, and OTP-locked orders (`IN-07`).
- Each column queries its own status with its own limit, so an old active order cannot fall off the board at 500 orders/day (`IN-08`). The board uses a light DTO (status, total, customer first name, rider name, age) instead of full order documents (`PF-06`).
- New-order chime and toast; unaccepted-order escalation (chime every 30 s until accepted); browser audio unlocked by the first click, with a visible mute toggle.
- Age timers and colour escalation; "no rider" warning from `order:no-rider`.

**Order drawer (`OrderDrawer.tsx`)**
- Shows items, notes, customer phone, address + landmark, status history, failure/rejection reason, payment status, collected cash and `cashDiscrepancyPaisa` with expected vs collected (`CQ-09`).
- Actions: Accept, Reject (reason), status transitions allowed by the state machine, Assign/Reassign rider, Unassign, Admin OTP override, Cancel, print kitchen ticket.
- Every destructive action asks for a reason and writes an audit log entry.

**Menu (`MenuPage.tsx`)**
- Categories and items, reorder, toggle availability, stock count, image upload with preview/spinner/clear.
- Editing converts paisa ↔ rupees once, in one helper, so the 100× bug cannot return.
- `STAFF` can do what the backend allows (no hidden role block).

**Riders and cash (`RidersPage.tsx`, `SettleDialog.tsx`, `ScanSettlementDialog.tsx`)**
- Rider list with online state, last seen, salary, unsettled cash; the list refreshes on `DELIVERED` events.
- Manual settle and QR scan → preview → confirm. A double tap returns `alreadySettled: true`, not a 400.
- Settlement history per rider with note.

**Store and promos (`StoreAndPromosPage.tsx`)**
- Every field saves (including OTP required, or it is removed from the form and shown read-only).
- The 15 km radius is shown as a pinned maximum: the input is capped at 15 and a 16 km payload is rejected by the API.
- Promo form uses `usageLimit` end to end; the table shows `usedCount / usageLimit`.

**Analytics (`AnalyticsPage.tsx`)**
- Revenue grouped by `deliveredAt` (Asia/Karachi), not `createdAt`; status breakdown and top items are actually rendered.
- Today's revenue comes from the server (`GET /v1/orders/today-summary`), not from the newest 100 orders in browser time.

**Kitchen ticket (`OrderTicket.tsx`)**
- 80 mm receipt with order number, items, add-ons, notes, time; reprint; no customer price on the kitchen copy if the owner prefers.

**Admin failure modes**

| Failure | Expected behaviour |
|---|---|
| Order stuck in a state | Override endpoints: unassign, re-dispatch, admin deliver, cancel; all audited. |
| Rider no-show | Unassign with reason; OTP attempts reset; order returns to READY. |
| Cash mismatch | Drawer shows the difference; nightly reconciliation report; settlement can note it. |
| Double settlement | Atomic `$gte` deduction; second attempt returns `alreadySettled`. |
| Store closed with active orders | Existing orders continue; new orders are rejected; banner explains. |
| Promo exhausted mid-order | Order creation fails cleanly or the promo is not applied; never a negative total. |
| API down | Board shows a clear connection error, retries, and does not pretend everything is fine. |

## 4.3 Backend flows (`apps/api`)

**Module map (keep, then split the three bundles)**

`auth`, `users`, `menu`, `orders`, `riders`, `promos`, `app-config`, `uploads`, `notifications`, `realtime`, `redis`, `jobs`, `health`, `common`.

**Order creation (`OrdersService.create`)**
1. Idempotency lookup by `(customerId, idempotencyKey)`; if found, return the existing order.
2. Customer read, blocklist check, active COD count, store acceptance.
3. Validate cart and re-price every line from Mongo (`MenuService.validateCartAndPrice`); reserve stock.
4. Validate promo and per-user/global limits; debit loyalty points.
5. Compute delivery fee (pre-discount subtotal), total, ETA; increment the order counter.
6. Save the order and consume the promo **in the same transaction** (or outbox), so a crash cannot leave a consumed promo with no order or an order with an unconsumed promo (`CQ-10`).
7. Emit `order:new` and return the server total.

Target: one read-only aggregation for steps 2–3 pre-checks, one `bulkWrite` for stock, a cached menu, a kitchen counter instead of `countDocuments`, and one transaction for the writes (`PF-15`, `PF-07`).

**Dispatch**
- On `READY`: create an offer with `expiresAt = now + 60 s`, emit `delivery:request` to online riders only, enqueue a BullMQ timeout job.
- On timeout: emit `order:no-rider` to the admin, keep the order in READY, retry with backoff.
- On accept: cancel the timeout job, emit `delivery:request:cancelled`, set `RIDER_ASSIGNED`, emit `order:status`.
- On unassign/re-dispatch: clear `riderId`, **reset `deliveryOtpAttempts`** (and rotate the OTP if the customer must be told again), return to READY, re-offer (`CQ-12`).

**Delivery finalisation (the money path)**
```
transaction {
  order: PICKED_UP -> DELIVERED (filter includes riderId, otp, attempts < 5)
  order.payment.status = collected
  rider.unsettledCashPaisa += order.totalPaisa
  customer.loyaltyPointsBalance += order.loyaltyPointsEarned
  order.loyaltyAwarded = true
  outbox.insert(order delivered event)
}
```
If the transaction aborts, nothing is delivered and the rider retries. The outbox worker sends FCM and socket events idempotently. A nightly reconciliation job compares `sum(delivered order totals) = rider ledger + settlements` and reports differences (`CQ-11`).

**Settlement**
- QR payload `{ riderId, amountPaisa, jti, exp }`, HMAC with a dedicated `SETTLEMENT_QR_SECRET` (not `JWT_SECRET`), `timingSafeEqual`, 30-minute expiry, `jti` stored as used (`SEC-07`, `SEC-14`).
- Settle with `findOneAndUpdate({ unsettledCashPaisa: { $gte: amount } }, { $inc: -amount })`, write a settlement record, mark the related orders `payment.status = settled` for the settled amount, audit log.

**Promos and loyalty**
- Promo consumption is a conditional update: `usedCount < usageLimit` and `usedBy.<userId> < perUserLimit`, in the order transaction; cancel/reject restores the use (`CQ-10`).
- Loyalty redemption takes an integer point count, capped by balance and by the order total; the preview is the server response (`CQ-03`).

**Realtime (`RealtimeGateway`)**
- Rooms: `restaurant:main`, `riders:available`, `user:<id>`, `order:<id>`, and a new `customers` room for store config (`IN-01`).
- Events: `order:new`, `order:no-rider`, `order:status`, `delivery:request`, `delivery:request:cancelled`, `delivery:unassigned`, `rider:location` (client), `rider:location:update`, `rider:locations:update` (batched), `rider:status:changed`, `store:config:updated`.
- Auth on handshake, DB suspension check, ownership check for `join:order`, throttled join, `leave:order`, no WebSocket-only restriction (`IN-11`).
- Admin fleet updates batched once per second instead of per rider event (`PF-16`).

**Jobs (`jobs.module.ts`, `rider-dispatch.processor.ts`)**
- Dispatch timeout, FCM retry, ledger reconciliation, settlement export, stale-rider offline sweep, abandoned-order alert.
- Paid Redis; queue depth monitored.

## 4.4 Data model changes (additive, migration-tracked)

| Collection/field | Purpose | Migration |
|---|---|---|
| `orders.deliveredAt` | Correct revenue by delivery day (`CQ-24`) | Backfill from `statusHistory` DELIVERED entry |
| `orders.cashDiscrepancyPaisa` | Already exists; show it | none |
| `orders.rating` | Already exists; read it correctly | none |
| `users.trustedDevices[]`, `users.pinHash?` | Device trust / PIN (`SEC-01`) | Additive |
| `refresh_tokens.familyId`, `jti`, `replacedBy` | Reuse detection (`SEC-06`) | Additive |
| `users.lastSeenAt`, `isOnline` heartbeat | Auto-offline (`IN-10`) | Additive |
| `outbox` collection | Reliable side effects (`CQ-11`) | New |
| `audit_logs` collection | Privileged action trail (`SEC-09`) | New |
| `settlements.jti`/used flag | Single-use QR (`SEC-14`) | Additive |
| `promos.usedBy` | Per-user limit (`CQ-10`) | Already present per the review; verify |
| `users.savedAddresses[].dedupeKey` | Address de-duplication (`CX-10`) | Backfill script |
| `menu_items.autoSoldOut` | Do not re-enable a manually disabled item (`CQ-08`) | Additive |
