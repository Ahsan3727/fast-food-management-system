## 8. Quality strategy

The goal is not "more tests"; it is that the money and order paths are tested against the same semantics as production (a real MongoDB, a real Redis, the real state machine) and that the browser and Android surfaces are tested where the bugs actually were.

### 8.1 Test matrix

| Level | Tool | Where | What it proves | Gate |
|---|---|---|---|---|
| Unit | Jest (API), Vitest (frontends) | `apps/api/src/**/*.spec.ts`, `apps/*/src/**/*.spec.ts` | Pure logic, DTO validation, store/utility behaviour | Must pass on every PR |
| Integration (real Mongo) | Jest + `mongodb-memory-server` (pinned) | `apps/api/test/integration/*.int-spec.ts` | Atomic filters, transactions, ledger, OTP cap, settlement | Must pass on every PR |
| Order lifecycle e2e | Jest + Supertest + Mongo + Redis service container | `apps/api/test/lifecycle.e2e-spec.ts` | Customer → kitchen → rider → OTP → ledger → events | Must pass on every PR |
| Contract | Existing `contract.e2e-spec.ts` + OpenAPI snapshot | `apps/api/test/` | Routes, guards, DTO validation, no contract drift | Must pass; drift fails |
| Frontend component | Vitest + Testing Library | `apps/customer/src/**/*.spec.tsx`, admin, rider | Checkout, tracking, rating, cart sync, settings form, OTP input | Must pass; coverage gate |
| Load | k6 | `tests/load/*.js` on staging | p95 budgets, error rate, capacity | Nightly; blocking before a release |
| Android device | Manual checklist + Gradle build | Physical devices | Push, background GPS, deep links, offline | Before every release |
| Security | gitleaks, `pnpm audit`, CodeQL, Trivy | CI | No secret, no High/Critical dependency | Must pass |

### 8.2 Unit tests

Keep the 79 existing API tests and the 109 frontend tests; they encode real behaviour. Add:
- `packages/utils`: `phone.spec.ts` (all accepted formats, rejection of 10-digit), `restaurant.spec.ts` (Haversine at 15 km and 15.1 km), `money.spec.ts` (rounding invariants).
- API: DTO tests for every numeric field after implicit conversion is removed; `isSoldOut`; settlement HMAC (tamper, expiry, reuse); order-number cold start.
- Frontends: cart store edge cases (already 16), the shared `isSoldOut`, and the idempotency key hash.

Rule: a unit test must not fake persistence for anything that depends on Mongo operator semantics (that is what integration tests are for).

### 8.3 Integration tests with a real Mongo

`mongodb-memory-server` pinned to one MongoDB 7.0.x binary, started once per Jest process, with the real Mongoose schemas and services (only external gateways mocked). Required specs:

1. **Concurrent rider accept.** Two parallel `riderAccept` calls on one READY order: exactly one succeeds, one gets a 409, and the order has one rider.
2. **OTP attempt cap.** Five wrong OTPs increment the counter and lock; a sixth is rejected; a correct OTP after re-dispatch (counter reset, rotated code) succeeds.
3. **Settlement over-payment.** Two parallel settlements: the rider balance never goes negative; the second returns `alreadySettled`; a replayed QR nonce is rejected.
4. **Delivery finalisation.** Inject a failure between the order write and the ledger write. Assert after the fix: no delivered order without cash, no cash without a delivered order, loyalty awarded exactly once. Before the fix this test must fail, which is the proof that CQ-11 was real.
5. **Promo concurrency.** Two orders racing the last promo use: one succeeds, one is rejected; a cancelled order restores the use.
6. **Idempotency.** Two parallel POSTs with the same key create one order and return the same order number.
7. **Radius.** A 15.0 km address is accepted and a 15.1 km address is rejected with the pinned 15 km.

Run with `pnpm --filter @fastfood/api test:integration` (`jest --config test/jest-integration.json --runInBand`). CI caches the Mongo binary.

### 8.4 Order-lifecycle end-to-end

One test, real Mongo, real Redis container, real services, only FCM/Cloudinary mocked:

1. Seed menu, store settings and a rider.
2. Customer guest sign-in (or a test customer), place an order with an idempotency key.
3. Assert the order number, the 6-digit OTP is hidden from the rider's available list, stock is reserved, the promo is consumed and the customer's points are debited.
4. Admin ACCEPTED → PREPARING → READY.
5. Rider receives the offer, accepts, picks up.
6. Rider delivers with the wrong OTP once (attempts = 1), then the right OTP and cash.
7. Assert DELIVERED, `deliveredAt` set, the rider ledger credited by the authoritative total, loyalty awarded once, the customer points balance, and the emitted events (`order:new`, `order:status` sequence, `delivery:request`, `rider:location:update`, `delivery:unassigned` when unassigned).
8. Re-run the delivery call: 409 and no double credit.

It must be deterministic: fixed test data, awaited queue jobs, a fake clock where timers matter, and no reliance on ordering between sockets (spy on the gateway and assert sets).

### 8.5 Frontend component tests

