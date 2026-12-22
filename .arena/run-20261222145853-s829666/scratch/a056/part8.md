## 11. Decisions for the owner

These are the choices where user experience, security and cost pull against each other. Each one gives the options, a recommendation and what it costs. Prices are list-price assumptions to confirm in the console.

### D1 — How customers prove who they are

| Option | Security | Friction / conversion | Cost |
|---|---|---|---|
| A. Device trust + OTP only on a new device (recommended) | Strong: a stolen phone number alone is not enough | Low for repeat customers on the same phone; one code on a new phone | OTP messages only for new devices. At 500 orders/day and ~30% new-device sign-ins: 150/day ≈ 4,500/month. Twilio WhatsApp/SMS is roughly $0.005–0.06 per message → **$22–270/month**; a local Pakistani SMS aggregator is typically much cheaper. Device trust itself is free. |
| B. Customer PIN (4–6 digits) | Medium: a weak PIN can be guessed; needs lockout | Medium: one extra field every first use per device | Free |
| C. OTP on every sign-in | Strongest | Highest friction | Highest: one SMS per order |
| D. Keep passwordless phone-only | Weak: anyone with the number reads history | Lowest | Free, but it is the current Critical SEC-01 |

**Recommendation:** A. It closes the takeover for returning customers while keeping the first order frictionless, and the cost is bounded by "remember this device" (180 days). If the OTP bill exceeds ~$50/month, switch new-device verification to B or a cheaper local SMS provider. Do not stay on D.

### D2 — Hosting region

| Option | Client RTT (estimate) | Migration effort | Risk | Monthly cost |
|---|---|---|---|---|
| A. Keep Render Singapore for the API; put Atlas and Redis in Singapore (recommended at launch) | ~120–180 ms | None; confirm the DB regions | Low | Render Starter ~$7 + Redis ~$10 + Atlas |
| B. Move API to Fly.io Mumbai (`bom`) with Atlas and Redis in Mumbai | ~40–80 ms | 1–2 weeks of deployment work and a new platform | Medium: new platform, new secrets, a maintenance window | Similar (~$5–15 for a small Fly machine) |
| C. Keep the API in Singapore but move only Atlas/Redis to Mumbai | Worse: each DB round trip crosses regions (~120 ms × 9–21 trips) | Medium | High | Same |

**Recommendation:** A for launch, then measure. The first k6 run with a 120 ms simulated RTT decides between A and B: if on-device order-create p95 stays under 500 ms and tracking feels smooth, stay on Render; if not, run a two-day spike for B before the public launch. Never choose C.

### D3 — Monthly infrastructure budget

| Tier | What it includes | Approx. total/month |
|---|---|---|
| Lean | Render Starter API, small Redis, Atlas M2/M5, free Sentry/uptime, MapTiler free tier, domain | **~$25–40** |
| Recommended | Render Starter API, paid Redis, Atlas M10 (backups), free Sentry/uptime, MapTiler free, domain | **~$85–110** |
| Growth | Two API instances, larger Redis, Atlas M10+, paid tiles, paid Sentry | **~$150–250+** |

**Recommendation:** the recommended tier. Atlas M10 is what makes point-in-time backups and Atlas Search (used by WP-1.14) available; the API and Redis paid tiers remove the sleep and free-limit classes of failure. The lean tier is acceptable only for a supervised pilot, not for public traffic.

### D4 — Map tiles

| Option | Cost | Notes |
|---|---|---|
| Public OSM tiles (current) | Free | Best-effort; can be blocked; not for commercial load |
| MapTiler or Stadia (recommended) | Free tier for the pilot (typically 100k tiles/month), paid after | Keeps Leaflet and OSM-style maps; a key in env; check offline-cache terms for the rider |
| Self-hosted OSM tiles | Server + storage cost | Only at scale; overkill now |

**Recommendation:** MapTiler/Stadia. The switch is a URL and a key, so it is reversible in minutes.

### D5 — Password reset and OTP channel

Use the same provider as D1 (WhatsApp preferred in Pakistan, SMS as fallback), with an admin-initiated reset as the manual fallback. Cost is per message, same order as D1. If no provider is configured, riders and staff can still be reset by an admin with an audited temporary password. Recommendation: enable WhatsApp first, SMS second, and keep the admin fallback forever.

### D6 — Guest checkout

