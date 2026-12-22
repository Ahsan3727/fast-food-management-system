---

## 2. What "10/10" means

A 10 is not "feels good". For each area below, the left column is the **objective evidence** a re-reviewer must be able to find, and the right column is the work package(s) that produce it. Because the review is static (§Assumptions 5), every piece of evidence must be committed to the repository: tests, configuration, docs, scripts, index definitions, drill records.

### 2.1 Code quality (7.0 → 10)

| Evidence the re-reviewer needs to see | Produced by |
|---|---|
| Zero open CQ findings; the traceability matrix in §6 has a closed row for CQ-01..CQ-28 | P1-03, P1-04, P1-05, P1-06, P1-07, P1-19, P1-20, P2-05, P2-06, P2-07, P2-01 |
| `pnpm lint` exits 0 with **0 errors and 0 warnings**; `no-explicit-any` enabled, `any` count at the committed budget (start 180, ratchet to 0 over two releases, CI fails above the budget) | P2-06 |
| Every file named by CQ-17 is split, and `orders.service.ts` is split into `order-pricing.service.ts`, `order-lifecycle.service.ts`, `order-query.service.ts` and `order-dispatch.service.ts` with the original as a thin facade; no non-generated source file exceeds 500 lines | P2-05 |
| API coverage (lines) ≥ 70%, with the four money paths ≥ 90% and branches on `orders.service.ts` ≥ 75%; thresholds enforced in `apps/api/package.json` jest config and CI | P1-19, P2-07 |
| Integration tests that open a **real MongoDB replica set** for rider claim, OTP cap, settlement over-payment and delivery finalisation; one **lifecycle e2e** (create → kitchen → rider → OTP → ledger → sockets) | P1-19 |
| Customer critical-screen tests (checkout totals/phone, tracking OTP/terminal states) exist and run in CI; frontend coverage ≥ 50% lines with checkout/delivery ≥ 80% | P2-07 |
| The four contract bugs (CQ-01/02/03/15) are impossible by construction: the frontend consumes the generated client, and CI fails when the OpenAPI spec drifts from DTOs | P2-01 |
| No dead code or unused dependency: `pino` is used by the logger (P1-10), `@hookform/resolvers`, unused customer `bootStatus` and duplicate menu route are gone; `grep` for TODO/FIXME without an issue link is empty | P2-05, P2-06 |
| No committed build output: `git ls-files` matches neither `dist/` nor `*.zip` | P0-02 |

### 2.2 Structure (7.0 → 10)

| Evidence | Produced by |
|---|---|
| Zero open ST findings (ST-01..ST-11 closed in §6) | P0-02, P1-04, P1-11, P1-12, P1-23, P2-01, P2-08 |
| A **staging** API, staging DB/Redis and staging static sites exist in `render-staging.yaml`, with a documented promotion path PR → staging → smoke → production | P1-11 |
| `openapi.json` committed/generated and a typed client in `packages/api-client`; `pnpm openapi:check` is a CI gate | P2-01 |
| `migrations/` with a ledger collection and `migrate-mongo` (or equivalent) run in deploy; the two existing one-off scripts ported | P2-08 |
| `PROJECT.md` and `AUDIT_AND_ROADMAP.md` regenerated from HEAD with a doc-link check in CI; a 1-page `README.md`; `LICENSE` decision recorded | P2-08 |
| `.nvmrc`, `.prettierrc`, per-package test dependencies; `packages/ui` barrel formatted; favicon/manifest/robots.txt present in each web app | P2-08 |
| Every package has a named consumer and every app is deployable from the workspace root | already true today — keep |

### 2.3 Performance (6.5 → 10)

