## 6. Traceability matrix

Every finding ID from `REVIEW_REPORT.md` and every customer problem from `CUSTOMER_EXPERIENCE.md` §8 appears exactly once below. "Planned" means a work package closes it; no item is marked "won't fix". The severity column is the review's own severity.

### 6.1 Code quality (CQ-01 … CQ-28)

| ID | Sev | Status | Work package | What closes it |
|---|---|---|---|---|
| CQ-01 | High | Planned | WP-1.4 | Remove the unknown `otpVerificationRequired` field from the settings payload; controller test with the real pipe |
| CQ-02 | High | Planned | WP-1.2 | Rename the promo form and table to `usageLimit` on both sides |
| CQ-03 | High | Planned | WP-1.3 | Send numeric points; remove implicit conversion; show the server quote |
| CQ-04 | Medium | Planned | WP-1.7 | Read `order.rating.*` and hide the form after submit |
| CQ-05 | Medium | Planned | WP-1.7 | Real page cursor at the server's 50-item page size |
| CQ-06 | Medium | Planned | WP-1.7 | One navigation callback from the product page |
| CQ-07 | Medium | Planned | WP-1.6 | Shared `isSoldOut` helper in every menu surface |
| CQ-08 | Medium | Planned | WP-1.6 | `autoSoldOut` flag so releaseStock never re-enables a staff-disabled item |
| CQ-09 | Medium | Planned | WP-1.1 | Read the top-level discrepancy and show expected vs collected |
| CQ-10 | Medium | Planned | WP-1.2 | Consume in the order transaction, enforce per-user limit, refund on cancel |
| CQ-11 | **Critical** | Planned | WP-1.1 | Transaction + outbox + reconciliation + failure-injection test |
| CQ-12 | Medium | Planned | WP-1.9 | Reset attempts and rotate OTP on re-dispatch |
| CQ-13 | Medium | Planned | WP-1.18 | BroadcastChannel lock + 10 s server grace window |
| CQ-14 | Low | Planned | WP-1.14 | Remove the dead branch; denormalise phone/name for order search |
| CQ-15 | Medium | Planned | WP-0.4 | One phone normaliser across checkout, modal and API |
| CQ-16 | Low | Planned | WP-2.7 | One documented `ensureCounter()` invariant |
| CQ-17 | Low | Planned | WP-1.16 | Split the three bundle modules into Nest-standard files |
| CQ-18 | Low | Planned | WP-1.16 | Zod adopted for socket payloads; unused REST schemas deleted |
| CQ-19 | Low | Planned | WP-2.7 | Shared `packages/api-client` for refresh/socket plumbing |
| CQ-20 | Low | Planned | WP-2.7 | Remove dead deps/state, or wire them |
| CQ-21 | Low | Planned | WP-1.16 | `no-explicit-any` error with a budget, typed socket payloads |
| CQ-22 | Low | Planned | WP-0.1 | Untrack `dist` and the archive, extend `.dockerignore` |
| CQ-23 | Low | Planned | WP-1.7, WP-1.16 | Remove the phantom `vehicleInfo` line; delete the duplicate menu route |
| CQ-24 | Low | Planned | WP-1.13 | `deliveredAt` grouping; correct the rider week label |
| CQ-25 | Medium | Planned | WP-1.17 | `mongodb-memory-server` integration tests for the four money paths |
| CQ-26 | Medium | Planned | WP-1.17 | One full order-lifecycle e2e with real persistence |
| CQ-27 | Low | Planned | WP-1.17 | Checkout/tracking component tests + coverage gate |
| CQ-28 | Low | Planned | WP-1.2, WP-1.16 | Canonical `usageLimit` and rider-location event names; module split |

### 6.2 Structure (ST-01 … ST-11)

