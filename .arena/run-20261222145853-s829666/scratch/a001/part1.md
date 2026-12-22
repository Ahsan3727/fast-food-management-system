# FastFood Platform — Final Implementation Plan

**Goal:** a 10/10 re-review (same method as `REVIEW_REPORT.md`) in code quality, structure, performance, security and market readiness, with the most important outcome delivered first: a customer can order food smoothly and track it live from start to finish, on a bad network, with the app in the background or killed, and across server restarts.

**Basis:** the code at commit `6a62b15` (the commit the review covers). I checked the working tree: the app, package, CI and deployment code is unchanged since that commit, so every one of the 87 findings is still open unless a package below says otherwise. Line numbers in the review may drift; this plan always names the file, symbol or route as the durable reference.

---

## Assumptions

These are the readings I took where the brief leaves room. Nothing here changes a business rule.

1. **"10/10" means the same evidence a re-reviewer can inspect**: source, tests, configuration, documents, and numbers produced by runnable checks (coverage, latency, bundle size, restore drill). I do not assume a human will simply trust promises.
2. **One team, 1–2 developers**, full-time, already familiar with the stack. Effort labels follow the review: **S** ≤ ½ day, **M** 1–3 days, **L** > 3 days.
3. **The business rules are fixed**: one restaurant in Chiniot, delivery only inside 15 km, cash on delivery, rider cash ledger and settlement, 6-digit doorstep OTP, Leaflet + OpenStreetMap-style maps, FCM push, integer paisa, server-authoritative price. Online payments appear only as a later, optional item behind a provider interface.
4. **Money and cost figures** are estimates in USD/PKR at today's rough prices and are labelled as estimates; provider prices change.
5. **No secrets were opened.** `fast-food-management-system.zip` and every `.env` file are referred to by name only. The review's own finding (SEC-19) is the evidence that the archive contains live credentials.
6. **Where the review and the code disagree, the code wins.** I verified the findings this plan touches most; none of the 87 was already fixed at the current commit.
7. **The plan is a document, not a code change.** No project file is modified. Exact files, routes and schemas are named so a developer can start on Monday.

**How this plan was built (so you can trust the order):** I first wrote down the finished result precisely — the evidence a 10/10 re-review must see (section 2) and the finished customer journey step by step (section 3) — then worked backwards to the work packages that produce each piece of evidence (section 5) and the week-by-week path from where the system is today (section 12). The launch slice is deliberately the *smallest complete version that actually works*: Phase 0 + Phase 1 give a safe, honest, always-on ordering loop. Every later package extends that working system without breaking it, and every package has a rollback. The plan is also written for the next person: one canonical name per concept, tests at the money paths, a migration ledger, and documented decisions instead of tribal knowledge.

---

## 1. Executive summary

| Area | Now (review) | Target | The main ideas that get it to 10 |
|---|---|---|---|
| **Code quality** | 7.0 | 10 | Integration tests on the money paths, one generated API contract instead of hand-copied types, module files split, an `any` budget that only shrinks, no dead code or dead dependencies. |
| **Structure** | 7.0 | 10 | Staging environment, OpenAPI client, docs regenerated from the code, no committed build output, a real migration ledger, one naming scheme, the 15 km rule enforced by a test. |
| **Performance** | 6.5 | 10 | API, Mongo and Redis in one region close to Chiniot; menu cached; the 9–21 round-trip order-create chain cut; lazy map screens; p95 budgets and a 500-orders/hour load test enforced in CI. |
| **Security** | 4.5 | 10 | Leaked secrets purged and rotated, verified customer identity, atomic money writes with reconciliation, backups and a rehearsed restore, monitoring and alerting, full auth lifecycle, signed settlement QR with its own key, audit log, headers, dependency and secret scanning, Node 24. |
| **Market readiness** | 5.5 | 10 | Every launch blocker closed, Android push and background GPS proven on real devices, staging → production promotion, load-tested capacity, SLOs and alerts, a support/incident runbook, Play Store internal testing, and a green go-live checklist. |

**The six ideas behind the whole plan**

