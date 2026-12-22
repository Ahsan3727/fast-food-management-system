---

## 6. Traceability matrix

Every finding ID from `REVIEW_REPORT.md` (87) and every customer problem from `CUSTOMER_EXPERIENCE.md` section 8 (14) appears exactly once below, with the work package that closes it. No finding is left as "won't fix": the 10/10 target requires all of them. IN-12 is scheduled in Phase 3 because it is an enhancement, not a launch blocker, but it is still owned.

### 6.1 Code quality (CQ)

| ID | Finding (short) | Closed by |
|---|---|---|
| CQ-01 | Admin settings save rejected (`otpVerificationRequired`) | P0-4 |
| CQ-02 | Promo creation fails; usage mis-displayed (`maxUses` vs `usageLimit`) | P0-4 |
| CQ-03 | Loyalty redemption preview/server mismatch | P0-4 |
| CQ-04 | Submitted ratings never appear | P1-5 |
| CQ-05 | Order history unreachable past 50 | P1-5 |
| CQ-06 | Product Detail double back navigation | P1-5 |
| CQ-07 | Sold-out detection ignores stock | P1-5 |
| CQ-08 | Cancel re-enables a deliberately disabled item | P1-2 |
| CQ-09 | Cash discrepancy recorded but not shown | P0-3 |
| CQ-10 | Promo usage not atomic and never refunded | P1-2 |
| CQ-11 | Delivery completion not atomic with cash/loyalty | P0-3 |
| CQ-12 | Re-dispatch keeps a locked OTP counter | P1-3 |
| CQ-13 | Two tabs can log each other out | P1-4 |
| CQ-14 | Dead/truncated search code | P1-10 |
| CQ-15 | Checkout rejects phone formats sign-in accepts | P1-4 (server-side shared validator in P0-2) |
| CQ-16 | Over-complex order-number generation | P1-2 |
| CQ-17 | 300–480-line module files | P1-12 |
| CQ-18 | Shared Zod schemas unused | P1-11 |
| CQ-19 | Duplicated frontend plumbing | P1-10 |
| CQ-20 | Dead dependency and dead state (`pino`, `bootStatus`) | P1-12 (pino wired in P1-9) |
| CQ-21 | ~180 `any` type escapes | P1-11 |
| CQ-22 | Build artefacts committed | P0-1 (archive), P1-12 (dist) |
| CQ-23 | Phantom `vehicleInfo` and duplicate menu route | P1-5 (`vehicleInfo`), P1-12 (route) |
| CQ-24 | Revenue attributed to creation time; week label | P1-6 |
| CQ-25 | Unit tests never touch real persistence | P1-8 |
| CQ-26 | No end-to-end order lifecycle test | P1-8 |
| CQ-27 | Frontend tests narrow; no coverage gate | P1-8 |
| CQ-28 | Naming inconsistencies across layers | P1-11 (canonical names), P1-12 (module split, duplicate route) |

### 6.2 Structure (ST)

| ID | Finding (short) | Closed by |
|---|---|---|
| ST-01 | Documentation drift | P1-14 |
| ST-02 | No staging environment / env separation | P1-14 |
| ST-03 | Hand-written API contract on both sides | P1-11 |
| ST-04 | Android push cannot ship without `google-services.json` | P1-7 |
| ST-05 | Inconsistent environment handling | P1-14 |
| ST-06 | No root README / LICENSE | P1-12 |
| ST-07 | Tooling gaps (prettier config, `.nvmrc`, test deps) | P1-12 |
| ST-08 | Generated archive and committed `dist` | P0-1 (archive), P1-12 (dist) |
| ST-09 | UI barrel formatting; no static web assets | P1-12 |
| ST-10 | No migrations framework | P1-14 |
| ST-11 | 15 km delivery rule is admin-mutable | P0-4 |

### 6.3 Cross-app behaviour (IN)

| ID | Finding (short) | Closed by |
|---|---|---|
| IN-01 | Store-config changes never reach customers | P1-5 |
| IN-02 | Push cannot work in native builds without Firebase config | P1-7 |
| IN-03 | Offer expiry 30 s in UI vs 60 s on server | P1-3 |
| IN-04 | Checkout identity edits are not persisted | P1-4 |
| IN-05 | Guest sign-in can authenticate a different identity | P1-4 |
| IN-06 | Unassign emits `CANCELLED` to the old rider | P1-3 |
| IN-07 | Failed deliveries disappear from the live board | P1-6 |
| IN-08 | Live board only fetches 100 orders | P1-6 |
| IN-09 | Two customer sockets for the same user | P1-5 |
| IN-10 | Rider presence can stay online forever | P1-3 |
| IN-11 | Socket server accepts WebSocket only | P1-3 |
| IN-12 | Customer push native-only; no web push/app shell | P3-1 |
| IN-13 | Push deep links point at inconsistent routes | P1-5 |

### 6.4 Performance (PF)

