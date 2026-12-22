---

## 9. Production operations

### 9.1 Environments

| Environment | Purpose | API | Data | Secrets | Deploy |
|---|---|---|---|---|---|
| **Dev (local)** | Feature work, unit tests | `localhost:5000` | Local Mongo/Redis or Atlas dev DB | `apps/api/.env` (never committed) | `pnpm dev` |
| **Staging** | Integration, load, device and release-candidate testing | `staging-api` URL | Separate Atlas DB + Redis (smallest tier) | Render env group `staging` | Every merge to `main` (auto), seeded data |
| **Production** | Real customers | `fast-food-management-system.onrender.com` | Production Atlas + Redis | Render env group `production` | Manual approval only (`autoDeploy: false`) |

Promotion path: a PR must pass CI → merge → staging deploy → staging smoke → owner approval → production deploy → production smoke. No direct production deploys. The frontends follow the same path.

### 9.2 Secrets management

- All secrets live in the Render environment group (production) or GitHub Actions secrets for build-time values (`GOOGLE_SERVICES_JSON`). Nothing secret is in the repo, in `render.yaml` values, or in a committed `.env`.
- `sync: false` in `render.yaml` only names the variables.
- Rotation: JWT secrets and the settlement QR secret are rotatable with a 30-minute overlap (P0-03); Mongo/Redis/Cloudinary credentials rotate in their consoles with a change window.
- `gitleaks` runs in CI and pre-commit; GitHub push protection is on.
- The rotation log in `SECURITY.md` records date, owner and system (never the value).

### 9.3 Backups and disaster recovery

- Atlas M10+ with continuous backups (RPO ≈ 15 min) or a nightly `mongodump` to object storage with 30-day retention.
- Restore runbook `docs/runbook-restore.md`: exact commands, target RTO 4 h, verification queries (counts for users, orders, riders, ledger entries) against a known timestamp.
- A restore drill is performed once before launch and then quarterly; the result is recorded.
- Redis holds only ephemeral data (rider locations, cache, queues); losing it degrades but does not lose orders. The queue is rebuilt from Mongo state.
- Frontends are static and rebuildable from git.

### 9.4 Monitoring, alerts and SLOs

| Signal | Alert | SLO |
|---|---|---|
| `/v1/health` unreachable | Page on-call after 2 min | 99.9 % monthly |
| 5xx rate | Warn > 1 %, page > 5 % for 5 min | 99.9 % success |
| Order create p95 | Warn > 250 ms, page > 1 s for 10 min | p95 ≤ 500 ms on-device |
| Socket connections | Warn on a 50 % drop in 5 min | ≥ 99.9 % connect success |
| BullMQ queue depth / failed dispatch jobs | Warn > 5 pending, page on failed | No order without an offer |
| Delivery completion success | Page below 99 % over 1 h | > 99.9 % |
| Ledger reconciliation gaps | Page on any unmatched DELIVERED order | 0 unexplained |
| Backup age | Warn if the last backup is > 1 h old | RPO 15 min |
| Client crashes (Sentry) | Warn on a new issue affecting > 5 users | Crash-free sessions > 99 % |

Dashboards: one for the API (latency, errors, queue, sockets), one for the business (orders/hour, open orders, failed deliveries, cash outstanding per rider), one for the customer app (crashes, checkout errors).

### 9.5 Incident runbook (first 15 minutes)

1. **Declare:** open the incident channel, note the time, the symptom and who is on-call. Severity: S1 = orders cannot be placed or delivered / data loss; S2 = tracking or one app degraded; S3 = cosmetic.
2. **Assess:** check `/v1/health`, the uptime monitor, Sentry, the Render logs (filtered by request ID), the Mongo/Redis consoles, and the admin board.
3. **Contain:** if a deploy caused it, roll back to the previous release; if the database is the problem, fail over or restore into a new instance per the runbook; if a credential is suspected leaked, rotate it immediately.
4. **Protect the money:** stop taking new orders (maintenance mode) rather than accepting orders that cannot be fulfilled; keep existing orders flowing; never edit ledger records by hand.
5. **Communicate:** customer banner ("We are having a problem, please retry in a few minutes"), rider/admin notice, owner update every 15 minutes.
6. **Recover:** verify with a real test order on staging and then production; watch the metrics for 30 minutes.
7. **Review:** a blameless post-mortem within 48 h with a timeline, impact (orders, cash, customers affected), root cause and action items with owners. The SLO error budget is updated.

