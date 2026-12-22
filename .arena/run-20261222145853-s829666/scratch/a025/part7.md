---

## 9. Production operations

### 9.1 Environments

| Environment | Purpose | API | Database | Redis | Frontends | Who deploys |
|---|---|---|---|---|---|---|
| **dev** | Daily work | localhost:5000 | local Mongo (replica set) or a dev Atlas cluster | local or none | Vite dev servers | Developer |
| **staging** | Every merge, load tests, restore drills, pilot rehearsal | Render Starter, same region as prod | Atlas M10 (separate database) | Paid Redis (separate database) | Render static sites with a `staging` env | CI on merge to `main` |
| **prod** | Real customers | Render Starter, always on | Atlas M10+, continuous backup | Paid Redis | Render static sites | Manual approval after staging smoke |

One Render blueprint per environment (or one blueprint with `envVarGroups`), separate secrets, and separate FCM projects for staging and production so a staging push never reaches a real rider.

### 9.2 CI/CD release gates

Every pull request runs, in parallel where possible: `pnpm lint`, `pnpm typecheck`, API unit + integration + contract + lifecycle e2e, frontend tests with coverage, `pnpm build`, gitleaks, `pnpm audit --prod`, CodeQL, a Docker image build, a bundle-size check and a Lighthouse check. A merge to `main` deploys to staging, runs `migrate-mongo up`, restarts, runs a smoke script (health, app-config, login, place a test order, cancel it) and posts the result. Production deploy is a manual approval on the same commit; it runs migrations first, then restarts the service, then runs the same smoke script, and it auto-rolls back (re-deploy the previous image) if the smoke fails. `render.yaml` keeps `autoDeploy: false` for production.

### 9.3 Secrets management

- One source of truth: Render environment groups for runtime, GitHub Actions secrets for CI, and a local `.env` that is git-ignored.
- No secret in the repo, in a document, in a test fixture or in an archive. gitleaks runs pre-commit, in CI and via GitHub push protection.
- Rotation: every 90 days for JWT/settlement/QR/Cloudinary/Redis/Mongo, immediately after any suspected exposure or personnel change. `SETTLEMENT_QR_SECRET` supports two keys (`kid`) during rotation. JWT rotation logs everyone out, so schedule it.
- Access: the owner and one developer only; a documented break-glass copy in the owner's password manager.
- `.env.example` lists names and safe defaults only, never values.

### 9.4 Backups and restore drill

- **What:** Atlas continuous backup plus a daily snapshot (M10+), retained 30 days; a weekly `mongodump` to object storage as an independent copy; Cloudinary images are already in Cloudinary; the repo is on GitHub.
- **RPO/RTO target:** RPO ≤ 15 minutes, RTO ≤ 2 hours.
- **Drill (quarterly and before go-live):** restore the latest snapshot to a scratch cluster, point a staging API at it, run the smoke script and a ledger reconciliation, record the time taken in `docs/operations/restore-drill.md`, then delete the scratch cluster. A drill that has not been done is not a backup story.

### 9.5 Monitoring, alerts and SLOs

| Signal | Source | Alert |
|---|---|---|
| API down / health failing | External uptime monitor every minute | Page the owner after 2 failures |
| 5xx rate > 1% for 5 min | Sentry + API metrics | Alert |
| Order-create p95 > 500 ms for 10 min | API histogram | Alert |
| Queue depth > 100 or dispatch timeouts > 5 in 10 min | BullMQ metrics | Alert |
| Riders online = 0 while orders are READY | API metric | Alert |
| Cash reconciliation mismatch | Nightly job | Daily report + alert on any mismatch |
| Backup failed / no snapshot in 26 h | Atlas | Alert |
| Certificate/domain expiry | Uptime monitor | Alert 14 days before |

**SLOs:** API availability 99.9% monthly; order creation success ≥ 99.5%; tracking update latency p95 < 2 s; delivery completion success ≥ 99.9% (delivered or explicitly failed, never lost). Error budget policy: if a month's budget is exhausted, feature work pauses until reliability work restores it.

### 9.6 Incident runbook

