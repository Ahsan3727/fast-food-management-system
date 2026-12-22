
---

## 8. Quality strategy

The goal is not "more tests"; it is that every money path and every customer-visible state is proven by a test that would fail if the behaviour broke. Today there are 79 API unit tests across 10 spec files, one contract e2e that mocks every service, and 109 frontend tests - none of them touch a real database and none walks the order lifecycle.

### 8.1 The test pyramid

| Level | Tool | Where | What it proves |
|---|---|---|---|
| API unit | Jest + ts-jest | `apps/api/src/**/*.spec.ts` | Pure logic, guards, state machine, service branches with mocked models |
| API integration | Jest + `mongodb-memory-server` (pinned) | `apps/api/test/integration/*.int-spec.ts` | Real Mongo operator semantics: atomic claim, OTP cap, settlement, transactions, promo consume |
| Order lifecycle e2e | Jest + Supertest + ephemeral Mongo + Redis container | `apps/api/test/order-lifecycle.e2e-spec.ts` | The whole loop: create → kitchen → dispatch → accept → pickup → OTP → ledger → loyalty → events |
| Frontend component | Vitest + Testing Library + MSW | `apps/*/src/**/*.spec.tsx` | Checkout totals, phone, pin radius; tracking states; rating; settings and promo forms |
| Contract | Jest + the generated OpenAPI client | `apps/api/test/contract.e2e-spec.ts` | Routes, guards, DTO validation and role matrix |
| Load | k6 | `tests/load/*.js` | Latency budgets under the 500 orders/hour model and the socket fan-out |
| Android | Manual matrix + checklist | `EVIDENCE.md` | Push when killed, background GPS, permissions, battery, deep links |

### 8.2 API unit tests (keep)

Keep the 10 existing spec files (79 tests) - they cover the state machine, claim concurrency, OTP lockout, PII stripping and Redis failure. Add cases as each package changes a service. No unit test may mock away the behaviour it claims to prove; if a test's value depends on Mongo semantics, it belongs in the integration suite.

### 8.3 API integration specs (real Mongo)

| File | Cases |
|---|---|
| `orders-accept.int-spec.ts` | Two concurrent `riderAccept` on one READY order: exactly one succeeds, `riderId` set once, the loser gets a clear error. Accept by an offline rider fails. |
| `orders-otp.int-spec.ts` | 5 wrong OTPs lock delivery; a 6th attempt (even correct) is refused; admin override succeeds with a note; unassign/re-dispatch resets the counter. |
| `delivery-finalisation.int-spec.ts` | Inject a failure between the order update and the ledger write: with the transaction/outbox there is no DELIVERED order without a ledger entry. Retry is idempotent, loyalty awarded exactly once, discrepancy stored. |
| `settlement.int-spec.ts` | Settling more than the balance fails and changes nothing; two concurrent settles never go negative; the balance hitting zero marks collected orders settled; QR replay fails. |
| `promos.int-spec.ts` | One remaining global use + two concurrent orders = one success; per-user limit under concurrency; cancel refunds; double refund is a no-op. |
| `idempotency.int-spec.ts` | Same key twice = one order; same payload hash with a new key within 10 min = the same order; different payload = a new order. |
| `auth.int-spec.ts` | Refresh reuse revokes the family; cannot suspend self or the last admin; a guest session cannot read another customer's order, OTP or address. |

### 8.4 Order lifecycle e2e (the single most important test)

One test file, one shared fixture, these assertions:

1. Guest signs in (first-order path), places an order with 3 items, one promo and redeemed points.
2. Assert: one order, server total, stock reserved, promo `usedCount + 1`, points debited, response is the same on an idempotent retry.
3. Admin accepts → preparing → ready. Assert a `delivery:request` reached the rider room.
4. Rider accepts → picks up → enters the OTP.
5. Assert: status delivered, ledger credited by `totalPaisa` exactly once, loyalty awarded once, customer balance increased, order rating allowed.
6. Assert the socket events seen by the customer (`order:status`), the rider and the restaurant room.
7. Second order cancelled while PLACED: stock restored, promo refunded, points refunded.
8. A failed delivery → re-dispatch → new rider → OTP works (counter reset).

It runs in CI against ephemeral Mongo and Redis and takes under two minutes.

### 8.5 Frontend component tests

| Screen / component | Cases |
|---|---|
| `CheckoutScreen` | Loyalty preview equals the server total for 1/50 points; phone formats `0300-1234567`, `+92 300 1234567`, `0092...`; a pin outside the radius shows red and disables submit; an unauthenticated promo apply opens the sign-in sheet; an empty cart redirects; a server price change shows the new total. |
| `TrackOrderScreen` | Loading, error, offline; OTP visible from PREPARING to PICKED_UP and hidden after delivery; CANCELLED/REJECTED/DELIVERY_FAILED terminal banners; stale rider label; polling fallback; no map re-fit on a new rider point. |
| `OrderDetailScreen` | Rating appears after submit and the form disappears; a second submit is impossible. |
| `OrdersScreen` | Load more goes to page 2; empty and error states. |
| `ProductDetailScreen` | Add navigates back exactly once; network error shows a retry. |
| `StoreAndPromosPage` | Settings payload contains only DTO fields; promo create sends `usageLimit`; the table shows `used / limit`; a 400 is shown, not swallowed. |
| `DeliveryRequestSheet` | Countdown matches the server `expiresAt`; expiry disables accept. |