Common playbooks:
- *API down:* Render status, roll back the last deploy, restore the instance count; if Mongo is down, wait for Atlas failover (health returns 503).
- *Sockets dropped:* clients fall back to polling; check the Redis adapter and the instance restart; no action needed for orders.
- *Rider cash wrong:* block settlement for that rider, compare ledger entries with delivered orders, use an audited adjustment (never delete), and record the physical cash.
- *Customer data leak:* rotate the customer's refresh tokens, review access logs/audit entries, notify per policy.
- *Mongo restore:* stop writes (maintenance), restore into a new cluster, point `MONGO_URI` at it, verify counts, resume.

### 9.6 Data migrations

- Use `migrate-mongo` (or an ordered scripts folder) with a `migrations` collection; every migration is idempotent, has an `up` and a `down` where possible, and runs in staging first.
- Deploy order: backup → run migrations → deploy the new API code (backward-compatible migrations first).
- Existing scripts (`migrate-idempotency-index.mjs`, `migrate-rider-fixed-salary.mjs`) are converted into tracked migrations.
- `deliveredAt` backfill is a one-off migration from `statusHistory`.

### 9.7 Play Store release (customer and rider apps)

1. Version bump in `android/app/build.gradle` (`versionCode` +1, `versionName`), update section 7 of the app.
2. `google-services.json` injected from the CI secret; build a signed AAB.
3. Keystore in a secure store (never committed); upload with the Play Console service account or manually.
4. Internal testing track → 3 devices (Android 10/12/14) → full checklist (push killed, background GPS 20 min, OTP delivery, offline tracking, deep links).
5. Closed testing with the owner and 5 riders → production rollout 10 % → 50 % → 100 % with crash-free session monitoring.
6. The web apps deploy independently (Render static) and are the fallback if a store release is delayed.

---

## 10. Go-live checklist

Every item must be **PASS** with evidence (link, screenshot, test name or drill date) before the first real customer. Any FAIL blocks launch.

**Security and secrets**
- [ ] Archive removed from the working tree and history; fresh clone clean. (P0-01)
- [ ] All five credential groups rotated and old values revoked. (P0-01)
- [ ] gitleaks green on full history and in CI; push protection on. (P0-02)
- [ ] `SETTLEMENT_QR_SECRET` and `OTP_PEPPER` set; JWT rotation no longer invalidates QRs. (P0-03)
- [ ] Returning customers must prove phone ownership; checkout, modal and API share one normaliser. (P1-10)
- [ ] Password reset works; last-admin guard; refresh reuse revokes the family; lockout active. (P1-09)
- [ ] `pnpm audit --prod` clean; static apps return CSP/HSTS/X-Frame-Options; Node 24; Docker image has no dev dependencies. (P2-17)
- [ ] Audit log records the sensitive admin actions. (P2-17)

**Money and orders**
- [ ] Delivery finalisation is atomic; injected-failure test passes; no delivered order without a ledger entry. (P1-04)
- [ ] Cash discrepancy visible in admin and rider. (P1-04)
- [ ] Promo limits are atomic and refunded on cancel. (P1-14)
- [ ] Loyalty 50 points = Rs. 50 on the server total and in the preview. (P1-03)
- [ ] Idempotency survives reload and timeout: one order, one charge. (P1-13)
- [ ] Nightly reconciliation run once with zero unexplained gaps. (P2-04)
- [ ] Rider settlement (manual + QR) verified on staging with a real rider balance.

**Customer**
- [ ] Order → tracking → OTP → delivered → rating walked on a real phone on mobile data.
- [ ] Tracking survives airplane mode, app background, app kill and an API restart (recorded).
- [ ] Offline menu, empty/error states, maintenance and closed screens verified.
- [ ] Out-of-radius pin is blocked with a clear message; 15 km accepted.
- [ ] Order history past 50 and reorder verified.
- [ ] Web push (if enabled) and native push deep-link verified.

**Rider**
- [ ] Offer arrives with the app killed; countdown matches the server; decline/accept/expiry correct. (P1-12, P1-11)
- [ ] Background GPS streams 20 minutes with the screen off.
- [ ] Online → offline sweeps after a kill; stale riders do not get offers.
- [ ] OTP delivery, failed delivery with reason, re-dispatch with a fresh OTP.
- [ ] Cash ledger, settlement QR (nonce), settlement receipt verified.
- [ ] Rider can complete a full delivery on a fresh install with only the Play Store build.