`docs/operations/incident-runbook.md` with one page per scenario, each with symptoms, immediate checks, mitigation, and escalation:

1. **API down / 502** → Render status, deploy log, last release, rollback.
2. **Mongo unreachable / slow** → Atlas status, connection count, slow queries, failover, restore if corrupted.
3. **Redis down** → verify the degraded modes: `READY` still works, location falls back to memory, queues pause; restart or fail over; check for lost dispatch timeouts.
4. **Socket outage / tracking stale** → check the Redis adapter, force a client reconnect, confirm polling works.
5. **Order stuck in a state** → admin drawer actions, override with audit, re-dispatch.
6. **Cash discrepancy** → freeze the rider settlement, compare orders vs ledger, reconcile, document.
7. **Suspected secret leak** → rotate immediately (P0-01 record), revoke sessions, check audit logs, notify the owner.
8. **Failed deploy** → re-deploy the previous image, verify migrations are backwards-compatible (they must be).
9. **Play Store rejection** → checklist of common reasons, fix, resubmit.

Every incident gets a short post-mortem (what happened, impact, fix, follow-up package).

### 9.7 Data migrations

Adopt `migrate-mongo` with `apps/api/migrations/YYYYMMDDHHMM-name.js`, an ordered ledger in the `migrations` collection, and an `up`/`down` for every change. Migrations run before the API starts in staging and production, and must be backwards compatible for one release (expand → migrate → contract), so a rollback of the app image never needs a database rollback. The existing one-off scripts (`migrate-idempotency-index.mjs`, `migrate-rider-fixed-salary.mjs`) are converted into the first two migrations.

### 9.8 Play Store release steps

1. Play Console account (one-time US$25 fee, confirm current price), app entry, package `com.fastfood.customer` (and the rider package).
2. Generate an upload key, keep it in GitHub secrets, enable Play App Signing.
3. Version code/name from CI, build a signed AAB in the Android workflow with `google-services.json` injected.
4. Required declarations: privacy policy URL, data safety form (location, phone, order data), content rating, target audience, ads declaration (none).
5. Internal testing track → install on the test devices (P1-07) → closed testing with the riders and staff. New personal developer accounts currently need a minimum number of testers for a minimum period before production (check the console for the current rule) → production.
6. Keep the previous AAB for rollback (staged rollout 20% → 50% → 100%).

---

## 10. Go-live checklist

Every line must be **PASS** before real customers use the system. A single FAIL blocks launch.

**Security**
- [ ] Every leaked credential rotated; archive purged from history; gitleaks green. (P0-01)
- [ ] Customer history requires phone verification on a new device. (P1-01)
- [ ] Password reset works; last-admin suspension rejected; refresh reuse revokes the family; settlement QR uses its own secret. (P1-05)
- [ ] Dependency audit has no high/critical; static apps send CSP/HSTS/X-Frame-Options. (P2-07)
- [ ] No secret in the repo, the Docker image or any document.

**Correctness and money**
- [ ] Delivery finalisation integration test passes, including the forced-failure case. (P1-02)
- [ ] Ledger reconciliation: sum of delivered orders − settlements = every rider's ledger. (P1-02)
- [ ] Checkout quote equals the created order total; a price change returns 409 and creates nothing. (P1-04)
- [ ] A timeout + retry + reload creates exactly one order. (P1-10)
- [ ] Promo usage is refunded on cancel; stock release does not re-enable an 86'd item. (P1-02)

**Customer experience**
- [ ] The full journey (section 3) walked on a phone with a flaky network, including offline and reconnect.
- [ ] Tracking survives an API restart, an app background/kill, and a Redis outage.
- [ ] The OTP is visible from `PREPARING`; the rider cannot deliver with a wrong code more than five times.
- [ ] Rating displays after submit; order history reaches beyond 50; reorder warns about sold-out items.
- [ ] Pin outside 15 km is blocked before submit; 16 km is rejected by the API.

