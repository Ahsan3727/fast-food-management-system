# FastFood Platform — Implementation Plan to 10/10

**Baseline:** commit `6a62b15` on `main`, reviewed 22 December 2026 (`REVIEW_REPORT.md`).
**Goal:** after this plan is executed, an independent re-review using the same method scores **10/10 in code quality, structure, performance, security and market readiness**, and a customer in Chiniot can order and track food live from open to doorstep without losing an order, paying twice, or seeing a different total from the cash they hand over.
**Scope:** `apps/api`, `apps/customer`, `apps/admin`, `apps/rider`, `packages/*`, deployment, CI and operations.

## Assumptions

- The code on disk is the truth and line numbers move; this plan refers to files and identifiers, which are durable.
- A small team (1–2 full-stack developers) executes this; effort sizes use the review's scale (S ≤ ½ day, M = 1–3 days, L > 3 days).
- MongoDB Atlas is a replica set (it is), so multi-document transactions are available.
- Prices for third-party services are 2026 list-price estimates and must be re-checked before purchase; they are given to compare options, not as quotes.
- "10/10" is defined as: all 87 review findings are closed or have an accepted, documented reason; all 14 customer problems from `CUSTOMER_EXPERIENCE.md` are closed; and the objective operational evidence in section 2 exists and has been demonstrated (not promised).
- The fixed business rules do not change: one restaurant in Chiniot, 15 km radius, cash on delivery, rider cash ledger and settlement, 6-digit doorstep OTP, Leaflet + OSM-style maps, FCM push, integer paisa, server-decided price. Online payments appear only as a later, optional item behind a provider abstraction.

---

## 1. Executive summary

The domain core is already good. The money is server-authoritative and integer-paisa, the order state machine is explicit, the rider claim and OTP cap are atomic, the settlement QR is signed, and the shared packages are real. The 5.9/10 comes from the shell around that core: live production credentials inside a tracked archive, a customer identity that proves nothing, a delivery finalisation that can lose rider cash, admin forms that cannot save, free hosting that sleeps and drops websockets, no backups, no monitoring, and no test that ever touches a real database.

This plan fixes the shell without rewriting the core. It is organised so that the first week removes the things that can cause real loss (leaked secrets, account takeover, non-atomic cash) and the following weeks make the customer journey provably reliable (one server quote, idempotent placement, tracking that survives backgrounding, app kill and server restart, dispatch that cleans up after itself). The last phase adds the operational proof a re-reviewer can see: integration and lifecycle tests against real Mongo, a load test at the target rate, a restore drill, a monitored staging environment, and a go-live checklist that is all green.

| Area | Current | Target | The main ideas that get there |
|---|---|---|---|
| **Code quality** | 7.0 | 10 | Close the contract bugs at their root (one generated contract), split the 300–480-line module files, add integration tests around the money paths, replace `any` at the boundaries with shared types, remove dead code and duplicated plumbing. |
| **Structure** | 7.0 | 10 | One API contract source, staging environment, regenerated docs, no committed `dist` or archive, migration ledger, naming conventions enforced, env schema per app. |
| **Performance** | 6.5 | 10 | Co-locate API/Mongo/Redis in one region, cut the order-create round-trip chain, cache the menu, lazy-load map screens and local fonts, project list payloads, batch fleet sockets, and enforce p95 budgets in CI. |
| **Security** | 4.5 | 10 | Rotate and purge secrets, verify customer identity, add auth lifecycle (reset/change/reuse detection), separate settlement key, audit log, dependency/secret scanning, security headers, Node 24, and tested backups. |
| **Market readiness** | 5.5 | 10 | Always-on hosting, Redis, monitoring and alerts, real-device Android verification, Play Store release process, load test, restore drill, incident runbook and a fully green go-live checklist. |
| **Overall** | **5.9** | **10** | All 87 findings and all 14 customer problems traced to work packages in section 6. |

**What changes for the customer, in one sentence:** the app shows the exact amount the server will charge, placing an order is safe even on a bad connection, the live map and ETA keep working when the phone sleeps or the network drops, and the doorstep code and cash handover always end with the order, the rider ledger and the loyalty points in agreement.

**What does not change:** the stack (NestJS, MongoDB/Mongoose, Redis/BullMQ, Socket.IO, React/Vite/TanStack Query/Zustand, Capacitor, Leaflet, FCM) and the business rules. No rewrite is proposed anywhere; every replacement in section 7 has a measured benefit, an effort and a risk.

---

## 2. What "10/10" means

A re-review with the same method (static read of the code, cross-check against docs, test inventory, deployment config) must find the evidence below. Each row names the work packages (section 5) that produce it.

### 2.1 Code quality