**Admin**
- [ ] Store settings save every field; 16 km rejected. (P1-01)
- [ ] Promo create/limit display works. (P1-02)
- [ ] Live board shows exceptions; no active order missing. (P2-04)
- [ ] Reject/refund, assign/reassign, OTP override (audited) verified.
- [ ] Analytics for a cross-midnight order lands on the delivery day. (P2-16)

**Operations**
- [ ] Always-on instance; region documented; Redis paid; health check green. (P1-06)
- [ ] Backup exists and a restore drill is recorded. (P1-07)
- [ ] Sentry, request IDs, uptime alert and the on-call contact tested with a real outage. (P1-08)
- [ ] Staging exists and a promotion to production has been done once. (P2-15)
- [ ] Migrations ledger in place; the runbook is printed and reachable.
- [ ] Load test at 500 orders/hour passes the budgets. (P2-18)

**Store and support**
- [ ] Play Store internal testing passed on 3 devices; keystore secured.
- [ ] Support phone/WhatsApp, refund and cancellation policy, privacy policy published.
- [ ] Owner has signed the business decisions (Section 11) and the pilot plan.

---

## 11. Decisions for the owner

These trade user experience against security or cost. I give the options, a recommendation and the cost.

### D1 · How returning customers prove their phone

| Option | Experience | Security | Cost |
|---|---|---|---|
| **A. SMS/WhatsApp OTP** (the dormant endpoints already exist) | One code per sign-in on a new device; friction, delivery failures on some carriers | Strong ownership proof | SMS ~$0.03–0.08 per message in Pakistan (confirm with Twilio/local aggregator); WhatsApp cheaper per conversation; OTP provider setup ~1–2 days |
| **B. Customer PIN** | Fast after setup; "forgot PIN" needs the OTP path anyway | Medium (weak PINs, reuse) | Near zero; ~1 day of UI |
| **C. Trusted device** | Zero friction on the same phone; OTP only on a new device | Good if the device is not shared | Free; ~1 day to store and revoke device tokens |
| **D. Keep guest-only** | Best conversion | Anyone with the number sees the account | Free, but not acceptable for a 10/10 security score |

**Recommendation:** **C + A combined** (trust the device for 30 days, OTP for a new device or a sensitive action such as changing the phone or viewing saved addresses), with **B** as an offline fallback if the SMS provider is down. First-time customers stay frictionless. Estimated cost: one OTP provider (~$5–20/month at pilot volume) plus 2–3 days of work. Measure checkout conversion for two weeks; if OTP costs more than 2 percentage points, extend device trust or keep a limited guest path for order-status-only screens.

### D2 · Hosting region and monthly cost

| Option | Latency from Chiniot | Monthly cost (estimate) | Notes |
|---|---|---|---|
| **A. Render Singapore Starter** + Atlas/Redis in Singapore | +120–180 ms RTT | Render ~$7 + Atlas M10 ~$57 + Redis ~$10 ≈ **$75–90** | Simplest; keeps today's provider; fine if the data services are already in Singapore |
| **B. Fly/Railway Mumbai + Atlas Mumbai + Redis Mumbai** | +40–80 ms RTT | Similar platform cost, maybe +$10–20 ≈ **$85–110** | Best perceived latency; more ops work and a one-time migration |
| **C. Keep free/cheap tiers** | Unreliable (sleep, dropped sockets) | $0–15 | Rejected: fails the availability evidence |

**Recommendation:** confirm the Atlas/Redis regions first. If they are Singapore, take **A**. If they are Mumbai or can be moved, take **B** for a launch product where speed matters, but only after the budget table (PF-15) is measured. Do not split the API and the database across regions.

### D3 · Map tile provider

- **A. Public OSM tiles:** free, no key, but best-effort; a block breaks tracking.
- **B. MapTiler/Stadia keyed tiles:** free tier for test and pilot, then roughly $25–100/month at scale; 2 hours of work.
- **C. Self-hosted tiles:** cheapest at high volume, but a server and storage to operate.
- **Recommendation:** **B**. Cost is small versus a blank map during a delivery; keep Leaflet as required by the business rules.

### D4 · Web push for the customer web app

- **A. Add web push + service worker (P2-06):** better re-engagement and offline shell; ~2 days; may annoy users with permission prompts.
- **B. Skip it and rely on the in-app socket/polling:** no prompt; a customer who closes the tab gets no update on the web.
- **Recommendation:** **A**, but ask for the permission only after a first order. Cost: $0 with FCM VAPID.

