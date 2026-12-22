## 9. Production operations

### 9.1 Environments

| | Local | Staging | Production |
|---|---|---|---|
| API | `http://localhost:5000/v1` | `https://fastfood-api-staging.onrender.com` (proposed) | `https://fast-food-management-system.onrender.com` |
| Frontends | 5173 / 5174 / 5175 | staging static sites (proposed) | `fastfood-customer`, `fastfood-admin`, `fastfood-rider` |
| MongoDB | local or a dev Atlas cluster | separate Atlas M0/M2 cluster | Atlas M10+ with continuous backups |
| Redis | optional local | separate Redis | paid Redis |
| Secrets | ignored `.env` | Render env group `fastfood-staging` | Render env group `fastfood-prod` |
| Data | seed | test data only; scrubbed snapshots if ever needed | real |
| Deploy | `pnpm dev` | automatic on `main` after CI | manual approval after staging smoke |

Rule: staging never points at production Mongo or Redis, and production data never leaves production except a scrubbed restore drill.

### 9.2 CI/CD release gates

Every pull request: lint, typecheck, unit, integration, lifecycle e2e, contract + OpenAPI drift, build, size, Lighthouse, gitleaks, audit, CodeQL. A red gate blocks the merge.

Every release to production:

1. All PR gates green on `main`.
2. Staging auto-deployed and the smoke script passed: `/v1/health`, `/v1/app-config` (Chiniot 31.72/72.9789 and 15 km), admin login, menu read, test order placed with a test customer, READY, test rider accept, OTP delivery, ledger increment, then cleanup.
3. Migration reviewed, tested on a staging copy, and a fresh production backup verified.
4. Manual approval by the owner or the lead developer.
5. `migrate-mongo up` runs before the new API deploy; the API deploy follows.
6. Post-deploy smoke again; watch Sentry, 5xx rate and order-create p95 for 30 minutes.
7. Rollback is rehearsed: redeploy the previous Render release, run the down migration if the schema changed, and flip the feature flag.

### 9.3 Secrets management

| Secret | Used by | Store |
|---|---|---|
| `MONGO_URI` | API | Render env group; rotated DB user |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | API | Render env group |
| `SETTLEMENT_QR_SECRET`, `OTP_PEPPER` | API | Render env group |
| `REDIS_URL` | API | Render env group |
| `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET` | API | Render env group |
| `FCM_SERVICE_ACCOUNT_JSON` | API | Render env group (file mounted at deploy) |
| `SENTRY_DSN` | API + frontends | Build env / Render env group |
| `MAP_TILES_KEY` | Frontends | Build env |
| `GOOGLE_SERVICES_JSON` | Android builds | GitHub Actions secret, written at build time |
| `ANDROID_KEYSTORE` + passwords | Android release | GitHub Actions secret + offline backup |
| `TWILIO_*` / `SMS_WEBHOOK_*` | API OTP | Render env group (only if OTP is enabled) |
| `RENDER_API_KEY` | Deploy automation | GitHub Actions secret |

Rules: no secret in the repo, a log, a Sentry event or a screenshot. Rotate every 90 days and immediately after any exposure; `JWT_SECRET` rotation logs everyone out, the settlement secret invalidates QR codes, the OTP pepper invalidates pending codes. Record rotations in `docs/operations/rotations.md` by name and date only. At most two people hold console access, each with 2FA.

### 9.4 Backups and restore drill

**Backups:**
- Atlas continuous backups on M10+ (point-in-time within the retention window).
- Nightly logical dump: `mongodump --uri="$MONGO_URI" --gzip --archive="fastfood-$(Get-Date -Format yyyyMMdd).gz"`, uploaded to S3/Cloudflare R2 with a 30-day lifecycle and a size/checksum check.
- Redis is ephemeral (cache, queues, locations). Losing it loses pending dispatch timeouts and live GPS, not orders or cash; the dispatch job is re-created from READY orders by a sweep.
- Cloudinary images live in the provider; an optional monthly export is enough.

**Quarterly restore drill:**
1. Create a scratch Atlas cluster (any small tier) with a throwaway database name.
2. `mongorestore --uri="<scratch>" --gzip --archive=fastfood-YYYYMMDD.gz`.
3. Verify counts: `orders`, `users`, `riders`, `refresh_tokens`, `promo_codes` against the production snapshot note; spot-check one order, its `statusHistory` and one rider settlement.
4. Point a staging API at the scratch cluster; log in as a test admin, open the board, view one order.
5. Record the restore time (RTO) and the age of the dump (RPO) in `docs/operations/restore-drill-YYYY-MM-DD.md`.
6. Delete the scratch cluster.

Targets: **RPO ≤ 24 h** (≤ 5 min with Atlas continuous backups), **RTO ≤ 2 h**. A drill that misses the target is a P1 action item.

