# FastFood Platform — Final Implementation Plan

**Repository:** `D:\fast-food-management-system` · **Baseline:** `REVIEW_REPORT.md` at commit `6a62b15` · **Date:** 22 December 2026
**Audience:** the owner and the developer partner (1–2 developers).

**Fixed business rules this plan never changes:** one restaurant in Chiniot, Punjab; delivery only inside a 15 km radius that admins cannot widen; cash on delivery only; rider cash ledger and settlement; the 6-digit doorstep delivery OTP; Leaflet with OpenStreetMap-style maps; FCM push; money always as integer paisa; the server always decides the final price.

## Assumptions

1. The review at commit `6a62b15` is the baseline. The plan uses the review's finding IDs (CQ, ST, IN, PF, SEC) as the definition of done, and `CUSTOMER_EXPERIENCE.md` section 8 (#1–#14) as the customer-facing definition of done. `AUDIT_AND_ROADMAP.md` is treated as outdated; `REVIEW_REPORT.md` Appendix A decides what is already fixed.
2. "10/10" means an independent re-reviewer, using the same method as `REVIEW_REPORT.md` (a static read of the code, configuration and documents on disk), finds objective evidence for every area. That is why every acceptance criterion below leaves an artefact in the repository: a test, a CI gate, a config value or a runbook entry.
3. The team is 1–2 developers. Effort is in developer-days: **S** = up to half a day, **M** = 1–3 days, **L** = more than 3 days.
4. A modest running budget is acceptable: roughly US$80–150 per month for always-on API hosting, a paid Redis, an Atlas tier with backups, error tracking and map tiles. Exact prices must be confirmed at purchase; section 11 lists the options.
5. Customer sign-in verification is **not** a fixed business rule. The 6-digit *doorstep* OTP is fixed and stays exactly as it is. Section 11 puts the customer-identity options to the owner.
6. Online payments are out of scope until Phase 3. When they arrive they sit behind a provider abstraction and COD keeps working unchanged.
7. No `.env` file and no archive was opened while writing this plan. Secrets are referred to by name only.
8. Where the code on disk differs from any document, the code wins. I re-checked a sample of findings across all five areas against the source (for example `redeemPoints` in `CheckoutScreen.tsx`, the 100 km DTO cap in `app-config.module.ts`, the WebSocket-only gateway, the missing `lastSeen` offline logic, the non-atomic `finalizeDeliverySideEffects`, and the `JWT_SECRET`-signed settlement QR). All were still open at this commit. The items `REVIEW_REPORT.md` Appendix A marks as fixed (OTP returned as JSON, rider creation, menu 100× prices, `READY` without Redis, and so on) are **not** planned again.

---

## 1. Executive summary

### 1.1 Score now versus target

| Area | Now (review) | Target | What closes the gap |
|---|---|---|---|
| **Code quality** | 7.0 | **10** | One API contract shared by all apps, real-Mongo integration tests for the money paths, a full order-lifecycle test, module splitting, an enforced `any` budget, and every CQ finding closed. |
| **Structure** | 7.0 | **10** | Staging environment, regenerated docs, no committed build output or archive, one shared frontend API client, a migration ledger, and every ST finding closed. |
| **Performance** | 6.5 | **10** | API/Atlas/Redis in one region, fewer round trips on order creation, cached menu, lazy map routes, socket fan-out batching, and CI-enforced latency and bundle budgets backed by a load test. |
| **Security** | 4.5 | **10** | Rotated and purged secrets with scanning, verified customer identity, a complete auth lifecycle, atomic money writes, backups with a restore drill, monitoring, and every SEC finding closed. |
| **Market readiness** | 5.5 | **10** | A release process with gates, a real Android push path tested on devices, a supervised pilot, SLOs and alerts, an incident runbook, and a green go-live checklist. |
| **Headline** | **5.9** | **10** | |

### 1.2 The main ideas

