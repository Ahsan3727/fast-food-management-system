---

## 8. Quality strategy

### 8.1 The pyramid, with tools

| Layer | Tool | Scope | Gate |
|---|---|---|---|
| **Unit** | Jest (API), Vitest (frontends) | Pricing, state machine, helpers, stores, components | Must pass; existing 79 API + ~109 frontend tests stay green |
| **Integration (real persistence)** | Jest + `mongodb-memory-server` (pinned, replica set) + real Redis where semantics matter | Rider claim race, OTP cap, settlement over-payment, delivery finalisation, promo/loyalty concurrency | Must pass in CI; money-path branches ≥ 90% |
| **Contract** | Supertest against the real pipe/guards with mocked services (existing `contract.e2e-spec.ts`) + the OpenAPI drift check | Routes, RBAC, DTO validation, response shapes | Must pass; drift check blocks |
| **Order-lifecycle e2e** | Jest + real services + ephemeral Mongo/Redis | One order through every state and side effect, including failure and recovery | Must pass in CI (< 5 min) |
| **Frontend component** | Testing Library + MSW | Checkout totals/phone/pin, tracking states, admin board/settings/promos, rider sheet | Critical screens ≥ 80% |
| **Load** | k6 | Browse / checkout / rider delivery at 500 orders/hour, 30-min soak | Nightly thresholds |
| **Frontend performance** | Lighthouse CI | Bundle budgets, TTI/LCP on a throttled profile | Blocks on budget |
| **Android device** | Manual checklist on named devices | Push when killed, background GPS with screen off, battery, deep links | Recorded matrix per release |
| **Security** | gitleaks, `pnpm audit`, CodeQL, Dependabot | Secrets, dependencies, static analysis | Blocks on High/Critical |

### 8.2 Concrete test inventory to add

- `apps/api/test/integration/rider-claim.spec.ts` — two concurrent accepts, exactly one wins, the loser gets 409.
- `apps/api/test/integration/otp-cap.spec.ts` — 5 wrong attempts lock; the 6th is rejected; a re-dispatch resets and rotates.
- `apps/api/test/integration/settlement.spec.ts` — over-payment rejected; concurrent settle → one success + one `alreadySettled`; ledger never negative; QR replay rejected.
- `apps/api/test/integration/delivery-finalisation.spec.ts` — commit writes order + ledger + loyalty; an injected abort writes none; a seeded mismatch is reported.
- `apps/api/test/integration/promo-loyalty.spec.ts` — last promo use and last points under concurrency; cancel refunds both.
- `apps/api/test/lifecycle.e2e-spec.ts` — the worked example (§3.1) end to end with recorded socket events.
- `apps/api/test/idempotency.e2e-spec.ts` — same key twice → one order, replay header; a different payload with the same key → 409.
- `apps/api/test/service-area.spec.ts` — 16 km settings rejected; a stored 100 km is clamped; an order at 20 km is rejected.
- `apps/customer/src/screens/CheckoutScreen.spec.tsx` — 50 points shows −Rs. 50 and the submit payload is `50`; 12 phone vectors; outside-radius pin is red and submit disabled; timeout retry reuses the key.
- `apps/customer/src/screens/TrackOrderScreen.spec.tsx` — OTP card from PREPARING to PICKED_UP, REJECTED terminal banner, stale rider label after 60 s, polling fallback.
- `apps/customer/src/screens/OrdersScreen.spec.tsx` — page 2 loads, "Load more" disappears only at the true end.
- `apps/admin/src/pages/DashboardPage.spec.tsx` — an old DELIVERY_FAILED order shows in Exceptions; re-dispatch action.
- `apps/admin/src/pages/StoreAndPromosPage.spec.tsx` — every field saves; a capped promo is created; the radius is disabled.
- `apps/rider/src/components/DeliveryRequestSheet.spec.tsx` — the countdown uses the server `expiresAt` and auto-declines at 0 exactly once.
- `packages/utils/src/phone.spec.ts` + a shared `phone-vectors.json` used by the customer and API tests.