### 8.6 Android real-device tests

Matrix: Android 10 (API 29), 13 and 15 on one Samsung and one Xiaomi/Redmi (aggressive battery), plus one 2 GB RAM device.

| App | Test |
|---|---|
| Customer | Push received with the app killed; tap opens `/orders/:id/track`; offline menu from cache; location permission flow; dark mode; back button. |
| Rider | Offer received with the app killed; accept from the push; background GPS streams for 20 min with the screen off; OTP delivery; settlement QR scanned by admin; foreground-service notification visible; battery drain recorded. |

### 8.7 Load tests (k6)

| Script | Load | Threshold |
|---|---|---|
| `browse.js` | 100 VUs, 10 min, menu/categories | menu p95 ≤ 80 ms, error < 0.1% |
| `order-create.js` | steady 500 orders/hour (0.14 rps) + 10 rps bursts | server p95 ≤ 250 ms, p99 ≤ 600 ms, error < 1% |
| `tracking-socket.js` | 125 riders × 1 location/4 s, 200 customer sockets, 10 admin tabs | location end-to-end p95 ≤ 500 ms, bounded delivery rate, no room leak |
| `dispatch.js` | 50 concurrent accepts on one order | exactly 1 success |
| `full-loop.js` | create → ready → accept → deliver for 1 hour | delivery success ≥ 99%, no duplicate ledger entries |

Run nightly on staging, never against production. Results are stored in `EVIDENCE.md`.

### 8.8 Coverage gates

- API: statements ≥ 75%, branches ≥ 60%, functions ≥ 70%, lines ≥ 75%.
- Critical API files (`orders.service.ts`, `auth.service.ts`, `riders.module.ts`, `promos.module.ts`): ≥ 80% lines.
- Frontends: lines ≥ 60%, branches ≥ 50%; critical screens (`CheckoutScreen`, `TrackOrderScreen`) ≥ 80%.
- Ratchet rule: any PR may raise a threshold, none may lower it.

### 8.9 Performance budgets in CI

| Budget | Threshold | How enforced |
|---|---|---|
| Order-create server p95 | ≤ 250 ms | k6 nightly + production histogram alert |
| Order-create on-device p95 | ≤ 500 ms | k6 + client timing metric |
| Menu list p95 | ≤ 80 ms (cached) | k6 |
| Admin board p95 | ≤ 150 ms | k6 |
| Rider location end-to-end | ≤ 500 ms | socket load test |
| Customer initial JS | ≤ 180 KB gzip | `size-limit` / Vite report |
| Rider entry JS | ≤ 160 KB gzip | `size-limit` |
| Admin largest vendor chunk | ≤ 120 KB gzip | `size-limit` |
| Time to first screen (customer/rider) | LCP ≤ 2.5 s on Slow 4G Moto G-class; TBT ≤ 300 ms; CLS ≤ 0.1 | Lighthouse CI |

### 8.10 CI pipeline (the order matters)

1. Install with a frozen lockfile.
2. `gitleaks` on the diff and history.
3. `pnpm audit --prod`.
4. Lint.
5. Typecheck.
6. Build shared packages.
7. API unit tests with coverage.
8. API integration tests (Mongo memory server).
9. Contract e2e + lifecycle e2e (Mongo + Redis services).
10. Frontend tests with coverage.
11. Build all apps.
12. Bundle budgets + Lighthouse CI.
13. Docker build + Trivy image scan.
14. Migration dry-run against a staging clone.
15. On `main`: deploy to staging, run the smoke suite.
16. Manual approval: deploy to production (Render stays `autoDeploy: false`).

---

## 9. Production operations

### 9.1 Environments

| Environment | API | Database | Redis | Purpose |
|---|---|---|---|---|
| Local | `localhost:5000` | Docker Mongo or Atlas M0 | Docker Redis or none | Development |
| Staging | `api-staging` always-on small | Atlas M0/M2, separate DB | Upstash/Render Redis | Every merge, smoke, load tests |
| Production | `fast-food-management-system` always-on | Atlas M10+ (or M2 + mongodump) | Paid Redis | Real customers |

### 9.2 Release gates

| Gate | Evidence | Blocks |
|---|---|---|
| All tests green | CI | Any deploy |
| Coverage gates met | CI report | Any deploy |
| Bundle and latency budgets | CI | Any deploy |
| gitleaks + audit clean | CI | Any deploy |
| Migration dry-run | CI log | Any deploy with a migration |
| Staging smoke green | Smoke suite | Production deploy |
| Owner approval | Render manual deploy | Production |
| Rollback plan written | PR description | Production |

### 9.3 Secrets management

