---

## 9. Production operations

### 9.1 Environments

| Environment | Purpose | API | Database / Redis | Frontends | Data |
|---|---|---|---|---|---|
| **dev** | local work | localhost:5000 | local Mongo + optional Redis (in-memory fallbacks) | localhost:5173/5174/5175 | seed script |
| **staging** | every PR, load tests, drills | Render staging service (always-on) | separate Atlas DB `fastfood_staging` + Redis DB | staging static sites | anonymised dump refreshed monthly |
| **prod** | real customers | Render Starter, `autoDeploy: false` | Atlas M10+ with PITR; paid Redis | production static sites | real |

Promotion: PR → CI green → auto-deploy staging → smoke test → manual approval → deploy prod (API first, then static sites) → post-deploy smoke → watch dashboards 30 minutes. Production secrets exist only in the production env group; staging cannot read them.

### 9.2 CI/CD release gates

A release may not start unless: all §8.6 checks are green, the OpenAPI drift check passes, no High/Critical dependency, gitleaks is clean, the staging smoke passes, and the change's rollback note is in the PR. Production deploy is manual. After deploy: `/v1/health` is 200, `/v1/app-config` returns `31.72, 72.9789, 15`, and the smoke script (guest order → kitchen → rider accept → deliver → settle) passes against production with a test account and a clearly flagged test order that is cancelled and refunded.

### 9.3 Secrets management

- Source of truth: the Render environment group for prod/staging; GitHub Actions secrets for CI only (Firebase JSON, Play service account, Sentry token).
- `.env` files are local only, never committed (`.gitignore` already enforces it); `apps/api/.env.example` documents names with placeholders.
- Rotation schedule: JWT and settlement keys every 90 days (or immediately on suspicion), DB/Redis/Cloudinary every 180 days, and after any staff departure. `docs/ops/secrets.md` records the key name, owner and last rotation date — never the value.
- Access: only the owner and the lead developer can read production secrets; a departing member's access is revoked the same day.
- Detection: gitleaks pre-commit + CI, GitHub push protection.

### 9.4 Backups and restore drill

| Item | Policy |
|---|---|
| Atlas continuous backup | PITR, 7-day window (M10+) |
| Monthly logical dump | `mongodump --gzip` to object storage, 12-month retention |
| Cloudinary | weekly metadata export; originals stay in Cloudinary |
| RPO / RTO | 1 hour / 4 hours |
| Drill | quarterly: restore into a scratch cluster, run `scripts/restore-drill.mjs` (collection counts, order total sum, rider ledger sum), record the date and result in `docs/ops/restore-drills.md` |
| Alert | backup job failure and a drill older than 100 days |

### 9.5 Monitoring, alerts and SLOs

**SLOs:** API availability 99.9% per month; order-create success ≥ 99.5%; delivery completion ≥ 99%; order-create p95 ≤ 250 ms; crash-free sessions ≥ 99.5%.

**Alerts (owner gets a WhatsApp/SMS + email):**

| Alert | Condition | Severity |
|---|---|---|
| API down | `/v1/health` fails from 2 regions for 2 min | SEV-1 |
| Error rate | 5xx > 1% for 5 min | SEV-1 |
| Latency | order-create p95 > 250 ms for 10 min | SEV-2 |
| Queue | dispatch/reconciliation depth > 100 or failed jobs > 5 | SEV-2 |
| Delivery stuck | any order in PICKED_UP > 90 min or READY unassigned > 20 min | SEV-2 (board exception + alert) |
| Reconciliation mismatch | any non-zero diff | SEV-2 |
| Backup failure | any failed backup/dump | SEV-2 |
| Crash | crash-free sessions < 99% in a day | SEV-3 |

**Dashboards:** uptime, latency percentiles, 5xx, queue depth, orders per hour, riders online, cash unsettled, reconciliation diff.

### 9.6 Incident runbook (summary)

1. **Acknowledge** the alert within 15 minutes; open a channel; assign one incident lead.
2. **Assess** with the dashboard + `/v1/health` + recent deploys (Sentry release).
3. **Mitigate**: roll back the last deploy (`Render → Rollback`), fail over the DB (Atlas does it), or pause dispatch (`DISPATCH_PAUSED=true`) and assign manually.
4. **Communicate** to the owner with a template: what, who is affected, workaround, next update time.
5. **Resolve** and verify with the smoke script.
6. **Post-incident** within 48 h: timeline, root cause, customer impact, action items with owners.
7. Severity: SEV-1 = cannot take orders or money at risk; SEV-2 = degraded but orders flow; SEV-3 = cosmetic/single user.

### 9.7 Data migrations

All migrations live in `migrations/` with `up`/`down`, an ID, a description and a ledger row in the `migrations` collection. They run against staging first, are idempotent, and are executed by the deploy pipeline before the app starts (or by hand for destructive ones with a snapshot first). The two existing scripts (`migrate-idempotency-index`, `migrate-rider-fixed-salary`) are ported in P2-08. No destructive migration without a fresh backup and a documented `down`.

### 9.8 Play Store release steps

1. Owner creates the Play Console account ($25 one-time, est.) and a Firebase project.
2. Generate an upload keystore once, store it in a password manager + CI secret (never in git, `.gitignore` already covers `*.jks`/`keystore.properties`).
3. `google-services.json` from Firebase is stored in the CI secret.
4. Build the signed AAB in CI (`android.yml`): customer `com.fastfood.customer`, rider package as configured.
5. Internal testing track → install on the device matrix → run the §8.5 checklist.
6. Closed testing with 10–20 real riders/customers for 1 week; collect crash reports and feedback.
7. Production rollout 10% → 50% → 100% with crash-free ≥ 99.5% at each step.
8. Store listing: title, short/full description, screenshots, privacy policy URL, data-safety form (location, phone), content rating. Rider app can be an unlisted/closed-track app if the owner prefers.
9. Keep the previous AAB for rollback (Play staged rollout halt).
10. Web apps need no store: deploy static sites with the SPA rewrite and security headers.
