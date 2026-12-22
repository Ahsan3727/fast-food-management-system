# FastFood Delivery Platform — Final Implementation Plan

**Scope:** `apps/api`, `apps/customer`, `apps/admin`, `apps/rider`, `packages/shared-types`, `packages/ui`, `packages/utils`, workspace configuration, deployment and CI.
**Baseline:** the engineering review of commit `6a62b15` (87 findings) plus the customer-experience document (14 customer problems). Fixed business rules are treated as constraints: one restaurant in Chiniot, 15 km radius, cash on delivery, rider cash ledger and settlement, 6-digit doorstep OTP, Leaflet + OpenStreetMap maps, FCM push, integer paisa, server-authoritative pricing.

## Assumptions and verification note

- The working tree is at commit `8466a8a`, later than the review's `6a62b15`. Line numbers have shifted, so this plan refers to file paths and identifiers, not lines.
- I re-checked a representative sample of the review's claims directly in the code before writing: the tracked `fast-food-management-system.zip` and the missing `.dockerignore` entry (SEC-19), the admin settings payload sending `otpVerificationRequired` and the promo form sending `maxUses` (CQ-01, CQ-02), `@Max(100)` on `maxDeliveryRadiusKm` (ST-11), the loyalty checkbox sending `true` (CQ-03), the checkout phone regex (CQ-15), delivery finalisation running after the order save with no transaction (CQ-11), `transports: ['websocket']` on the socket server (IN-11), the settlement QR HMAC keyed with `JWT_SECRET` (SEC-07), the refresh-token schema having no token family (SEC-06), `handleDisconnect` only logging (IN-10), `plan: free` in `render.yaml` (PF-01) and static screen imports in the customer `App.tsx` (PF-02). Everything I could not re-check myself is taken from the review and must be confirmed when its package starts; I mark such points as *assumption*.
- Effort: **S** = up to half a day, **M** = one to three days, **L** = more than three days, matching the review.
- Prices (hosting, Atlas, Redis, maps, SMS) are estimates in 2026 dollars and must be confirmed with the providers before the owner decides.
- MongoDB Atlas is a replica set, which is what makes multi-document transactions possible. This is assumed and must be confirmed in the Atlas console.
- The release archive and every `.env` file were treated as off-limits: this plan refers to them by name only and never prints their contents.

---

## 1. Executive summary

The domain core is already good (server-side pricing, integer paisa, an explicit order state machine, atomic rider claim, capped delivery OTP, a rider cash ledger and a signed settlement QR). What stands between this codebase and a trustworthy public launch is the shell around it: leaked credentials, a passwordless customer identity, a handful of frontend/backend contract breaks, non-atomic money writes, free-tier hosting and no backups, monitoring or integration tests. The plan fixes those first, then hardens performance and the customer experience, and only then adds growth features.

| Area | Now | Target | Main ideas that get it to 10 |
|---|---|---|---|
| **Code quality** | 7.0 | **10** | Money-path integration tests on real Mongo, one lifecycle e2e, generated API contract, module splits, zero `any` in money paths, coverage gates. |
| **Structure** | 7.0 | **10** | Staging environment, regenerated docs, no committed build output, migration ledger, shared API client, one canonical contract. |
| **Performance** | 6.5 | **10** | Co-located region, cached menu, fewer order-create round trips, lazy maps, batched socket fan-out, measured budgets enforced in CI. |
| **Security** | 4.5 | **10** | Rotate and purge secrets, verified customer identity, auth lifecycle (reset, lockout, token-family reuse detection), audit log, scoped secrets, scanning in CI. |
| **Market readiness** | 5.5 | **10** | Always-on hosting, backups with a restore drill, Sentry + uptime alerts, real-device Android push/GPS, load test, green go-live checklist, supervised pilot. |

**Overall:** 5.9 → **10** for the areas above, achieved in four phases (Section 5) over about twelve weeks with two developers, then a guarded public launch.

**The one promise this plan is built around:** a customer can order food and watch it arrive, and the order is never lost, never charged twice, and never shows a different total from the cash collected at the door, even when the network drops, the app is killed or the server restarts.

---

## 2. What "10/10" means

A score of 10 is not "no bugs ever". It is the point where a re-reviewer using the same method as `REVIEW_REPORT.md` (static read plus evidence) finds no open Critical, High or Medium finding, every claim is backed by a test, a drill or a measurement, and the remaining risks are documented and accepted by the owner. Here is the objective evidence required for each area, and the work packages that produce it.

### 2.1 Code quality → 10