1. **Seal the secrets before anything else.** A tracked archive still contains live credentials (SEC-19). Rotate every key it held, purge the archive from history, exclude it from Docker, and make secret scanning a CI gate. Nothing else matters if someone else holds the database password.
2. **Make the money path one transaction.** Delivery currently marks the order delivered before the rider ledger and loyalty are written (`finalizeDeliverySideEffects`). One crash loses cash or points. Use a Mongo transaction plus an outbox and a nightly reconciliation. The same rule covers promo use and stock release.
3. **One contract, not four opinions.** The admin/store/promo/loyalty/phone mismatches (CQ-01/02/03/15) are all the same root cause: each app re-declares the shapes. Make `packages/shared-types` the single contract and fail CI on drift.
4. **Verify the customer once per device, not on every order.** Today anyone with a phone number can read a customer's orders and addresses (SEC-01). Require an OTP when a phone is used on a new device or changed, trust the device afterwards, and normalise phone numbers with one shared function.
5. **Tracking is a state snapshot, not a stream of hope.** Every reconnect, app resume, push tap or server restart must re-fetch the same order snapshot and re-join the room. The rider pin is a bonus; the status, ETA and OTP must always be correct.
6. **Co-locate the infrastructure, then measure.** The API is in Singapore, the users are in Chiniot, and the database and Redis regions are undocumented. Put API, Atlas and Redis in one region first; cut serial round trips second; only consider another host if the measured p95 still misses the budget.
7. **Keep the stack.** NestJS, MongoDB, Redis/BullMQ, Socket.IO, React/Vite, Capacitor, Leaflet and FCM are the right tools for this team. The review finds no rewrite that would fix a top-ten problem. Replace infrastructure and practices, not frameworks.

### 1.3 Where this plan deliberately differs from the obvious plan

The obvious plan is "fix all 87 findings in ID order, then add every recommended tool". This plan argues with that:

- **Evidence over volume.** A re-review scores what it can see in the repo. Twelve fixes that prevent data loss, duplicate cash or account takeover earn more than forty cosmetic ones. Low findings are batched, not skipped.
- **No full OpenAPI rewrite.** The review offers either Swagger codegen or reusing the shared Zod schemas. Codegen across 42 DTOs and three frontends is a multi-week migration with churn. Reusing the existing Zod package is smaller, removes the unused-schema finding (CQ-18) at the same time, and gives runtime validation on both sides. Swagger stays as an optional export, not the contract.
- **No forced SMS OTP on every order.** It is secure but expensive and hurts conversion in a COD market. The plan asks for an OTP only on a new device or a phone change, with a trusted-device token afterwards, and puts the final choice to the owner.
- **No region migration just for the sake of it.** Render has no India region. Moving only the database to Mumbai while the API stays in Singapore would make latency worse. Co-locate everything in the same region first and re-measure.
- **No microservices, no Postgres, no React Native.** Each would cost months and fix nothing on the top-ten list.

### 1.4 What "done" looks like for the customer

A customer opens the app, browses, customises, sees a server-calculated total at checkout, pins an address that is checked against the 15 km radius immediately, signs in without a password on a trusted device, places one order (even after a timeout and reload), watches the real status and rider on a map that survives bad networks and server restarts, reads the 6-digit OTP, pays exactly the amount shown, and can rate and reorder afterwards. Section 3 is the full specification of that journey.

---

## 2. What "10/10" means

Each area below lists the evidence a re-reviewer must be able to find, how they would check it, and the work packages that produce it. "Zero open findings" always means every ID from the review is closed or has an accepted "won't fix" with a written reason in the traceability matrix (section 6).

### 2.1 Code quality → 10

| Evidence the reviewer needs | How it is checked | Produced by |
|---|---|---|
| Zero open CQ findings of Critical/High/Medium severity, and every Low either closed or reasoned | Section 6 matrix plus code | P1-02, P1-03, P1-04, P1-10, P1-11, P2-01, P2-02, P2-04, P2-08, P2-10 |
| Real-Mongo integration tests for the four money/state paths: rider claim, OTP attempt cap, settlement over-payment, delivery finalisation | `pnpm --filter @fastfood/api test:integration` runs green against `mongodb-memory-server` | P2-02 |
| One end-to-end order-lifecycle test (create → kitchen → accept → picked up → OTP deliver → ledger and loyalty asserted) | `pnpm --filter @fastfood/api test:e2e:lifecycle` | P2-02 |
| Component tests for checkout totals/phone validation, tracking, admin settings/promos, rider offer sheet | `pnpm --filter @fastfood/customer test` and the admin/rider equivalents | P2-02 |
| No file over ~400 lines for a Nest module; schema/service/controller/DTO split | `riders.module.ts`, `app-config.module.ts`, `promos.module.ts` are gone, replaced by four files each | P2-01 |
| `any` count at or below an explicit budget (target ≤ 20 in source, down from ~180), with a lint rule | `eslint` reports the count; CI fails above budget | P2-01 |
| Zero implicit type coercion in DTOs | `enableImplicitConversion` removed from `main.ts`; DTOs use explicit `@Type(() => Number)` | P1-04 |
| Coverage gate | API lines ≥ 70%, branches ≥ 60%; each frontend lines ≥ 60% | P2-02 |

