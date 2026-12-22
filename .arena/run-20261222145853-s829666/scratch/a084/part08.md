---

## 9. Production operations

### 9.1 Environments

| | **Development** | **Staging** | **Production** |
|---|---|---|---|
| Purpose | Local coding | Every change before release; load and restore drills | Real customers |
| API | `localhost:5000` | Render staging service (small paid instance) | Render Starter always-on |
| Frontends | Vite dev servers | Staging static sites | Render static sites |
| Mongo | Local or Atlas shared | Atlas shared/free (no real data) | Atlas M10+ with continuous backups |
| Redis | Optional local | Managed small Redis | Paid managed Redis |
| Data | Seed fixtures | Synthetic + seeded fixtures | Real; never copied to staging without anonymisation |
| Deploy trigger | Developer | Merge to `main` | Signed tag / manual approval after the staging smoke test |
| Secrets | Local `.env` (gitignored) | Staging env group | Production env group + CI secrets |
| Access | Every developer | Whole team | Owner + on-call admin only |

### 9.2 CI/CD release gates

1. **PR:** the full pipeline in section 8.4 must be green; one review; no decrease in coverage.
2. **Merge to main:** deploys to staging, runs migrations, runs the staging smoke script (health, app-config, guest order, rider accept, OTP deliver on test accounts, settlement).
3. **Production:** only from a signed tag or a manual approval. Steps: take a pre-migration backup check → run pending migrations → deploy API → verify `/v1/health` and `/v1/app-config` → deploy static sites → run the production smoke test (read-only plus one flagged test order) → monitor error rate and p95 for 30 minutes.
4. **Rollback:** redeploy the previous image/tag (Render keeps releases), then reverse only forward-compatible migrations. Every migration in this plan is forward-compatible (add fields, backfill, switch reads, remove later).

### 9.3 Secrets management

- No `.env` file is ever committed; `apps/api/.env*` stays gitignored; `.env.example` contains placeholders only.
- Production values live in the Render environment group and CI secrets; access is limited to the owner and one admin, and the list is reviewed quarterly.
- Keys: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `SETTLEMENT_QR_SECRET` (with key id), `MONGO_URI`, `REDIS_URL`, `CLOUDINARY_*`, `FCM_SERVICE_ACCOUNT_JSON`, Android keystore, `SENTRY_DSN`.
- Rotation: on any suspicion immediately; otherwise JWT secrets quarterly (scheduled logout), settlement key quarterly with an overlap window, database and Redis credentials every 6 months, Android keystore never (backed up in two vault locations).
- gitleaks runs in pre-commit and CI; GitHub push protection is on.
- Refer to the archive and `.env` by name only, never print their contents (SEC-19).

### 9.4 Backups and restore drill

- **What is backed up:** MongoDB Atlas continuous backups (the business data: orders, users, ledger, settlements, menu, promos, audit log). Redis holds ephemeral locations and rebuildable queues; BullMQ dispatch offers can be rebuilt from `READY` orders, so Redis is not a backup target, but a lost Redis must trigger a dispatch rebuild.
- **Targets:** RPO ≤ 1 hour, RTO ≤ 2 hours (Atlas point-in-time restore).
- **Retention:** 7 days point-in-time + 30 days daily snapshots (adjust to Atlas tier).
- **Restore drill (quarterly and before launch):** restore to a scratch Atlas instance → point staging at it → run the smoke test → record date, backup age, restore duration, data-loss window and issues in `docs/restore-drill.md`.
- **Cloudinary:** images are content-addressed by URL in orders; keep a manifest export so images could be re-uploaded. Not a blocker for data restore.

### 9.5 Monitoring, alerts and SLOs

| Signal | Threshold | Alert |
|---|---|---|
| `/v1/health` down | 2 consecutive checks (60 s) | Page on-call (SMS/WhatsApp + email) |
| API 5xx rate | > 1 % for 5 min | Page |
| Order-create p95 | > 250 ms for 10 min | Warn; page if > 500 ms |
| Mongo connection | Errors > 5/min | Page |
| Redis down | Any | Page (degraded mode, not down) |
| BullMQ queue depth | > 50 jobs or failed jobs > 10 | Warn |
| Rider dispatch failures | > 10 in 15 min | Warn |
| Cash reconciliation difference | Any non-zero | Page the owner |
| Android crash-free sessions | < 99 % | Warn |
| Backup failure | Any | Page |

**SLOs after launch:** API availability 99.9 %; order-create success ≥ 99.5 %; delivery completion success ≥ 99.9 %; tracking update latency < 1 s p95; error budget reviewed monthly (P3-4).