| Evidence | Produced by |
|---|---|
| Zero open PF findings (PF-01..PF-16 closed in §6) | P1-08, P1-22, P1-23, P2-03, P2-04 |
| API on an always-on plan (no idle sleep), and API, MongoDB and Redis in **one documented region**; region table in `docs/ops/environments.md` | P1-08 |
| Committed k6 scripts and the latest run report at **500 orders/hour** meeting: order-create server p95 ≤ 250 ms, menu p95 ≤ 80 ms, admin board p95 ≤ 150 ms, error rate < 1% | P2-04 |
| Order-create round trips measured by the Mongo profiler: **≤ 12** for a 3-item cart with promo + points (from 15–21) | P1-08, P2-03 |
| Bundle budgets enforced by Lighthouse CI: customer initial JS ≤ 160 KB gzip, rider ≤ 170 KB, admin ≤ 200 KB; maps chunk lazy (never modulepreloaded on the home screen); fonts local | P1-22, P2-04 |
| Menu cache hit ratio ≥ 90% in the load test; admin board payload ≤ 50 KB; socket fan-out documented with a load test (N riders × M staff tabs) | P2-03 |
| Time to first screen ≤ 2.5 s on a throttled mid-range Android (Moto G Power profile, 4G) | P1-22 |

### 2.4 Security (4.5 → 10)

| Evidence | Produced by |
|---|---|
| Zero open SEC findings (SEC-01..SEC-19 closed in §6) | P0-01, P1-01, P1-07, P1-09, P1-10, P1-13, P1-23, P2-02 |
| The archive is gone from the working tree **and** history; every key it contained is rotated; `gitleaks` is green in CI and pre-commit; GitHub push protection is on | P0-01 |
| A returning customer on a new device cannot read orders, addresses or loyalty without a 6-digit OTP; a first order still works with a scoped guest token; device trust (90 days) is tested | P1-01 |
| Delivery finalisation is transactional (order + rider ledger + loyalty), with a nightly reconciliation report and an admin discrepancy warning; a crash-injection test proves no delivered order lacks its ledger entry | P1-03 |
| Backup: Atlas continuous backups + monthly dump; a dated **restore drill** record with row counts and ledger sum checksum; RPO 1 h, RTO 4 h | P1-09 |
| Monitoring: Sentry (API + 3 apps) with PII scrubbing, pino request IDs, uptime check, alerts on 5xx rate/latency/queue/health/backup failure; an intentional staging outage paged the owner | P1-10 |
| Auth: change/reset password, last-admin guard, refresh-token family reuse detection; tests for each | P1-13 |
| A third-party penetration test (or a documented internal OWASP ASVS L2 self-assessment if budget is tight) with **no open Critical/High** | P2-02 hardening; the external test is an owner action (§11.6) |
| Security headers present on static apps: CSP, HSTS, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy | P2-02 |
| `pnpm audit --prod` clean of High/Critical, Dependabot on, CodeQL on, Docker image built in CI, Node 24 LTS | P2-02 |
| An audit log exists and records salary changes, staff creation, suspensions, settlements, settings and overrides; an admin UI can filter it | P2-02 |
| Privacy policy and terms published; data-retention policy documented (orders 2 years, logs 90 days) | P1-10 / §11 |

### 2.5 Market readiness (5.5 → 10)

| Evidence | Produced by |
|---|---|
| Every item in §10's go-live checklist passes, signed and dated | all packages |
| A 1-week closed pilot before launch, then a 4-week supervised pilot report before final 10/10 sign-off: order success ≥ 99.5%, delivery completion ≥ 99%, crash-free sessions ≥ 99.5%, median order-to-door time measured, rider cash reconciled daily with zero unexplained variance | §10, §9 |
| Android customer and rider apps published to Play (internal → closed → production) with `google-services.json` supplied by CI and push/background GPS verified on named physical devices | P1-12 |
| Support process: a phone/WhatsApp line for customers, an escalation rota for the owner, canned responses for "order late", "rider can't find me", "wrong total" | §9 |
| SLOs and error budgets defined, dashboard and alerts live, an incident runbook with severities and a post-incident template | P1-10, §9 |
| COD cash is reconciled and settled daily; the settlement QR is single-use and bound to the outstanding amount | P1-03, P2-02 |
| Legal: privacy policy, terms of service, cancellation/refund policy (COD), and a customer-data handling note | §11 |
| The customer web app has a service worker and web push, so tracking survives a closed tab | P2-09 |

### 2.6 The shortest version

If the reviewer finds **no open finding, a committed test for each risky claim, budgets enforced in CI, a restore drill, a rotated-secret attestation, and a green go-live checklist**, the five areas are 10s. Every row above is traceable to a package in §5 and to a finding in §6.
