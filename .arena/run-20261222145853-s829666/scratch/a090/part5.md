---

## 6. Traceability matrix

Every review finding and every customer problem appears exactly once below. `✓` means I re-verified it in the current working tree while writing this plan; the rest come from the review and must be re-checked when their package starts (line numbers may have shifted since `6a62b15`). No finding is deferred or marked "won't fix": all 87 and all 14 customer problems are scheduled.

### 6.1 Code quality (CQ)

| ID | Short finding | Package | Re-checked |
|---|---|---|---|
| CQ-01 | Admin store settings save rejected (400) | P1-01 | ✓ |
| CQ-02 | Promo creation fails; usage limit mis-displayed | P1-02 | ✓ |
| CQ-03 | Loyalty redemption sends boolean, server redeems 1 point | P1-03 | ✓ |
| CQ-04 | Submitted ratings never appear | P2-02 | |
| CQ-05 | Order history unreachable past 50 | P2-02 | |
| CQ-06 | Product Detail add needs two back navigations | P2-02 | |
| CQ-07 | Sold-out detection ignores stock | P2-02 | |
| CQ-08 | Cancel can re-enable a deliberately disabled item | P2-02 | |
| CQ-09 | Cash discrepancy recorded but read from the wrong path | P1-04 | |
| CQ-10 | Promo use not atomic with the order, never refunded | P1-14 | |
| CQ-11 | Delivery completion not atomic with cash and loyalty | P1-04 | ✓ |
| CQ-12 | Re-dispatch keeps a locked OTP counter | P1-11 | |
| CQ-13 | Two tabs can log the user out | P2-11 | |
| CQ-14 | Dead search branch; matched customers capped at 50 | P2-16 | |
| CQ-15 | Checkout rejects phone formats sign-in accepts | P1-10 | ✓ |
| CQ-16 | Order-number generation hard to reason about | P2-16 | |
| CQ-17 | 300–480 line module bundles; inline order DTOs | P2-16 | |
| CQ-18 | Shared Zod schemas unused | P2-16 | |
| CQ-19 | Duplicated frontend plumbing that has drifted | P2-11 | |
| CQ-20 | Dead dependencies and dead state | P2-16 | |
| CQ-21 | ~180 `any` escapes | P2-16 | |
| CQ-22 | Build output committed despite `.gitignore` | P2-14 | ✓ (dist tracked) |
| CQ-23 | Phantom `vehicleInfo`; duplicate menu endpoint | P2-16 (vehicle line also P2-03) | |
| CQ-24 | Revenue attributed to creation, not delivery | P2-16 | |
| CQ-25 | API tests never touch real persistence | P1-05 | |
| CQ-26 | No end-to-end order lifecycle test | P1-05 | |
| CQ-27 | Frontend tests cover stores/utilities only; no coverage gate | P2-19 | |
| CQ-28 | Naming inconsistency across layers | P2-16 (canonical `usageLimit` completed in P1-02) | |

### 6.2 Structure (ST)

| ID | Short finding | Package | Re-checked |
|---|---|---|---|
| ST-01 | Documentation drift (project/audit) | P2-14 | ✓ (OTP endpoints exist) |
| ST-02 | No staging or environment separation | P2-15 | |
| ST-03 | API contract hand-written on both sides | P2-01 | |
| ST-04 | Android push cannot work without `google-services.json` | P1-12 | ✓ (file absent) |
| ST-05 | Inconsistent env handling; legacy Lahore values | P2-15 | |
| ST-06 | No root README or LICENSE | P2-14 (LICENSE is an owner decision) | |
| ST-07 | Tooling gaps (Prettier config, Node pin, test deps) | P2-14 | |
| ST-08 | Archive and `dist` tracked | P2-14 (archive removed in P0-01) | ✓ |
| ST-09 | UI barrel formatting; no static assets | P2-14 | |
| ST-10 | No migrations framework | P2-14 | |
| ST-11 | 15 km delivery rule is admin-mutable | P1-01 | ✓ |

### 6.3 Integration (IN)

| ID | Short finding | Package | Re-checked |
|---|---|---|---|
| IN-01 | Store-config changes never reach customers | P2-05 | |
| IN-02 | Push cannot work in native builds | P1-12 | ✓ |
| IN-03 | Offer expiry 30 s UI vs 60 s server | P1-11 | |
| IN-04 | Checkout identity edits not persisted | P1-13 | |
| IN-05 | Guest modal can authenticate a different identity | P1-13 | |
| IN-06 | Unassign emits `CANCELLED` to the old rider | P2-04 | |
| IN-07 | Failed deliveries vanish from the live board | P2-04 | |
| IN-08 | Live board only fetches 100 orders | P2-04 | |
| IN-09 | Two customer sockets for one user | P2-03 | |
| IN-10 | Rider presence stays online forever | P1-11 | ✓ |
| IN-11 | Socket server accepts WebSocket only | P1-11 | ✓ |
| IN-12 | No web push or service worker for the customer web app | P2-06 | |
| IN-13 | Push deep links point at the wrong route | P2-06 | |

### 6.4 Performance (PF)