**Operations and infrastructure**
- [ ] API is always-on (no idle sleep) and co-located with Atlas/Redis; regions documented. (P1-06)
- [ ] Backups exist and a restore drill succeeded, with RPO/RTO recorded.
- [ ] Uptime monitor and alerts reach the owner; an intentional staging outage paged within 5 minutes.
- [ ] Sentry captures a 5xx with a request ID and no PII. (P2-06)
- [ ] Staging is separate and the promotion path is documented. (P2-07)

**Android and devices**
- [ ] Push arrives with the app killed; a tap opens the right screen. (P1-07)
- [ ] Background GPS works for 30 minutes with the screen off; battery drain measured and acceptable.
- [ ] Internal testing AAB installed and a full order completed by a real rider on a real device.

**Performance**
- [ ] Order-create p95 within budget; menu p95 ≤ 80 ms; board p95 ≤ 150 ms.
- [ ] k6 500 orders/hour run green with error rate < 0.1%.
- [ ] Bundle budgets and Lighthouse gate pass.

**Market readiness**
- [ ] Five-day supervised pilot completed: no lost order, no double cash credit, no tracking gap > 2 min.
- [ ] Support phone and WhatsApp published; refund/cancel policy written; privacy policy and terms live.
- [ ] Owner trained on the admin panel: settings, promos, riders, settlement, exceptions.
- [ ] Incident runbook and on-call rotation agreed.
- [ ] Staged rollout plan for the Play Store.

---

## 11. Decisions for the owner

Each decision gives the options, a recommendation and the cost. These are the only places where the plan needs the owner's word.

### D1. Customer identity: how to prove the phone belongs to the customer

| Option | UX | Security | Cost | Notes |
|---|---|---|---|---|
| **A. SMS OTP on every sign-in** | One extra step every order | Strong | A few PKR per SMS (confirm rate) | Highest friction; likely the lowest conversion. |
| **B. OTP on a new device only + trusted device for 90 days** *(recommended)* | One code on the first order, then silent | Strong in practice | Near zero | Device token is revocable from Profile; a phone change always re-verifies. |
| **C. Customer PIN** | One step after the first order | Medium (weak PINs, reuse) | Zero | Good fallback if no SMS provider exists; needs a "forgot PIN" path via the restaurant. |
| **D. Keep passwordless guest sign-in** | Zero friction | Weak: anyone with a phone number reads history | Zero | Acceptable only with a limited profile and no history/points/addresses. The plan uses this for first-time guests. |

**Recommendation:** B with C as the fallback before an SMS/WhatsApp provider is configured. Whichever is chosen, the phone normaliser fix is mandatory.

### D2. Hosting region and monthly cost

| Option | What it means | Rough monthly cost | Latency effect |
|---|---|---|---|
| **A. Stay on Render Singapore, co-locate Atlas and Redis in Singapore** *(recommended first)* | Smallest change, no provider migration | ~US$75 (API $7 + Atlas M10 ~$57 + Redis ~$10) plus optional Sentry/maps | Client RTT 120–180 ms once per request; DB hops ~2 ms in-region |
| **B. Move everything to a Mumbai-capable provider** | Re-deploy API/static sites; migrate Atlas to Mumbai | Similar or higher platform cost + migration time | Client RTT 40–80 ms; best perceived latency |
| **C. Stay on free hosting** | No change | $0 | Idle sleep and dropped sockets; not acceptable for real customers |

**Recommendation:** A now, measure the p95 from P2-05, and only do B if the measured on-device p95 misses the 500 ms budget after the round-trip cuts. The region move is the largest latency lever, but doing it before measurement and co-location is premature.

### D3. Search

- **A. Atlas Search** *(recommended)*: best substring behaviour, no operational work, needs the M10+ tier. Cost is within the cluster tier at this scale (confirm).
- **B. Keep regex + denormalised fields:** free and simple, but collection scans as orders grow.
- **C. `$text`:** cheapest, but it stops matching partial words ("chick" no longer finds "Chicken Burger"), which the customer would notice.

### D4. Customer web push

- **A. Add web push + offline shell** *(recommended for Phase 2)*: better retention on the web app; extra work (P2-09).
- **B. Native push only:** less work, but the web app is a first-class experience and gets no notifications.