| Evidence a re-reviewer must see | Produced by |
|---|---|
| All 28 CQ findings closed or explicitly accepted by the owner; zero Critical/High/Medium open. | P1-01…P1-05, P1-14, P2-02, P2-03, P2-11, P2-16, P2-19 |
| `tsc --noEmit` strict passes; ESLint `no-explicit-any` budget is 0 in `apps/api/src/modules/{orders,riders,auth,promos}` and ≤ 20 elsewhere; no `any` in any money calculation. | P2-16 |
| API line coverage ≥ 80 % overall, ≥ 90 % on `orders.service.ts`, `riders.module.ts`, `promos.module.ts`, `auth.service.ts`; branch ≥ 70 %. Enforced in CI. | P1-05, P2-19 |
| Four money-path integration specs against a real Mongo and one full order-lifecycle e2e are green in CI. | P1-05 |
| No API "module" file mixes schema, service, controller and DTOs; no file over 250 lines in a domain folder. | P2-16 |
| `knip` reports no unused dependency or export; the shared Zod module is either used or deleted. | P2-16 |
| The API contract is generated (OpenAPI) and the frontends consume a generated typed client; no hand-redeclared response types. | P2-01 |

### 2.2 Structure → 10

| Evidence | Produced by |
|---|---|
| `git ls-files` contains no `dist/`, no `.zip`, no build artefact; a CI check fails if one appears. | P0-01, P2-14 |
| A staging environment exists with its own Mongo and Redis, and a documented promotion path (PR → staging → production). | P2-15 |
| `PROJECT.md` and `AUDIT_AND_ROADMAP.md` match the code (no stale "removed" endpoints, no stale Lahore coordinates); a link check runs in CI. | P2-14 |
| A root `README.md`, `.nvmrc`, `.prettierrc` and per-package test dependencies exist. | P2-14 |
| Database changes go through a migration ledger (`migrate-mongo` or equivalent), run during deploy. | P2-14 |
| The three frontends share one `packages/api-client` (axios factory, single-flight refresh, socket factory). | P2-11 |

### 2.3 Performance → 10

| Evidence | Produced by |
|---|---|
| API, Mongo and Redis are in one documented region; the latency budget table is in the repo. | P1-06 |
| CI-enforced budgets: order-create server p95 ≤ 250 ms and on-device p95 ≤ 500 ms; menu list p95 ≤ 80 ms; admin board p95 ≤ 150 ms; rider-location end-to-end ≤ 500 ms. | P2-09, P2-18 |
| A k6 load test at 500 orders/hour sustained for 30 minutes: error rate < 0.1 %, p95 within budget. | P2-18 |
| Bundle budgets: customer first screen ≤ 185 KB gzip and the maps chunk not preloaded; rider entry ≤ 170 KB gzip; admin per route ≤ 150 KB gzip. | P2-07, P2-18 |
| No unbounded in-memory map; socket fan-out batched; order rooms left on unmount. | P2-10, P2-12 |

### 2.4 Security → 10

| Evidence | Produced by |
|---|---|
| The archive is gone from the working tree **and** history, every credential in it has been rotated, and gitleaks is green in CI and pre-commit. | P0-01, P0-02 |
| A customer cannot see another customer's orders, addresses or loyalty points without proving ownership of the phone (OTP, PIN or trusted device). | P1-10 |
| No open SEC finding; dependency audit clean; static sites send CSP/HSTS/X-Frame-Options; Node is a supported LTS; the OTP and QR secrets are separate and peppered. | P0-03, P2-17 |
| Password reset/change exists; login has per-account lockout; refresh-token reuse revokes the family and raises an alert; an admin cannot suspend the last admin. | P1-09 |
| An append-only audit log records salary changes, suspensions, settlements and settings updates. | P2-17 |
| A restore from backup has been performed and recorded (date, duration, row counts), and an intentional outage paged the operator. | P1-07, P1-08 |
| A targeted penetration test of auth, orders and settlement is done before public launch (owner decision, Section 11). | Owner decision |

### 2.5 Market readiness → 10

| Evidence | Produced by |
|---|---|
| Every item on the go-live checklist (Section 10) is green, signed and dated. | All |
| Push and background GPS work on real Android devices with the app killed; offer → accept → deliver completed on 3 devices. | P1-12 |
| Live tracking survives airplane mode, app background/kill and an API restart in a recorded manual test. | P2-03, P1-05 |
| Backups, alerts, SLOs and the incident runbook are live; a 14-day supervised pilot with real orders has zero lost orders and zero unexplained cash differences. | P1-06…P1-08, pilot |
| Play Store internal testing track passed; privacy policy and support contact published. | Section 9 |