| ID | Short finding | Package | Re-checked |
|---|---|---|---|
| PF-01 | API on Render free plan (sleeps, drops sockets) | P1-06 | ✓ |
| PF-02 | Eager bundles, maps preloaded | P2-07 | ✓ |
| PF-03 | Map re-fits bounds on every rider update | P2-03 | |
| PF-04 | Unindexed regex search; unused text index | P2-08 | |
| PF-05 | Menu not cached | P2-08 | |
| PF-06 | List endpoints return full documents; board has no poll | P2-08 | |
| PF-07 | `reserveStock` 2–3 round trips per item | P2-09 | |
| PF-08 | Per-process app-config cache without invalidation | P2-12 | |
| PF-09 | In-memory rate limiting | P2-12 | |
| PF-10 | Unbounded `memoryLocations` | P2-12 | |
| PF-11 | Dispatch worker tuned for free Redis limits | P1-06 | |
| PF-12 | Mobile startup: splash, CDN fonts, eager maps | P2-07 | |
| PF-13 | No load tests or performance budgets | P2-18 | |
| PF-14 | Secondary HTTP port with no Socket.IO | P2-13 | |
| PF-15 | No latency budget; Singapore region; serial order-create chain | P2-09 (region in P1-06) | |
| PF-16 | Socket fan-out unquantified; rooms leak; `join:order` unthrottled | P2-10 | |

### 6.5 Security (SEC)

| ID | Short finding | Package | Re-checked |
|---|---|---|---|
| SEC-01 | Passwordless customer identity allows takeover | P1-10 | ✓ (guest sign-in) |
| SEC-02 | No password reset or change | P1-09 | |
| SEC-03 | No backup or disaster-recovery story | P1-07 | |
| SEC-04 | No monitoring or alerting | P1-08 | |
| SEC-05 | Admin can suspend themselves or the last admin | P1-09 | |
| SEC-06 | Refresh-token theft not detected | P1-09 | ✓ (no family field) |
| SEC-07 | JWT secret doubles as settlement-QR key | P0-03 | ✓ |
| SEC-08 | Global implicit conversion hides type errors | P1-03 | ✓ |
| SEC-09 | No audit log for privileged actions | P2-17 | |
| SEC-10 | No dependency or container scanning in CI | P2-17 | |
| SEC-11 | Node 20 is end of life | P2-17 | ✓ (CI uses 20) |
| SEC-12 | No security headers on static frontends | P2-17 | |
| SEC-13 | OTP stored as plain SHA-256 | P0-03 | ✓ |
| SEC-14 | Settlement QR has no single-use marker | P2-17 | |
| SEC-15 | No per-account login lockout | P1-09 | |
| SEC-16 | Upload validates declared MIME only | P2-17 | |
| SEC-17 | Docker image ships source and dev dependencies | P2-17 | |
| SEC-18 | `.env.example` defaults to `NODE_ENV=production` | P0-02 | |
| SEC-19 | Production secrets committed in a tracked archive | P0-01 | ✓ (zip tracked; not in `.dockerignore`) |

### 6.6 Customer problems (CUSTOMER_EXPERIENCE §8)

| # | Short problem | Package | Re-checked |
|---|---|---|---|
| 1 | Ratings disappear from Order Detail | P2-02 | |
| 2 | Loyalty checkbox sends `true`; door total differs | P1-03 | ✓ |
| 3 | Promo validation 401 for first-time guests | P1-13 | |
| 4 | Anyone with a phone number can read an account | P1-10 | |
| 5 | Checkout name/guest-modal identity mismatches | P1-13 | |
| 6 | Green "Pin set" even outside the radius | P1-13 | ✓ |
| 7 | Store setting changes do not push to customers | P2-05 | |
| 8 | Sold-out visibility mismatches (menu/search/home) | P2-02 | |
| 9 | Product Detail double-back and no error retry | P2-02 | |
| 10 | CartPanel guard, duplicate addresses, Clear Saved Data | P2-20 | |
| 11 | Tracking/order-history edge cases | P2-03 (tracking) + P2-02 (history) | |
| 12 | Free-tier hosting; optional Redis | P1-06 | ✓ |
| 13 | Idempotency protects same-session retries only | P1-13 | |
| 14 | Checkout phone field rejects valid formats | P1-10 | ✓ |

### 6.7 Coverage summary

| Bucket | Findings | Count |
|---|---|---|
| Phase 0 (days 1–3) | SEC-19, SEC-18, SEC-07, SEC-13 | 4 |
| Phase 1 (launch blockers) | 28 findings: CQ-01, CQ-02, CQ-03, CQ-09, CQ-10, CQ-11, CQ-12, CQ-15, CQ-25, CQ-26, ST-04, ST-11, IN-02, IN-03, IN-04, IN-05, IN-10, IN-11, PF-01, PF-11, SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-06, SEC-08, SEC-15 | 28 |
| Phase 2 (before public launch) | every remaining ID (CQ, ST, IN, PF, SEC) | 55 |
| Deferred / won't fix | none | 0 |
| **Total** | | **87** |

All 14 customer problems are covered: 8 in Phase 1, 6 in Phase 2, and #11 split between tracking (P2-03) and history (P2-02).
