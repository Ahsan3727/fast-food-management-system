---

## 4. Rider, admin and backend flows

Same level of detail as the customer flow: the happy path, the states, the failure cases and the code that closes them.

### 4.1 Rider app (`apps/rider`)

**Journey:** login (phone + password) → dashboard → online → delivery offer → accept → navigate to pickup → slide PICKED_UP → navigate to drop → enter OTP + cash → DELIVERED → earnings/ledger → settlement QR.

| Stage | Happy path | Failure / edge states | Backend & realtime | Closed by |
|---|---|---|---|---|
| **Login** | Password login, token stored, socket connects | Wrong password → attempts left / per-identifier lockout; account suspended → clear message; forgotten password → reset by OTP | `POST /auth/login`, `POST /auth/password/reset-request` (new), JWT refresh | P1-13, P2-02 |
| **Go online** | Toggle online; joins `riders:available` | App killed → auto-offline after 3 min without heartbeat; active order → can go offline for new offers but keeps the active delivery; Redis down → still online in Mongo, admin sees it | `POST /riders/status`; socket join/leave; `rider:seen:<id>` TTL 90 s; BullMQ auto-offline job | P1-14 |
| **Offer** | Sheet shows order number, pickup, drop area, distance, items count, total to collect, countdown | Expiry: one TTL (45 s) from the server's `expiresAt`, no 30/60 mismatch; offer taken by another rider → sheet closes for that order only; app in background → FCM data push opens the sheet; no GPS → distance hidden, address shown | `delivery:request` (`expiresAt`, `pickupAddress`, `deliveryAddress`, `totalPaisa`), `delivery:request:cancelled`; BullMQ 45 s timeout → `order:no-rider` to admin | IN-03, IN-02 |
| **Accept** | One tap; order moves to RIDER_ASSIGNED | Already has an active delivery → 409 with its order number; went offline → 403 "Go online"; race with another rider → "Order already taken" | `POST /orders/:id/accept` atomic `{status: READY, riderId: null}` | already good — keep |
| **Pickup** | Slide to confirm PICKED_UP | Terminal/cancelled order → screen shows the terminal state, no slide; socket lost → action retried from REST | `PATCH /orders/:id/status` (rider, state machine) | IN-06 (unassign event), P1-14 |
| **Navigation** | Map pin for restaurant then customer (approximate coordinates only), platform map handoff | No GPS permission → explain and fall back; offline → cached last location + address text; customer pin hidden until accepted (privacy kept) | `GET /orders/rider/active`, `rider:location` | PF-03 |
| **Deliver** | Enter OTP + cash collected → success banner | Wrong OTP → attempts left; 5 wrong → support/override; cash mismatch → confirm expected, discrepancy recorded; app crash after submit → the order is either delivered (ledger written) or not, never half | `POST /orders/:id/deliver`; atomic OTP filter; transaction | P1-03, CQ-12 |
| **Delivery failed** | Reason sheet → DELIVERY_FAILED | No outgoing state today except admin; after re-dispatch the OTP counter is reset and a new OTP is issued | `PATCH /orders/:id/status`; `DELIVERY_FAILED → READY` clears rider and attempts | CQ-12, P1-17 |
| **Earnings / ledger** | Unsettled cash, deliveries, fixed salary, QR | Lifetime totals mislabelled "Week: Mon–Sun"; QR not copyable; QR replay | `GET /riders/dashboard`, `GET /riders/settlement-qr` | P2-02 (single-use QR), P2-05 (label), CQ-14 |
| **Settlement** | Rider shows QR, admin scans, preview, confirm, cash handed over | Already settled → `alreadySettled: true`; expired/tampered QR → rejected; concurrent settle → one wins | `POST /riders/settlement-qr/preview`, `.../settle`, `POST /riders/:userId/settle`, `GET /riders/:userId/settlements` | P2-02 |
| **Background GPS** | Location keeps flowing with the screen off | Android kills the foreground service → notification + restart; no `google-services.json` → push cannot work at all | Capacitor background geolocation; `rider:location` every ≥ 3.5 s | P1-12, ST-04/IN-02 |

### 4.2 Admin dashboard (`apps/admin`)

