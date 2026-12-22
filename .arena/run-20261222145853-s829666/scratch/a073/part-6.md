
---

# 6. Traceability matrix

Every finding ID from the review (87) and every customer problem (14) appears exactly once below. **No ID is missing, and none is marked "won't fix".** Status "Planned" means the package's acceptance criteria and tests close it. Two items are deferred only because a business rule forbids doing them now, and they are not among the 87 or the 14 (see 6.3).

Count check: 28 CQ + 11 ST + 13 IN + 16 PF + 19 SEC = **87**, plus 14 CX = **101 rows**.

## 6.1 Findings

| ID | Short title | Work package | Status |
|---|---|---|---|
| CQ-01 | Admin settings save rejected (unknown field) | P1-04 | Planned |
| CQ-02 | Promo create/display field mismatch | P1-04 | Planned |
| CQ-03 | Loyalty redemption sends boolean, redeems 1 point | P1-02 | Planned |
| CQ-04 | Submitted ratings never appear | P1-11 | Planned |
| CQ-05 | Order history unreachable past 50 | P1-11 | Planned |
| CQ-06 | Product page double back navigation | P2-03 | Planned |
| CQ-07 | Sold-out ignores stock count | P2-03 | Planned |
| CQ-08 | Cancel re-enables a manually disabled item | P2-03 | Planned |
| CQ-09 | Cash discrepancy recorded but never shown | P1-03 | Planned |
| CQ-10 | Promo usage not atomic, never rolled back | P1-03 | Planned |
| CQ-11 | Delivery completion not atomic with cash/loyalty | P1-03 | Planned |
| CQ-12 | Re-dispatch keeps a locked OTP counter | P1-09 | Planned |
| CQ-13 | Two tabs log the user out | P2-18 | Planned |
| CQ-14 | Dead search code; 50-customer cap | P2-09 | Planned |
| CQ-15 | Checkout rejects phone formats sign-in accepts | P1-01 | Planned |
| CQ-16 | Order-number generation over-complex | P2-19 | Planned |
| CQ-17 | 300–480-line module bundles | P2-19 | Planned |
| CQ-18 | Shared Zod schemas unused | P2-10 | Planned |
| CQ-19 | Duplicated frontend plumbing | P2-19 | Planned |
| CQ-20 | Dead dependency and dead state | P2-19 | Planned |
| CQ-21 | ~180 `any` escapes | P2-19 | Planned |
| CQ-22 | Build artefacts committed | P2-21 | Planned |
| CQ-23 | Phantom field and duplicate endpoints | P2-11 (UI part P2-22) | Planned |
| CQ-24 | Revenue reported by creation time | P2-19 | Planned |
| CQ-25 | No real-persistence tests | P1-13 | Planned |
| CQ-26 | No order lifecycle e2e | P1-13 | Planned |
| CQ-27 | Frontend tests only stores; no coverage gate | P2-19 | Planned |
| CQ-28 | Inconsistent naming across layers | P2-11 | Planned |
| ST-01 | Documentation drift | P2-15 | Planned |
| ST-02 | No staging environment | P2-12 | Planned |
| ST-03 | Hand-written API contract on both sides | P2-10 | Planned |
| ST-04 | Android push cannot ship without google-services.json | P1-07 | Planned |
| ST-05 | Inconsistent env handling; legacy Lahore values | P2-12 | Planned |
| ST-06 | No root README or LICENSE | P2-15 | Planned |
| ST-07 | Tooling gaps (Prettier config, Node pin, test deps) | P2-15 | Planned |
| ST-08 | Generated archive and dist tree tracked | P0-01 | Planned |
| ST-09 | Barrel formatting; no public assets | P2-15 | Planned |
| ST-10 | No migrations framework or ledger | P2-14 | Planned |
| ST-11 | 15 km rule is admin-mutable to 100 km | P1-04 | Planned |
| IN-01 | Store config changes never reach customers | P2-04 | Planned |
| IN-02 | Native push blocked by missing Firebase config | P1-07 | Planned |
| IN-03 | Offer expiry 30 s UI vs 60 s server | P1-09 | Planned |
| IN-04 | Checkout identity edits not persisted | P1-10 | Planned |
| IN-05 | Guest sign-in can authenticate a different identity | P1-10 | Planned |
| IN-06 | Unassign emits CANCELLED to the old rider | P1-09 | Planned |
| IN-07 | Failed deliveries disappear from the board | P2-01 | Planned |
| IN-08 | Board fetches only the newest 100 orders | P2-01 | Planned |
| IN-09 | Two customer sockets for one user | P1-12 | Planned |
| IN-10 | Rider presence can stay online forever | P1-09 | Planned |
| IN-11 | Server accepts WebSocket only | P1-09 | Planned |
| IN-12 | No customer web push or offline shell | P2-20 | Planned |
| IN-13 | Push deep links point at the wrong screens | P1-07 | Planned |
| PF-01 | Render free plan sleeps and drops sockets | P1-05 | Planned |
| PF-02 | Eager bundles; maps preloaded | P2-05 | Planned |
| PF-03 | Map re-fits on every GPS update | P1-12 | Planned |
| PF-04 | Unindexed regex search | P2-09 | Planned |
| PF-05 | Menu not cached | P2-06 | Planned |
| PF-06 | List endpoints return full documents | P2-02 | Planned |
| PF-07 | `reserveStock` 2–3 round trips per item | P2-06 | Planned |
| PF-08 | Per-process app-config cache, no invalidation | P2-13 | Planned |
| PF-09 | In-memory rate limiting | P2-13 | Planned |
| PF-10 | Unbounded rider-location memory map | P2-13 | Planned |
| PF-11 | Worker tuned to a free Redis quota | P1-05 | Planned |
| PF-12 | Mobile startup cost (splash, CDN font, map code) | P2-05 | Planned |
| PF-13 | No load tests or performance budgets | P2-08 | Planned |
| PF-14 | Secondary half-working HTTP port | P2-13 | Planned |
| PF-15 | Wrong region and a 9–21 round-trip order create | P1-05 (region), P2-06 (chain) | Planned |
| PF-16 | Socket fan-out unquantified; room state leaks | P2-07 | Planned |
| SEC-01 | Passwordless customer identity enables takeover | P1-01 | Planned |
| SEC-02 | No password reset or change | P1-08 | Planned |
| SEC-03 | No backup or disaster recovery | P0-02 | Planned |
| SEC-04 | No monitoring or alerting | P1-06 | Planned |
| SEC-05 | Admin can suspend themselves or the last admin | P1-08 | Planned |
| SEC-06 | Refresh-token theft is not detected | P1-08 | Planned |
| SEC-07 | JWT secret doubles as the settlement-QR key | P0-03 | Planned |
| SEC-08 | Global implicit conversion | P1-02 | Planned |
| SEC-09 | No audit log for privileged actions | P2-16 | Planned |
| SEC-10 | No dependency or container scanning | P2-17 | Planned |
| SEC-11 | Node 20 is end-of-life | P2-13 | Planned |
| SEC-12 | Static frontends have no security headers | P2-13 | Planned |
| SEC-13 | OTP stored as plain SHA-256 | P2-16 | Planned |
| SEC-14 | Settlement QR has no single-use marker | P2-16 | Planned |
| SEC-15 | No per-account login lockout | P2-16 | Planned |
| SEC-16 | Upload validates declared MIME only | P2-16 | Planned |
| SEC-17 | Docker image ships source and dev dependencies | P2-13 | Planned |
| SEC-18 | `.env.example` defaults to production | P2-13 | Planned |
| SEC-19 | Live secrets in a tracked archive | P0-01 | Planned |

