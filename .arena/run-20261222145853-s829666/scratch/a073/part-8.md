
---

# 10. Go-live checklist

Every line must be **PASS** before a real customer uses the system. The owner signs the list with a date. A single FAIL blocks launch.

## Secrets and access
- [ ] Archive purged from the working tree and history; every developer re-cloned.
- [ ] Every leaked credential rotated and the old ones proven dead.
- [ ] `SETTLEMENT_QR_SECRET` separate from `JWT_SECRET` and set in production.
- [ ] gitleaks green on full history; push protection on.
- [ ] Production access limited to two people, recorded.

## Backups and disaster recovery
- [ ] Atlas backup (or nightly `mongodump`) running.
- [ ] A restore into a scratch DB completed successfully within the last 30 days.
- [ ] `docs/runbook-restore.md` exists and has been executed by a second person.
- [ ] RPO/RTO documented and met.

## Infrastructure
- [ ] API always-on (no free plan), region documented, Mongo/Redis in the same region.
- [ ] Paid Redis; queue depth visible.
- [ ] Node 24 in production, CI and Docker.
- [ ] Single public port; Docker image has no dev dependencies or source maps.
- [ ] Staging environment exists and the production promotion path was exercised.
- [ ] Static sites serve CSP/HSTS/X-Frame-Options.

## Security
- [ ] Returning customer on a new device must verify (OTP/PIN); first-order guest session is limited.
- [ ] Phone normalisation shared by API, checkout, modal and profile.
- [ ] Refresh-token family revocation on reuse tested.
- [ ] Self-suspension and last-admin suspension blocked.
- [ ] Password reset/change works for staff and riders.
- [ ] Per-account lockout works.
- [ ] Upload magic-byte validation works.
- [ ] Settlement QR is single-use.
- [ ] Audit log records salary, settlement, suspension and settings changes.
- [ ] `pnpm audit --prod` has no high/critical; Dependabot and CodeQL active.
- [ ] Rate limits are Redis-backed.
- [ ] No `.env` or secret in the repo or image.

## Money and orders
- [ ] Delivery finalisation is transactional; the fault-injection test passes.
- [ ] Reconciliation reports zero on clean data.
- [ ] Cash discrepancy is visible to the admin.
- [ ] Promo usage is atomic and refunded on cancel.
- [ ] Loyalty preview equals the server total; 50 points = Rs. 50.
- [ ] Idempotency across reload tested, one order created.
- [ ] OTP attempt cap, lockout and admin override tested.
- [ ] Re-dispatch resets OTP attempts.
- [ ] The 2-active-COD cap works.
- [ ] The lifecycle e2e is green in CI.

## Customer experience
- [ ] All 14 CX problems closed and each has a UI test.
- [ ] Pin outside 15 km shows red and disables the CTA.
- [ ] Promo apply works for a guest after sign-in.
- [ ] Cart drift + Sync Cart works on the cart page and the laptop panel.
- [ ] Order history reaches past 50.
- [ ] Ratings appear after submit.
- [ ] Tracking survives 30 s offline, app background, app kill and server restart.
- [ ] Store open/closed/maintenance changes reach an open customer session within 2 s.

## Rider and admin
- [ ] Rider receives an offer with the app killed; offer expiry matches the server.
- [ ] Background GPS streams with the screen off for 5 minutes.
- [ ] A killed rider app goes offline within 3 minutes.
- [ ] Admin Exceptions column shows failed/rejected/locked orders with actions.
- [ ] Admin board shows every active order at 10k seeded orders.
- [ ] Store settings save every field; a 16 km radius is rejected.
- [ ] Promo creation with a usage cap works.
- [ ] Rider settlement (manual + QR) works; a double settle is safe.

## Performance
- [ ] k6: 500 orders/hour, error < 0.5%, p95 budgets met.
- [ ] Bundle budgets met (customer, rider, admin).
- [ ] LCP ≤ 2.5 s on the mobile profile.

