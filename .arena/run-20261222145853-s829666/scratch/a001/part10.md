
---

## 11. Decisions for the owner

These are the real trade-offs between experience, security and cost. Each has options, a recommendation and what each costs. Nothing here changes a business rule; the owner picks.

| # | Decision | Options | Recommendation | Cost of each option |
|---|---|---|---|---|
| 1 | **How a returning customer proves who they are** (SEC-01) | (a) Keep passwordless guest sign-in; (b) OTP on every sign-in; (c) Device trust + OTP only on a new device, first order limited; (d) 4–6 digit customer PIN | **(c)**, with (d) as a fallback for customers without WhatsApp | (a) $0 but account takeover is possible; (b) one SMS/WhatsApp per sign-in (roughly PKR 2–8 per message with a local provider, more via Twilio) and higher drop-off; (c) a message only on a new device, best balance; (d) $0 but a forgotten PIN needs OTP anyway |
| 2 | **OTP channel** | SMS, WhatsApp, both | WhatsApp first, SMS fallback (cheaper in Pakistan; SMS is universal) | Per-message provider fees; WhatsApp conversation pricing varies by country (estimate, check the provider) |
| 3 | **Hosting region** | (a) Render Singapore, Atlas + Redis Singapore; (b) Fly.io Mumbai + Atlas Mumbai + Redis Mumbai | **(a) now**, (b) if measured on-device p95 exceeds 500 ms | (a) ~$7 API + $10–15 Redis + Atlas M10 ~$57/month; (b) similar plus a 2–3 day migration and a new platform to learn; saves ~80–100 ms per request |
| 4 | **Hosting tier** | Free vs paid | **Paid always-on** — the free tier sleeps and drops sockets, which is a launch blocker | ~$7/month vs $0, but the free tier cannot serve live tracking |
| 5 | **Online payments** | Now, later behind an interface, never | **Later behind the provider interface** (WP-3.2) while COD keeps working | Now: 3–6 weeks of work plus provider onboarding, webhook security, refunds and reconciliation. Later: no cost until the business wants it |
| 6 | **Data retention and account deletion** | Keep orders forever; 2 years then anonymise; immediate deletion | **2 years of order detail, then anonymise; account deletion anonymises the customer and keeps the order for accounting** | Storage is small; the real cost is building `DELETE /users/me` and a deletion page (required for Play Store). Keeping everything forever is a privacy liability |
| 7 | **Web push for the customer web app** | Now, later, never | **Later** (WP-3.1) | M effort; Android FCM already covers the app |
| 8 | **Map tiles** | Public OSM, commercial provider, self-hosted | **Commercial free/cheap tier now**, self-hosted only if volume grows | Public is free but can be blocked; commercial is metered per 1,000 tiles (free tiers cover launch); self-hosted is a server to run |
| 9. | **Secret rotation window** | Any night vs a planned window | **A planned low-traffic window** with staff told in advance | A few hours of logged-out users; no monetary cost |
| 10 | **Pilot length and cap** | Immediate public launch; 2-week supervised pilot | **2-week supervised pilot** with a daily order cap and the owner watching the reconciliation | Delays public launch by 2 weeks but catches real-device and real-network issues cheaply |
| 11 | **Multi-branch** | Build now; keep pinned | **Keep pinned** (do not build) | Building it early is weeks of work and breaks the one-restaurant/15 km rule; only revisit if the owner explicitly changes the rule |
| 12 | **Customer accounts with email/password** | Add; stay phone-based | **Stay phone-based**; the identity work closes the security gap without a second login system | Adding accounts is a new auth surface, support burden and friction |

---

## 12. Timeline

**Assumptions:** 2 developers (A: backend/infra, B: frontend/mobile), full-time, 5 days a week, with review and testing included. With one developer, double the phase durations. Estimates are working days; the launch slice is 4–5 weeks, the full 10/10 state is about 12 weeks, then the 2-week pilot and optional Phase 3.

### 12.1 Week by week

| Week | Developer A (backend/infra) | Developer B (frontend/mobile) | Milestone |
|---|---|---|---|
| **0** | WP-0.1: mirror clone, purge, rotate, QR secret, gitleaks; WP-1.15 Node 24; WP-1.16 CI gates | Re-clone, verify builds, fix Android CI config | **Secrets safe; history clean** |
| **1** | WP-1.3 money transaction (start), WP-1.4 settings/radius, WP-1.5 promo | WP-1.2 phone/identity, WP-1.4 admin form, WP-1.5 promo form, WP-1.14 customer screens | Contract bugs gone |
| **2** | WP-1.3 finish + integration specs, WP-1.10 auth lifecycle, WP-1.7 hosting/region, WP-1.8 backups | WP-1.1 identity UI, WP-1.6 loyalty/quote, WP-1.13 checkout, WP-1.14 finish | Money-safe delivery; verified identity |
| **3** | WP-1.9 observability, WP-1.12 dispatch/presence, WP-1.10 finish | WP-1.11 Android push/GPS (device testing), WP-1.12 rider sheet, pilot prep | Tracking and dispatch honest |
| **4** | Backup restore drill, alert drill, launch-slice regression, staging seed | Full customer journey on a real phone, fix list, Play internal build | **Launch slice complete (Phase 0+1)** |
| **5** | WP-2.11 test harness, WP-2.5 latency (start), WP-2.13 staging | WP-2.4 API client, WP-2.9 frontend speed | Durable test base |
| **6** | WP-2.5 finish, WP-2.1 contract (API side), WP-2.7 realtime | WP-2.1 contract (admin), WP-2.3 types, WP-2.8 board | Contract-first API |
| **7** | WP-2.6 search/indexes, WP-2.7 finish, WP-2.10 analytics | WP-2.2 module-driven UI updates, WP-2.9 finish, WP-2.14 docs | Performance pass |
| **8** | WP-2.15 migrations, WP-2.16 security batch, WP-2.12 load test (start) | WP-2.3 finish, frontend component tests, WP-2.14 finish | Security medium batch |
| **9** | WP-2.12 load test finish, restore drill #2, tuning | WP-2.11 frontend coverage, full regression, Android matrix | **Budgets measured and met** |
| **10** | Staging hardening, OpenAPI check, release gate rehearsal | Bundle/Lighthouse budgets, pilot script, support docs | **10/10 evidence complete** |
| **11–12** | 2-week supervised pilot, daily reconciliation, fixes | Pilot with real users, Play closed testing, fix list | **Pilot clean** |
| **13–16** | Optional Phase 3 (payments/kitchen/dispatch) | Optional Phase 3 (PWA, admin pages) | Growth |

### 12.2 Critical path and parallel work

The critical path is: **WP-0.1 secrets → WP-1.3 money → WP-2.11 tests → WP-2.12 load test → pilot**. Everything else can run in parallel around it. Good pairs: frontend contract fixes with backend contract fixes (same PR pair), hosting/backups with auth work, Android work with dispatch work, docs with everything.

### 12.3 What could stretch it

- Atlas region move or provider change: +1 week.
- Customer identity UX changes after pilot feedback: +3–5 days.
- Android background GPS vendor quirks: +2–4 days (device-dependent).
- A Mongo transaction edge case: +2–3 days (that is why the integration tests come early).
- Adding a second developer late: −2 weeks at best after onboarding.

The plan is deliberately front-loaded on risk: the two exploitable issues and the money path are in weeks 0–2, and the load test and restore drill come before the pilot, not after.