1. **Make the customer promise true in every state.** Each step (browse, customise, cart, checkout, place, track, hand over, rate, reorder) gets explicit loading, empty, offline and error behaviour. The order is never lost, never charged twice, and the door total always equals the preview. Tracking survives network loss, background/kill and server restarts (section 3).
2. **Make money writes atomic and provable.** Delivery completion, the rider ledger, loyalty and promo usage are one durable operation, with an idempotent reconciliation job and a visible discrepancy (WP-1.3).
3. **Close the two exposure holes first.** The tracked archive's credentials and passwordless customer identity are the only findings that can be exploited by someone who is not the owner (WP-0.1, WP-1.1).
4. **Make it operable, not just functional.** Always-on hosting in one region, paid Redis, backups with a restore drill, Sentry plus uptime alerts, staging, migrations and a release gate (WP-1.7, WP-1.8, WP-1.9, WP-2.13).
5. **Prove everything with a check.** Money-path integration tests, one lifecycle end-to-end test, coverage gates, k6 load tests, bundle and latency budgets, a real-device Android matrix, and a go-live checklist that is pass/fail (sections 8 and 10).
6. **Keep the stack and spend on infrastructure, not rewrites.** NestJS, MongoDB, Redis, Socket.IO, React and Capacitor all stay. The only replacements are hosting tier/region, the missing contract tooling, secrets practice and observability (section 7).

**Where the plan starts and ends.** Phase 0 (secrets) and Phase 1 (launch blockers) are the smallest complete version that can safely take one real order: roughly 3–4 weeks for two developers. Phase 2 makes it durable and fast enough to be 10/10 (roughly 4–6 more weeks). Phase 3 is optional market-leading growth and must not change the pinned business rules. Multi-branch is deliberately not planned: the one-restaurant/15 km rule is a constraint, not a backlog item.

---

## 2. What "10/10" means

This is the finished result, written as if it already exists. A re-reviewer using the same method as `REVIEW_REPORT.md` (a static read of the code on disk, cross-checked against the docs, with tests and numbers) should be able to find each piece of evidence below without asking anyone.

### 2.1 Code quality — 10

**Evidence a re-reviewer can check**

- `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` are green on **Node 24 LTS** in CI.
- The `any` escapes are counted by an ESLint budget: `no-explicit-any` is a warning with per-directory budgets, and the total is **≤ 40**, all in test mocks or documented Mongo/socket boundaries. Today it is roughly 180 (CQ-21).
- No hand-written module file mixes schema, service, controller and DTOs: `riders.module.ts`, `app-config.module.ts` and `promos.module.ts` are split, and `orders.controller.ts` DTOs live in `orders.dto.ts` (CQ-17).
- API test coverage: **services lines ≥ 80%, branches ≥ 65%**; frontends **lines ≥ 60%** with thresholds enforced by Jest/Vitest config, not by memory (CQ-27).
- Four integration specs against a real Mongo (replica set) cover: two riders accepting the same order, the OTP attempt cap and lockout, over-paying a settlement, and delivery finalisation with a simulated crash (CQ-25).
- One lifecycle e2e test walks `create → accept → prepare → ready → rider accept → pickup → OTP deliver` and asserts the order, rider ledger, loyalty and emitted socket events (CQ-26).
- `git ls-files` contains no `dist/` tree and no archive (CQ-22/ST-08).
- `knip`/`depcheck` reports no unused dependency or export (CQ-20).
- One canonical name per concept: `usageLimit`, `rider:location` vs `rider:locations:update`, one `POST /menu` route (CQ-28).

**Produced by:** WP-1.3, WP-1.6, WP-2.1, WP-2.2, WP-2.3, WP-2.4, WP-2.11, WP-1.15.

### 2.2 Structure — 10

**Evidence a re-reviewer can check**

- A root `README.md` explains what the system is, how to run it and who owns what; `PROJECT.md` matches the code (no stale OTP/Lahore/ui claims) (ST-01, ST-06).
- A staging environment exists with its own API, Mongo and Redis, and a documented promotion path to production (ST-02).
- `apps/api/openapi.json` is generated from the code, a typed client is generated from it, and CI fails if the committed contract differs from source (ST-03).
- `apps/api/migrations/` has an ordered migration ledger collection and runs as a deploy step (ST-10).
- A test asserts that `PATCH /app-config` with `maxDeliveryRadiusKm: 16` is rejected, and the admin UI shows 15 km as pinned (ST-11).
- `.nvmrc`, `.prettierrc`, per-package test dependencies, a formatted barrel and basic static assets exist (ST-07, ST-09).
- One env schema per app, generated examples, explicit `envFilePath`, no legacy Lahore/SMS keys (ST-05).
- Every app builds from the workspace root with pnpm; nothing depends on committed `dist`.

**Produced by:** WP-0.1, WP-1.4, WP-2.1, WP-2.13, WP-2.14, WP-2.15.