## Operations
- [ ] Uptime alert pages within 5 minutes of a real outage (tested).
- [ ] Sentry catches a forced 500 with a request ID and no PII.
- [ ] Incident runbook reviewed with the owner.
- [ ] Migrations applied and the ledger shows none pending.
- [ ] On-call owner and escalation number agreed.

## Store release
- [ ] AAB signed, `versionCode` bumped, target SDK 36.
- [ ] Privacy policy, terms and data safety form submitted.
- [ ] Internal test → closed test with the owner and 2 riders → staged rollout.
- [ ] Web app listed as the fallback.

## Business
- [ ] Menu, prices, hours, delivery fee and radius confirmed by the owner.
- [ ] Riders onboarded with settlement procedure agreed.
- [ ] Cash handling policy for riders written.
- [ ] Support phone number and refund policy agreed.
- [ ] Pilot exit criteria agreed (e.g. 100 orders with < 1% failed deliveries and zero cash mismatches).

---

# 11. Decisions for the owner

Each decision trades experience, security or cost. The plan can proceed with the recommendation; the alternatives are listed so the owner can change it.

## D1 · How customers prove who they are

| Option | UX | Security | Cost |
|---|---|---|---|
| Guest sign-in only (today) | Fastest | Anyone with a phone number can read history, addresses, points | $0 |
| **OTP + device trust (recommended)** | First order: guest. New device for a known phone: one code. Same device 90 days: silent | Closes the takeover | SMS ~$0.04–0.08 per message; WhatsApp ~$0.005–0.03; device trust reduces volume to roughly 10–15% of orders |
| PIN | One extra field, no network | Good, but forgettable and reset needs OTP anyway | $0 |
| Always OTP | A code on every order | Strongest | At 500 orders/day, SMS would be ~$600–1,200/month — not viable |

**Recommendation:** OTP (WhatsApp first, SMS fallback) + 90-day device trust + a limited guest session for first orders. Estimated cost at 500 orders/day: **$0–150/month**, depending on channel and reuse. Measure conversion after 2 weeks.

## D2 · Hosting region

| Option | Client RTT from Chiniot | Order-create server p50 | Cost |
|---|---|---|---|
| **Mumbai (recommended): Fly.io `bom` + Atlas `ap-south-1` + Redis `ap-south-1`** | ~40–80 ms | ~50–65 ms | ~$5–10 API + Atlas + Redis |
| Singapore (Render Starter + Atlas/Redis Singapore) | ~120–180 ms | ~0.9–1.1 s cross-region; ~50–65 ms if the DB is also Singapore | $7 API + Atlas + Redis |

**Recommendation:** Mumbai if the team can move the API; if Render is a hard requirement, keep everything in Singapore and accept the extra RTT. The difference is the single cheapest UX lever.

## D3 · Database backups

| Option | RPO | Cost (check current pricing) |
|---|---|---|
| **Atlas M10+ with continuous backups (recommended)** | ~minutes | ~$57/month |
| Atlas Flex/free + nightly `mongodump` to S3 | 24 hours | ~$1–3/month storage |
| No backups | unacceptable | $0 |

**Recommendation:** M10 for launch (restore drill requirement); the dump option is acceptable only if the owner accepts a 24 h RPO and the restore drill is still done.

## D4 · Redis tier

| Option | Reliability | Cost |
|---|---|---|
| Free tier (today) | Throttling and quota risk | $0 |
| **Paid Upstash / managed Redis (recommended)** | Predictable | ~$10–30/month |
| Self-hosted Redis on Fly | Cheap, more ops | ~$5/month |

**Recommendation:** paid managed Redis in the same region; self-host only if the team is comfortable owning it.

## D5 · Map tiles

| Option | Risk | Cost |
|---|---|---|
| Public OSM tiles (today) | Throttling/blocking can blank tracking | $0 |
| **MapTiler/Stadia free tier (recommended)** | Stable with attribution | $0 up to ~100k tiles/month |
| Paid tier / self-host | Best at scale | ~$25+/month or a VPS |

**Recommendation:** commercial free tier now, with a URL swap ready.