### 9.6 Incident runbook (first five minutes)

| Incident | First five minutes | Recovery |
|---|---|---|
| **API down / 5xx** | Check Render status and logs, `/v1/health`, recent deploy. If it started after a deploy, roll back first. | Redeploy previous tag; restore DB only if corrupt. |
| **Mongo down** | Check Atlas status; the API should return 503 health, not hang. | Failover is automatic on Atlas; if not, restore from backup (9.4). |
| **Redis down** | Expect degraded: no queue, in-memory locations, polling clients. Check the API does not 500. | Restart Redis; rebuild dispatch from READY orders. |
| **Queue stuck** | Inspect BullMQ failed jobs; check the worker process. | Restart the worker; replay failed jobs idempotently. |
| **Leaked secret** | Rotate the affected key immediately (P0-1 procedure), revoke sessions, check access logs. | Rotate all related keys; gitleaks history scan. |
| **Rider cash mismatch** | Freeze settlement for that rider, compare ledger, orders and settlements. | Adjust with an audited correction; never edit silently. |
| **Wrong order delivered / lost order** | Find the order by number, contact the customer and rider, place a replacement with a flag. | Post-incident review with a written note. |
| **Bad deploy** | Roll back the Render release. | Fix forward only after staging is green. |

### 9.7 Data migrations

- `migrate-mongo` (or an ordered scripts folder) with a `migrations` collection ledger.
- Every migration: idempotent, forward-only in production, tested on staging against a copy of the shape (not the data), and run automatically in the deploy pipeline before the new API starts.
- Destructive migrations (drop a field/collection) wait one release after the code stops using them and require a pre-run backup.
- The first migrations to register: the idempotency index (existing script), rider fixed salary (existing script), and the new `deliveredAt`/`auditLog`/`outbox`/`refreshToken.familyId` backfills.

### 9.8 Play Store release steps

1. One-time: create the Play Console account, the app listings (customer `com.fastfood.customer`, rider), the signing keystore (backed up twice), the privacy policy URL, the data safety form, the content rating and the target audience.
2. Every release: bump `versionCode`/`versionName`, build a signed AAB in CI from a tag, upload to **internal testing**, run the 3-device checklist, promote to closed testing (owner + staff), then production with a staged rollout (10 % → 50 % → 100 %).
3. Monitor Android vitals (crashes/ANRs) for 48 h per stage; halt the rollout on any spike.
4. Rollback: halt the rollout and upload a higher `versionCode`; Play does not allow downgrades.

---

## 10. Go-live checklist

Every line must be checked (evidence linked) or explicitly waived by the owner with a reason and a date.

### Security
- [ ] Archive purged from history; all six credential groups rotated; gitleaks history scan clean.
- [ ] Customer history/points/addresses require OTP or PIN; device trust tested; rate limits tested.
- [ ] Password reset/change works for admin and rider; last-admin guard tested; refresh-family reuse revokes.
- [ ] Settlement QR uses its own key, is amount-bound and single-use.
- [ ] Static sites send CSP/HSTS/X-Frame-Options; API Helmet on; CORS allowlist exact.
- [ ] `pnpm audit --prod` has no high/critical; Dependabot on; Docker image has no dev deps.
- [ ] Audit log records salary, staff, suspension, settlement, settings and override actions.

### Money and data
- [ ] Delivery finalisation is transactional (or outbox-backed); double-deliver test passes.
- [ ] Nightly reconciliation zero-diff for 30 days; discrepancy visible in the admin drawer.
- [ ] Promo reserve/refund and per-user limit concurrency test passes.
- [ ] Rider ledger + settlements + outstanding balance reconcile to zero on the test fleet.
- [ ] Backup enabled; restore drill done with date, RTO and RPO recorded.
- [ ] Migrations ledger applied on staging and production dry run.

### Customer
- [ ] Quote = placed order = receipt = cash expected for: no discount, promo, points, free delivery, minimum order, rounding edge cases.
- [ ] Idempotency: double tap, timeout + retry, reload + retry, two tabs → one order.
- [ ] Out-of-radius pin shows red before submit; 15 km boundary accepted; 15.1 km rejected.
- [ ] One phone normaliser everywhere; all five formats accepted.
- [ ] Order history page 2 reachable; rating displayed after submit; sold-out chips correct for `isAvailable: false` and `stockCount: 0`.
- [ ] Tracking survives airplane mode 60 s, background 10 min, app kill (push), and an API deploy mid-order.
- [ ] Customer problems #1–#14 all closed and re-tested on a real phone.

