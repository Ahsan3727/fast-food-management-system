---

## 6. Traceability matrix

Every ID from `REVIEW_REPORT.md` and every problem from `CUSTOMER_EXPERIENCE.md` §8 is listed below. **Status: 87/87 review findings and 14/14 customer problems are assigned to a work package.** No finding is marked "won't fix"; where this plan deliberately chooses a different remedy from the review's suggestion, the choice is explained in §6.8.

### 6.1 Code quality (CQ)

| ID | Sev | Closed by | What a re-reviewer will see |
|---|---|---|---|
| CQ-01 | High | P1-04 | Admin settings save returns 200 for every field; `otpVerificationRequired` is derived, not posted; controller test with the real pipe. |
| CQ-02 | High | P1-05 | Admin creates a capped promo; table shows `usedCount / usageLimit`; promos controller test. |
| CQ-03 | High | P1-07 | Checkout sends a numeric point count; the server quote equals the created total; `redeemPoints: true` returns 400. |
| CQ-04 | Medium | P1-20 | Order detail reads `order.rating.*` and shows the submitted stars read-only. |
| CQ-05 | Medium | P1-20 | Real page cursor; 120 past orders reachable. |
| CQ-06 | Medium | P1-20 | One back callback; single navigation on add. |
| CQ-07 | Medium | P1-20 | Shared `isSoldOut` helper used by menu/home/search components. |
| CQ-08 | Medium | P1-20 | `releaseStock` no longer re-enables a staff-disabled item. |
| CQ-09 | Medium | P1-03 | Admin drawer reads `order.cashDiscrepancyPaisa` and shows expected vs collected. |
| CQ-10 | Medium | P1-06 | Promo redemption is transactional and refunded; concurrency test. |
| CQ-11 | **Critical** | P1-03 | Delivery transaction; crash-injection test proves no delivered order without its ledger entry. |
| CQ-12 | Medium | P1-14 | Re-dispatch resets attempts and rotates the OTP; test proves the old code fails. |
| CQ-13 | Medium | P2-06 | Cross-tab refresh lock; two-tab test stays logged in. |
| CQ-14 | Low | P2-05 | Dead branch removed; phone/name search paginated or denormalised. |
| CQ-15 | Medium | P1-02 | One shared validator with a 12-case vector file across three layers. |
| CQ-16 | Low | P2-05 | One idempotent `ensureCounter()` with a documented invariant. |
| CQ-17 | Low | P2-05 | `riders/`, `app-config/`, `promos/` split into schema/service/controller/dto; order DTOs in `orders.dto.ts`. |
| CQ-18 | Low | P2-01 | Shared Zod schemas adopted at the frontend boundary (or deleted if not; decision: adopt). |
| CQ-19 | Low | P2-06 | Shared `packages/api-client`; each app `api.ts` < 80 lines. |
| CQ-20 | Low | P2-06 | Dead deps removed; pino used by the logger; `bootStatus` gated or removed. |
| CQ-21 | Low | P2-06 | `no-explicit-any` enabled with a ratcheting budget enforced in CI. |
| CQ-22 | Low | P0-02 | `dist` untracked; a CI guard fails if it returns. |
| CQ-23 | Low | P2-05 | Phantom `vehicleInfo` line removed; duplicate menu route deleted. |
| CQ-24 | Low | P2-05 | Revenue grouped by `deliveredAt`; week label fixed. |
| CQ-25 | Medium | P1-19 | Real-Mongo integration specs for claim, OTP cap, settlement, finalisation. |
| CQ-26 | Medium | P1-19 | One full lifecycle e2e in CI. |
| CQ-27 | Low | P2-07 | Checkout/tracking/board/rider tests + coverage gate in CI. |
| CQ-28 | Low | P2-01 | Naming glossary; canonical `usageLimit`; renamed socket events; duplicate route gone. |

### 6.2 Structure (ST)