## D6 · Staging environment

| Option | Quality | Cost |
|---|---|---|
| **Staging API + static sites + M0 Mongo + free Redis (recommended)** | Every change tested before customers | ~$7–10/month |
| Local only (today) | Production is the test | $0 |

**Recommendation:** staging. It is the cheapest insurance against a production-only bug.

## D7 · Total monthly budget

| Scenario | Estimate |
|---|---|
| **Recommended launch** | ~$70–120/month (Atlas M10 dominates) + OTP variable |
| **Lean launch** | ~$20–30/month (Atlas Flex/free + dump, self-hosted Redis, Render Starter, free tiles) |
| OTP at 500 orders/day, full SMS | +$600–1,200/month (avoid) |

## D8 · Delivery radius policy

The rule is fixed: 15 km maximum. The admin may narrow it (e.g. during bad weather) but never widen it. Coordinates stay editable only inside Chiniot. If the owner wants a wider area, that is a business-rule change and a code release, not a form edit.

---

# 12. Timeline

For **two developers** (backend + frontend/full-stack), about **14 weeks**. One developer: about **20–22 weeks** (the parallel lanes become sequential; nothing in the order changes). Weeks are calendar weeks with a realistic 80% focus factor.

| Week | Focus | Parallel lane | Exit criteria |
|---|---|---|---|
| **1** | P0-01 secrets purge/rotation, P0-02 backups/restore, P0-03 QR key | Test-harness scaffolding (P1-13) | Old keys dead; restore drill done; gitleaks clean |
| **2** | P1-01 identity + phone, P1-02 loyalty/validation | P1-04 admin settings/promos, P1-05 hosting/region | Returning phone verified; settings save; latency sheet |
| **3** | P1-03 atomic finalisation, P1-13 integration tests | P1-06 observability | Fault-injection test passes; alerts page |
| **4** | P1-08 auth lifecycle | P1-07 Android push, P1-09 dispatch/presence | Password reset works; push on a killed app; rider auto-offline |
| **5** | P1-10 checkout truthfulness, P1-11 history/ratings | P1-12 tracking, P1-14 idempotency | Phase-1 regression + staging smoke green |
| **6** | P2-10 contract (admin first), P2-12 staging/env | P2-13 platform hardening | Generated client in admin; staging live |
| **7** | P2-10 customer/rider, P2-19 refactors | P2-15 docs/tooling | Contract check green; `any` budget down |
| **8** | P2-06 hot path, P2-05 frontend perf | P2-02 board projections | p95 budgets on staging; bundle budgets |
| **9** | P2-01 board, P2-03 menu/cart | P2-04 config realtime, P2-09 search | Exceptions board; sold-out consistency |
| **10** | P2-07 sockets, P2-08 load tests | P2-18 multi-tab, P2-20 web push | 500 orders/hour report; two-tab test |
| **11** | P2-14 migrations, P2-16 security leftovers | P2-17 scanning, P2-21 dist removal, P2-22 tracking terminal | Full regression; all 87 IDs verified |
| **12** | Go-live checklist dry run, device matrix, Play Store internal test | Fix week | Checklist ≥ 90% green |
| **13** | Closed pilot: owner + 2 riders, ~100 orders | Tune from pilot data | Pilot exit criteria met |
| **14** | Staged production rollout (10% → 100%) + Phase 3 start | SLO dashboard | 100% rollout, no rollback |

**Critical path:** P0-02 → P0-01 → P1-01/P1-03 → P1-13 → P2-10 → P2-06/P2-08 → go-live.

**Parallel-safe:** frontend UX packages (P1-10, P1-11, P1-12, P2-03, P2-05) can run alongside backend packages because they touch different apps; contract work (P2-10) must land before the refactors in P2-19.

**What can slip without blocking launch:** P2-20 (web push) and all of Phase 3. **What cannot slip:** P0-01/P0-02, P1-01, P1-03, P1-05, P1-06, P1-07, P1-13.

---

*End of plan.*
