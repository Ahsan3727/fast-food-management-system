# FastFood Delivery Platform — Implementation Plan to 10/10

**Prepared for:** the owner and the developer partner
**Baseline:** `REVIEW_REPORT.md`, commit `6a62b15`, 22 December 2026
**Scope:** `apps/api`, `apps/customer`, `apps/admin`, `apps/rider`, `packages/shared-types`, `packages/utils`, `packages/ui`, deployment and CI.

## Assumptions

1. The code read for this plan is the working tree at `D:\fast-food-management-system` (commit `6a62b15` plus a local commit). Where the review makes a claim, I re-checked the identifier in the code. Findings that I verified still reproduce: CQ-01, CQ-02, CQ-03, CQ-05, CQ-11, CQ-15, ST-11, IN-01, IN-03, IN-11, PF-01, PF-03, SEC-07 and SEC-19 (the archive is still tracked). Appendix A of the review lists the earlier audit items that are already fixed; this plan does not redo them.
2. The team is 1–2 full-stack developers with access to at least two physical Android phones. Effort estimates are in developer-days for someone who knows the codebase.
3. Prices (Render, MongoDB Atlas, Redis, Twilio/WhatsApp, MapTiler, Play Store) are list prices at the time of writing. They are stated as ranges and must be confirmed in each console before purchase.
4. "10/10" means a re-reviewer using the same method as `REVIEW_REPORT.md` (static read of code and config, plus running the documented tests and checking the documented evidence) finds no open Critical/High finding, every area-specific piece of evidence present, and every claim in this plan demonstrable. A score is not a promise; it is evidence a reviewer can check.
5. Nothing in this plan changes the fixed business rules: one restaurant in Chiniot, delivery only within 15 km, cash on delivery, the rider cash ledger and settlement, the 6-digit doorstep OTP, Leaflet with OpenStreetMap-style tiles, FCM push, integer paisa, and server-authoritative pricing.
6. New service names, staging URLs, secret names and dashboards are proposals; the existing production names stay as they are.
7. No `.env` file and no archive was opened for this plan. Secrets are referred to by name only.

---

## 1. Executive summary

The platform is a strong domain core wrapped in a fragile operations shell. Order pricing, the state machine, the rider claim, the OTP cap, the cash ledger and the signed settlement QR are already good enough to keep. What is missing is everything around them: a leaked credential archive, a customer identity that anyone can claim with a phone number, a delivery completion that can lose cash if the process dies halfway, contract mismatches between admin forms and the API, free-tier hosting that sleeps, no backups, no monitoring, and no test that ever touches a real database.

The score is **5.9/10** today. The gap is not one big rewrite; it is a set of about 87 concrete defects plus a handful of missing operational capabilities. The plan fixes them in four phases: secrets and identity first, then the money and order path, then public-launch operations, then market-leading features. The most important outcome is the customer one: an order must never be lost, never be charged twice, never show a different total from the one collected at the door, and tracking must survive network loss, an app kill and a server restart.

| Area | Current | Target | What the target needs |
|---|---|---|---|
| Code quality | 7.0 | 10 | One API contract, smaller modules, a real `any` budget, integration tests of the money paths |
| Structure | 7.0 | 10 | Staging environment, migration ledger, regenerated docs, clean repo |
| Performance | 6.5 | 10 | One region for API/database/cache, measured p95 budgets, indexes proven, lazy bundles |
| Security | 4.5 | 10 | Rotated and purged secrets, verified customer identity, atomic money writes, backups, monitoring |
| Market readiness | 5.5 | 10 | Working push and background GPS on real devices, load test, runbooks, a fully green go-live checklist |
| **Overall** | **5.9** | **10** | |

The 87 findings break down as **3 Critical** (SEC-01, SEC-19, CQ-11), **10 High**, **38 Medium** and **36 Low**. The 14 customer-facing problems in `CUSTOMER_EXPERIENCE.md` §8 are mapped in section 6.6.

**The five ideas that get each area to 10:**

