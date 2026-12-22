---

## 1. Executive summary

### Where we are

The review scores the system **5.9/10 overall** (the five areas average 6.1, marked down for the credential exposure). The domain core is genuinely good: server-authoritative pricing in integer paisa, an explicit order state machine, an atomic rider claim, a capped delivery OTP, an authoritative rider cash ledger and a signed settlement QR. What keeps the system from being safe for real customers is the *shell around* that core: leaked credentials in a tracked archive, a phone-only customer identity, a delivery finalisation that can lose rider cash or loyalty points on a crash, a handful of frontend/backend contract mismatches, no backups or monitoring, and free-tier hosting that sleeps and drops WebSockets.

### Current vs target

| Area | Now | Target | The main ideas that get it to 10 |
|---|---|---|---|
| **Code quality** | 7.0 | **10** | One generated API contract instead of hand-written types on both sides; split the three mega-modules; real-persistence tests for the money paths; one full order-lifecycle test; zero `any` budget; one shared frontend API/socket client; every UI state fixed (ratings, pagination, sold-out, double back, discrepancies). |
| **Structure** | 7.0 | **10** | Staging environment; OpenAPI + generated client; migrations ledger; docs regenerated from HEAD; no committed `dist` or archive; README + tooling + static assets; module-per-concern file layout. |
| **Performance** | 6.5 | **10** | Always-on hosting in one region (API + Mongo + Redis); order-create round trips cut from 9–21 to ≤ 12; menu cache; list projections; Atlas Search; batched fleet socket updates; lazy map routes and local fonts; k6 load test and latency/bundle budgets enforced in CI. |
| **Security** | 4.5 | **10** | Rotate every leaked key and purge the archive from history; verified customer identity (OTP + device trust) and a scoped guest token; atomic delivery + ledger; backups with a restore drill; monitoring and alerting; password reset, last-admin guard, refresh-token family reuse detection; audit log; security headers; dependency and secret scanning; Node 24 LTS; separate settlement-QR key. |
| **Market readiness** | 5.5 | **10** | A go-live checklist that is 100% green; a supervised pilot with measured KPIs; Play Store releases; support process; privacy/terms; SLOs, on-call and an incident runbook; daily rider-cash reconciliation. |

### Scope in numbers

- **87 review findings** and **14 customer problems** are accounted for, one by one, in §6. Nothing is missing.
- **39 work packages** in four phases (§5): Phase 0 emergency, Phase 1 launch blockers, Phase 2 public launch, Phase 3 market-leading.
- **Effort:** roughly **85–90 developer-days** for Phase 0–2 with two developers, which is the 12-week timeline in §12; Phase 3 adds about 20 days. A single developer should plan for 22–26 weeks.
- **Money at risk if we launch today:** a leaked database/JWT/Cloudinary/Redis credential (the archive), lost rider cash on a crash between the DELIVERED write and the ledger write, and a customer paying a different cash amount at the door than the checkout preview. Each of those is closed by a Phase 0/1 package with a test.

### The one outcome that matters

A customer in Chiniot opens the app, builds a cart, pins their gate on the map, places the order once (even on a flaky connection), watches the rider move on the map through network loss, app backgrounding or a server restart, reads the 6-digit code at the door, and pays exactly the amount the app showed. §3 walks one such order end to end with real values, then breaks it five hostile ways and shows which package patches each break.

### What we deliberately keep

The NestJS modular monolith, MongoDB + Mongoose, Redis/BullMQ, Socket.IO, the React/Vite apps, Capacitor, Leaflet, the integer-paisa invariant, the order state machine, the OTP delivery flow, the rider ledger and settlement QR, and all fixed business rules. The plan hardens these; it does not replace them.

### What changes in practice

Infrastructure and operations (paid always-on hosting, backups, monitoring), identity (verified customer sessions), money writes (transactions + reconciliation), contract (OpenAPI), and the testing culture (real Mongo, one lifecycle e2e, coverage gates). Those are the five levers behind every score above.