| ID | Finding (short) | Closed by |
|---|---|---|
| PF-01 | API on Render free plan (sleeps, drops sockets) | P0-5 |
| PF-02 | Eager bundles; map code preloaded | P1-10 |
| PF-03 | Tracking map re-fits on every GPS update | P1-10 |
| PF-04 | Unanchored regex search cannot use indexes | P1-10 |
| PF-05 | Menu not cached | P1-10 |
| PF-06 | List endpoints return full documents | P1-10 |
| PF-07 | `reserveStock` round trips | P1-10 |
| PF-08 | Per-process app-config cache | P1-10 |
| PF-09 | In-memory rate limiting | P1-10 |
| PF-10 | Unbounded rider-location map | P1-10 |
| PF-11 | Dispatch tuned for free Redis tier | P0-5 |
| PF-12 | Mobile startup cost (splash, fonts, maps) | P1-10 |
| PF-13 | No load tests or performance budgets | P2-1 |
| PF-14 | Secondary compatibility HTTP port | P1-13 |
| PF-15 | No latency budget; wrong region; serial order-create chain | P0-5 (region), P1-10 (round trips, histograms, budgets) |
| PF-16 | Socket fan-out unquantified; room leaks; unthrottled `join:order` | P1-3 |

### 6.5 Security (SEC)

| ID | Finding (short) | Closed by |
|---|---|---|
| SEC-01 | Passwordless customer takeover | P0-2 |
| SEC-02 | No password reset or change | P1-1 |
| SEC-03 | No backup/disaster recovery | P0-5 |
| SEC-04 | No monitoring or alerting | P1-9 (uptime bootstrap in P0-5) |
| SEC-05 | Admin can suspend self / last admin | P1-1 |
| SEC-06 | Refresh-token theft not detected | P1-1 |
| SEC-07 | JWT secret doubles as settlement-QR key | P1-1 |
| SEC-08 | Global implicit conversion | P0-4 |
| SEC-09 | No audit log for privileged actions | P1-15 |
| SEC-10 | No dependency/container scanning in CI | P1-13 |
| SEC-11 | Node 20 is end-of-life | P1-12 |
| SEC-12 | No security headers on static frontends | P1-13 |
| SEC-13 | OTP stored as plain SHA-256 | P0-2 |
| SEC-14 | Settlement QR has no single-use/amount binding | P1-15 |
| SEC-15 | No per-account login lockout | P0-2 |
| SEC-16 | Uploads validate declared MIME only | P1-13 |
| SEC-17 | Docker image ships source and dev dependencies | P1-13 |
| SEC-18 | `.env.example` defaults to production | P1-13 |
| SEC-19 | Production secrets committed in a tracked archive | P0-1 |

### 6.6 Customer problems (`CUSTOMER_EXPERIENCE.md` §8)

| # | Problem (short) | Closed by |
|---|---|---|
| 1 | Submitted ratings disappear | P1-5 (CQ-04) |
| 2 | Loyalty checkbox sends a boolean; door price is higher | P0-4 (CQ-03) |
| 3 | Promo validation 401s for an unauthenticated first-time guest | P1-4 |
| 4 | Anyone with a phone number can read a customer's orders/addresses/points | P0-2 (SEC-01) |
| 5 | Checkout and guest-modal identity edits are stale or not persisted | P1-4 (IN-04, IN-05) |
| 6 | Green "Pin set" shown outside the delivery radius | P1-4 |
| 7 | Store-config changes are not pushed to customer sockets | P1-5 (IN-01) |
| 8 | Sold-out visibility mismatch across Home, Menu and Search | P1-5 (CQ-07) |
| 9 | Product Detail route double-back and error-state gaps | P1-5 (CQ-06) |
| 10 | CartPanel has no drift/closed guard; duplicate saved addresses; Clear Saved Data leaves cart/search | P1-5 |
| 11 | Tracking and order-history edge cases (terminal states, `vehicleInfo`, OTP visibility, 50-order cap) | P1-5 (CQ-05, CQ-23) |
| 12 | Free-tier Render and optional Redis | P0-5 (PF-01, PF-11) |
| 13 | Idempotency protects same-session retries only | P1-4 |
| 14 | Checkout phone regex differs from sign-in | P1-4 (CQ-15) |

### 6.7 Already fixed — do not re-plan

`REVIEW_REPORT.md` Appendix A confirms these earlier audit items are done. They are listed so no package spends effort on them; this plan preserves them and adds regression tests where they touch a changed area.

| Item | Status | Evidence (identifier) |
|---|---|---|
| Customer OTP never renders | Fixed | `orders.controller.ts` `{ otp }` response; `TrackOrderScreen` parser |
| Rider creation 500 | Fixed | `users.service.ts` rider creation |
| Refresh race on reload | Fixed (single-flight); multi-tab remains CQ-13 | `apps/*/src/lib/api.ts` |
| Menu edit 100× prices | Fixed | `MenuPage.tsx` price conversion |
| READY 500 without Redis | Fixed | `orders.service.ts` READY path |
| Offline riders receive offers / payload mismatch | Fixed | `realtime.gateway.ts`, `riders.module.ts` |
| Rider FCM + background GPS | Partly fixed (no `google-services.json`, no device test) → P1-7 | IN-02 |
| Push tap + nested-route reload | Fixed | `apps/customer/src/lib/push.ts`, `vite.config.ts` |
| Throttler on WebSockets | Fixed | `common/http-throttler.guard.ts` |
| Unrecoverable order states | Mostly fixed (admin override, unassign, failed → ready) | `orders.controller.ts`, `order.state-machine.ts` |
| Socket CORS/reconnect | Fixed | `realtime.gateway.ts`, `AdminLayout.tsx` |
| Order-number cold start | Fixed | `orders.service.ts` counter bootstrap |
| Render free / static build | Partly fixed (root build; still free) → P0-5 | PF-01 |
| Passwordless takeover | Open by design → P0-2 | SEC-01 |
