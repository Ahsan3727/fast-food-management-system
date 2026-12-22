
---

## 9. Production operations

### 9.1 Environments

| Environment | Purpose | API | Database / Redis | Data | Deploy |
|---|---|---|---|---|---|
| **dev (local)** | Daily work | `localhost:5000/v1` | Local Mongo replica set + Redis (add a `docker-compose.yml`) | Seeded fixture data | `pnpm dev` |
| **staging** | Every merge, load tests, restore drills, Android builds | `api-staging.*` | Separate Atlas cluster + Redis (free/low tier is fine) | Seeded, no real customer data | Automatic from the `staging` branch after CI |
| **production** | Real customers | `fast-food-management-system.onrender.com` | Atlas M10+ with PITR + paid Redis | Real | Manual after CI is green (keep `autoDeploy: false`) |

Frontends have matching `.env.staging`/`.env.production` files; production values are supplied by the host, not committed.

### 9.2 CI/CD release gates

A release can only happen in this order: lint → typecheck → unit → integration → contract e2e → lifecycle e2e → frontend tests (coverage gates) → build → OpenAPI drift → migration check → gitleaks → `pnpm audit` → Docker build → deploy to staging → smoke script → manual approval → production deploy → post-deploy smoke. A red job stops the chain. Load tests and CodeQL run nightly; a failing load test blocks the next release until triaged.

`scripts/smoke.mjs` on staging and production checks: health, app-config (Chiniot coordinates and 15 km), menu list, a test order on staging only, OTP retrieval, rider deliver with the test OTP (staging only), settlement preview. Production smoke is read-only plus one internal test order that is cancelled.

### 9.3 Secrets management

- Production secrets live in a Render env group (API) and GitHub Actions secrets (CI, Android signing, deploy hooks). Nothing secret is in the repo, ever.
- `.env.example` files contain placeholders only and default to `NODE_ENV=development`.
- Every secret has an owner and a rotation date recorded outside the repo. Rotate immediately on any suspicion; rotate JWT keys at least every 6 months (it logs everyone out, so schedule it) and the Mongo/Cloudinary/Redis credentials yearly.
- `SETTLEMENT_QR_SECRET` and `OTP_PEPPER` are separate from the JWT secrets.
- gitleaks runs in pre-commit and CI; GitHub push protection is on.

### 9.4 Backups and restore

Atlas continuous backups with PITR (RPO ≤ 15 min) or nightly `mongodump` to object storage (RPO ≤ 24 h), 30-day retention, plus a monthly archive kept 12 months. Redis is treated as ephemeral (locations, queue) and does not need a backup; the jobs can be re-driven from Mongo state. A restore drill runs quarterly: restore to staging, run the integrity script (order counts, delivered totals, ledger sum, loyalty sum, promo counters), write a report with the date, RTO and RPO. The launch checklist requires one successful drill.

### 9.5 Monitoring, alerts and SLOs

- **Error tracking:** Sentry for the API and the three frontends, with request IDs and PII scrubbing.
- **Logs:** structured pino logs with request IDs, retained by the host.
- **Metrics:** 5xx rate, p50/p95 per route, order funnel counts, BullMQ queue depth, dispatch timeouts, socket connections, Mongo/Redis connection state, cash discrepancies.
- **Uptime:** `/v1/health` every minute.
- **Alerts:** health down 2 min; 5xx > 1% for 5 min; order-create p95 > 400 ms for 10 min; queue depth > 100; dispatch timeouts > 5 in 10 min; backup not run in 26 h; reconciliation mismatch > 0; disk > 80%.
- **SLOs:** order-loop availability 99.9%; order-create p95 ≤ 250 ms server; tracking event ≤ 500 ms; delivery success ≥ 99.9% (measured as delivered / (delivered + failed) per week); error budget reviewed monthly.
- **Alert routes:** email + WhatsApp to the on-call owner; a written escalation to the second person after 15 minutes.

### 9.6 Incident runbook

| Severity | Examples | First 15 minutes | After |
|---|---|---|---|
| **SEV-1** | Orders not being accepted; API down; data loss suspected; secret exposure | Page on-call; check health, Render status, Atlas, Redis; if a deploy caused it, roll back; keep a timeline in the incident channel | Owner update to staff/customers; post-mortem within 48 h with actions |
| **SEV-2** | Tracking broken; dispatch failing; one payment path wrong; admin board stale | Assign an incident lead; capture logs and request IDs; mitigate (restart, disable the feature flag) | Post-mortem |
| **SEV-3** | One screen broken; slow analytics; push delayed | Ticket with a screenshot and request ID | Fix in the normal flow |

Standard moves: check the last deploy first; roll back if it started within 30 minutes; never debug on production data without a read-only session; if money is involved, pause the affected endpoint before fixing it; communicate an ETA or "no ETA yet" every 30 minutes. Post-mortems are blameless and end with checked actions.

### 9.7 Data migrations

`apps/api/migrations/` with a `migrations` ledger, run as a release step before the new API version starts. Rules: take a backup first; migrations are additive and idempotent where possible; each has a documented rollback or is explicitly irreversible; run on staging against a production-size sample; never edit an already-applied migration. The two existing one-off scripts (`migrate-idempotency-index.mjs`, `migrate-rider-fixed-salary.mjs`) become the first two migrations.

### 9.8 Play Store release steps (customer and rider)