### D5. Rider GPS accuracy versus battery

- **A. Balanced, every 10 s with a foreground service** *(recommended)*: good tracking, acceptable battery; measure on the riders' phones.
- **B. High accuracy continuously:** best pin, faster battery drain and riders will turn it off.
- **C. Low accuracy / significant change only:** best battery, a laggy pin.

### D6. Data retention and privacy

Options: keep orders and customer data forever vs 12 months for orders and 90 days for error/log data *(recommended: 24 months of orders for accounting, 90 days of logs, immediate deletion on request)*. Needed for the Play Store data-safety form and the privacy policy.

### D7. Guest checkout

- **A. Keep a limited guest checkout** *(recommended)*: best conversion; the profile has no history, points or saved addresses.
- **B. Require an account for every order:** more identity control, fewer orders.

### D8. SMS/WhatsApp provider

Twilio is already scaffolded; WhatsApp Cloud API is usually cheaper per conversation but needs a Meta business account. Pick one before D1-B is implemented. The cost per message must be confirmed with the provider.

---

## 12. Timeline

A realistic sequence for **2 developers** is about 12–14 weeks to public launch, or **18–20 weeks** for one developer. Weeks overlap where the work is independent; "parallel" means two tracks.

| Week | Track A (backend/security) | Track B (frontend/ops) | Milestone / exit criteria |
|---|---|---|---|
| 1 | P0-01 rotate + purge; P1-05 auth hardening starts | P1-06 infrastructure + backups; P1-07 Android push setup | Secrets clean, always-on infra, a device receives push |
| 2 | P1-05 done; P1-02 transactions/outbox | P1-01 identity UI; P1-03 admin settings/promos | Money path atomic; admin settings save |
| 3 | P1-02 reconciliation; P1-04 quote endpoint | P1-04 checkout UI; P1-01 device trust | Checkout total always equals the order |
| 4 | P1-08 tracking backend (snapshot, presence, TTL) | P1-08 customer/rider UI; P1-09 board | Tracking survives a restart and a killed rider app |
| 5 | P1-10/11 API parts | P1-10 checkout/account; P1-11 order states | Every customer problem #1–#14 closed |
| 6 | Buffer + bug fixing | Buffer + bug fixing | **Phase 1 exit: full rehearsal on staging passes** |
| 7 | P2-02 test harness (integration, lifecycle) | P2-07 release engineering (Node 24, staging, CI) | CI has every gate; the lifecycle test is green |
| 8 | P2-01 contract migration (API) | P2-01 frontend types; P2-08 shared client | One contract; multi-tab auth fixed |
| 9 | P2-03 API performance (round trips, cache, throttler) | P2-03 frontend performance (lazy, fonts); P2-09 web push | Budgets met locally |
| 10 | P2-04 search; P2-10 reporting | P2-06 observability; P2-05 k6 setup | Search works; alerts fire; load test runs |
| 11 | P2-05 load test at 500 orders/hour | P2-07 docs + Play Store prep | Load test green; staging = prod parity |
| 12 | Fix the load-test findings | Device matrix, pilot with real customers | **Five-day supervised pilot** |
| 13 | Pilot fixes; go-live checklist | Pilot fixes; go-live checklist | Checklist green |
| 14 | Production release + staged Play rollout | Support + monitoring | **Public launch** |
| 15–20 | Phase 3: P3-01 fleet/dispatch, P3-03 printing | P3-02 payments research, P3-04 playbook | Market-leading roadmap continues |

**Critical path:** P0-01 → P1-05 → P1-02 → P1-08 → P2-02 → P2-07 → pilot → launch. Everything else can slip a week without moving the launch date.

**Parallel rules for two developers:** one owns the backend/security track (P0-01, P1-02, P1-04, P1-05, P1-08 API, P2-01 API, P2-03 API), the other owns the frontend/ops track (P1-01 UI, P1-03, P1-06, P1-07, P1-08 clients, P1-09–11, P2-06–09). P2-02 and the pilot are whole-team. Avoid two people editing `orders.service.ts` or `realtime.gateway.ts` in the same week; those files are the collisions.