| ID | Sev | Closed by | Evidence |
|---|---|---|---|
| ST-01 | Medium | P2-08 | `PROJECT.md`/audit regenerated from HEAD; doc check in CI. |
| ST-02 | Medium | P1-11 | Staging API/DB/Redis/sites; promotion path documented. |
| ST-03 | Medium | P2-01 | `openapi.json` + generated client; CI drift check. |
| ST-04 | High | P1-12 | `google-services.json` via CI secret; the build fails if push is expected and skipped. |
| ST-05 | Medium | P1-23 | One env schema; repo-root env resolution; legacy Lahore values removed. |
| ST-06 | Low | P2-08 | `README.md`; `LICENSE` decision recorded. |
| ST-07 | Low | P2-08 | `.nvmrc`, `.prettierrc`, per-package test deps. |
| ST-08 | Low | P0-02 | Archive and `dist` untracked. |
| ST-09 | Low | P2-08 | Formatted UI barrel; favicon/manifest/robots in each web app. |
| ST-10 | Low | P2-08 | `migrate-mongo` ledger; existing scripts ported; run in deploy. |
| ST-11 | High | P1-04 | DTO `@Max(15)`, service clamp, disabled admin field, 16 km rejected test. |

### 6.3 Integration (IN)

| ID | Sev | Closed by | Evidence |
|---|---|---|---|
| IN-01 | Medium | P1-18 | Customers join a `customers` room; store config event delivered; test. |
| IN-02 | High | P1-12 | Push received with the app killed; background GPS verified on named devices. |
| IN-03 | Medium | P1-14 | One 45 s TTL from `shared-types`; sheet counts from `expiresAt`. |
| IN-04 | Medium | P1-16 | `PATCH /users/me` before ordering; name survives reload. |
| IN-05 | Medium | P1-16 | Modal returns the authenticated user; payload rebuilt. |
| IN-06 | Low | P1-14 | `delivery:unassigned` event instead of a false CANCELLED. |
| IN-07 | Medium | P1-17 | Exceptions column with actions. |
| IN-08 | Medium | P1-17 | `GET /orders/active` per-status query; old stuck orders stay visible. |
| IN-09 | Low | P1-15 | One app-level customer socket; 100 mount/unmount room test. |
| IN-10 | Medium | P1-14 | Heartbeat + 3-minute auto-offline job; test. |
| IN-11 | Medium | P1-14 | Server transport restriction removed; polling fallback test. |
| IN-12 | Low | P2-09 | Service worker + web push with the tab closed. |
| IN-13 | Low | P1-15 | Active-order push deep-links to `/orders/:id/track`. |

### 6.4 Performance (PF)

| ID | Sev | Closed by | Evidence |
|---|---|---|---|
| PF-01 | High | P1-08 | Always-on plan; 24 h idle test has no cold start. |
| PF-02 | Medium | P1-22 | Lazy map routes; bundle budget; maps not preloaded. |
| PF-03 | Medium | P1-22 | Fit bounds once on load; rider marker updates only. |
| PF-04 | Medium | P2-03 | Atlas Search indexes + regex fallback; search p95 budget. |
| PF-05 | Medium | P2-03 | Redis menu cache 60 s + invalidation; hit ratio ≥ 90%. |
| PF-06 | Medium | P2-03 | Projections and board DTO; payload ≤ 50 KB. |
| PF-07 | Low | P2-03 | One stock `bulkWrite` with compensating release. |
| PF-08 | Low | P2-03 | Redis pub/sub invalidation of the app-config cache. |
| PF-09 | Low | P2-03 | Throttler Redis storage when available. |
| PF-10 | Low | P2-03 | `memoryLocations` pruned on write with a max size. |
| PF-11 | Medium | P1-08 | Paid Redis tier; polling tuning kept. |
| PF-12 | Medium | P1-22 | Local fonts; splash hidden on ready; maps lazy. |
| PF-13 | Medium | P2-04 | k6 scripts + Lighthouse budgets enforced nightly. |
| PF-14 | Low | P1-23 | Secondary listener removed. |
| PF-15 | Medium | P1-08 | Region table; pre-check aggregation; kitchen counter; histograms; ≤ 12 round trips after P2-03. |
| PF-16 | Low | P2-03 | Batched fleet snapshot, `leave:order`, throttled join, socket load test. |