## 6.2 Customer problems (`CUSTOMER_EXPERIENCE.md` §8)

| ID | Short title | Work package | Status |
|---|---|---|---|
| CX-1 | Ratings disappear from order detail | P1-11 | Planned |
| CX-2 | Loyalty checkbox sends boolean | P1-02 | Planned |
| CX-3 | Promo validation returns 401 for first-time guests | P1-10 | Planned |
| CX-4 | Phone-number privacy exposure | P1-01 | Planned |
| CX-5 | Checkout name / guest-modal identity mismatches | P1-10 | Planned |
| CX-6 | Green "Pin set" even outside the radius | P1-10 | Planned |
| CX-7 | Store setting changes not pushed live | P2-04 | Planned |
| CX-8 | Sold-out visibility mismatch (Home/Menu/Search) | P2-03 | Planned |
| CX-9 | Product-detail navigation and error states | P2-03 | Planned |
| CX-10 | Cart panel guard, duplicate addresses, clear-data leftovers | P2-03 | Planned |
| CX-11 | Tracking and order-history edge cases | P1-11 (history), P2-22 (tracking) | Planned |
| CX-12 | Free-tier Render hosting and optional Redis | P1-05 | Planned |
| CX-13 | Idempotency only protects same-session retries | P1-14 | Planned |
| CX-14 | Checkout phone regex vs sign-in | P1-01 | Planned |

## 6.3 Already fixed, and deferred by business rule

**Already fixed before this plan (do not redo).** From the review's Appendix A, verified in the code: customer delivery OTP rendering (`orders.controller.ts` returns `{ otp }`), rider creation conflict, the single-flight refresh race on reload (multi-tab CQ-13 remains), the menu 100× edit bug, `READY` without Redis, offline riders receiving offers, push tap/nested-route reload, WebSocket throttling, order-state recovery (admin override/unassign/failed→ready), socket CORS/reconnect basics, and the order-number cold start. The older `AUDIT_AND_ROADMAP.md` C1–C8 list is outdated; the review's Appendix A is authoritative.

**Deferred by fixed business rule (not findings, not gaps):**
- Multi-branch support: the business rule is one restaurant in Chiniot. Revisit only if the owner changes that rule.
- Online payments: COD only for now; P3-03 adds the abstraction seam with no customer-visible change.