### 2.3 Performance — 10

**Evidence a re-reviewer can check**

- The API, MongoDB and Redis are in **one documented region**. Chiniot → API RTT is recorded (Singapore ≈ 120–180 ms, Mumbai-adjacent hosting ≈ 40–80 ms; estimates).
- Measured in staging with the k6 scenario of WP-2.12: **order create p95 ≤ 250 ms server side, ≤ 500 ms on-device**; **menu p95 ≤ 80 ms** (cached); **admin board p95 ≤ 150 ms**; **rider location end-to-end ≤ 500 ms**. The JSON report is committed under `docs/performance/`.
- A one-hour load test at **500 orders/hour** with **< 1% errors**, no BullMQ backlog growth and stable socket fan-out.
- Bundle budgets enforced in CI: customer initial ≤ 180 KB gzip, rider ≤ 180 KB gzip, admin ≤ 220 KB gzip, with Leaflet and map screens lazy-loaded (PF-02, PF-12).
- No unanchored regex on a hot path; each remaining search path has an index or Atlas Search (PF-04).
- The order-create chain is instrumented with per-endpoint p50/p95 histograms, and the budget fails CI when exceeded (PF-15).
- A socket fan-out test with N riders × M staff tabs shows bounded Redis publishes, and order rooms are left on unmount (PF-16).

**Produced by:** WP-1.7, WP-2.5, WP-2.6, WP-2.7, WP-2.9, WP-2.12.

### 2.4 Security — 10

**Evidence a re-reviewer can check**

- The archive is gone from the working tree **and history**, every credential it contained has been rotated (rotation log with dates kept in the private ops notes, not the repo), `.dockerignore` excludes it, and gitleaks plus GitHub push protection are on (SEC-19).
- A new device asking for an existing phone number cannot see order history, addresses or loyalty without OTP (or an explicit PIN/device-trust decision) (SEC-01).
- Mongo has continuous backups or a scheduled dump, and a **restore drill report** with date, RTO and RPO is documented (SEC-03).
- Sentry captures API and frontend errors with request IDs; an uptime check alerts within minutes; a deliberately broken health check paged the operator during the drill (SEC-04).
- Password reset/change works for staff and riders; the last admin cannot be suspended; a reused rotated refresh token revokes the family (SEC-02/05/06).
- The settlement QR is signed with `SETTLEMENT_QR_SECRET`, has a single-use nonce, and rotation no longer invalidates it (SEC-07, SEC-14).
- No implicit DTO conversion; every numeric field is explicitly typed (SEC-08).
- Privileged actions (salary, settlement, suspension, settings, promo, menu delete, admin delivery override) write an append-only `AuditLog` (SEC-09).
- CI runs `pnpm audit --prod`, Dependabot, CodeQL, gitleaks and a Docker build (SEC-10).
- Node 24 LTS in Docker, CI, `engines` and `.nvmrc` (SEC-11).
- Static sites send CSP, HSTS, X-Frame-Options and Referrer-Policy headers (SEC-12).
- Upload magic bytes are checked; the Docker runtime image has production dependencies only; `.env.example` defaults to development (SEC-16/17/18).
- Zero Critical or High findings remain; every Medium is either closed or listed as accepted with a written reason and owner.

**Produced by:** WP-0.1, WP-1.1, WP-1.6, WP-1.8, WP-1.9, WP-1.10, WP-1.15, WP-1.16, WP-2.16, WP-2.11.

### 2.5 Market readiness — 10

**Evidence a re-reviewer can check**

- The go-live checklist (section 10) is fully green and signed.
- A rider on a real Android phone receives an offer while the app is killed and keeps sending GPS with the screen off (ST-04, IN-02).
- A supervised pilot of at least two weeks ran real orders through the full loop with no lost order and no unmatched cash, and the reconciliation report is empty.
- Staging → production promotion is the only release path; production deploys are manual after CI is green.
- SLOs exist (availability 99.9% target for the order loop, order create p95, delivery success > 99.9%) with dashboards and alert routes.
- Support material exists: refund/cancel policy, rider onboarding, incident contact tree, and the customer-facing FAQ.
- Play Store internal testing has run on at least two devices, with the data-safety form and an account-deletion path filed.
- The capacity model uses measured round-trip and prep times; rider shifts and kitchen capacity are planned from it.

**Produced by:** all Phase 0/1 packages, plus WP-1.11, WP-2.11, WP-2.12, WP-2.13 and section 9's operations work.