### 9.5 Monitoring, alerts and SLOs

| SLO | Target | Measurement |
|---|---|---|
| API availability (monthly) | 99.5% | Uptime monitor + 5xx rate |
| Order create latency | p95 ≤ 250 ms | API histogram |
| Delivery completion success | ≥ 99.9% of started deliveries | Orders delivered vs delivery failures/abandoned |
| Socket connect success | ≥ 99% | Gateway metrics |
| Ledger drift | 0 paisa | Nightly reconciliation |

| Alert | Threshold | Route |
|---|---|---|
| API down | `/v1/health` fails for 1 min | Page (WhatsApp/SMS) |
| 5xx rate | > 2% for 5 min | Page |
| Order-create p95 | > 400 ms for 10 min | Page |
| Dispatch queue depth | > 100 for 10 min | Ticket |
| Redis memory | > 80% | Ticket |
| Mongo slow queries / connections | Atlas default | Ticket |
| Reconciliation mismatch | Any mismatch > 0 | Page |
| Backup failed / dump older than 26 h | Once | Ticket |
| TLS expiry | < 14 days | Ticket |
| Sentry new issue | Error-level burst | Ticket |

Tools: Sentry (errors + performance), an uptime monitor (Better Stack/UptimeRobot), Render metrics, Atlas alerts, a BullMQ dashboard, and pino logs with request ids.

### 9.6 Incident runbook

**Severity:** P1 = customers cannot order, money is wrong, data is lost, or a security breach. P2 = tracking/dispatch degraded. P3 = a single user or a non-urgent bug.

**First five minutes:** acknowledge, open `/v1/health`, Sentry and the Render/Atlas dashboards, check the last deploy, and decide rollback *before* debugging. Communicate a holding message to the owner.

| Symptom | First check | Action |
|---|---|---|
| API 503 | `/v1/health` shows DB down | Atlas status; restore from backup if the cluster is lost; otherwise wait/rollback |
| API up, no realtime | Redis/adapter logs | Restart Redis or disable the adapter; polling fallback keeps tracking usable |
| Orders fail 500 | Sentry by request id | Roll back the last release; if Mongo is slow, check Atlas |
| Wrong totals | app-config, menu prices, recent deploy | Stop order creation (maintenance mode), fix the data, refund/reconcile manually |
| Rider cannot deliver | order status, OTP attempts | Admin override with an audit note |
| Suspected token/secret leak | Deploy log, git | Rotate the affected key, revoke sessions, redeploy, write the incident record |
| Duplicate cash credit | Reconciliation report | Freeze settlement, compare orders vs ledger, adjust with an audit record |

**Communication:** the owner gets a one-line status every 30 minutes; support uses a prepared message ("We are aware, orders are paused, your order is safe"). **Postmortem** within 48 hours: timeline, root cause, blast radius, action items with owners and dates.

### 9.7 Data migrations

`migrate-mongo` with scripts in `apps/api/migrations/` named `YYYYMMDDHHMM-description.js`, a ledger in the `migrations` collection, and `up`/`down` for each. Rules: idempotent, tested on a scrubbed production copy, run before the new API code, followed by a smoke test, with a fresh backup taken first.

Migrations to formalise from existing one-off scripts: the idempotency index and the rider fixed-salary backfill. New migrations in this plan: refresh-token `familyId/jti` backfill; `deliveredAt` backfill from the DELIVERED entry in `statusHistory`; `autoSoldOut` default false; empty collections for device trust, settlement nonces, audit logs and outbox (created by Mongoose on first write, with indexes in a migration).

### 9.8 Play Store release steps

Two apps: `com.fastfood.customer` (FastFood) and `com.fastfood.rider` (FastFood Rider).

1. One-time: create a Google Play developer account ($25 one-time), accept the agreements, and create both app entries.
2. Signing: generate one upload keystore, store it in GitHub Actions secrets and an offline password-manager backup. Losing it blocks all future updates (or requires a Play App Signing reset).
3. Build: `cd apps/<app>/android && ./gradlew bundleRelease` with `versionCode` incremented and `versionName` from `package.json`; the CI writes `google-services.json` from the secret.
4. Play Console: complete the store listing (title, short/full description, screenshots, feature graphic), content rating, target audience, data safety (location in the background, personal info, device ids, crash logs), privacy policy URL, and the account deletion policy if accounts exist.
5. Upload the AAB to **Internal testing**, add the owner and 2 riders as testers, install from the Play link on a clean device.
6. Run the Android device matrix (8.7); fix before promoting.
7. Promote to **Closed testing** with the real riders for one week, then **Production** with a staged rollout 10% → 50% → 100%.
8. Monitor Play vitals (crash rate < 1%, ANR < 0.5%) and Sentry for 48 hours after each step.

---