### 6.5 Security (SEC)

| ID | Sev | Closed by | Evidence |
|---|---|---|---|
| SEC-01 | **Critical** | P1-01 | OTP on untrusted devices; scoped guest tokens; device-trust tests. |
| SEC-02 | High | P1-13 | Change/reset password with token revocation; UI. |
| SEC-03 | High | P1-09 | Atlas PITR + monthly dump + dated restore drill. |
| SEC-04 | High | P1-10 | Sentry, pino request IDs, uptime check, alert drill. |
| SEC-05 | Medium | P1-13 | Self-suspension and last-admin suspension rejected. |
| SEC-06 | Medium | P1-13 | Token family revoked on reuse; security event logged. |
| SEC-07 | Medium | P2-02 | Separate settlement key with a previous-key overlap. |
| SEC-08 | Medium | P1-07 | Implicit conversion removed; explicit `@Type` decorators. |
| SEC-09 | Medium | P2-02 | Append-only audit log + admin UI. |
| SEC-10 | Medium | P2-02 | Audit, Dependabot, CodeQL, gitleaks, Docker build in CI. |
| SEC-11 | Medium | P2-02 | Node 24 LTS across Docker/CI/engines. |
| SEC-12 | Medium | P2-02 | CSP/HSTS/frame/referrer/permissions headers; grade A. |
| SEC-13 | Low | P2-02 | HMAC + pepper for OTP at rest. |
| SEC-14 | Low | P2-02 | QR `jti` single-use bound to the outstanding amount. |
| SEC-15 | Low | P2-02 | Per-identifier exponential lockout. |
| SEC-16 | Low | P2-02 | Magic-byte upload validation. |
| SEC-17 | Low | P2-02 | Production-only runtime image. |
| SEC-18 | Low | P1-23 | Example defaults to development. |
| SEC-19 | **Critical** | P0-01 | Archive purged from history; all keys rotated; gitleaks green. |

### 6.6 Customer problems (`CUSTOMER_EXPERIENCE.md` §8)

| # | Problem | Closed by | What the customer gets |
|---|---|---|---|
| CE #1 | Submitted ratings disappear | P1-20 | Stars stay visible; no 409 on a second tap. |
| CE #2 | Loyalty boolean redeems 1 point | P1-07 | The previewed discount is the discount. |
| CE #3 | Promo preview 401 for guests | P1-05 | Apply opens sign-in and then validates. |
| CE #4 | Phone-number privacy exposure | P1-01 | OTP on a new device; scoped guest token. |
| CE #5 | Checkout identity mismatches | P1-16 | The name/phone used is the name/phone stored. |
| CE #6 | Green pin outside radius | P1-16 | Red warning and disabled submit before pressing. |
| CE #7 | Store settings not pushed | P1-18 | Closed/busy updates arrive live. |
| CE #8 | Sold-out visibility mismatches | P1-20 | Consistent chips and disabled add with a reason. |
| CE #9 | Product Detail double back | P1-20 | One back, plus Retry on error. |
| CE #10 | CartPanel guard, address duplicates, Clear Saved Data | P1-16 | Same guards as the cart; upsert addresses; honest clear labels. |
| CE #11 | Tracking & history edge cases | P1-15 (tracking), P1-20 (history) | Terminal reasons, staleness label, real pagination. |
| CE #12 | Free-tier hosting and optional Redis | P1-08 | Always-on API, paid Redis, documented region. |
| CE #13 | Idempotency same-session only | P1-21 | Reload-safe retry; exactly one order. |
| CE #14 | Checkout phone regex | P1-02 | One validator everywhere. |

