
---

## 6. Traceability matrix

All 87 review findings and all 14 customer problems appear exactly once below. **None of the 87 is already fixed at the current commit** (the app code is unchanged since the reviewed commit), so none is marked "already fixed", and none is "won't fix" except where a note says a sub-item is intentionally deferred. The customer problems are cross-references from `CUSTOMER_EXPERIENCE.md` section 8.

### 6.1 Code quality (28)

| ID | Sev | Closed by | What it is |
|---|---|---|---|
| CQ-01 | High | WP-1.4 | Admin settings save rejected (`otpVerificationRequired` not in the DTO) |
| CQ-02 | High | WP-1.5 | Promo create fails (`maxUses` vs `usageLimit`); table reads a field the API never returns |
| CQ-03 | High | WP-1.6 | Loyalty sends a boolean; only 1 point is redeemed, so the door total is higher than the preview |
| CQ-04 | Medium | WP-1.14 | Submitted ratings read from the wrong fields and never appear |
| CQ-05 | Medium | WP-1.14 | Order history stuck on page 1, capped at 50 |
| CQ-06 | Medium | WP-1.14 | Adding from product detail navigates back twice |
| CQ-07 | Medium | WP-1.14 | Sold-out checks ignore `stockCount` |
| CQ-08 | Medium | WP-1.14 | Cancelling an order re-enables an item staff disabled on purpose |
| CQ-09 | Medium | WP-1.3 | Cash discrepancy written top-level, read from `payment` |
| CQ-10 | Medium | WP-1.3 | Promo usage not atomic with the order and never refunded |
| CQ-11 | **Critical** | WP-1.3 | Delivery completion not atomic with the rider ledger and loyalty |
| CQ-12 | Medium | WP-1.12 | Re-dispatch keeps the locked OTP attempt counter |
| CQ-13 | Medium | WP-2.4 | Two tabs can log the user out during refresh |
| CQ-14 | Low | WP-2.6 | Dead search code; customer match capped at 50 |
| CQ-15 | Medium | WP-1.2 | Checkout phone regex disagrees with the shared normaliser |
| CQ-16 | Low | WP-2.2 | Order-number bootstrap harder to reason about than needed |
| CQ-17 | Low | WP-2.2 | 230–480-line files mixing schema, service, controller and DTOs |
| CQ-18 | Low | WP-2.1 | Shared Zod schemas are unused |
| CQ-19 | Low | WP-2.4 | Three copies of frontend refresh/socket/auth plumbing |
| CQ-20 | Low | WP-2.3 | Dead dependencies and dead `bootStatus` state |
| CQ-21 | Low | WP-2.3 | ~180 `any` escapes |
| CQ-22 | Low | WP-0.1 | Committed `dist` and archive despite `.gitignore` |
| CQ-23 | Low | WP-2.3 | Phantom `vehicleInfo` field; duplicate menu route |
| CQ-24 | Low | WP-2.10 | Revenue attributed to creation time; misleading week label |
| CQ-25 | Medium | WP-2.11 | No API test touches real persistence |
| CQ-26 | Medium | WP-2.11 | No end-to-end order lifecycle test |
| CQ-27 | Low | WP-2.11 | Frontend tests cover only stores/utilities; no coverage gate |
| CQ-28 | Low | WP-2.2 | Inconsistent naming across layers |

### 6.2 Structure (11)

| ID | Sev | Closed by | What it is |
|---|---|---|---|
| ST-01 | Medium | WP-2.14 | Documentation drift (`PROJECT.md` and the old audit) |
| ST-02 | Medium | WP-2.13 | No staging environment |
| ST-03 | Medium | WP-2.1 | Hand-written API contract on both sides |
| ST-04 | High | WP-1.11 | No `google-services.json`, so push cannot ship |
| ST-05 | Medium | WP-2.14 | Inconsistent env handling and legacy Lahore/SMS keys |
| ST-06 | Low | WP-2.14 | No root README or LICENSE |
| ST-07 | Low | WP-2.14 | Tooling gaps (no `.nvmrc`/Prettier, undeclared test deps) |
| ST-08 | Low | WP-0.1 | Archive and `dist` tracked in git |
| ST-09 | Low | WP-2.14 | Unformatted barrel; no static assets |
| ST-10 | Low | WP-2.15 | No migration framework or ledger |
| ST-11 | High | WP-1.4 | 15 km delivery radius is admin-mutable up to 100 km |

### 6.3 Integration (13)

| ID | Sev | Closed by | What it is |
|---|---|---|---|
| IN-01 | Medium | WP-2.7 | Store config changes never reach customer sockets |
| IN-02 | High | WP-1.11 | Push cannot work in native builds without Firebase config |
| IN-03 | Medium | WP-1.12 | Offer expiry 30 s in the UI vs 60 s on the server |
| IN-04 | Medium | WP-1.2 | Checkout name edits are not persisted to the server |
| IN-05 | Medium | WP-1.2 | Guest sign-in can authenticate a different identity than the order |
| IN-06 | Low | WP-1.12 | Unassigning a rider emits `CANCELLED` although the order is `READY` |
| IN-07 | Medium | WP-2.8 | Failed deliveries disappear from the live board |
| IN-08 | Medium | WP-2.8 | Board depends on the newest 100 orders |
| IN-09 | Low | WP-2.7 | Customer app opens two sockets for one user |
| IN-10 | Medium | WP-1.12 | Rider presence can stay online forever |
| IN-11 | Medium | WP-1.12 | Server accepts WebSocket only, so no polling fallback |
| IN-12 | Low | WP-3.1 | No service worker or web push for the customer web app |
| IN-13 | Low | WP-1.11 | Push deep links point at inconsistent routes |

