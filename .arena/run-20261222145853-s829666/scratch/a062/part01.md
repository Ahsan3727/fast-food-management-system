# FastFood Delivery Platform — Implementation Plan to 10/10

**Repository:** `D:\fast-food-management-system` · **Review baseline:** commit `6a62b15` (REVIEW_REPORT.md) · **Plan date:** 22 December 2026

This plan turns the engineering review into an ordered, testable programme of work. It covers all four apps (customer, rider, admin, API), the shared packages, hosting and operations. It changes none of the fixed business rules: one restaurant in Chiniot, a 15 km delivery radius, cash on delivery, the rider cash ledger and settlement, the 6-digit doorstep OTP, Leaflet maps, FCM push, integer paisa, and server-authoritative pricing.

---

## Assumptions

1. **Team:** two developers (one backend/infra-leaning, one frontend/mobile-leaning) plus the owner for decisions and real-device testing. Effort sizes are relative to that team.
2. **Line numbers may drift.** Every finding was checked against the code by identifier and file name, not by line number. Current `HEAD` (`8466a8a`) only adds `.arena/` files on top of the reviewed `6a62b15`, so the reviewed code state is what is on disk.
3. **Hosting region** is a decision for the owner (section 11). The plan assumes the API, MongoDB and Redis end up in one region close to Chiniot; the work packages are written so the final region can be chosen after a latency measurement.
4. **Customer identity:** the plan implements *device trust + phone OTP for new devices* as the recommended option (section 11, D1). If the owner picks a PIN instead, only the mechanism inside `P0-03` changes; the surrounding packages do not.
5. **No project files are modified by this plan.** Where code is described, it is described as instructions for the developer.
6. **Prices** for third-party services are indicative (USD, 2026) and must be confirmed in the providers' consoles before purchase.

---

## 1. Executive summary

### Where the system is today

| Area | Current | Target | The one-line reason for the gap |
|---|---:|---:|---|
| Code quality | 7.0 | **10** | Strong domain code, but contract bugs across layers, ~180 `any` escapes, giant module files and no money-path integration tests. |
| Structure | 7.0 | **10** | Good monorepo, but documentation drift, committed build output, no staging, no migrations ledger and no generated contract. |
| Performance | 6.5 | **10** | Serial 9–21 round trips on order creation, API in Singapore while users are in Chiniot, eager map bundles and unindexed search. |
| Security | 4.5 | **10** | Live credentials in a tracked archive, phone-only customer identity, no password recovery, no audit log, no backups or monitoring. |
| Market readiness | 5.5 | **10** | The order loop exists in code, but operations, verification, infrastructure and observability are not ready for unsupervised customers. |

The overall score is 5.9/10. The target is a re-review, using the same method, that finds **zero open Critical or High findings, all 87 finding IDs closed, and the evidence listed in section 2 present in the repository or its operations records.**

### The five moves that get every area to 10

1. **Close the trust edges first (Phase 0).** Rotate every credential that was exposed in `fast-food-management-system.zip`, purge the archive from git history, stop phone-only account takeover, and put the repo under secret scanning. Nothing else matters if an attacker can forge an admin token.
2. **Make money and state atomic and visible (Phase 1).** Delivery completion, the rider cash ledger and loyalty must succeed or fail together; discrepancies must be shown to the admin; promo usage must be consumed and refunded with the order.
3. **Make the order loop observable and self-healing.** One lifecycle test that walks order → kitchen → rider → OTP → ledger, a nightly reconciliation job, tracking that survives network loss, app kill and server restart, and idempotency that survives a page reload.
4. **Make it fast and always available.** Always-on hosting, all components in one region, a cached menu, a shorter order-create chain, lazy map bundles, and measured p95 budgets in CI.
5. **Make it maintainable and operable.** A generated API contract, real integration tests, a staging environment, backups with a rehearsed restore, Sentry plus uptime alerts, and a go-live checklist that is fully green.

### The ten most important fixes and where they are planned

| # | Fix | Package |
|---|---|---|
| 1 | Rotate leaked credentials and purge the archive | `P0-01` |
| 2 | Verify customer identity; one phone normaliser | `P0-03`, `P1-10` |
| 3 | Atomic delivery completion + cash ledger + discrepancy display | `P1-01` |
| 4 | Admin store settings save + pinned 15 km radius | `P1-02` |
| 5 | Promo creation, usage display and atomic consumption | `P1-03` |
| 6 | Loyalty redemption contract | `P1-04` |
| 7 | Always-on, co-located hosting with Redis, backups, alerting | `P1-05`, `P1-06` |
| 8 | Auth lifecycle: reset, self-lockout guard, refresh-token reuse | `P1-08` |
| 9 | Android push and background GPS that actually ship | `P1-07` |
| 10 | Rider dispatch and presence correctness | `P1-09` |

### What we keep

The domain core is not rewritten. We keep: integer-paisa money and server-side re-pricing; the explicit order state machine; the atomic rider claim; the OTP attempt cap; the HMAC-signed settlement QR; argon2 passwords and rotating hashed refresh tokens; the DB-checked JWT strategy; ownership checks on orders, OTP and socket rooms; Mongoose/MongoDB; Redis + BullMQ; Socket.IO; NestJS; React + Vite + TanStack Query + Zustand; Capacitor; and Leaflet. The review's technology table reached the same conclusion: the replacements that pay for themselves are infrastructure, the missing contract tooling, secrets practice and observability — not a framework rewrite.

### What "done" looks like

- A re-review at a tagged commit finds 0 Critical, 0 High and no missing ID.
- A customer can order and track an order through a dropped connection, a backgrounded app and an API restart without losing the order or seeing a different total at the door.
- The go-live checklist in section 10 is 100% green, with the evidence attached.