| ID | Sev | Status | Work package | What closes it |
|---|---|---|---|---|
| ST-01 | Medium | Planned | WP-2.2 | Regenerate PROJECT.md; mark the audit historical |
| ST-02 | Medium | Planned | WP-2.1 | Staging API/sites with separate Mongo and Redis |
| ST-03 | Medium | Planned | WP-1.16 | OpenAPI document + generated typed client |
| ST-04 | High | Planned | WP-1.11 | `google-services.json` via CI, build fails when missing |
| ST-05 | Medium | Planned | WP-2.2 | One env schema per app; remove Lahore/legacy values |
| ST-06 | Low | Planned | WP-2.2 | README (and a license decision) |
| ST-07 | Low | Planned | WP-2.2 | `.nvmrc`, `.prettierrc`, per-package test deps |
| ST-08 | Low | Planned | WP-0.1 | Archive removed from version control |
| ST-09 | Low | Planned | WP-2.2 | Format the UI barrel; favicon/manifest/robots |
| ST-10 | Low | Planned | WP-2.1 | `migrate-mongo` with a ledger and up/down scripts |
| ST-11 | High | Planned | WP-1.4 | Radius DTO clamped to 15 km; admin shows the pinned value |

### 6.3 Cross-app integration (IN-01 … IN-13)

| ID | Sev | Status | Work package | What closes it |
|---|---|---|---|---|
| IN-01 | Medium | Planned | WP-1.12 | Emit store config to a customers room/all sockets |
| IN-02 | High | Planned | WP-1.11 | FCM configured in the APK and verified on a device |
| IN-03 | Medium | Planned | WP-1.9 | Server `expiresAt` drives the rider countdown |
| IN-04 | Medium | Planned | WP-1.5 | `PATCH /users/me` before the order |
| IN-05 | Medium | Planned | WP-1.5 | Rebuild the payload from the authenticated modal result |
| IN-06 | Low | Planned | WP-1.8 | Dedicated `delivery:unassigned` event |
| IN-07 | Medium | Planned | WP-1.13 | Exceptions column for failed/rejected/stale orders |
| IN-08 | Medium | Planned | WP-1.13 | Per-status server query instead of newest 100 |
| IN-09 | Low | Planned | WP-1.8 | One app-level customer socket |
| IN-10 | Medium | Planned | WP-1.9 | Heartbeat + auto-offline sweep |
| IN-11 | Medium | Planned | WP-1.10 | Remove the server WebSocket-only restriction |
| IN-12 | Low | Planned | WP-2.5 | Service worker + web push for the customer web app |
| IN-13 | Low | Planned | WP-1.8 | Push deep-links to the tracking screen |

### 6.4 Performance (PF-01 … PF-16)

| ID | Sev | Status | Work package | What closes it |
|---|---|---|---|---|
| PF-01 | High | Planned | WP-1.12 | Always-on paid API instance |
| PF-02 | Medium | Planned | WP-1.15 | Lazy routes/maps |
| PF-03 | Medium | Planned | WP-1.8 | Fit bounds once; update the marker only |
| PF-04 | Medium | Planned | WP-1.14 | Atlas Search autocomplete; indexes proven with explain |
| PF-05 | Medium | Planned | WP-1.14 | Menu Redis cache + ETag |
| PF-06 | Medium | Planned | WP-1.13 | Light board projection + 15 s poll |
| PF-07 | Low | Planned | WP-1.14 | One `bulkWrite` for stock |
| PF-08 | Low | Planned | WP-1.12 | Redis invalidation channel |
| PF-09 | Low | Planned | WP-1.12 | Redis-backed throttler storage |
| PF-10 | Low | Planned | WP-1.10 | Prune the location map on write |
| PF-11 | Medium | Planned | WP-1.12 | Paid Redis tier |
| PF-12 | Medium | Planned | WP-1.15 | Local font, splash on ready, lazy maps |
| PF-13 | Medium | Planned | WP-2.4 | k6 scenarios + CI budgets |
| PF-14 | Low | Planned | WP-2.3 | Remove the secondary HTTP port |
| PF-15 | Medium | Planned | WP-1.14 | One region, fewer round trips, p95 histograms |
| PF-16 | Low | Planned | WP-1.10 | Batched fleet emits, leave rooms, throttled join |