### 6.4 Performance (16)

| ID | Sev | Closed by | What it is |
|---|---|---|---|
| PF-01 | High | WP-1.7 | API on Render's free plan, which sleeps and drops WebSockets |
| PF-02 | Medium | WP-2.9 | Eager bundles; map screens loaded on first paint |
| PF-03 | Medium | WP-2.9 | Tracking map re-fits bounds on every GPS update |
| PF-04 | Medium | WP-2.6 | Unanchored regex searches cannot use an index |
| PF-05 | Medium | WP-2.5 | Menu not cached |
| PF-06 | Medium | WP-2.8 | List endpoints return full order documents |
| PF-07 | Low | WP-2.5 | Stock reservation costs 2–3 round trips per item |
| PF-08 | Low | WP-2.7 | Per-process app-config cache with no cross-instance bust |
| PF-09 | Low | WP-2.7 | In-memory rate limiting |
| PF-10 | Low | WP-2.7 | Unbounded `memoryLocations` map |
| PF-11 | Medium | WP-1.7 | Dispatch tuned for a free Redis tier |
| PF-12 | Medium | WP-2.9 | Mobile startup cost (splash, CDN fonts, map in entry bundle) |
| PF-13 | Medium | WP-2.12 | No load tests or performance budgets |
| PF-14 | Low | WP-2.7 | Second compatibility HTTP port |
| PF-15 | Medium | WP-1.7 (region) + WP-2.5 (round trips) | API in Singapore, users in Chiniot; 9–21 serial round trips in order create |
| PF-16 | Low | WP-2.7 | Socket fan-out unquantified; order rooms leak; `join:order` unthrottled |

### 6.5 Security (19)

| ID | Sev | Closed by | What it is |
|---|---|---|---|
| SEC-01 | **Critical** | WP-1.1 | Passwordless customer identity allows account takeover |
| SEC-02 | High | WP-1.10 | No password reset or change |
| SEC-03 | High | WP-1.8 | No backup or disaster recovery |
| SEC-04 | High | WP-1.9 | No monitoring or alerting |
| SEC-05 | Medium | WP-1.10 | Admin can suspend themselves or the last admin |
| SEC-06 | Medium | WP-1.10 | Refresh-token theft is not detected |
| SEC-07 | Medium | WP-0.1 | JWT secret doubles as the settlement-QR key |
| SEC-08 | Medium | WP-1.6 | Global implicit DTO conversion |
| SEC-09 | Medium | WP-2.16 | No audit log for privileged actions |
| SEC-10 | Medium | WP-1.16 | No dependency or container scanning in CI |
| SEC-11 | Medium | WP-1.15 | Node 20 is end-of-life |
| SEC-12 | Medium | WP-2.16 | No security headers on static sites |
| SEC-13 | Low | WP-1.1 | OTP stored as plain SHA-256 |
| SEC-14 | Low | WP-2.16 | Settlement QR has no single-use marker |
| SEC-15 | Low | WP-1.10 | No per-account login lockout |
| SEC-16 | Low | WP-2.16 | Uploads validate declared MIME only |
| SEC-17 | Low | WP-2.16 | Docker image ships source and dev dependencies |
| SEC-18 | Low | WP-2.16 | `.env.example` defaults to production |
| SEC-19 | **Critical** | WP-0.1 | Production secrets inside a tracked archive |

### 6.6 Customer problems (14)

| # | Problem | Closed by | Related finding |
|---|---|---|---|
| 1 | Submitted ratings disappear | WP-1.14 | CQ-04 |
| 2 | Loyalty checkbox redeems one point, door total differs | WP-1.6 | CQ-03 |
| 3 | Promo validation fails for a first-time guest | WP-1.13 | — |
| 4 | Phone-number privacy / takeover | WP-1.1 | SEC-01 |
| 5 | Checkout name edits and guest-modal identity mismatch | WP-1.2 | IN-04, IN-05 |
| 6 | Green "Pin set" even outside the radius | WP-1.13 | — |
| 7 | Store setting changes do not push to customers | WP-2.7 | IN-01 |
| 8 | Sold-out visibility mismatches | WP-1.14 | CQ-07 |
| 9 | Double back on product detail | WP-1.14 | CQ-06 |
| 10 | Cart panel, duplicate addresses, incomplete clear-data | WP-1.13 | — |
| 11 | Tracking and order-history edge cases | WP-1.14 (WP-1.12 for OTP reset) | CQ-12 |
| 12 | Free-tier hosting and optional Redis | WP-1.7 | PF-01 |
| 13 | Idempotency protects only same-session retries | WP-1.13 | — |
| 14 | Checkout phone format rejects valid numbers | WP-1.2 | CQ-15 |

**Counts:** CQ 28/28, ST 11/11, IN 13/13, PF 16/16, SEC 19/19 → **87/87**, plus **14/14** customer problems. No finding is unassigned, and no package claims a finding it does not actually close.