## 10. Go-live checklist

Every line must be **PASS** before a real customer is served. Any FAIL blocks launch. The evidence column says where the proof lives.

| # | Area | Check | Pass criteria | Evidence |
|---|---|---|---|---|
| 1 | Secrets | Archive purged from history | `git log --all -- zip` empty | WP-0.1 record |
| 2 | Secrets | Every key rotated | Old DB/Redis/JWT keys rejected | Rotation log |
| 3 | Secrets | Push protection + gitleaks | A planted test secret fails CI | CI run |
| 4 | Secrets | No `.env` in the Docker image | Image inspection | Docker job log |
| 5 | Access | 2FA on GitHub, Render, Atlas, Cloudinary, Play | Screenshots (no secrets) | Owner record |
| 6 | Identity | Returning customer on a new device is challenged | Manual test | Auth e2e |
| 7 | Identity | One phone normaliser in checkout/modal/API | Tests | `phone.spec.ts` |
| 8 | Money | Delivery writes order + ledger + loyalty atomically | Failure-injection test green | Integration report |
| 9 | Money | Cash discrepancy visible to admin | Drawer shows expected vs collected | Manual test |
| 10 | Money | Nightly reconciliation runs and is zero on clean data | Job report | BullMQ dashboard |
| 11 | Money | Promo use and refund correct | Concurrency test green | Integration report |
| 12 | Money | Loyalty total matches the preview | 50 points → Rs. 50 | Component test |
| 13 | Ordering | Admin can save every store setting | All fields 200 | Controller test |
| 14 | Ordering | Radius cannot exceed 15 km | 16 km → 400 | Controller test |
| 15 | Ordering | Double tap / reload-retry creates one order | Parallel POST test | Integration report |
| 16 | Ordering | Out-of-radius pin is red and blocked before submit | Manual test | Component test |
| 17 | Ordering | Promo apply works for a first-time guest after sign-in | Manual test | Component test |
| 18 | Ordering | Sold-out items are consistent on home/menu/search | Manual test | Component tests |
| 19 | Tracking | Map fits once and the rider marker updates | 10 GPS ticks | Component test |
| 20 | Tracking | REJECTED is terminal with a reason and phone link | Manual test | Component test |
| 21 | Tracking | OTP visible to the owner during PREPARING..PICKED_UP | Manual test | E2E |
| 22 | Tracking | Reconnect after API restart | Restart during tracking | Manual + device test |
| 23 | Tracking | Push deep-links to `/orders/:id/track` | Device test | Android matrix |
| 24 | Rider | Offer countdown equals the server `expiresAt` | Manual test | Unit test |
| 25 | Rider | Killed app receives an offer push | Device test | Android matrix |
| 26 | Rider | Background GPS for 10 min with the screen off | Device test | Android matrix |
| 27 | Rider | Rider auto-offline after 5 min without heartbeat | Manual test | Presence test |
| 28 | Rider | Re-dispatch resets the OTP counter and rotates the code | Integration test | Report |
| 29 | Rider | Settlement QR is single-use and uses its own secret | Reuse test | Unit test |
| 30 | Admin | Exceptions column shows failed/rejected/stale orders | Manual test | Component test |
| 31 | Admin | Board stays correct beyond the newest 100 orders | Seed 150 | Component test |
| 32 | Admin | Revenue uses the delivery day (PKT) | Manual test | Service test |
| 33 | Admin | Audit log records salary/suspend/settle/settings/override | Manual test | Integration test |
| 34 | Ops | Always-on API: no sleep after 30 idle minutes | Manual test | Render logs |
| 35 | Ops | API, Atlas and Redis documented in one region | `regions.md` | Doc |
| 36 | Ops | Restore drill passed within RPO/RTO | Drill note | Doc |
| 37 | Ops | Intentional outage alerts within 5 min | Alert record | Monitor log |
| 38 | Ops | Staging → production promotion and rollback rehearsed twice | Deploy log | Doc |
| 39 | Ops | Load test passes at the business peak | k6 report | Report |
| 40 | Ops | Capacity model states riders and kitchen slots for the peak | `capacity.md` | Doc |
| 41 | Ops | Incident runbook + one drilled P1 | Drill note | Doc |
| 42 | Release | CI fully green, including integration and lifecycle | Green run | CI |
| 43 | Release | Play internal-testing build installed on a clean device | Device | Play Console |
| 44 | Release | Node 24, no High/Critical dependency, headers on static sites | CI + `curl -I` | CI logs |
| 45 | Content | Privacy policy, terms, support number, data-safety answers published | URLs live | Play Console |
| 46 | Pilot | 50 real orders: zero lost, duplicated or mispriced; ≥ 99% socket success | Pilot report | Owner sign-off |

**Sign-off:** owner ______________________  date __________  lead developer ______________________  date __________