### 2.2 Structure → 10

| Evidence | How it is checked | Produced by |
|---|---|---|
| Zero open ST findings | Section 6 matrix | P0-01, P1-03, P1-07, P2-01, P2-07 |
| No tracked `dist/` and no archive | `git ls-files` contains no `apps/*/dist`, `packages/*/dist`, `fast-food-management-system.zip` | P0-01 |
| A documented dev → staging → prod promotion path | `README.md`/`PROJECT.md` plus `render.yaml` with a staging service | P2-07 |
| Regenerated `PROJECT.md` and audit notes matching the code | Docs read against the current commit | P2-07 |
| One shared frontend client package instead of three drifting copies | `packages/api-client` is imported by customer, admin and rider | P2-08 |
| Migration ledger | `apps/api/migrations/` and a `migrations` collection in Mongo | P2-07 |

### 2.3 Performance → 10

| Evidence | How it is checked | Produced by |
|---|---|---|
| Zero open PF findings | Section 6 matrix | P1-06, P1-08, P2-03, P2-04, P2-05 |
| Order-create server p95 ≤ 250 ms (in-region DB) and on-device p95 ≤ 500 ms | k6 threshold plus API histogram | P1-06, P2-03, P2-05 |
| Menu list p95 ≤ 80 ms once cached; admin board p95 ≤ 150 ms; rider location end-to-end ≤ 500 ms | Same histogram and k6 thresholds | P2-03, P2-05 |
| Initial gzip JS: customer ≤ 180 KB, rider ≤ 180 KB, admin ≤ 220 KB, with maps and heavy routes lazy | `size-limit` in CI | P2-03 |
| 500 orders/hour for 30 minutes with error rate < 0.1% | k6 report committed under `tests/load/` | P2-05 |
| API never sleeps | Uptime monitor and `render.yaml` plan are always-on | P1-06 |

### 2.4 Security → 10

| Evidence | How it is checked | Produced by |
|---|---|---|
| Zero open SEC findings | Section 6 matrix | P0-01, P1-01, P1-02, P1-05, P1-06, P2-06, P2-07 |
| Every leaked credential rotated; archive purged from history; gitleaks green | gitleaks CI job; `git log --all -- fast-food-management-system.zip` returns nothing | P0-01 |
| A returning customer on a new device must verify the phone before seeing history | Manual and e2e test | P1-01 |
| Password reset/change, no last-admin lockout, refresh-token family revocation, separate QR secret, audit log | Auth integration tests | P1-05 |
| Backups exist and a restore drill succeeded | Drill record in `docs/operations/restore-drill.md` | P1-06 |
| Monitoring and alerts | An intentional staging outage fires an alert within 5 minutes | P1-06, P2-06 |
| No high/critical dependency advisories; static apps send CSP/HSTS/X-Frame-Options | `pnpm audit --prod`, response headers check | P2-07 |
| Sensitive actions are audited | `AuditLog` rows for settlement, salary, suspension, settings | P1-05 |

### 2.5 Market readiness → 10

| Evidence | How it is checked | Produced by |
|---|---|---|
| Every customer problem #1–#14 closed | Section 6 matrix plus manual walkthrough | P1-01, P1-04, P1-08, P1-10, P1-11, P1-06, P2-09 |
| Android push and background GPS work on a physical device with the app killed | Device test record in `docs/operations/device-matrix.md` | P1-07 |
| Play Store internal testing build installed and used for a supervised pilot | Pilot log and signed AAB | P2-07, section 12 |
| A five-day supervised pilot with real customers completed with no lost order, no duplicate cash and no tracking gap longer than 2 minutes | Pilot report | Section 12 |
| SLOs, dashboards and an incident runbook exist | `docs/operations/` | P2-05, P2-06, P2-07 |
| Play Store listing is live on internal testing with a privacy policy, terms and a published support contact | Play Console + the live pages | P2-07, section 10 |
| The go-live checklist (section 10) is fully green | Checklist signed | All |
