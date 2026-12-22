
---

## 2. What "10/10" means

A 10 is not a feeling. It is a set of things a re-reviewer can check, run or read. The method is the same as `REVIEW_REPORT.md`: read the code on disk, cross-check the docs, measure the bundles, count the tests, and inspect the deployment and CI configuration. For the target scores the reviewer must also be able to run the tests, restore a backup and see the monitoring evidence. We will keep all of that in a single `EVIDENCE.md` file at the repo root, with the exact command and the captured output for each item.

**Ground rules for every area**

- Zero open Critical or High findings. Every one of the 87 IDs (`CQ-01..28`, `ST-01..11`, `IN-01..13`, `PF-01..16`, `SEC-01..19`) is closed, or explicitly marked "won't fix" with an owner-approved reason.
- Every claim is backed by a file, a test, a command output or an operations record, not a promise.
- The evidence is reproducible at a tagged commit (for example `v1.0.0`) on a clean clone.

### 2.1 Code quality → 10

| Evidence a re-reviewer must see | Produced by |
|---|---|
| All 28 CQ findings closed with a linked commit or test. | `P1-01`…`P1-04`, `P1-09`, `P1-10`, `P1-12`, `P2-01`, `P2-02`, `P2-05`, `P2-07` |
| API coverage gate: statements ≥ 75%, branches ≥ 60%; `orders.service.ts`, `auth.service.ts`, `riders.module.ts` ≥ 80%. | `P2-05` |
| Integration specs against a real MongoDB for 6 paths: concurrent rider accept, OTP attempt cap, settlement over-payment, delivery finalisation crash window, promo consume/refund, idempotent order create. | `P2-05` (with `P1-01`, `P1-03`) |
| One lifecycle e2e: create → accept → prepare → ready → rider accept → pickup → OTP deliver → ledger + loyalty + socket events asserted. | `P2-05` |
| Frontend component tests for `CheckoutScreen` (totals and phone), `TrackOrderScreen` (all states), `StoreAndPromosPage` (settings and promo save), `ItemDetailSheet`. | `P2-05`, `P2-01` |
| `any` count reduced from ~180 to ≤ 60, with an ESLint budget that fails the build on any increase; new code uses no `any`. | `P2-07` |
| No API "module" file mixes schema, service, controller and DTOs; no source file over 400 lines without a written reason. | `P2-07` |
| OpenAPI document generated, committed and drift-checked in CI; the three frontends use the generated types. | `P1-12` |
| Zero lint warnings, zero type errors, zero unused runtime dependencies. | `P2-07`, `P2-08` |

### 2.2 Structure → 10

| Evidence | Produced by |
|---|---|
| `git ls-files` contains no `dist/`, no build archive and no `.env`; `.dockerignore` excludes archives, env files and `dist/`. | `P0-01` |
| A staging environment exists with its own database and Redis, plus a documented promotion path to production. | `P2-06` |
| One environment schema per app, generated `.env.example` files, no legacy Lahore values or SMS prompts in setup scripts. | `P2-06` |
| A migrations framework with a ledger, run automatically in deploy. | `P2-08` |
| `PROJECT.md`, `AUDIT_AND_ROADMAP.md` and `README.md` regenerated from the current commit; `CUSTOMER_EXPERIENCE.md` remains the product source of truth. | `P2-08` |
| A naming glossary: one term per concept (`usageLimit`, `rider:location` vs `fleet:locations`); duplicate routes removed. | `P1-12`, `P2-07` |
| The pnpm + Turborepo layout, shared packages and Docker-from-source build are unchanged. | Kept |

### 2.3 Performance → 10

| Evidence | Produced by |
|---|---|
| A documented region table: API, MongoDB and Redis in the same region, with a measured round-trip time from the Chiniot network. | `P1-05`, `P1-13` |
| Order-create server p95 ≤ 250 ms and on-device p95 ≤ 500 ms, measured by a k6 scenario at 500 orders/hour burst. | `P1-13`, `P2-05` |
| Menu list p95 ≤ 80 ms (cached), admin board p95 ≤ 150 ms, rider location end-to-end ≤ 500 ms. | `P1-13`, `P2-03`, `P2-04`, `P2-05` |
| Bundle budgets enforced in CI: customer initial JS ≤ 180 KB gzip, rider entry ≤ 160 KB gzip, admin largest vendor chunk ≤ 120 KB gzip; the Leaflet/maps chunk is not in the initial load. | `P2-04` |
| Menu cache hit ratio ≥ 90% in production; Redis rate limiting shared across instances. | `P2-04` |
| Every hot query has an index or a written explanation; `$text`/regex search has a documented semantic. | `P2-04` |
| Paid Redis and an always-on API instance; no idle-sleep failures. | `P1-05` |

### 2.4 Security → 10

| Evidence | Produced by |
|---|---|
| Every credential from the archive rotated; archive purged from history; gitleaks/trufflehog green in CI and pre-commit; GitHub push protection on; no secret in any Docker image layer. | `P0-01` |
| Customer identity is verified for returning customers and new devices; first-order guest path is bounded; one shared phone normaliser on client and server; per-account lockout. | `P0-03`, `P1-10` |
| Auth lifecycle: change password, forgot/reset password, no self-suspension, last-admin guard, refresh-token family revocation on reuse, separate settlement-QR secret, single-use QR nonce. | `P1-08` |
| Append-only audit log for privileged actions (staff, salary, suspension, settlement, settings). | `P2-09` |
| `pnpm audit --prod` clean (or every advisory triaged), Dependabot on, Node 24 LTS, production-only Docker image. | `P0-02` |
| Static apps send CSP, HSTS and `X-Frame-Options`; uploads check magic bytes. | `P2-10` |
| Backups restored in a drill; the restore record is attached. | `P1-05` |
| An endpoint-by-endpoint authorization matrix test (customer/rider/staff/admin × route) passes. | `P2-05`, `P1-12` |
| A final security checklist with no Critical/High item open. | All Phase 0–2 |

### 2.5 Market readiness → 10

| Evidence | Produced by |
|---|---|
| The go-live checklist (section 10) is 100% green with attachments. | All |
| A supervised pilot of ≥ 100 real orders with: zero lost or double-charged orders, delivery success ≥ 99%, no unresolved failed delivery older than 24 h, rider cash variance exactly 0. | Pilot, weeks 15–16 |
| 14 consecutive days with no P1 incident and SLOs met (availability ≥ 99.5%, order-create p95 in budget, tracking latency ≤ 2 s). | `P1-06`, `P2-05`, pilot |
| Monitoring, alerting and an incident runbook exist and an intentional outage paged the operator. | `P1-06`, `P2-02` |
| Play Store internal-testing build for both Android apps; privacy policy, terms and data-safety form ready. | `P1-07`, `P2-08` |
| Staff and riders trained; support phone/WhatsApp process documented. | Pilot |
| No business rule changed: 15 km pinned, COD only, ledger/OTP/Leaflet/FCM intact. | `P1-02` |

### 2.6 How the evidence maps to phases

| Phase | What it makes true | Main packages |
|---|---|---|
| Phase 0 | The system is not compromised and cannot be re-compromised silently. | `P0-01`…`P0-03` |
| Phase 1 | Money, identity, dispatch, hosting and push are trustworthy; a supervised launch is safe. | `P1-01`…`P1-13` |
| Phase 2 | The experience is polished, fast, tested and operable; public launch is safe. | `P2-01`…`P2-10` |
| Phase 3 | The product is ahead of local competition. | `P3-01`…`P3-07` |