Add Testing Library tests where the bugs were:
- `CheckoutScreen`: server quote equals the displayed total; out-of-radius pin; every phone format; the sign-in-before-promo path; the idempotency key is reused after a simulated reload with the same payload.
- `TrackOrderScreen`: loading, error, reconnecting, terminal (including REJECTED), OTP card, map fit once with 10 GPS updates.
- `OrderDetailScreen`: rating appears after submit and the form disappears; a 409 does not crash.
- `OrdersScreen`: load-more reaches page 2.
- `CartScreen`/`CartPanel`: sold-out and price-drift banners; store-closed disables checkout.
- Admin `StoreAndPromosPage`: every field saves; `usageLimit` round-trips.
- Rider `DeliveryOtpInput` and `DeliveryRequestSheet`: countdown from `expiresAt`.

### 8.6 Load tests

k6 scenarios in `tests/load/`:

| Scenario | VUs / rate | Duration | Thresholds |
|---|---|---|---|
| Browse + search | 200 VUs | 10 min | menu p95 ≤ 80 ms, error < 0.1% |
| Order create | 8.3 orders/min (500/h) | 30 min | server order-create p95 ≤ 250 ms, error < 0.1% |
| Burst | 60 orders in 5 min | 5 min | no 5xx, queue drains |
| Full lifecycle | 5 orders/min through kitchen → rider → OTP | 20 min | delivery success 100% of started, ledger reconciliation zero |
| Tracking sockets | 100 riders × 10 staff tabs | 10 min | fleet emit ≤ 1/s, no room leak (memory bounded) |

Run nightly on staging with the same hosting plan as production. Keep the k6 JSON report. The capacity model in `docs/operations/capacity.md` uses measured round-trip and prep times and states riders needed = orders/hour ÷ (60 ÷ round-trip minutes), and kitchen slots = orders/hour × prep minutes ÷ 60. At 500 orders/hour and a 15-minute round trip, the model needs ~125 riders, so the real business peak must drive rider planning; the API is not the limit.

### 8.7 Android real-device tests

Two physical devices minimum: one Android 13+ and one Android 10–12 (test on a Xiaomi/Infinix-class vendor because of battery restrictions). For each release:

- Install the APK, log in as rider, go online.
- With the app **killed**, receive an offer push; tap it; the order screen opens.
- With the screen off for 10 minutes on an assigned order, location keeps updating on the customer map.
- Grant/deny location and notification permissions; the app explains what breaks.
- Airplane mode during tracking: "Reconnecting", then recovery.
- Delivery OTP entry with the keyboard, wrong code, lock and re-dispatch.
- Battery-optimisation exemption prompt; reboot the phone and confirm the rider is marked offline after 5 minutes.
- Customer app: push tap opens `/orders/:id/track`, offline reload shows the last menu, the map pin works on a real GPS.

Record device model, Android version, build hash and pass/fail in `docs/qa/android-matrix.md`.

### 8.8 Coverage gates

| Scope | Statements | Branches | Extra rule |
|---|---|---|---|
| `apps/api` | ≥ 75% | ≥ 60% | Each money-path service ≥ 80%; integration tests counted separately |
| `apps/customer` | ≥ 60% lines | ≥ 50% | Checkout and Track screens each have at least one test |
| `apps/admin` | ≥ 60% lines | ≥ 50% | Store settings form covered |
| `apps/rider` | ≥ 60% lines | ≥ 50% | Offer sheet and OTP input covered |
| `packages/utils` | ≥ 90% | ≥ 80% | Phone, money, restaurant |

Start at the current level plus 5 points, raise by 5 every two weeks, and never lower a gate to merge. CI fails below the gate.

### 8.9 Performance budgets in CI

| Budget | Limit | Measurement | Enforcement |
|---|---|---|---|
| Order create API p95 | ≤ 250 ms | Nest histogram / k6 | k6 threshold + nightly alert |
| Order create on-device p95 | ≤ 500 ms | k6 with 120 ms RTT | Nightly |
| Menu list p95 | ≤ 80 ms cached | k6 | Nightly |
| Admin board p95 | ≤ 150 ms | k6 | Nightly |
| Rider location end-to-end | ≤ 500 ms | Instrumented timestamp at emit and receive | Nightly |
| Customer initial JS | ≤ 160 KB gzip | `pnpm size` | Every PR |
| Rider initial JS | ≤ 180 KB gzip | `pnpm size` | Every PR |
| Admin initial route | ≤ 130 KB gzip | `pnpm size` | Every PR |
| Map chunk | ≤ 50 KB gzip and lazy | `pnpm size` | Every PR |
| Time to first screen | FCP ≤ 1.5 s, LCP ≤ 2.5 s, TTFSC ≤ 2 s on 4G + 4× CPU | Lighthouse CI (mobile) | Every PR to main |

A budget that fails blocks the merge. If a budget is genuinely wrong, change it with a measured justification in the PR, not silently.

### 8.10 CI job graph and commands

```
lint → typecheck → unit (api, customer, admin, rider) → integration (mongo) →
lifecycle e2e (mongo + redis) → contract + openapi:check → build →
size + lighthouse → security (gitleaks, audit, CodeQL, docker build)
```

Concrete commands:

```bash
pnpm lint
pnpm typecheck
pnpm --filter @fastfood/api test
pnpm --filter @fastfood/api test:integration
pnpm --filter @fastfood/api test:e2e:lifecycle
pnpm --filter @fastfood/customer test -- --coverage
pnpm --filter @fastfood/admin test -- --coverage
pnpm --filter @fastfood/rider test -- --coverage
pnpm openapi:check
pnpm size
pnpm build
```

Flakiness policy: at most one automatic retry; a quarantined test needs an issue and an expiry date; no `.skip` without both.