| Objective evidence | Produced by |
|---|---|
| Zero open Critical or High CQ findings; every Medium closed or explicitly accepted with a reason. | P0-3, P0-4, P1-1..P1-15 |
| No frontend/backend contract mismatch possible by construction: one generated contract client, and CI fails on drift. | P1-11 |
| The four money paths (rider claim, OTP cap, settlement, delivery finalisation) covered by integration tests against real Mongo, plus one full order-lifecycle e2e. | P1-8 |
| API coverage gate (lines ≥ 70 %, branches ≥ 60 %; money services ≥ 90 % line) and frontend gate (lines ≥ 60 %) enforced in CI with `--coverage`. | P1-8, P1-9 |
| No module file over 300 lines in `apps/api/src/modules`; one responsibility per file (`*.schema.ts`, `*.service.ts`, `*.controller.ts`, `*.dto.ts`). | P1-12 |
| `any` count reduced with a per-directory budget and `@typescript-eslint/no-explicit-any` as an error in new code; socket payloads and API responses typed from the contract. | P1-11 |
| No dead code, dead dependencies or phantom fields (`pino` wired, `@hookform/resolvers` removed or used, `vehicleInfo` consistent, duplicate menu route deleted). | P1-12, P1-9 |

### 2.2 Structure

| Objective evidence | Produced by |
|---|---|
| `PROJECT.md` regenerated from the current commit; every statement checked; `AUDIT_AND_ROADMAP.md` marked as history; one-page `README.md`. | P1-14 |
| A staging API + staging static sites with separate Mongo/Redis, and a documented promotion path (PR preview → staging → production). | P1-14 |
| No generated artefacts in git: no `apps/*/dist`, no `packages/*/dist`, no `fast-food-management-system.zip`; `.dockerignore` excludes the archive. | P0-1, P1-12 |
| One contract package consumed by all three frontends; no hand-redeclared response types. | P1-11 |
| A migration ledger (`migrations` collection, ordered scripts) and a deploy step that runs pending migrations. | P1-14 |
| Canonical naming: `usageLimit` everywhere, `rider:location` vs `fleet:locations` documented, no duplicate routes. | P0-4, P1-12 |
| `.nvmrc`, `.prettierrc`, per-package test dependencies, favicon/manifest/robots for the web apps. | P1-12 |

### 2.3 Performance

| Objective evidence | Produced by |
|---|---|
| API, MongoDB and Redis in one documented region; region written in `PROJECT.md` and checked in the release checklist. | P0-5 |
| Server-side latency budgets met and enforced: order create p95 ≤ 250 ms (in-region DB), menu list p95 ≤ 80 ms cached, admin board p95 ≤ 150 ms, rider-location end-to-end ≤ 500 ms; per-endpoint p50/p95 histograms exist. | P1-10, P2-1 |
| A k6 run at 500 orders/hour (plus browsing) with error rate < 1 % and the p95 budgets above. | P2-1 |
| Customer initial bundle (gzip, preloaded) ≤ 160 KB and rider entry ≤ 180 KB gzip; map chunk not preloaded on first paint; fonts served locally. | P1-10 |
| Menu cached in Redis with explicit invalidation on admin writes; list endpoints projected; `bulkWrite` stock reservation; one aggregation for order-create pre-checks. | P1-10 |
| Socket fan-out bounded: batched fleet snapshots, room leave on unmount, throttled `join:order`, and a socket load test with N riders × M staff tabs. | P1-3, P2-1 |

### 2.4 Security

| Objective evidence | Produced by |
|---|---|
| Zero open Critical or High SEC findings. | P0-1, P0-2, P1-1 |
| All secrets that were in the archive rotated; archive purged from history; gitleaks/trufflehog green in CI and push protection on. | P0-1 |
| Customer identity proved before history/loyalty/addresses are shown (OTP or PIN per the owner's decision), and one shared phone normaliser on client and server. | P0-2 |
| Password reset and change exist; last-admin and self-suspension guards exist; rotated refresh-token reuse revokes the family; settlement QR uses its own key. | P1-1 |
| Mongo transactions (or outbox) for order + rider ledger + loyalty, with a nightly reconciliation report at zero unexplained differences for 30 days. | P0-3, P1-2 |
| Atlas continuous backups enabled and a restore drill recorded (date, restore time, RPO/RTO). | P0-5, P2-2 |
| Sentry on API + three frontends with PII scrubbing, pino request IDs, uptime alert on `/v1/health`, and an alert that fires within 5 minutes. | P1-9 |
| CI runs `pnpm audit --prod`, Dependabot, gitleaks, a Docker build and a Node 24 build. | P1-13 |
| CSP/HSTS/X-Frame-Options on the static sites; image magic-byte validation; production-only Docker image; Node 24 LTS. | P1-13, P1-12 |
| Append-only audit log for salary, staff, suspension, settlement and settings changes. | P1-15 |

### 2.5 Market readiness

| Objective evidence | Produced by |
|---|---|
| Zero customer problems #1–#14 open (section 3 and the matrix in section 6). | P1-4, P1-5 |
| Android APK/AAB built in CI with `google-services.json` injected; push received with the app killed; background GPS verified with the screen off on a physical device; Play Store internal testing track live. | P1-7, P2-3 |
| Always-on API, paid Redis, backup tier, monitoring, alerting and an incident runbook that has been rehearsed once. | P0-5, P2-2 |
| Rider capacity plan based on measured round-trip time and a real shift plan for the peak hour. | P2-1 |
| Launch-day checklist (section 10) 100 % green, signed off by the owner. | P2-4 |
| Support channel (WhatsApp/phone), privacy policy, terms and refund/cancellation policy published. | P2-3 |