### 6.5 Security and production readiness (SEC-01 … SEC-19)

| ID | Sev | Status | Work package | What closes it |
|---|---|---|---|---|
| SEC-01 | **Critical** | Planned | WP-0.4 | OTP/PIN for returning phones on new devices; limited first-order guest path |
| SEC-02 | High | Planned | WP-0.3 | Change-password + forgot/reset-password |
| SEC-03 | High | Planned | WP-1.12 | Atlas backups + nightly dump + restore drill |
| SEC-04 | High | Planned | WP-1.12 | Sentry, pino/request IDs, uptime alert, metrics |
| SEC-05 | Medium | Planned | WP-0.3 | Self-suspension and last-admin guards |
| SEC-06 | Medium | Planned | WP-0.3 | Token family + reuse detection |
| SEC-07 | Medium | Planned | WP-0.5 | Separate `SETTLEMENT_QR_SECRET` |
| SEC-08 | Medium | Planned | WP-1.3 | Remove implicit conversion; explicit `@Type` |
| SEC-09 | Medium | Planned | WP-2.6 | Append-only audit log |
| SEC-10 | Medium | Planned | WP-0.2 | Audit, Dependabot, CodeQL, gitleaks, Docker build in CI |
| SEC-11 | Medium | Planned | WP-2.3 | Node 24 LTS everywhere |
| SEC-12 | Medium | Planned | WP-2.3 | CSP/HSTS/X-Frame-Options on static sites |
| SEC-13 | Low | Planned | WP-0.5 | HMAC pepper for OTP hashes |
| SEC-14 | Low | Planned | WP-0.5 | QR nonce, single use, bound to amount |
| SEC-15 | Low | Planned | WP-0.3 | Per-identifier exponential backoff |
| SEC-16 | Low | Planned | WP-2.3 | Magic-byte upload validation |
| SEC-17 | Low | Planned | WP-2.3 | Production-only pruned Docker image |
| SEC-18 | Low | Planned | WP-2.3 | Development default in `.env.example` |
| SEC-19 | **Critical** | Planned | WP-0.1 | Purge archive, rotate every key, scan for secrets |

### 6.6 Customer problems (#1 … #14)

| # | Problem (short) | Closes in | How |
|---|---|---|---|
| #1 | Submitted ratings disappear | WP-1.7 | Read `order.rating.*`; hide the form once rated |
| #2 | Loyalty checkbox sends a boolean | WP-1.3 | Numeric points + server quote |
| #3 | Promo validate fails for unauthenticated guests | WP-1.2 | Sign-in prompt before Apply |
| #4 | Phone-number privacy exposure | WP-0.4 | Device trust + OTP for returning phones |
| #5 | Checkout identity edits are lost/overwritten | WP-1.5 | Persist name; rebuild payload from the modal user |
| #6 | Green "Pin set" outside the radius | WP-1.5 | Radius check inside `setCoordinates` |
| #7 | Store config not pushed to customers | WP-1.12 | Emit to customers; Redis invalidation |
| #8 | Sold-out visibility mismatch | WP-1.6 | Shared `isSoldOut`; consistent search/home |
| #9 | Product page double-back and error states | WP-1.7 | One callback; retry on network error |
| #10 | CartPanel guard, duplicate addresses, Clear Saved Data | WP-1.5, WP-1.6 | Sync check + store-closed guard; address upsert; clear all keys |
| #11 | Tracking/history edge cases | WP-1.7, WP-1.8 | Pagination, REJECTED terminal, phone link, vehicle line, single socket |
| #12 | Free-tier Render and optional Redis | WP-1.12 | Always-on API + paid Redis |
| #13 | Idempotency only within a session | WP-1.5 | Key persisted by payload hash in `sessionStorage` |
| #14 | Checkout phone regex rejects valid formats | WP-0.4 | Shared normaliser/validator |

**Coverage check:** 28 CQ + 11 ST + 13 IN + 16 PF + 19 SEC = 87 finding IDs, all present; 14 customer problems, all present.