### 8.3 Coverage gates

| Package | Lines | Branches | Notes |
|---|---|---|---|
| `apps/api` | ≥ 70% | ≥ 60% | order services (pricing/lifecycle) branches ≥ 75%; money paths ≥ 90% |
| `apps/customer` | ≥ 50% | ≥ 40% | checkout/tracking ≥ 80% lines |
| `apps/admin` | ≥ 40% | ≥ 30% | board/settings/promo ≥ 70% |
| `apps/rider` | ≥ 40% | ≥ 30% | delivery sheet/assigned screen ≥ 70% |
| `packages/utils`, `shared-types` | ≥ 90% | ≥ 80% | pure functions |

Configured in each package's test config and run with `--coverage` in CI. The thresholds ratchet upward, never down, and a PR that lowers one fails.

### 8.4 Performance budgets (enforced, not aspirational)

| Budget | Target | Enforced by |
|---|---|---|
| Order create, server p95 | ≤ 250 ms with Mongo in-region | k6 nightly + metrics alert |
| Order create, on-device p95 | ≤ 500 ms | k6 + client RTT budget (region table) |
| Menu list p95 | ≤ 80 ms (cached) | k6 |
| Admin board p95 | ≤ 150 ms | k6 |
| Rider location end-to-end | ≤ 500 ms | socket load script |
| Order-create DB round trips | ≤ 12 for a 3-item cart with promo + points | Mongo profiler assertion in the integration test |
| Customer initial JS | ≤ 160 KB gzip | Lighthouse CI |
| Rider initial JS | ≤ 170 KB gzip | Lighthouse CI |
| Admin initial JS | ≤ 200 KB gzip | Lighthouse CI |
| Time to first screen | ≤ 2.5 s on the Moto G Power throttled profile | Lighthouse CI |
| API error rate under load | < 1% | k6 |

### 8.5 Real-device Android matrix

| Device | Android | Tests |
|---|---|---|
| Samsung Galaxy A14 | 14 | FCM when killed, notification tap deep link, GPS screen-off 30 min, battery % |
| Redmi Note 12 | 13 | OEM battery killer settings, FCM, GPS |
| Any device | 12+ | Notification permission denial path, location "while in use" vs "always" |

Each release records pass/fail per row in `docs/testing/android-matrix.md`. `google-services.json` is supplied by CI, never committed.

### 8.6 The CI pipeline, as code

`ci.yml` on every PR:
1. `pnpm install --frozen-lockfile`
2. gitleaks
3. `pnpm --filter @fastfood/shared-types build` + `utils build`
4. `node scripts/check-tokens.mjs`
5. `pnpm lint` (0 warnings)
6. `pnpm typecheck`
7. `any-budget` check
8. Customer/admin/rider Vitest with coverage
9. API Jest unit + contract e2e
10. API integration + lifecycle e2e (Mongo replica set service container)
11. `pnpm build`
12. OpenAPI drift check
13. Docker build
14. `pnpm audit --prod` (High fails)

`performance.yml` nightly (staging): k6 + Lighthouse. `android.yml` on tags: build the APK/AAB with the Firebase secret injected.

### 8.7 Test data and environments

- Integration tests create their own isolated database per file (`fastfood_test_<random>`), seed through the services, and drop it afterwards. No shared fixture that could hide ordering bugs.
- Staging is seeded from an anonymised production dump (phones and addresses replaced, order totals preserved) so the load test sees realistic cardinality.
- No test ever uses production credentials, and no test writes to production.

### 8.8 Definition of done for a pull request

1. The finding's acceptance criteria are met and the test is committed.
2. `pnpm lint && pnpm typecheck && pnpm test` pass locally.
3. The traceability row in §6 is updated with the PR link.
4. Any new env var is in the example files and the ops docs (never a value).
5. The rollback note in the package is still accurate.