### Rider and admin
- [ ] Offer TTL matches the rider screen; expired offers cannot be accepted.
- [ ] Killed rider app goes offline within 3 minutes; no offer to an offline rider.
- [ ] Re-dispatched order can be delivered; OTP attempt budget reset.
- [ ] Admin settings save every field; 16 km radius rejected; promo with a usage cap creates.
- [ ] Live board shows an old active order and the Exceptions column; failed delivery re-dispatchable.
- [ ] Analytics counts an after-midnight delivery on the correct day.
- [ ] Settlement QR preview + settle + replay tested; audit rows exist.

### Performance and reliability
- [ ] API/Mongo/Redis in one documented region; always-on instance; no idle-sleep failure.
- [ ] k6 at 500 orders/hour meets the p95 budgets with < 1 % errors.
- [ ] Bundle budgets pass on a production build.
- [ ] Redis-down drill degrades without 500s; API restart mid-order is safe.
- [ ] Uptime alert fires in < 5 min; 5xx alert fires; queue-depth alert fires.

### Android and release
- [ ] `google-services.json` injected in CI; build fails without it.
- [ ] Push received with the app killed and deep-links to the right order.
- [ ] Background GPS streams 15 min with the screen off on a physical device.
- [ ] Signed AAB installs from the internal testing track; data safety form accurate.
- [ ] Release keystore backed up in two places.

### Operations and business
- [ ] Staging → production promotion path documented and used once.
- [ ] Incident runbook rehearsed (API down, Redis down, bad deploy).
- [ ] On-call owner and escalation number agreed.
- [ ] Support channel (WhatsApp/phone), privacy policy, terms, refund/cancellation policy published.
- [ ] Rider shifts planned for the real peak from the capacity model.
- [ ] Owner sign-off recorded.

---

## 11. Decisions for the owner

These trade user experience against security, cost or timeline. Each has options, a recommendation and the cost of each.

### D1 · Customer verification (the biggest UX/security call)

| Option | Security | UX | Cost |
|---|---|---|---|
| **A. No verification (today)** | Anyone with a phone number sees history, addresses, points | Zero friction | Rs. 0 now; a privacy incident costs trust and possibly legal exposure |
| **B. Device trust + OTP only on a new device** | Strong for the common case; a new device must prove ownership | One code on first use per device, then 60–90 days free | SMS ≈ $0.05–0.10 per message; WhatsApp ≈ $0.005–0.03; with device trust that is a handful of messages per customer per quarter |
| **C. PIN after first verification** | Good if the PIN is chosen well; reset needs OTP | One extra field every time unless remembered | Rs. 0 per use; support cost for forgotten PINs |
| **D. OTP on every sign-in** | Strongest | Highest friction; conversion will drop | Highest SMS cost |

**Recommendation:** **B + optional C** (device trust first, OTP on a new device, a PIN for later). It closes the takeover (SEC-01) with the least friction. Keep guest ordering without any code, but show no history, addresses or points until verified. Use WhatsApp first with SMS fallback if the owner has a WhatsApp Business sender; otherwise SMS.
**Owner input needed:** is there a WhatsApp Business number? What is the monthly SMS budget?

### D2 · Hosting region

| Option | Latency to Chiniot | Effort | Monthly cost |
|---|---|---|---|
| **A. Render Singapore + Atlas/Redis Singapore (co-located)** | Client RTT ~120–180 ms; order-create p50 ~50–65 ms server + network | S (1 h) | ~$75–110 total |
| **B. Move API to a Mumbai-capable host + Atlas/Redis Mumbai** | Client RTT ~40–80 ms; ~80–120 ms saved per request | M (migration + DNS + re-test) | Similar, maybe +$5–20 depending on host |
| **C. Leave as is (free plan, Singapore)** | Worst: cold starts of tens of seconds + cross-region DB | None | $0 but not 10/10 |

**Recommendation:** **A now**, measure on-device p95 for two weeks, then do **B** only if the order-create on-device p95 is above 500 ms. Option A removes the availability failure and the cross-region DB latency; option B is a pure latency win worth doing if the numbers justify it.

### D3 · Backups

| Option | RPO / RTO | Cost | Effort |
|---|---|---|---|
| **A. Atlas M10+ continuous backup** | RPO minutes, RTO ~1–2 h | ~$55–60/month | S (turn on + drill) |
| **B. Scheduled `mongodump` to object storage** | RPO = schedule (≥ 1 h), RTO slower | ~$1–5/month storage | M (script, retention, drill) |

**Recommendation:** **A**. The rider cash ledger and orders are the business; a tested continuous backup is worth ~$60/month. Keep a weekly `mongodump` as a second copy if the owner wants belt and braces.