| Option | Benefit | Cost |
|---|---|---|
| First order as a guest, OTP afterwards (recommended) | Highest conversion, no SMS on the first order | A first-order customer can see only that order, not history/addresses/points until verified |
| Require verification before the first order | Maximum privacy | One extra step for every new customer; lower conversion |
| Drop guest checkout entirely | Account model | Highest friction |

**Recommendation:** the first option. It preserves the local COD, no-password convenience while removing the history/loyalty exposure.

### D7 — Customer web push / PWA

| Option | Benefit | Cost |
|---|---|---|
| Add service worker + web push (recommended in Phase 2) | Web customers get status updates and can install the app | ~2–3 developer days; free push infra |
| Skip | Less work | Web users only get in-app updates; the native app covers Android |

**Recommendation:** do it in Phase 2, not before the go-live.

### D8 — iOS and store accounts

Google Play is required for the Android apps: **$25 one-time**. iOS would need an Apple developer account (**$99/year**), a Mac for builds, and review time; the customer web app already works on iPhone. **Recommendation:** Android now, iOS only if the owner wants it, as a separate Phase 3 project.

---

## 12. Timeline

**Capacity math.** Package estimates sum to roughly **86 developer-days** for Phases 0–2, plus ~20% for review, device testing and buffer ≈ **104 developer-days**. Two developers therefore need ~10.5 weeks of pure work, which fits a **12-week plan** with holidays and dependencies. One developer needs ~21 weeks; treat every duration below as doubled if only one developer is available.

**Tracks (2 developers):**
- **A — backend/platform:** API, database, ledger, auth, infrastructure.
- **B — customer frontend:** customer web/Android and checkout/tracking.
- **C — admin/rider frontend:** admin board, settings, rider app and Android.
- **D — quality/ops:** tests, CI, staging, load, device testing (shared by both).

| Week | Track A (backend) | Track B (customer) | Track C (admin/rider) | Milestone |
|---|---|---|---|---|
| 1 | WP-0.1, WP-0.2, WP-0.3 | WP-0.4 | WP-0.5, WP-1.11 (Android setup) | **M0:** secrets rotated and purged; identity plan live |
| 2 | WP-1.1 + WP-1.17 (harness) | WP-1.2, WP-1.3 | WP-1.4, WP-1.18 | Money tests failing on purpose, then green |
| 3 | WP-1.1 finish, WP-1.12 (start) | WP-1.5 | WP-1.6, WP-1.7 | Checkout/admin forms fixed |
| 4 | WP-1.12 finish, WP-1.9 | WP-1.8 | WP-1.10, WP-1.13 | Tracking and dispatch reliable |
| 5 | WP-1.14 (start) | WP-1.15 | WP-1.16 (admin first) | **M1:** all launch blockers closed |
| 6 | WP-1.14 finish | WP-1.16 (customer/rider) | WP-1.17 finish | Phase 1 exit: integration + lifecycle green |
| 7 | WP-2.1 | WP-2.2, WP-2.3 | WP-2.4 (scripts) | Staging live with migrations |
| 8 | WP-2.6, WP-2.5 | WP-2.7 | WP-2.8, WP-2.9 | **M2:** public-launch ops ready |
| 9 | Buffer, load test at peak | Go-live checklist dry run | Device matrix | **M3:** checklist dry run |
| 10 | Fix the checklist failures | Fix the checklist failures | Rider closed testing | Release candidate |
| 11 | Promotion + rollback rehearsal | Pilot with 10 friendly orders | Play internal build | **M4:** pilot live |
| 12 | 50-order pilot + monitoring | 50-order pilot | 50-order pilot | Go-live sign-off |

**Phase 3** (dispatch intelligence, online payments, kitchen operations, retention) starts after the pilot in weeks 13+, one package at a time, each behind a flag, with COD untouched.

**Parallelisation rules:** Phase 0 is not parallelisable with anything that touches secrets. WP-1.16 (contract) should start after WP-1.2 and WP-1.4 stabilise the DTOs. WP-1.17 (tests) runs alongside every backend package. The Android device work depends on WP-1.11's build config and a real device, so start it in week 1 even if the rest of the rider work arrives later.

**What can slip without blocking go-live:** IN-12 (web push), CQ-16/19/20 (consolidation), the Phase 3 items, and Map tile hardening can all ship after the pilot. **What cannot slip:** any Critical/High finding, WP-1.12 (hosting/backups/monitoring), WP-1.17 (money tests), the go-live checklist, and the D1 identity decision.