1. **Remove the irrecoverable risks first.** Rotate every secret that was in the tracked archive, purge it from git history, add secret scanning, and stop passwordless phone takeover. These are the only findings where a normal day of operation can lose the business rather than annoy a user.
2. **Make the order lifecycle provable.** Delivery finalisation, the rider ledger, loyalty and promo use go into one Mongo transaction with an outbox for notifications, backed by a nightly reconciliation job and integration tests that inject a failure mid-write.
3. **Make the contract single-source.** Generate an OpenAPI document from the API and a typed client from it; remove global implicit conversion. CQ-01, CQ-02, CQ-03 and CQ-15 all come from the same root cause.
4. **Make the edges reliable.** Paid always-on hosting, API/Mongo/Redis in one region, Redis for cache/queue/rate limits/socket adapter, FCM in the APK, background GPS, rider presence heartbeats, polling fallback and one socket per app.
5. **Make operations real.** Staging, CI release gates, backups with a rehearsed restore, Sentry plus uptime alerting, SLOs, an incident runbook and a go-live checklist that must be 100% green before a real customer is served.

---

## 2. What "10/10" means

For each area this section states the objective evidence a re-reviewer needs, how the reviewer checks it, and which work packages produce it. A score of 10 is not claimed because the plan is good; it is claimed because every row below is checkable in the repository, CI or a runbook.

### 2.1 Code quality (7.0 → 10)

| # | Evidence a re-reviewer needs | How it is checked | Produced by |
|---|---|---|---|
| Q1 | All 28 CQ findings closed; no Critical/High left | Section 6.1 matrix + review re-run | WP-1.1 … WP-2.7 |
| Q2 | `pnpm typecheck` and `pnpm lint` clean; `@typescript-eslint/no-explicit-any` is an error with a per-directory budget; total `any` ≤ 50 (from ~180) | `pnpm lint`; `grep -rn ": any\|as any" apps packages --include=*.ts --include=*.tsx | wc -l` | WP-1.16 |
| Q3 | No hand-rolled bundle module over 250 lines: `riders.module.ts`, `app-config.module.ts`, `promos.module.ts` split into schema/service/controller/dto | File listing + import graph | WP-1.16 |
| Q4 | One generated API contract consumed by all three frontends; CI fails on drift | `pnpm openapi:check` in CI | WP-1.16 |
| Q5 | API coverage ≥ 75% statements and ≥ 60% branches; customer checkout and tracking screens have component tests | `pnpm --filter @fastfood/api test --coverage`; Vitest report | WP-1.17 |
| Q6 | Four money-path integration tests and one full lifecycle e2e are green against a real Mongo | `pnpm --filter @fastfood/api test:integration`; `test:e2e:lifecycle` | WP-1.17 |
| Q7 | No committed `dist/` or archive | `git ls-files | grep -E "dist/|\.zip$"` returns nothing | WP-0.1 |

### 2.2 Structure (7.0 → 10)

| # | Evidence | Check | Produced by |
|---|---|---|---|
| S1 | All 11 ST findings closed | Section 6.2 | WP-0.1, WP-1.4, WP-1.16, WP-2.1, WP-2.2 |
| S2 | Staging API, staging static sites and separate Mongo/Redis exist; promotion path documented | Open staging URL; `docs/operations/environments.md` | WP-2.1 |
| S3 | A migration ledger exists and at least two real migrations have up/down scripts | `migrate-mongo status`; `apps/api/migrations/` | WP-2.1 |
| S4 | `PROJECT.md` regenerated from the current commit; `README.md` exists; `AUDIT_AND_ROADMAP.md` marked historical | Read the files; no stale claims from ST-01 remain | WP-2.2 |
| S5 | `.nvmrc`, `.prettierrc`, per-package test dependencies, formatted UI barrel, favicon/manifest/robots | File listing + `pnpm lint` | WP-2.2 |
| S6 | pnpm workspace + Turborepo unchanged; shared packages still consumed by every app | `pnpm why @fastfood/shared-types` in each app | Keep (no package) |

### 2.3 Performance (6.5 → 10)

