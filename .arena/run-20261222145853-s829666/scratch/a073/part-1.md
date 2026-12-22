# FastFood Delivery Platform — Implementation Plan to 10/10

**For:** the owner and the developer partner.
**Scope:** `apps/api`, `apps/customer`, `apps/admin`, `apps/rider`, `packages/shared-types`, `packages/utils`, `packages/ui`, and the deployment/CI configuration.
**Baseline:** `REVIEW_REPORT.md` at commit `6a62b15` (overall 5.9/10), cross-checked against the code in the working tree. No application source has changed since that commit, so every finding is still current unless this plan says otherwise.

---

## How to read this plan

This plan is written for a small team (1–2 developers). It is deliberately ordered by risk, not by convenience: secrets and backups come before features, because everything else is built on top of them.

- **Section IDs:** findings use the review's IDs (`CQ-`, `ST-`, `IN-`, `PF-`, `SEC-`). Customer problems use `CX-1` … `CX-14` (they are #1 … #14 in `CUSTOMER_EXPERIENCE.md`, section 8).
- **Work packages:** `P0-xx` (emergency), `P1-xx` (launch blockers), `P2-xx` (public launch / the 10/10 work), `P3-xx` (market-leading).
- **Effort:** S = up to half a day, M = one to three days, L = more than three days (the review's own scale).
- **"Close"** means the acceptance criteria and tests in the package pass and the finding cannot come back unnoticed.

## Hard constraints (stated and implied)

These are the box the design must fit in. Nothing in this plan changes them.

**Business rules (fixed, from the brief and the code):**
1. One restaurant, in Chiniot, Punjab. Delivery only inside a 15 km radius. The radius may never become admin-editable beyond 15 km (`ST-11`).
2. Cash on delivery only, for now. Online payments may appear later only behind a provider abstraction, and must never break COD.
3. The rider cash ledger and settlement, the 6-digit doorstep delivery OTP, Leaflet + OpenStreetMap-style maps, and FCM push stay.
4. Money is always integer paisa. The server decides the final price.

**Delivery constraints:**
5. One self-contained Markdown document, exactly the 12 sections requested.
6. Every one of the 87 finding IDs and all 14 customer problems must be accounted for. A missing ID is a defect.
7. Keep the current stack unless a replacement has a clearly measurable gain worth its cost. Every replacement needs benefit, migration effort and risk. No rewrites.
8. No project files are changed by this plan. It is a plan, not code.
9. `fast-food-management-system.zip` and every `.env` file are never opened. They are referred to by name only (`SEC-19`).

**Implied constraints:**
10. Audience: a developer partner who must be able to start on Monday. Concrete files, endpoints, schemas, socket events and tests are mandatory.
11. Team size 1–2 developers. Effort and sequence must be believable for that team.
12. Existing data volumes: roughly 100–500 orders/day, 5–20 riders, one kitchen (`PROJECT.md`).
13. The system already has real production credentials in use. Any rotation has a customer-impact window.
14. MongoDB Atlas is a replica set, so multi-document transactions are available; the code currently uses none.

## Assumptions and open questions

The task leaves some choices open. Each is resolved here so the plan can be executed without waiting for answers; the ones that need the owner's signature are repeated in Section 11.

1. **Team:** two developers (one backend, one frontend/full-stack) is the planning assumption. Section 12 also states the one-developer stretch.
2. **Budget:** about USD 100/month for launch infrastructure is acceptable (Atlas M10 is the largest line), with a USD 25/month fallback described in Section 11.
3. **Customer identity:** the plan implements OTP for returning customers on an untrusted device, plus a 90-day trusted-device token, while keeping guest sign-in for a first order with limited data exposure. The OTP channel is an owner decision (Section 11); a provider interface is built with Twilio/WhatsApp/webhook adapters and a console adapter for development.
4. **Delivery radius:** admin may narrow the radius (1–15 km) but can never widen it past 15 km. Restaurant coordinates stay editable but are validated to a Chiniot bounding box, because "one restaurant in Chiniot" is a business rule.
5. **Online payments:** out of scope now. Only the provider seam is planned (`PaymentProvider` interface), with no UI.
6. **Hosting region:** the plan assumes the team can move the API off Render's free tier. If Render is kept, the database and Redis must sit in Singapore with it. The recommendation is Mumbai (`ap-south-1`) for API, Atlas and Redis. Numbers are in Section 7.
7. **Runtime:** Node 24 LTS is the target; Node 22 is the fallback if the native `argon2` build or a Nest 10 dependency lags.
8. **MongoDB:** Atlas, replica set, so transactions are used for the money paths.
9. **Maps:** a commercial OSM-compatible tile key (MapTiler or Stadia free tier) is acceptable. Leaflet stays.
10. **Legal:** the owner supplies the privacy policy and terms text; the plan only schedules where they are required (Play Store, web footer).
11. **Scale:** 100–500 orders/day. The plan tests 500 orders/hour as a stress target, but rider and kitchen capacity, not the API, are the real limits at that rate.

## Verification performed against the code

The review's claims were checked on disk, not taken on trust. Confirmed directly:

- `apps/api/src/modules/app-config/app-config.module.ts`: `UpdateStoreSettingsDto` accepts `maxDeliveryRadiusKm` 1–100 (line 52) and has no `otpVerificationRequired` field; `updateSettings` emits `store:config:updated` only to `restaurant:main` (line 252). Confirms `ST-11`, `CQ-01`, `IN-01`.
- `apps/api/src/main.ts`: `enableImplicitConversion: true` (line 60) and the secondary HTTP port (lines 76–92). Confirms `SEC-08`, `PF-14`.
- `apps/api/src/modules/orders/orders.service.ts`: delivery marks the order `DELIVERED` first and calls `finalizeDeliverySideEffects()` afterwards as separate writes (lines 833–975); no `withTransaction`/`startSession` anywhere. Confirms `CQ-11`, `CQ-09`, `CQ-10`.
- `apps/api/src/realtime/realtime.gateway.ts`: `transports: ['websocket']` (line 35), disconnect only logs (line 136), `join:order` does an unthrottled DB read (lines 141–169), per-rider fleet emits (lines 230–237). Confirms `IN-11`, `IN-10`, `PF-16`.
- `apps/api/src/modules/orders/order.schema.ts`: `rating` is nested (lines 93–99), `cashDiscrepancyPaisa` is top-level (line 75). Confirms `CQ-04`, `CQ-09`.
- `apps/customer/src/screens/CheckoutScreen.tsx`: sends `redeemPoints: true` (line 368), radius is checked only on submit (lines 313–319), idempotency key is in-memory (line 104). Confirms `CQ-03`, `CX-6`, `CX-13`.
- `apps/admin/src/pages/StoreAndPromosPage.tsx`: sends `otpVerificationRequired` (line 107), `maxUses` (line 149) and reads `p.maxUses` (line 395). Confirms `CQ-01`, `CQ-02`.
- `apps/customer/src/screens/OrdersScreen.tsx`: always `page=1` and only raises `limit` (lines 19–26, 228). Confirms `CQ-05`.
- `apps/customer/src/App.tsx` + `TrackOrderScreen.tsx`: two sockets per user, static screen imports. Confirms `IN-09`, `PF-02`.
- `apps/api/src/modules/users/users.service.ts`: `findManyByIds` selects only `_id name phone` (lines 33–38). Confirms `CQ-23`.
- `apps/api/src/modules/riders/riders.module.ts`: settlement QR HMAC uses `JWT_SECRET` (line 298). Confirms `SEC-07`.
- `apps/api/src/modules/auth/auth.service.ts`: guest sign-in by phone (line 71), refresh uses `findOneAndDelete` (line 355), OTP stored as plain SHA-256 (line 146). Confirms `SEC-01`, `SEC-06`, `SEC-13`.
- Deployment config: `render.yaml` region `singapore`, `plan: free`; `Dockerfile` uses `node:20-slim` and copies the whole build stage; CI has no coverage or security job. Confirms `PF-01`, `PF-15`, `SEC-11`, `SEC-17`, `SEC-10`, `CQ-27`.
- `fast-food-management-system.zip` exists in the repository root (tracked). It was **not opened**. Confirms the precondition of `SEC-19`.

Already fixed before this plan (from the review's Appendix A, verified in code): customer OTP rendering as `{ otp }` JSON, rider creation conflict, the single-flight refresh race on reload, the menu 100× price edit, `READY` without Redis, offline riders receiving offers, push-tap/nested-route reload, WebSocket throttling, unrecoverable order states (override/unassign/failed→ready), socket CORS/reconnect basics, and the order-number cold start. These are **not** replanned. The older `AUDIT_AND_ROADMAP.md` still lists several of them as blockers; it is outdated and the review's Appendix A wins.

---

# 1. Executive summary

| Area | Now | Target | The main ideas that get it to 10 |
|---|---|---|---|
| **Code quality** | 7.0 | **10** | Split the three "module" mega-files into Nest-style schema/service/controller/DTO files; generate the API contract from one source; drive `any` escapes to zero (or a reviewed zero budget); add real-persistence integration tests for the money paths and a full lifecycle e2e; enforce coverage gates in CI. |
| **Structure** | 7.0 | **10** | Remove committed build output and the archive; add a staging environment and one documented env schema per app; adopt a migration ledger; regenerate `PROJECT.md` from the current code; extract the duplicated frontend plumbing into `packages/api-client`; make naming one term per concept. |
| **Performance** | 6.5 | **10** | Co-locate API, MongoDB and Redis in one region (Mumbai recommended); cut the 9–21 serial round trips in order creation; cache the menu; lazy-load map screens and local fonts; batch the admin fleet feed and add room leave; enforce p95 and bundle budgets with k6 and Lighthouse CI. |
| **Security** | 4.5 | **10** | Purge the archive and rotate every leaked key; verify customer identity; make delivery finalisation atomic; add backups with a rehearsed restore, monitoring/alerting, an audit log, refresh-token family revocation, per-account lockout, OTP pepper, upload magic-byte checks, dependency/secret scanning, Node 24, CSP on the static apps. |
| **Market readiness** | 5.5 | **10** | Every launch-blocker packaged with testable acceptance criteria; a load test at the modelled peak; a real Android device matrix for push and background GPS; staging → production promotion; Play Store release steps; SLOs, alerts and an incident runbook; a go-live checklist that must be fully green. |
| **Overall** | **5.9** | **10** | Most of this is edges around a strong domain core: identity, money finalisation, operations, contract discipline and evidence. No rewrite is needed. |

**The one-sentence strategy:** protect the money and the order (identity, atomic finalisation, idempotency, tracking that survives failure), then make it operable (region, backups, monitoring, staging), then make it provable (integration tests, load tests, budgets, contract), then polish.

**What must not be lost while fixing things:** the integer-paisa invariant, server-side re-pricing, the order state machine, the atomic rider claim, the capped delivery OTP, the authoritative rider ledger, the signed settlement QR, and the ownership checks on orders, OTP, tracking rooms and rider location. Every work package below is written to keep them.

---

# 2. What "10/10" means

A re-review using the same method as `REVIEW_REPORT.md` scores five areas from the findings and their evidence. "10/10" therefore means: **zero open findings in that area, plus objective, testable evidence that the class of problem cannot come back.** The tables below define the evidence a re-reviewer must be able to see, and which work packages produce it.

## 2.1 Code quality (7.0 → 10)

| Evidence a re-reviewer must see | How it is measured | Work packages |
|---|---|---|
| Zero open `CQ-01..CQ-28` | Traceability matrix in Section 6, each with a passing test | P1-02, P1-03, P1-04, P1-11, P1-13, P2-03, P2-09, P2-10, P2-11, P2-18, P2-19 |
| No mega-files; Nest convention everywhere | File-length budget (≤ 300 lines excluding DTOs) enforced by a CI script | P2-19 |
| Zero unexplained `any` | ESLint `no-explicit-any` at error; baseline count 180 → 0 | P2-19 |
| No dead code or dependencies | `knip` (or depcheck) clean in CI | P2-19 |
| Real persistence tested | `mongodb-memory-server` integration specs for rider claim, OTP cap, settlement, delivery finalisation, promo usage, idempotency | P1-13 |
| Full lifecycle covered | One e2e: create → accept → prepare → ready → accept → pickup → OTP → ledger → loyalty → sockets | P1-13 |
| Coverage gate | API lines ≥ 80%, branches ≥ 70%, functions ≥ 80%; frontends lines ≥ 70% | P1-13, P2-19 |
| One contract | OpenAPI generated and checked in; typed client generated; CI fails on drift | P2-10 |

## 2.2 Structure (7.0 → 10)

| Evidence | How it is measured | Work packages |
|---|---|---|
| Zero open `ST-01..ST-11` | Traceability matrix | P0-01, P1-04, P1-07, P2-10, P2-12, P2-14, P2-15 |
| No build output or archive in git | `git ls-files` matches no `dist/` or `.zip` | P0-01, P2-21 |
| Staging exists and is used | A staging API + static sites with separate Mongo/Redis; promotion path documented and exercised | P2-12 |
| One env schema per app | `env.schema.ts` validated at boot; `.env.example` generated from it | P2-12 |
| Migrations are tracked | `migrations/` with a ledger collection; deploy runs pending migrations | P2-14 |
| Docs match code | `PROJECT.md` regenerated; a CI link/snippet check; README; LICENSE | P2-15 |
| Shared plumbing, one home | `packages/api-client` used by all three frontends | P2-19 |
| Naming glossary | `docs/naming.md`; one term per concept; duplicate route removed | P2-11 |

## 2.3 Performance (6.5 → 10)

| Evidence | Budget | Work packages |
|---|---|---|
| Order-create server p95 | ≤ 250 ms with DB in-region | P1-05, P2-06 |
| Order-create on-device p95 | ≤ 500 ms | P1-05, P2-06 |
| Menu list p95 | ≤ 80 ms (cached) | P2-06 |
| Admin board p95 | ≤ 150 ms | P2-02 |
| Rider location end-to-end | ≤ 500 ms | P2-07 |
| Customer initial JS | ≤ 160 KB gzip | P2-05 |
| Rider initial JS | ≤ 160 KB gzip | P2-05 |
| Admin initial JS | ≤ 220 KB gzip | P2-05 |
| LCP on a mid-range Android profile | ≤ 2.5 s | P2-05 |
| Load test | 500 orders/hour, error rate < 0.5%, no queue backlog growth | P2-08 |
| No idle sleep | API always-on; WebSockets survive idle | P1-05 |

## 2.4 Security (4.5 → 10)

| Evidence | How it is measured | Work packages |
|---|---|---|
| Zero open `SEC-01..SEC-19` | Traceability matrix | P0-01, P0-02, P0-03, P1-01, P1-02, P1-06, P1-08, P2-13, P2-16, P2-17 |
| Secrets are dead | Archive purged from history; all keys rotated; `gitleaks` clean on full history | P0-01 |
| Identity is proven | A returning phone on a new device must pass OTP/PIN before seeing orders, addresses or points; tested | P1-01 |
| Money is atomic | A simulated crash between order and ledger leaves either both or neither; reconciliation job reports zero | P1-03 |
| Backups exist and work | Atlas backup (or nightly `mongodump` to object storage); a restore drill documented with RPO 15 min / RTO 2 h | P0-02 |
| Uptime is watched | `/v1/health` polled every minute; an intentional outage pages the operator within 5 minutes | P1-06 |
| Privileged actions are audited | Append-only `AuditLog` for salary, staff, suspension, settlement, settings | P2-16 |
| Token theft is detected | Reusing a rotated refresh token revokes the family and alerts | P1-08 |
| Dependencies are scanned | `pnpm audit --prod` 0 high/critical, Dependabot, CodeQL, gitleaks, Docker build in CI | P2-17 |
| Runtime is supported | Node 24 LTS everywhere | P2-13 |
| Headers on static apps | CSP, HSTS, X-Frame-Options verified with `curl -I` | P2-13 |
| No Critical/High in the re-review | The judge's own check | All |

## 2.5 Market readiness (5.5 → 10)

| Evidence | How it is measured | Work packages |
|---|---|---|
| Every launch blocker closed with a test | Section 5 acceptance criteria | P1-01…P1-14 |
| The whole order loop is proven | Lifecycle e2e green in CI on every PR | P1-13 |
| Peak load is proven | k6 report at 500 orders/hour | P2-08 |
| The Android apps are real | Push to a killed app, background GPS with the screen off, deep links, on at least two physical devices | P1-07 |
| Staging → production is controlled | PR preview → staging smoke → manual production approval | P2-12 |
| Operations are ready | SLO dashboard, alerts, incident runbook, restore drill, migration runbook | P1-06, P2-14, Section 9 |
| Store release is ready | AAB signed, version code, target SDK 36, privacy policy, data safety form, internal → closed → staged rollout | Section 9.6 |
| The customer journey has no dead ends | All 14 `CX` problems closed with UI tests | Section 6 |
| Go-live gate is green | Section 10 checklist fully checked | All |
