### Phase 2 — Public launch (weeks 6–8)

#### P2-1 · Load test, capacity model and performance budgets

**Apps:** API, all · **Effort:** M · **Depends on:** P1-8, P1-10
**Findings closed:** PF-13

- **Files/modules:** new `tests/load/` (k6 scripts + data setup), CI performance job, a budget file (`perf-budget.json`), `PROJECT.md`.
- **Approach:** Write a k6 scenario that browses the menu, places orders (with realistic 3-item carts, promo and points), moves them to READY, accepts as riders and delivers, at 500 orders/hour plus 10× browse traffic. Run it against staging with production-like data (a seeded menu of 100 items and 10k historical orders). Record p50/p95/p99 per endpoint, error rate, socket fan-out and Mongo/Redis utilization. Enforce the budgets from section 2.3 in CI (a shorter smoke run per PR, the full run nightly). Build the rider capacity model with the measured round-trip time and kitchen prep time, and produce a shift plan for the real peak.
- **Acceptance criteria:** the full run meets the budgets with < 1 % errors; a regression of 50 % in order-create latency fails the nightly job; the capacity model states riders needed per peak hour with the measured inputs; the plan is reviewed with the owner.
- **Tests:** the load scripts themselves; a small smoke scenario in PR CI.
- **Risk / rollback:** load tests can pollute staging data (use a dedicated staging DB and clean up). Budgets that are too tight cause false failures; start at the measured baseline + 20 % and ratchet.
- **Note:** 500 orders/hour is an API stress target, not a plausible single-restaurant peak; the fleet and kitchen are the real limits (see the review's scalability verdict).

#### P2-2 · Staging rehearsal, restore drill and incident runbook

**Apps:** operations · **Effort:** M · **Depends on:** P0-5, P1-14, P2-1
**Findings closed:** supports SEC-03, SEC-04 evidence

- **Files/modules:** `docs/runbook.md`, `docs/restore-drill.md`, `render.yaml`, Atlas console, on-call notes.
- **Approach:** Restore a production-like backup into a scratch database, run the app against it, and record the restore time (RTO) and the data-loss window (RPO) with the exact commands. Write an incident runbook: API down, Mongo down, Redis down, queue stuck, leaked secret, rider cash mismatch, wrong order delivered, deploy rollback. Rehearse at least three scenarios on staging (API down, Redis down, bad deploy) and time the recovery.
- **Acceptance criteria:** a restore drill is documented with date, RTO and RPO and a successful smoke test after restore; an API-down alert pages in 5 minutes; a Redis-down drill degrades without 500s; a bad deploy is rolled back in under 10 minutes; the runbook links every command.
- **Tests:** the drills themselves, repeated quarterly.
- **Risk / rollback:** restoring over production is dangerous; always restore to a scratch instance and change the connection string for verification.

#### P2-3 · Android release and store submission

**Apps:** customer, rider · **Effort:** M · **Depends on:** P1-7
**Findings closed:** supports ST-04/IN-02 evidence

- **Files/modules:** release workflow, `android/app/build.gradle`, signing keystore in CI secrets, Play Console listings, privacy policy pages.
- **Approach:** Set the application IDs (customer `com.fastfood.customer`, rider as configured), version codes, target SDK, and a release keystore stored as base64 in CI secrets. Build a signed AAB in CI for both apps. Prepare Play Console listings (screenshots, descriptions, privacy policy URL, data safety form, content rating). Publish to internal testing first, then closed testing with the owner's staff, then production. Document the rollback (halt rollout, upload a higher version code).
- **Acceptance criteria:** a signed AAB installs from the internal testing track, push and background GPS work, the data safety form matches what the app collects, and a rollout can be halted.
- **Tests:** the 3-device matrix from P1-7 on the release build (not the debug build), plus a fresh-install test.
- **Risk / rollback:** Play review delays; submit the test build early. Losing the keystore means a new app listing; back it up in two secret locations.

#### P2-4 · Go-live rehearsal and sign-off

**Apps:** all · **Effort:** S · **Depends on:** P2-1, P2-2, P2-3
**Findings closed:** none directly (proves the rest)

- **Files/modules:** `docs/go-live-checklist.md` (section 10 of this plan), `docs/runbook.md`, staging environment, a real device and a test rider account.
- **Approach:** Run the section 10 checklist on staging with the owner and the team, place a real test order on a real device with a real rider, settle cash, and sign off. Freeze code for 48 hours before launch except for launch-blocker fixes.
- **Acceptance criteria:** every item in section 10 is checked and signed, or explicitly waived by the owner with a reason and a date.
- **Tests:** the checklist itself, plus one full real-device order (place → kitchen → rider → OTP → settlement) and one forced-failure drill.
- **Risk / rollback:** the launch can be postponed by any red item; that is the point.

### Phase 3 — Market-leading (months 2–6)

#### P3-1 · Customer web push and offline app shell

**Apps:** customer web · **Effort:** M · **Depends on:** P1-5
**Findings closed:** IN-12

- **Files/modules:** `apps/customer/public/sw.js`, `manifest.webmanifest`, `apps/customer/src/lib/push.ts`, `apps/api` VAPID/web-push config, `apps/customer/index.html`.
- **Approach:** Add a service worker with an app-shell cache (offline menu and last tracking snapshot), web push subscription (VAPID or FCM web), and a manifest. Reuse the existing push registration abstraction. Test on Chrome Android and Safari iOS (with its limitations documented).
- **Acceptance criteria:** the web app opens offline with the last menu, receives a push when a tab is closed, and deep-links into tracking.
- **Tests:** Lighthouse PWA checks, manual push tests on two browsers, an offline reload test with the network disabled.
- **Risk / rollback:** iOS web push support is limited; the feature degrades to no push, never a broken app.

#### P3-2 · Smarter dispatch and fleet operations

**Apps:** API, admin, rider · **Effort:** L · **Depends on:** P1-3, P2-1
**Findings closed:** none (growth)

- **Files/modules:** `orders.service.ts` (dispatch), `jobs.module.ts`, `riders.module.ts`, `apps/admin/src/pages/DashboardPage.tsx` fleet map, rider shift screens.
- **Approach:** Nearest-idle-rider dispatch with a per-rider offer queue, shift management, auto-offline, fleet ETA, and a live heat map. Use the measured round-trip times. Keep the atomic claim.
- **Acceptance criteria:** a measured reduction in average assignment time and failed offers on a simulated fleet, with no double assignment.
- **Tests:** a dispatch simulation with a synthetic fleet (100 scenarios), a chaos test where a rider goes offline mid-offer, and a concurrency test for double assignment.
- **Risk / rollback:** a smarter algorithm can starve riders; keep the current round-robin as a flag fallback.

#### P3-3 · Online payments behind a provider abstraction

**Apps:** API, customer · **Effort:** L · **Depends on:** P1-2
**Findings closed:** none (business growth; explicitly later)

- **Files/modules:** new `apps/api/src/modules/payments/` (`payment-provider.interface.ts`, `cod.provider.ts`), `orders.service.ts`, `apps/customer/src/screens/CheckoutScreen.tsx`.
- **Approach:** Define `PaymentProvider` (`createIntent`, `confirm`, `refund`, `handleWebhook`) with the existing COD implementation. Add one provider (Easypaisa/JazzCash/card) in a later phase with webhook signature verification, idempotent capture, and a reconciliation report. COD remains the default and must never break.
- **Acceptance criteria:** a payment can be taken, refunded and reconciled without changing the order state machine; a failed payment does not lose the order; COD still works with the provider disabled.
- **Tests:** provider contract tests against a fake provider, webhook replay tests, refund reconciliation tests, and a COD regression suite.
- **Risk / rollback:** payment providers add PCI scope and reconciliation work; a feature flag turns the provider off and COD continues.

#### P3-4 · SLOs and continuous review

**Apps:** all · **Effort:** M · **Depends on:** P2-1, P1-9
**Findings closed:** none (keeps the 10/10)

- **Files/modules:** `docs/slo.md`, Sentry dashboards, alert rules, `docs/review-checklist.md`.
- **Approach:** Define SLOs (order create p95 < 500 ms on-device, delivery completion success > 99.9 %, tracking update < 1 s, API availability 99.9 %) with error budgets. Add a monthly review that re-runs the review method (or a checklist version) and opens regressions as findings with IDs.
- **Acceptance criteria:** dashboards for each SLO, an alert at 50 % budget burn, and a monthly report.
- **Tests:** alert-threshold tests with synthetic metrics; the monthly review checklist executed once and archived.
- **Risk / rollback:** alert fatigue; tune thresholds.