| Secret | Where | Rotation |
|---|---|---|
| `MONGO_URI` | Render env group | Yearly or on incident |
| `JWT_SECRET` | Render env group | 90 days or on incident (logs users out) |
| `JWT_REFRESH_SECRET` | Render env group | 90 days (logs users out) |
| `SETTLEMENT_QR_SECRET` | Render env group | 90 days (invalidates old QRs only) |
| `OTP_PEPPER` | Render env group | On incident |
| `REDIS_URL` | Render env group | Yearly |
| `CLOUDINARY_*` | Render env group | Yearly |
| `FCM_SERVICE_ACCOUNT_JSON` | Render env group | On incident |
| `GOOGLE_SERVICES_JSON` | GitHub Actions secret | Per Firebase app |
| Android keystore | GitHub Actions secret | Never rotate without a Play upload key reset |
| `SENTRY_DSN` | public env (not a secret) | n/a |

Rules: no `.env` file in git ever; `.env.example` contains placeholders only; every secret has an owner and a rotation date; gitleaks and GitHub push protection are on; a leaked secret triggers the rotation runbook, not a "delete the commit".

### 9.4 Backups and restore drill

- Atlas M10+ continuous backup, or daily `mongodump --gzip` at 02:00 PKT to S3/R2 with 30-day retention and a weekly copy kept 90 days.
- A restore drill every quarter: restore the latest dump into a scratch database, run the smoke suite against it, record duration. Target RPO 24 h (or 1 h with continuous backup), RTO 2 h.
- Cloudinary originals: keep a manifest so menu images can be re-uploaded; the menu falls back to an emoji when an image is missing.
- Backups are useless until restored once: the drill record is part of the go-live checklist.

### 9.5 Monitoring, alerts and SLOs

| Signal | Alert threshold | Action |
|---|---|---|
| `/v1/health` down | 2 consecutive checks (1 min) | Page: check API and Mongo |
| API 5xx rate | > 2% for 5 min | Page |
| Order-create p95 | > 250 ms for 10 min | Investigate DB region/index |
| Menu p95 | > 80 ms for 10 min | Check cache |
| BullMQ queue depth | > 50 for 10 min | Check worker and Redis |
| No-rider events | > 3 in 15 min | Call riders / check presence |
| Cash discrepancy | any non-zero on delivery | Admin review next morning |
| Settlement mismatch | any from reconciliation | Page the owner |
| Backup job failed | 1 run | Fix before the next night |
| Sentry error spike | > 20 new events/min | Triage |

SLOs for launch: availability ≥ 99.5% per month; order-create p95 ≤ 250 ms; delivery success ≥ 99%; tracking latency ≤ 2 s; zero unexplained cash variance.

### 9.6 Incident runbook

Severity: **P1** orders cannot be taken or money is wrong; **P2** a feature is degraded; **P3** cosmetic.

First 15 minutes for any P1: confirm with `/v1/health` and Sentry, declare the incident, stop the bleeding (rollback or disable the feature flag), tell the owner, write timestamps.

| Scenario | First checks | Mitigation |
|---|---|---|
| API down / 5xx spike | Render status, health, Sentry, Mongo connection | Roll back the last deploy; restart; check env |
| Mongo down / connection pool exhausted | Atlas status, health detail, slow queries | Fail over, raise the pool, kill the runaway query |
| Redis down | Health detail, queue depth | Orders still go READY (code handles Redis absence); sockets degrade to polling; restore Redis |
| Orders stuck (no rider) | Board Exceptions, rider presence, queue | Call riders, assign manually, extend offers |
| Stuck assigned / failed delivery | OTP attempts, rider status | Unassign, re-dispatch, reset OTP, admin override |
| Cash discrepancy | Order drawer, ledger entries | Reconcile with the rider and the settlement record; never edit silently |
| Suspected secret leak | gitleaks, provider logs | Rotate the secret, revoke sessions, force logout, inspect access logs |
| Bad deploy | Render deploy history | Redeploy the previous version; if a migration ran, run its rollback script |
| Data loss | Backup status | Restore to a scratch DB, verify, then restore production |

### 9.7 Data migrations

`migrate-mongo` with `apps/api/migrations/YYYYMMDDHHMM-description.js` and a `migrations` collection ledger. Every migration has an `up` and a `down`; CI runs `up` against a staging clone and then `down`; the deploy runs `up` before the new API starts. Existing one-off scripts (`migrate-idempotency-index.mjs`, `migrate-rider-fixed-salary.mjs`) are converted into the ledger.

### 9.8 Play Store release

1. Package IDs: `com.fastfood.customer` and the rider equivalent (verify in `android/app/build.gradle`).
2. Signed AAB built in CI with a keystore from secrets; `versionCode` increments on every upload.
3. Play Console: app content (privacy policy URL, ads none, data safety form - location collected, phone/name collected), background-location declaration with a short video, foreground-service justification, target API level current.
4. Internal testing → closed testing (Google's tester requirements for new accounts) → production with a staged rollout 10% → 50% → 100%.
5. Store listing: screenshots, short/full description, icon, feature graphic, support contact.
6. Review may take 1–7 days; plan it in week 14, not the launch week.