### D4 · API contract approach

| Option | Benefit | Effort | Risk |
|---|---|---|---|
| **A. `@nestjs/swagger` + generated typed client** | One source, generated docs, frontend compile errors | 5–8 days | Medium (churn across 3 apps) |
| **B. Adopt the shared Zod schemas (`nestjs-zod`)** | Reuses 159 existing lines, runtime validation | 3–5 days | Medium (rewrite of DTO layer; Nest integration) |

**Recommendation:** **A**, starting with the admin app. It is the least disruptive to the existing class-validator DTOs and gives the documented contract the review asks for. If the team prefers runtime validation, B is a valid alternative with a lower raw effort but a bigger rewrite.

### D5 · Map tiles

| Option | Cost | Effort |
|---|---|---|
| **A. Commercial OSM-compatible plan (MapTiler/Stadia)** | Free tier ~100k tiles/month; launch volume ~1M/month → roughly $50–150/month (verify) | S (2 h) |
| **B. Self-host OSM tiles** | ~$15–30/month server + storage | M (setup + ops) |
| **C. Public OSM tiles (today)** | Free but best-effort; can be blocked | Zero |

**Recommendation:** **A at launch**, re-evaluate B if volume grows. A blank map at the doorstep is a customer failure, not a cosmetic issue.

### D6 · Rider app distribution

| Option | Updates | Cost |
|---|---|---|
| **A. Play Store (internal/closed testing)** | Automatic, secure | Free; 1–3 day review |
| **B. Direct APK** | Manual, users can miss security fixes | Free; support burden |

**Recommendation:** **A** for both apps. The rider app handles cash and location; silent forced updates matter.

### D7 · Online payments

**Recommendation:** **not now.** Keep COD, add the `PaymentProvider` interface (P3-3), and revisit when the owner is ready for reconciliation, refunds and webhook security. Adding it early would delay launch for no launch-blocking benefit.

### D8 · Web push for the customer web app

**Recommendation:** **Phase 3** (P3-1). It improves retention but is not needed to order and track reliably; the native app and polling cover launch.

---

## 12. Timeline

Two developers (A: backend/money/security/ops; B: customer/rider/admin frontends and Android), with ops shared. One developer: take the same order and roughly double the calendar time for parallel rows.

| Week | Dev A | Dev B | Shared / exit criteria |
|---|---|---|---|
| **1** | P0-1 secrets rotation and purge; P0-3 atomic delivery | P0-2 identity gate UI; P0-4 admin contract fixes | P0-5 infra purchase and region. Exit: no leaked secret, settings/promo/loyalty save, delivery atomic, always-on. |
| **2** | P1-1 auth lifecycle; P1-2 transactions/outbox | P1-4 checkout/identity; P1-5 customer fixes | Reconciliation job skeleton. Exit: password reset, family reuse, quote-based checkout, promo refund. |
| **3** | P1-2 finish; P1-3 dispatch/presence | P1-3 rider UI countdown; P1-6 admin board | Exit: re-dispatch deliverable, presence honest, board exceptions. |
| **4** | P1-8 test harness (money paths) | P1-7 Android push/GPS; P1-10 lazy maps/fonts | Exit: integration + lifecycle e2e green; push on a real device. |
| **5** | P1-10 API performance; P1-11 contract (API side) | P1-11 admin client; P1-12 hygiene | Exit: p95 budgets, generated client adopted in admin. |
| **6** | P1-13 CI security; P1-15 audit/QR | P1-9 Sentry/pino frontends; P1-14 staging | Exit: full pipeline with scans, staging live, audit log. |
| **7** | P2-1 load test and capacity model | P2-3 Android release build/store listing | Exit: budgets met, signed AAB on internal testing. |
| **8** | P2-2 restore drill + runbook | P2-4 rehearsal with the owner | Exit: section 10 checklist green; launch. |

**Parallelisable:** documentation (P1-14), Android store work (P2-3) and load-test authoring (P2-1) can start earlier if a developer is idle. **Critical path:** P0-1 → P0-3 → P1-2 → P1-8 → P2-1 → P2-4. **Not on the critical path:** IN-12, smarter dispatch, online payments (Phase 3).

**Buffer:** week 8 includes 2 days of buffer. If a launch blocker slips, move the go-live, not the checklist.

**After launch (months 2–6):** P3-4 SLOs first, then P3-1 web push, P3-2 smarter dispatch, and P3-3 payments only when the owner decides. Re-run this review method every quarter and open new findings with IDs.