1. Bump `currentVersion`/`minVersion` in the store settings and the Android `versionCode`/`versionName`.
2. Build a signed AAB in CI with the upload keystore from secrets and `google-services.json` injected.
3. Upload to the **internal testing** track; test on at least two devices (one recent Android, one older).
4. Verify: cold start, order + tracking, push while killed, deep links, background GPS (rider), OTP entry, a failed network.
5. Fill the data-safety form honestly (phone, name, address, order history), the content rating, the target audience, and the account-deletion path (a `DELETE /users/me` request or a public deletion page is required).
6. Promote to closed testing with real riders, then production with a staged rollout (10% → 50% → 100%), watching Sentry and Play vitals.
7. Keep the previous AAB for rollback; Play rollouts can be halted.

### 9.9 Routine operations calendar

- **Daily:** check the dashboard and alert inbox; review the previous day's report (orders, revenue, COD, settlements, discrepancies, failures); clear Sentry new issues.
- **Weekly:** dependency PRs; rider cash settlement review; backup status; disk and cost.
- **Monthly:** SLO/error-budget review; restore integrity spot-check; access review (who has admin); cost review.
- **Quarterly:** full restore drill; secret rotation review; load test re-run after major changes; incident drill.

### 9.10 Scaling triggers

Add a second API instance when CPU > 70% for 15 minutes on the paid instance, when socket connections > 2,000, or when p95 latency is consistently over budget despite the round-trip cuts. Scale Mongo from M10 to M20 when storage > 70% or slow queries appear despite indexes. Scale Redis when used memory > 70% or evictions appear. The rider fleet and kitchen capacity are planned from the measured peak, not from the API limit.

---

## 10. Go-live checklist

Every line is pass/fail and must be green before real customer traffic. A single red line stops the launch.

**Security and secrets**
- [ ] Archive purged from history; all affected credentials rotated; gitleaks clean; push protection on.
- [ ] Customer identity verification live for new devices (or the owner's chosen PIN option) and tested with a fresh browser.
- [ ] No Critical or High finding open; every Medium closed or accepted in writing with an owner.
- [ ] Static-site security headers verified; upload magic-byte check verified.
- [ ] Node 24 in Docker and CI; `pnpm audit --prod` clean of high.

**Money and data**
- [ ] Delivery finalisation is atomic; the double-run test credits the ledger once.
- [ ] Ledger reconciliation report is empty on the pilot data.
- [ ] Cash discrepancy is visible in the admin drawer; settlement QR works after the secret split.
- [ ] A restore drill from backup succeeded; the integrity script reports zero mismatches.
- [ ] Promo usage reserves and refunds correctly; the admin promo form creates a capped promo.

**Customer journey**
- [ ] Order → track → deliver → rate → reorder completed on a real phone, on Wi-Fi and mobile data.
- [ ] Tracking survives airplane mode for 60 s, app background, app kill, and an API restart.
- [ ] The checkout preview equals the order total equals the rider's collected cash (with a promo and loyalty).
- [ ] Double tap and a retry after a timeout create one order.
- [ ] An out-of-radius pin is blocked in the UI; a 16 km server payload is rejected.
- [ ] The 6-digit code appears during `PREPARING`, `READY`, `RIDER_ASSIGNED`, `PICKED_UP` and is never visible to the rider.
- [ ] Every terminal state (delivered, cancelled, rejected, failed) has a clear screen.

**Rider**
- [ ] An offer arrives with the app killed; the countdown matches the server.
- [ ] Background GPS works for 10 minutes with the screen off; the customer sees the rider move.
- [ ] A killed app goes offline within 2 minutes; a re-dispatch accepts a new rider; OTP attempts reset.
- [ ] The rider can see earnings, unsettled cash and a working settlement QR.

**Admin and kitchen**
- [ ] Every order status can be moved through the board; exceptions (failed, stale) are visible with actions.
- [ ] Store settings save every field; the radius cannot exceed 15 km.
- [ ] An order older than the newest 100 is still on the board.
- [ ] Staff can create a rider, suspend a customer, and settle cash (with the audit entries).

**Infrastructure and operations**
- [ ] API is always-on, and API/Atlas/Redis regions are documented and co-located.
- [ ] Paid Redis; queue depth alert tested.
- [ ] Sentry, uptime alert, metrics dashboard and the alert drill are done.
- [ ] Staging exists and the promotion path is documented; production deploy is manual.
- [ ] Migrations run as a release step.
- [ ] The incident runbook and contact tree are printed/shared with the team.

**Quality**
- [ ] CI green on Node 24: lint, typecheck, unit, integration, contract, lifecycle e2e, frontend tests, build, OpenAPI drift, gitleaks, audit.
- [ ] Coverage gates met.
- [ ] Load test at 500 orders/hour passed with the recorded report.
- [ ] Bundle and Lighthouse budgets passed.

**Android and stores**
- [ ] Signed AAB builds in CI; internal testing installed on two devices.
- [ ] Data-safety form, content rating and account-deletion path are ready.
- [ ] Rider and customer apps have the production API URL and no test keys.

**Business**
- [ ] Opening hours, delivery fee, minimum order and busy buffer are set correctly in Store Settings.
- [ ] Refund/cancel policy and customer FAQ are written.
- [ ] A supervised pilot plan (2 weeks) and a rollback-to-manual plan are agreed.
- [ ] A legal privacy policy and terms exist and are linked in the app.