| # | Evidence | Check | Produced by |
|---|---|---|---|
| P1 | All 16 PF findings closed | Section 6.4 | WP-1.8 … WP-2.4 |
| P2 | API and database and cache documented in one region, with measured RTT | `docs/operations/regions.md`; `ping`/`k6` report | WP-1.12 |
| P3 | Server p95 budgets met: order create ≤ 250 ms; menu list ≤ 80 ms cached; admin board ≤ 150 ms; rider location end-to-end ≤ 500 ms | k6 thresholds + Sentry/metrics p95 | WP-1.14, WP-2.4 |
| P4 | On-device order create p95 ≤ 500 ms | k6 with 120 ms simulated client RTT | WP-2.4 |
| P5 | Every hot query uses an index: `explain("executionStats")` shows `IXSCAN`, no `COLLSCAN` on orders/menu | `pnpm perf:explain` output committed under `docs/perf/` | WP-1.14 |
| P6 | Bundle budgets: customer initial JS ≤ 160 KB gzip; rider ≤ 180 KB; admin initial route ≤ 130 KB; maps chunk lazy and ≤ 50 KB gzip | `pnpm size` in CI | WP-1.15 |
| P7 | Load test: 500 orders/hour sustained plus a 60-order burst, error rate < 0.1% | `k6 run tests/load/order-lifecycle.js` report | WP-2.4 |
| P8 | Socket fan-out bounded: fleet snapshot ≤ 1 emit/s, rooms left on unmount | Gateway unit test + socket load script | WP-1.10 |

### 2.4 Security (4.5 → 10)

| # | Evidence | Check | Produced by |
|---|---|---|---|
| X1 | All 19 SEC findings closed | Section 6.5 | WP-0.1 … WP-2.6 |
| X2 | No secret in working tree or history; all keys from the archive rotated; push protection on | `gitleaks detect --source . --redact`; `git log --all -- fast-food-management-system.zip` empty | WP-0.1 |
| X3 | Returning customer on an unknown device must verify (OTP/PIN); first-order guest path is limited | Manual test + auth e2e | WP-0.4 |
| X4 | One phone normaliser used by checkout, guest modal and API | `phone.spec.ts` + shared import graph | WP-0.4 |
| X5 | Delivery completion, rider ledger and loyalty are one transaction; a failure leaves zero partial writes | Integration test with injected failure | WP-1.1 |
| X6 | Auth lifecycle: change password, reset password, refresh-family reuse detection, no self/last-admin suspension | Controller tests + manual run | WP-0.3 |
| X7 | Settlement QR uses its own secret and a single-use nonce; OTP hashes use an HMAC pepper | Code read + tests | WP-0.5 |
| X8 | `pnpm audit --prod` has no High/Critical; Dependabot, CodeQL, gitleaks and Docker build run in CI | CI run | WP-0.2 |
| X9 | Static sites send CSP, HSTS and X-Frame-Options | `curl -I https://fastfood-customer.onrender.com` | WP-2.3 |
| X10 | Backup restore drill done and recorded with row counts and time | `docs/operations/restore-drill-YYYY-MM-DD.md` | WP-1.12 |
| X11 | Uptime monitor pages the owner within 5 minutes of an intentional outage | Incident record | WP-1.12 |
| X12 | Audit log records salary, suspension, staff creation, settlement and settings changes | Admin query + integration test | WP-2.6 |
| X13 | Runtime on Node 24 LTS; Docker image contains no source/dev dependencies | `node -v`; `docker run ... ls` | WP-2.3 |

### 2.5 Market readiness (5.5 → 10)

| # | Evidence | Check | Produced by |
|---|---|---|---|
| M1 | Go-live checklist (section 10) 100% green | Signed checklist | All |
| M2 | FCM push and background GPS verified on a real Android device with the app killed and the screen off | Device test record with build hash | WP-1.11 |
| M3 | Play Store internal-testing build installed on a clean phone | Play Console + device | WP-1.11, WP-2.1 |
| M4 | Load test at the measured business peak passes | k6 report | WP-2.4 |
| M5 | Rider capacity model uses measured round-trip and prep times, not guesses | `docs/operations/capacity.md` | WP-2.4 |
| M6 | Two full staging → production promotions demonstrated, each with a rollback rehearsal | Deploy log | WP-2.1 |
| M7 | Incident runbook and support contacts exist; a simulated P1 is handled in a drill | `docs/operations/incident-runbook.md` + drill note | WP-2.8 |
| M8 | Pilot acceptance: 50 real orders with zero lost, duplicated or mispriced orders, and ≥ 99% tracking socket success | Pilot report | Go-live |
| M9 | Privacy policy, terms, Play data-safety answers and support number are published | URLs in the checklist | WP-2.2 |

### 2.6 Evidence → package summary

Every evidence row above is produced by a package in section 5. The reverse mapping is complete in section 6: 87 finding IDs and 14 customer problems, each with its package. A re-reviewer can therefore start from any claim, find the package, and find the acceptance test.
