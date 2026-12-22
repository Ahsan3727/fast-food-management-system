---

## 12. Timeline (1–2 developers)

Assumes two developers (one backend-leaning, one frontend-leaning), the owner part-time, and ~6 productive hours per developer per day. **Effort total:** ≈ 85–90 developer-days for Phase 0–2; ≈ 20 more for Phase 3. With two developers that is ~9 weeks of build; the 12-week plan below includes review, device testing, buffer and the pilot. **With one developer:** ~22–26 weeks to public launch.

### 12.1 Critical path

`P0-01 → P1-08 (hosting/region) → P1-11 (staging) → P1-19 (integration harness) → P1-03 (delivery transaction) → P2-04 (load test) → pilot`

P1-19's harness starts before P1-03; its money-path specs are finished after P1-03. Everything else can move around this spine.

### 12.2 Week by week

| Week | Backend lane | Frontend lane | Ops / owner lane | Exit criteria |
|---|---|---|---|---|
| **1** | P0-02 untrack dist; P1-04 settings + radius | P1-02 phone normaliser; P0-01 coordination UI freeze | **P0-01 rotate secrets + purge archive (maintenance window)**; Firebase project; Play account | Secrets rotated; archive gone; admin settings save; radius pinned |
| **2** | P1-07 quote + DTO conversion; P1-08 hosting/region | P1-05 promo contract; checkout quote UI | Atlas M10 + paid Redis; region table; P1-09 backups | Always-on API; quote == create; promo create works |
| **3** | P1-19 harness (start); P1-10 logger/Sentry | P1-16 checkout identity/pin; P1-18 store push | P1-11 staging; uptime/alerts | Staging live; monitoring green; harness boots |
| **4** | P1-03 delivery transaction; P1-19 money-path specs; P1-13 auth lifecycle | P1-15 tracking reliability (start); P1-23 hygiene | Restore drill #1; sentry/alert drill | Real-Mongo tests green; transaction merged; auth reset works; restore recorded |
| **5** | P1-14 dispatch/presence; P1-06 promo accounting | P1-15 finish; P1-12 Android push/GPS | Device matrix (A14, Note 12) | Auto-offline; OTP reset; push on killed app |
| **6** | P1-01 identity OTP/device trust | P1-17 admin board; P1-20 customer batch (start) | OTP provider chosen; pilot riders recruited | New-device OTP; exceptions board; rider onboarding |
| **7** | P1-20 finish (API side); bug buffer | P1-21 idempotency; P1-22 performance; P1-20 finish | **Phase 1 exit review** against §6 | All Phase 0–1 packages closed; staging smoke green |
| **8** | P2-01 OpenAPI (start) | P2-01 admin client migration | CSP report-only | Admin on the generated client |
| **9** | P2-02 security hardening (QR, audit, OTP HMAC) | P2-01 customer/rider migration | Node 24 upgrade; dependency scan | No High/Critical; headers grade A |
| **10** | P2-03 performance batch | P2-06 shared client + multi-tab lock | P2-04 k6 baseline | Budgets measured; cache hit ≥ 90% |
| **11** | P2-05 module split; P2-08 migrations | P2-07 frontend tests | Doc regeneration; Play internal testing | Coverage gates green; docs current |
| **12** | P2-08 finish; P2-09 web push | P2-09 service worker | **Phase 2 exit review; public launch; pilot starts** | Go-live checklist 100% |
| **13–14** | Pilot fixes; P3-04 map tiles | Pilot fixes; P3-03 print bridge | Daily reconciliation; pilot report | Zero money variance; pilot metrics |
| **15–16** | P3-02 smarter dispatch | P3-05 SLO/multi-instance | Owner review; Play production rollout | Phase 3 items done; SLOs signed off |

### 12.3 Parallelism rules

- **Can run in parallel:** P1-02 with P1-04; P1-05 with P1-07; P1-08/09/10/11 (ops lane) with the P1 code; P1-12 device work with any backend package; P2-01 (contract) with P2-02 (security) as long as both merge behind green tests.
- **Must be serial:** P0-01 before any secret-dependent deploy; P1-08 before P1-11 before the load test; P1-19 before P1-03's acceptance test; P2-01 before P2-06 (shared client); P1-14 before P1-17 (board actions) and P3-02 (smarter dispatch).
- **Owner decision first:** P3-01 (online payments) starts only after the owner decides to add them (§11.7); it is not on the 16-week path.
- **Weekly cadence:** Monday plan (15 min), Wednesday staging demo, Friday release review with the owner. Every package ends in a green PR + an updated §6 row.

### 12.4 If the team is one developer

Use the same order, one lane at a time, and drop nothing: ~22–26 weeks to public launch (17 weeks of Phase 0–2 build + review/pilot buffer + Phase 3 later). To shorten it without cutting quality, the owner can hire part-time help for the device testing (P1-12), the admin UI fixes (P1-17, P1-20), and the migration/documentation work (P2-08), which are the most parallelisable pieces.