| Area | What it must do | Current gap | Closed by |
|---|---|---|---|
| **Live board** | One column per active status + an **Exceptions** column (DELIVERY_FAILED, stale unassigned READY, OTP-locked, old PICKED_UP), age badges, actions (assign, re-dispatch, cancel, override) | Failed deliveries disappear; board only fetches the newest 100 orders and groups client-side | P1-17 |
| **Order drawer** | Full order, customer contact, rider, items, notes, failure/rejection reason, payment status, cash discrepancy (expected vs collected), audit trail | Cash discrepancy read from the wrong path; notes hidden | P1-03, P2-05 |
| **Kitchen** | Status transitions PLACED → ACCEPTED → PREPARING → READY, sound on new order, KOT print | Sound blocked until interaction; no persistent alarm escalation | P1-17 (exception/age), P3-03 (print bridge) |
| **Menu** | Categories/items CRUD with prices in rupees converted once, image preview, staff allowed where the API allows | 100× edit bug already fixed; inactive categories hidden; upload lacks preview | P2-05, P1-04 |
| **Riders** | List, presence with last-seen, active order, unsettled cash, settle (manual/QR), salary, settlement history, create rider | Ledger not refreshed on delivery; no presence staleness | P1-14, P2-02 |
| **Store settings** | Open/closed, busy mode, hours, fee, free-delivery threshold, min order, max active COD, loyalty, maintenance, radius **pinned at 15 km** | Every admin save returns 400 (`otpVerificationRequired`); radius editable 1–100 km | P1-04 |
| **Promos** | Create/edit with usage limit, per-user limit, expiry; table shows used/limit | Create sends `maxUses`; table reads a field the API never returns | P1-05 |
| **Analytics** | Revenue by delivery day, status breakdown, top items, timezone Asia/Karachi | Revenue grouped by `createdAt`, week label wrong | P2-05 |
| **Customers/staff** | Suspend/reactivate with last-admin guard, address display, staff management | Self-suspend possible; no staff list; stale cache | P1-13, P2-02 |
| **Settlements** | Scan/paste QR, preview amount, confirm, history | Double-tap returns 400 instead of `alreadySettled`; QR reusable for 30 min | P2-02 |

### 4.3 Backend flows (`apps/api`)

**A. Order creation (`OrdersService.create`)** — the hot path.
1. Idempotency lookup; if found return the existing order.
2. Store config (cached 15 s, invalidated over Redis after P2-03).
3. Customer + blocklist + active COD count + kitchen count + order counter: the customer read also checks the blocklist, one `$facet` aggregation returns the active COD and kitchen counts, and the counter stays one atomic update (5 operations → 4), with `Promise.all` where the reads are independent.
4. Service-area check against the **pinned** 15 km (P1-04).
5. Menu pricing (`validateCartAndPrice`), promo validation, loyalty validation.
6. Stock reservation via one `bulkWrite` with conditional `stockCount >= qty` and a compensating release on any failure (P2-03).
7. Order document write (unique order number + unique idempotency index).
8. Promo redemption inside the transaction; loyalty debit inside the transaction (P1-06, P1-07).
9. `order:new` emit to the restaurant.

Acceptance: ≤ 12 DB round trips for the worked example (measured with the Mongo profiler in an integration test), server p95 ≤ 250 ms with Mongo in-region.

**B. Kitchen transitions (`updateStatus`)** — conditional `findOneAndUpdate` on `{_id, status: previous}`, state machine role check, stock/loyalty refund on cancel/reject, socket emits to customer/order/restaurant/rider. Adds: promo refund, audit entry, and `deliveredAt` on delivery.

**C. Dispatch (`handlePostTransition` on READY)**.
- Emit one `delivery:request` with `expiresAt = now + 45 s`.
- FCM to online riders only.
- BullMQ delayed job 45 s → `order:no-rider` to admin.
- On accept/assign/cancel → `delivery:request:cancelled`.
- Re-dispatch from DELIVERY_FAILED → reset attempts, rotate OTP, emit a fresh offer.
- Acceptance: a rider who accepted at second 44 is the only owner; the admin is alerted at second 45.

**D. Delivery (`verifyOtpAndDeliver` / `adminDeliverOverride`)**.
- Conditional OTP update (attempt cap) → transaction {order DELIVERED + `payment.status = collected` + rider ledger + loyalty} → commit → emits/FCM.
- Cash discrepancy computed from `totalPaisa` and stored top-level, shown in admin.
- Acceptance: no path writes DELIVERED without a ledger credit in the same transaction (crash-injection test).

**E. Settlement (`RidersService`)**.
- Signed QR with `SETTLEMENT_QR_SECRET`, `jti` in Redis 30 min single-use, bound to the outstanding amount hash; preview and settle; `$gte` deduction; `alreadySettled` on a double tap; settlement record with actor, amount, method, note, timestamp.
- Acceptance: replaying the QR after a new delivery cannot settle the new balance; two concurrent settles → one succeeds, one `alreadySettled`; the ledger never goes negative.

**F. Notifications.**
- FCM data + notification payloads to customer and rider; tokens stored per device (not one per user), pruned on failure; no PII in the payload beyond the order number; deep links to the right route. Web push for the customer web app in P2-09.

**G. Reconciliation (new).**
- Nightly job: for each rider, `sum(orders DELIVERED COD totalPaisa)` vs `ledger credits − settlements`; for each order DELIVERED, `payment.amountCollectedPaisa` vs `totalPaisa` (discrepancy report); for each promo, redemptions vs `usedCount`; for each loyalty change, an audit entry.
- Output: a `ReconciliationReport` document, an admin screen, and an alert when any mismatch ≠ 0.

**H. Health and shutdown.**
- `/v1/health` includes Mongo and Redis state; graceful SIGTERM drains the queue and sockets; one port only (PF-14).