**Phase 3 packages.** P3-01..P3-05 close no review finding: they are the business "later" items (online payments behind an abstraction) and the market-leading improvements the review's technology table recommends evaluating after launch. They are listed in §5 and deliberately excluded from the 10/10 gate, which Phase 0–2 satisfies.

### 6.7 Already fixed at the reviewed commit — do not re-plan

From the review's Appendix A, verified against the code on disk; these are **not** in any work package.

| Earlier item | Status | Evidence in the current code |
|---|---|---|
| Customer OTP never renders (type mismatch) | Fixed | `orders.controller.ts` returns `{ otp }`; `TrackOrderScreen` parses string or object including READY. |
| Rider creation 500 (`$setOnInsert` conflict) | Fixed | `users.service.ts` `createStaff`. |
| Refresh race on reload | Fixed (single-flight); multi-tab remains | `apps/*/src/lib/api.ts`; the remaining part is CQ-13 → P2-06. |
| Menu edit 100× prices | Fixed | `apps/admin/src/pages/MenuPage.tsx` divides sizes/add-ons on open and multiplies once on save. |
| READY 500 without Redis | Fixed | `handlePostTransition` wraps `dispatchQueue.add` in try/catch. |
| Offline riders receiving offers / payload mismatch | Fixed | Gateway checks `isOnline`; `riders.module.ts` DTO; rider dashboard maps the API fields. |
| Rider FCM + background GPS | Partly fixed | Code and manifest permissions exist; no `google-services.json` or device test → P1-12. |
| Push tap + nested-route reload | Fixed | `push.ts` deep links; Vite base corrected. |
| Throttler on WebSockets | Fixed | `common/http-throttler.guard.ts`. |
| Unrecoverable order states | Mostly fixed | Admin override/unassign/failed→ready endpoints exist; the OTP counter reset is CQ-12 → P1-14. |
| Socket CORS/reconnect | Fixed | Gateway `allowRequest`; admin reconnect handling. |
| Order-number cold start | Fixed | `ensureCounter`-style recovery loop in `orders.service.ts` (simplification is CQ-16 → P2-05). |
| Render free / static build | Partly fixed | Root builds work; still `plan: free` → PF-01 → P1-08. |
| Passwordless takeover | Open by design | → SEC-01 → P1-01. |

### 6.8 Where this plan deliberately differs from a review suggestion

| Finding | Review suggested | This plan | Why |
|---|---|---|---|
| CQ-01 | Add `otpVerificationRequired` to the DTO **or** remove it | Remove it and show it read-only | The value is derived from provider configuration (`isOtpRequired()`); storing it would create a second source of truth that can disagree with reality. |
| SEC-01 | Enable SMS/WhatsApp OTP by default for returning customers | Device trust + OTP only on a new device; scoped guest token for the first order | Same security outcome, much lower conversion cost; the owner can choose "OTP always" in §11. |
| CQ-13 | Server-side grace window returning the rotated token | Client-side cross-tab lock | A server grace window would require storing a raw replacement token; the client lock has no such exposure. |
| CQ-18 | Adopt the Zod schemas or delete them | Adopt at the frontend boundary | One source of validation for forms without rewriting the API's class-validator DTOs. |
| PF-04 | Atlas Search **or** `$text` with documented semantics | Atlas Search with a regex fallback | `$text` loses substring matches ("chick" → "Chicken") and category-name matches, which customers rely on. |
| PF-15 | Move all three services to Mumbai if possible | Phase 1: Render Singapore with everything co-located; move only if the measured budget fails | Render has no Mumbai region; a measured move avoids a migration on day one. Cost and latency numbers are in §11. |
| SEC-14 | Nonce or bind to the amount | Both: a single-use `jti` and an amount hash | Replay and amount-substitution are two different attacks. |
| CQ-22 / ST-08 | Remove the archive and `dist` from git | Same, and split into P0-01 (history + rotation) and P0-02 (untrack `dist`) | The zip purge is part of the secret incident and needs the maintenance window; `dist` is a separate mechanical change. |

