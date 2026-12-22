---

## 6. Traceability matrix

Every finding from `REVIEW_REPORT.md` (87 IDs) and every customer problem from `CUSTOMER_EXPERIENCE.md` section 8 (#1–#14) appears exactly once below. Nothing is marked "won't fix": each ID is either closed by a package or already fixed at this commit. The "already fixed" table follows the matrix.

### 6.1 Code quality (CQ-01 … CQ-28)

| ID | Sev | Closed by | Note |
|---|---|---|---|
| CQ-01 | High | P1-03 | Admin settings payload matches the DTO. |
| CQ-02 | High | P1-03 | `maxUses` renamed to `usageLimit` everywhere. |
| CQ-03 | High | P1-04 | Numeric points + server quote. |
| CQ-04 | Medium | P1-11 | Read `order.rating`. |
| CQ-05 | Medium | P1-11 | Real page cursor. |
| CQ-06 | Medium | P1-11 | One back callback. |
| CQ-07 | Medium | P1-11 | Shared `isSoldOut`. |
| CQ-08 | Medium | P1-02 | Stock release never flips availability. |
| CQ-09 | Medium | P1-02 | Discrepancy shown from the order field. |
| CQ-10 | Medium | P1-02 | Promo consume/refund in the transaction. |
| CQ-11 | Critical | P1-02 | Transaction + outbox + reconciliation. |
| CQ-12 | Medium | P1-08 | Reset OTP attempts on re-dispatch. |
| CQ-13 | Medium | P2-08 | Cross-tab refresh lock. |
| CQ-14 | Low | P2-04 | Search rewrite removes the dead branch and the 50-customer cap. |
| CQ-15 | Medium | P1-01 | One normaliser and validator. |
| CQ-16 | Low | P2-10 | `ensureCounter()` simplified and documented. |
| CQ-17 | Low | P2-01 | Module files split. |
| CQ-18 | Low | P2-01 | Shared Zod schemas adopted (not deleted). |
| CQ-19 | Low | P2-08 | `packages/api-client`. |
| CQ-20 | Low | P2-08 | Dead deps/state removed or wired. |
| CQ-21 | Low | P2-01 | `any` budget enforced. |
| CQ-22 | Low | P0-01 | Committed `dist`/archive removed. |
| CQ-23 | Low | P2-01 | Duplicate route deleted; the rider `vehicleInfo` line is fixed in P1-11. |
| CQ-24 | Low | P2-10 | `deliveredAt` grouping + label. |
| CQ-25 | Medium | P2-02 | Real-Mongo integration specs. |
| CQ-26 | Medium | P2-02 | Lifecycle e2e. |
| CQ-27 | Low | P2-02 | Component tests + coverage gate. |
| CQ-28 | Low | P2-01 | Canonical names. |

### 6.2 Structure (ST-01 … ST-11)

| ID | Sev | Closed by | Note |
|---|---|---|---|
| ST-01 | Medium | P2-07 | Regenerate `PROJECT.md`; review Appendix A is the truth for older items. |
| ST-02 | Medium | P2-07 | Staging environment + promotion path. |
| ST-03 | Medium | P2-01 | Shared contract. |
| ST-04 | High | P1-07 | `google-services.json` via CI secret + build check. |
| ST-05 | Medium | P2-07 | One env schema, legacy keys removed. |
| ST-06 | Low | P2-07 | README. |
| ST-07 | Low | P2-07 | `.nvmrc`, `.prettierrc`, per-package test deps. |
| ST-08 | Low | P0-01 | Archive removed. |
| ST-09 | Low | P2-07 | Barrel formatted, static assets added. |
| ST-10 | Low | P2-07 | `migrate-mongo` ledger. |
| ST-11 | High | P1-03 | 15 km hard cap + test. |

### 6.3 Cross-app integration (IN-01 … IN-13)

| ID | Sev | Closed by | Note |
|---|---|---|---|
| IN-01 | Medium | P1-08 | Store config broadcast to customers. |
| IN-02 | High | P1-07 | Native push tested on devices. |
| IN-03 | Medium | P1-08 | One offer TTL from the server. |
| IN-04 | Medium | P1-10 | Name persisted before ordering. |
| IN-05 | Medium | P1-10 | Order built from the authenticated user. |
| IN-06 | Low | P1-08 | Dedicated `delivery:unassigned`. |
| IN-07 | Medium | P1-09 | Exceptions column. |
| IN-08 | Medium | P1-09 | Server-side active query. |
| IN-09 | Low | P1-08 | One customer socket. |
| IN-10 | Medium | P1-08 | Presence heartbeat + auto-offline. |
| IN-11 | Medium | P1-08 | Polling fallback enabled. |
| IN-12 | Low | P2-09 | Web push + offline shell. |
| IN-13 | Low | P1-08 | Push deep links to tracking. |

### 6.4 Performance (PF-01 … PF-16)

| ID | Sev | Closed by | Note |
|---|---|---|---|
| PF-01 | High | P1-06 | Always-on paid instance. |
| PF-02 | Medium | P2-03 | Lazy routes and maps. |
| PF-03 | Medium | P1-08 | Fit bounds once. |
| PF-04 | Medium | P2-04 | Atlas Search or documented alternative. |
| PF-05 | Medium | P2-03 | Menu cache. |
| PF-06 | Medium | P2-03 | Projections + light board DTO. |
| PF-07 | Low | P2-03 | `bulkWrite` stock. |
| PF-08 | Low | P2-03 | Cross-instance config invalidation. |
| PF-09 | Low | P2-03 | Redis throttler storage. |
| PF-10 | Low | P2-03 | Prune location map. |
| PF-11 | Medium | P1-06 | Paid Redis. |
| PF-12 | Medium | P2-03 | Local fonts, splash on ready, lazy maps. |
| PF-13 | Medium | P2-05 | Load tests + budgets. |
| PF-14 | Low | P2-03 | Secondary port removed. |
| PF-15 | Medium | P1-06 + P2-03 | Region first, then round-trip cuts and histograms. |
| PF-16 | Low | P2-03 | Batched fleet, room leave, join throttle. |

### 6.5 Security (SEC-01 … SEC-19)

| ID | Sev | Closed by | Note |
|---|---|---|---|
| SEC-01 | Critical | P1-01 | Verified identity on new devices + limited guest. |
| SEC-02 | High | P1-05 | Password reset/change. |
| SEC-03 | High | P1-06 | Atlas backups + restore drill. |
| SEC-04 | High | P1-06 + P2-06 | Uptime first, full observability next. |
| SEC-05 | Medium | P1-05 | Self/last-admin guard. |
| SEC-06 | Medium | P1-05 | Family revocation on reuse. |
| SEC-07 | Medium | P1-05 | `SETTLEMENT_QR_SECRET`. |
| SEC-08 | Medium | P1-04 | Implicit conversion removed. |
| SEC-09 | Medium | P1-05 | `AuditLog`. |
| SEC-10 | Medium | P2-07 | Audit, Dependabot, CodeQL, gitleaks, Docker build. |
| SEC-11 | Medium | P2-07 | Node 24 LTS (22 fallback). |
| SEC-12 | Medium | P2-07 | Static security headers. |
| SEC-13 | Low | P1-05 | HMAC + pepper. |
| SEC-14 | Low | P1-05 | QR `jti` single use. |
| SEC-15 | Low | P1-05 | Identifier lockout. |
| SEC-16 | Low | P1-05 | Magic-byte validation. |
| SEC-17 | Low | P2-07 | Production-only Docker image. |
| SEC-18 | Low | P2-07 | `.env.example` defaults fixed. |
| SEC-19 | Critical | P0-01 | Rotate, purge, scan. |

### 6.6 Customer problems (#1 … #14)

| # | Problem | Closed by | Note |
|---|---|---|---|
| 1 | Submitted ratings disappear | P1-11 | CQ-04 |
| 2 | Loyalty checkbox redeems one point | P1-04 | CQ-03 + server quote |
| 3 | Promo validation fails for a first-time guest | P1-04 | Inline sign-in before validate |
| 4 | Anyone with a phone number can read another customer's orders | P1-01 | SEC-01 |
| 5 | Checkout name/modal identity mismatches | P1-10 | IN-04, IN-05 |
| 6 | Green "Pin set" outside the radius | P1-10 | Immediate radius check |
| 7 | Store changes never pushed to customers | P1-08 | IN-01 |
| 8 | Sold-out visibility mismatches | P1-11 | CQ-07 |
| 9 | Product detail double back + no retry | P1-11 | CQ-06 + error state |
| 10 | CartPanel guard, duplicate addresses, Clear Saved Data | P1-10 | |
| 11 | Tracking/history edge cases | P1-11 | CQ-05, CQ-23 (UI), TrackOrder items |
| 12 | Free-tier Render sleeps | P1-06 | PF-01 |
| 13 | Idempotency only in the same session | P1-10 | sessionStorage key + server guard |
| 14 | Checkout phone regex rejects valid numbers | P1-01 | CQ-15 |

### 6.7 Already fixed at this commit (do not re-plan)

These were verified in the code or are stated with evidence in `REVIEW_REPORT.md` Appendix A. Older `AUDIT_AND_ROADMAP.md` IDs (C1–C8, H1…) are only listed here.

| Old item | Status | Evidence |
|---|---|---|
| C1 customer OTP never renders | Fixed | `apps/api/src/modules/orders/orders.controller.ts` returns `{ otp }`; `TrackOrderScreen.tsx` parses it. |
| C2 rider creation 500 | Fixed | `apps/api/src/modules/users/users.service.ts` keeps `fixedSalaryPaisa` only in `$set`. |
| C3 refresh race on reload | Fixed (multi-tab remains CQ-13) | Single-flight in `apps/*/src/lib/api.ts`. |
| C4 menu edit 100× prices | Fixed | `apps/admin/src/pages/MenuPage.tsx`. |
| C5 READY 500 without Redis | Fixed | `orders.service.ts` guards the dispatch queue. |
| C6 offline riders get offers / payload mismatch | Fixed | Gateway online check; rider dashboard fields. |
| C7 rider FCM + background GPS | Partly fixed | Code and permissions exist; `google-services.json` and device testing remain (IN-02, ST-04). |
| C8 push tap + nested-route reload | Fixed | `apps/customer/src/lib/push.ts`; `vite.config.ts` base. |
| H1 Throttler on WebSockets | Fixed | `apps/api/src/common/http-throttler.guard.ts`. |
| H5 unrecoverable order states | Mostly fixed | Admin override, unassign, failed → ready endpoints exist. |
| H7 socket CORS/reconnect | Fixed | Gateway CORS; admin reconnect handling. |
| H9 order-number cold start | Fixed | Counter bootstrap + retry. |
| H10 Render free / static build | Partly fixed | Static builds fixed; free plan remains (PF-01). |
