
---

## 4. Rider, admin and backend flows

The customer journey only works if the rider, the kitchen and the server do their parts. Each flow below is written to the same level of detail as section 3.

### 4.1 Rider app (`apps/rider`)

**4.1.1 Sign in and session.** Phone + password (`POST /v1/auth/login`, argon2, 5/min and 30/h per IP). Access JWT 15 min, refresh token 7 days, rotated. The rider app is gated on `bootStatus`, so no screen fires a request with a null token. *Plan:* add per-account lockout (`SEC-15`), password reset (`SEC-02`), and a multi-tab-safe refresh (`CQ-13`, `P2-02`).

**4.1.2 Online/offline presence.** `POST /v1/riders/status { isOnline }` updates the user record and joins/leaves the `riders:available` socket room. Today a rider whose app dies stays "online" forever (`IN-10`): the admin keeps seeing them and dispatch keeps pushing to them. *Target:* a `lastSeenAt` timestamp updated by socket pings, GPS updates and app foreground events; a scheduled sweep marks riders offline after 5 minutes without any signal; the admin board shows "online · last seen 12 s ago". *Package:* `P1-09`.

**4.1.3 Receiving an offer.** On `READY` the API emits `delivery:request` to `riders:available` and sends an FCM data message. The sheet shows the order number, pickup address, drop-off area (approximate until accepted), distance and ETA. Today the sheet counts down from 30 s while the server and BullMQ expire the offer at 60 s (`IN-03`), so a rider who dismisses at 30 s can still accept from the list. *Target:* the server sends `expiresAt` in the payload; the sheet counts to that exact time; accepting after expiry returns a clear "offer expired" and the order stays available; declines are tracked per rider. *Package:* `P1-09`.

**4.1.4 Accept.** `POST /v1/orders/:id/accept` is an atomic claim: `{ _id, status: READY, riderId: null }`, with a check that the rider is online and has no active order. Two concurrent accepts: exactly one wins; the other gets "Order already taken". *Target:* keep this primitive, add tests that prove it under concurrency (`P2-05`), and emit `delivery:request:cancelled` to the other riders with the order ID.

**4.1.5 Pickup and navigation.** The rider sees the full address after assignment, slides to confirm pickup (`RIDER_ASSIGNED → PICKED_UP`), and navigates with the platform map helper. *Target:* fix the Google Maps intent on Android, show items and kitchen notes on the assigned screen, and keep the order on screen if the app restarts (active-order query on mount, not only the socket).

**4.1.6 Background GPS.** While `RIDER_ASSIGNED` or `PICKED_UP`, the app emits `rider:location` every ~4 s; the server rate-limits to one per 3.5 s, verifies the sender is the assigned rider, caches the position for 60 s and broadcasts `rider:location:update` to `order:<id>`. *Target:* a Capacitor background-geolocation watcher that keeps running with the screen off, a foreground-service notification, battery guidance, and a real-device test (`ST-04`, `IN-02`, `P1-07`).

**4.1.7 Delivery.** The rider enters the 6-digit OTP and the cash collected. `POST /v1/orders/:id/deliver` atomically sets `DELIVERED` only from `PICKED_UP` with the right rider and under 5 attempts. *Target:* the ledger credit, loyalty award and notifications move into the same transaction or an outbox (section 4.3.4), and the screen shows the discrepancy before confirming.

**4.1.8 Failed delivery and re-dispatch.** Rider marks `DELIVERY_FAILED` with a reason (customer unreachable, wrong address, refused). Admin sees it in an Exceptions column and either re-dispatches (`DELIVERY_FAILED → READY`, rider cleared, **OTP attempts reset**, option to rotate the OTP), assigns another rider, or cancels with a reason. Today the counter is not reset (`CQ-12`) and the failed order disappears from the board (`IN-07`). *Packages:* `P1-01`, `P1-09`, `P2-03`.

**4.1.9 Cash ledger.** Every completed COD delivery credits `rider.unsettledCashPaisa` by the authoritative order total, never the rider's typed amount. The dashboard shows unsettled cash, deliveries and fixed salary. *Target:* each credit is an append-only ledger entry (`riderCashEntries`) with `orderId`, `amountPaisa`, `type: delivery | settlement | adjustment`, so the balance can always be rebuilt and explained. The order's `payment.status` moves `pending → collected → settled`. *Package:* `P1-01`.

**4.1.10 Settlement.** Admin settles manually or scans the rider's signed QR. The deduction uses `{ unsettledCashPaisa: { $gte: amount } }`, so two settlements cannot overdraw. When the balance reaches zero, collected orders become `SETTLED`. *Target:* a separate `SETTLEMENT_QR_SECRET`, a single-use nonce bound to the amount, and `alreadySettled: true` on a double tap instead of an error. The rider's earnings screen labels lifetime numbers honestly, not "Week: Mon–Sun". *Packages:* `P1-08`, `P2-09`.

### 4.2 Admin app (`apps/admin`)

**4.2.1 Live order board.** Columns for new, accepted, preparing, ready, assigned, picked up. *Target:* add an **Exceptions** column (delivery failed, ready with no rider for > 5 min, stuck assigned > 20 min, cash discrepancy) and load each active status with its own server-side query instead of the newest 100 orders (`IN-07`, `IN-08`, `PF-06`). The board must never lose an old active order because history grew.

**4.2.2 Order drawer.** All details: items, notes, customer, address, payment, status history, failure reason, cash discrepancy, override actions. Today it hides notes and reads the discrepancy from the wrong field (`CQ-09`, `P2-03`). *Target:* one action bar with role-guarded buttons (accept, reject with reason, ready, assign, unassign, override delivery, cancel) and a confirmation that states the consequence.