### D5 · External penetration test before public launch

- **A. Yes:** a 1–2 day focused test of auth, orders and settlement; $500–1,500.
- **B. No, internal checklist only:** free, but weaker evidence for market readiness.
- **Recommendation:** **A** if the budget allows; at minimum run an internal OWASP ASVS L1 checklist and the auth tests. This is the largest remaining credibility gap for a 10/10 security score.

### D6 · OTP requirement scope

- **A. Required only for returning customers** (recommended in D1): first order frictionless.
- **B. Required for every order:** strongest, but adds a code to every checkout and risks conversion.
- **Recommendation:** **A**. Revisit with real conversion data.

### D7 · Online payments

- **A. Later (P3-01):** keeps COD simple; the customer base is cash-first.
- **B. Now:** adds provider work, reconciliation and refunds before launch.
- **Recommendation:** **A**. Keep COD unaffected and add a provider abstraction only when the business asks.

### D8 · Staging environment cost

- **A. Full staging (separate Atlas/Redis):** ~$15–60/month depending on tiers; catches deploy mistakes.
- **B. No staging:** $0 but risks production as the test lab.
- **Recommendation:** **A**, using the smallest Atlas tier and a shared Redis if needed.

---

## 12. Timeline

For a small team of **two developers** (Dev A: backend, money, security, infra; Dev B: frontends, UX, contract, tests). With one developer, double the duration to about 20–22 weeks. Each block ends with an exit criterion; work that depends on a decision waits only if the decision is truly blocking.

| Week | Dev A | Dev B | Exit criterion |
|---|---|---|---|
| **1** | P0-01 purge/rotate; P0-02 scanning; P0-03 secrets | P1-05 test harness (replset + fixtures) | No archive, rotated keys, gitleaks green, integration harness running |
| **2** | P1-04 atomic finalisation; P1-14 transactions; P1-06 hosting/region | P1-01 settings/radius; P1-02 promo; P1-03 loyalty; P1-08 Sentry/pino | Money tests green; admin saves work; hosting always-on |
| **3** | P1-07 backups + restore drill; P1-09 auth lifecycle | P1-10 identity/phone; P1-13 checkout truth | Restore drill recorded; returning customer verified; checkout correct |
| **4** | P1-11 dispatch/presence | P1-12 Android push/GPS; device tests | Offers, expiry, presence and push verified on real devices |
| **5** | Phase 1 exit review; P2-01 contract (API decorators) | P2-14 repo/docs hygiene; P2-15 staging | Phase 1 gate green; staging live; OpenAPI draft |
| **6** | P2-01 client generation (admin first) | P2-02 customer order loop; P2-20 cart/addresses | Admin compiles against the generated client; customer fixes shipped |
| **7** | P2-04 board/exceptions; P2-05 store push | P2-03 tracking screen; P2-06 push/web push | Live board has exceptions; tracking reconnect tested |
| **8** | P2-08 menu/search/projections; P2-09 round trips | P2-07 lazy bundles; P2-11 shared client; P2-12 shared state | p95 budgets met on staging; bundles under budget |
| **9** | P2-10 socket fan-out; P2-13 single port | P2-16 code sweep; P2-17 security sweep | No domain file > 250 lines; Node 24; headers verified |
| **10** | P2-18 load test + budgets | P2-19 frontend tests; P2-21 tiles | Load test passes; coverage gates enforced |
| **11** | Regression, staging soak, go-live checklist, pilot with 10 customers | Same + Play Store internal testing | Checklist 100 % green; pilot has zero lost orders and zero unexplained cash differences |
| **12** | Public launch with SLO monitoring; Phase 3 planning | Support and UX iteration | Launch |

Parallel notes:
- P0-01 blocks everything else that touches secrets, so it goes first (3 days).
- P1-05 (the test harness) starts on day 1 and is what makes P1-04/P1-14 safe.
- The contract work (P2-01) starts only after the Phase 1 contract bugs are fixed, so the generated spec describes correct behaviour.
- The load test (P2-18) depends on the region (P1-06), the cache (P2-08) and the round-trip work (P2-09).
- Device testing (P1-12) needs the physical phones early; order them in week 1.
- Phase 3 (payments, smarter dispatch, SLOs, printer, capacity planning) starts after the launch and is not part of the 12 weeks.