**4.2.3 Menu management.** Categories and items, availability toggle, stock, image upload, reorder. *Target:* the staff role can do everything the API allows (today the UI blocks staff); stock edits keep availability consistent (`CQ-08`); an upload shows a preview and spinner; a deleted item does not break reorder.

**4.2.4 Riders and settlements.** Rider list with presence, cash, salary, settlement history, QR scanner. *Target:* staff/admin management screens, audit-logged salary changes, and live refresh when a delivery completes (`SEC-09`, `P2-09`).

**4.2.5 Store settings.** Open/closed, hours, busy mode, maintenance, fees, radius, loyalty. Today every admin save fails with HTTP 400 because the form sends `otpVerificationRequired`, which the DTO does not accept (`CQ-01`). *Target:* the field becomes read-only (it is derived from the SMS provider and `REQUIRE_CUSTOMER_OTP`), the form sends only DTO fields, and the radius is a pinned, displayed 15 km with no input (`ST-11`, `P1-02`).

**4.2.6 Promos.** Create, edit, deactivate. Today creation fails because the UI sends `maxUses` while the DTO expects `usageLimit`, and the table reads `maxUses` which the API never returns (`CQ-02`). *Target:* one canonical `usageLimit`, the table shows `usedCount / usageLimit`, and creation with a cap works (`P1-03`).

**4.2.7 Analytics.** Today revenue is attributed to the order's creation time, so an order placed before midnight and delivered after it lands on the wrong day (`CQ-24`). *Target:* a `deliveredAt` field, revenue grouped by it, Pakistan timezone boundaries, and charts that state what they measure (`P2-09`).

**4.2.8 Kitchen ticket printing.** The 80 mm browser print flow is adequate for one kitchen. *Target:* a test on the real printer, an error state if the popup is blocked, and a Phase 3 thermal bridge (`P3-05`).

**4.2.9 Staff and audit.** Create staff, suspend, reactivate. *Target:* a Staff page, a guard against suspending yourself or the last admin (`SEC-05`), and an append-only audit log for staff creation, suspension, salary changes, settlements and settings updates (`SEC-09`).

### 4.3 Backend flows (`apps/api`)

**4.3.1 Dispatch and the offer queue.** `READY` emits the offer, sends FCM and enqueues a BullMQ job with a 60 s delay. If the order is still `READY` and unassigned when it fires, `order:no-rider` goes to `restaurant:main`. *Target:* one TTL sent to every client, a paid Redis tier (`PF-11`), retry-safe jobs, and a metric for queue depth and no-rider events. *Packages:* `P1-05`, `P1-09`.

**4.3.2 Socket rooms and events.** Rooms: `user:<id>`, `order:<id>` (ownership-verified join), `riders:available`, `restaurant:main`. *Target:* polling fallback enabled (`IN-11`), a `leave:order` handler and cleanup on unmount (`PF-16`), a throttle on `join:order`, batched fleet updates (one snapshot every 1–2 s instead of per-rider emits), a dedicated `delivery:unassigned` event (`IN-06`), and a store-config broadcast to customers (`IN-01`). Events are typed in `packages/shared-types`.

**4.3.3 Auth and sessions.** Access JWT in memory, refresh token opaque and hashed, single-use rotation, DB-checked user on every request. *Target:* token families and reuse detection (`SEC-06`), password reset/change (`SEC-02`), self/last-admin guards (`SEC-05`), a separate settlement secret (`SEC-07`), peppered OTP hashes (`SEC-13`), and per-identifier lockout (`SEC-15`). *Packages:* `P0-03`, `P1-08`.

**4.3.4 Money paths.** Four writes touch money: order creation (stock, loyalty debit, promo consume), delivery completion (ledger credit, loyalty award), cancellation/rejection (stock release, loyalty refund, promo refund), and settlement (ledger debit, orders marked settled).

*Target design:*
- **Order creation:** Mongo transaction around order save + promo consume; stock reservation via `bulkWrite` before the transaction with a compensating release on error; loyalty debit inside the transaction.
- **Delivery completion:** one transaction that sets `DELIVERED`, writes a rider ledger entry and awards loyalty once (`loyaltyAwarded` guard). If transactions are unavailable, an outbox record is written in the same update, and a worker processes it idempotently.
- **Outbox worker:** collection `outbox_events { type, payload, status, attempts, nextAt }`; a BullMQ repeatable job every 60 s; retries with backoff; a dead-letter view for the admin.
- **Reconciliation:** a nightly job compares, per rider, `sum(delivered COD orders) − settlements` against `unsettledCashPaisa`, and per customer, awarded points against `loyaltyAwarded` orders. Differences produce an admin report and a Sentry event; nothing is silently corrected.
- **Cancellation/rejection:** restore stock without re-enabling a deliberately disabled item (`CQ-08`), refund points, refund the promo use.

*Packages:* `P1-01`, `P1-03`, `P2-05`.

**4.3.5 Idempotency.** Today the key is regenerated on remount, so a reload after a timeout can create a second order (customer problem #13). *Target:* persist the key with the cart signature on the device; the server also keeps a short-lived `(customerId, payloadHash)` record and returns the existing order for 10 minutes; the unique index stays the final guard. *Package:* `P1-11`.

**4.3.6 Caching, rate limits and config.** Menu cache in Redis (30–60 s, busted on admin write), shared throttler storage, app-config invalidation on a Redis channel, bounded rider-location memory, one HTTP port. *Package:* `P2-04` (`PF-05`, `PF-08`, `PF-09`, `PF-10`, `PF-14`).

**4.3.7 Observability.** Structured logs with request IDs, Sentry on API + three frontends, per-endpoint p50/p95 histograms, queue depth, Mongo/Redis health, and uptime checks. *Packages:* `P1-06`, `P3-07`.
