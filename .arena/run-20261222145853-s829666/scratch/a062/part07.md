
---

## 6. Traceability matrix

Every ID from the review is listed. Count check: CQ 28 + ST 11 + IN 13 + PF 16 + SEC 19 = **87 findings**, plus customer problems **#1–#14**. No ID is missing and none is left without a decision. "Already fixed" items from the older audit are listed separately at the end so nobody re-plans them.

### 6.1 Code quality (CQ)

| ID | Package | Status |
|---|---|---|
| CQ-01 | `P1-02` | Planned |
| CQ-02 | `P1-03` | Planned |
| CQ-03 | `P1-04` | Planned |
| CQ-04 | `P2-01` | Planned |
| CQ-05 | `P2-01` | Planned |
| CQ-06 | `P2-01` | Planned |
| CQ-07 | `P2-01` | Planned |
| CQ-08 | `P2-01` | Planned |
| CQ-09 | `P1-01` | Planned |
| CQ-10 | `P1-03` | Planned |
| CQ-11 | `P1-01` | Planned (Critical) |
| CQ-12 | `P1-09` | Planned |
| CQ-13 | `P2-02` | Planned |
| CQ-14 | `P2-07` | Planned |
| CQ-15 | `P1-10` | Planned |
| CQ-16 | `P2-07` | Planned |
| CQ-17 | `P2-07` | Planned |
| CQ-18 | `P1-12` | Planned (adopt or delete Zod) |
| CQ-19 | `P2-07` | Planned |
| CQ-20 | `P2-07` | Planned |
| CQ-21 | `P2-07` | Planned |
| CQ-22 | `P0-01` | Planned |
| CQ-23 | `P2-07` | Planned |
| CQ-24 | `P2-09` | Planned |
| CQ-25 | `P2-05` | Planned |
| CQ-26 | `P2-05` | Planned |
| CQ-27 | `P2-05` | Planned |
| CQ-28 | `P1-12` (naming) + `P2-07` (module split) | Planned |

### 6.2 Structure (ST)

| ID | Package | Status |
|---|---|---|
| ST-01 | `P2-08` | Planned |
| ST-02 | `P2-06` | Planned |
| ST-03 | `P1-12` | Planned |
| ST-04 | `P1-07` | Planned (High) |
| ST-05 | `P2-06` | Planned |
| ST-06 | `P2-08` | Planned |
| ST-07 | `P2-08` | Planned |
| ST-08 | `P0-01` | Planned |
| ST-09 | `P2-08` | Planned |
| ST-10 | `P2-08` | Planned |
| ST-11 | `P1-02` | Planned (High; business rule pinned) |

### 6.3 Integration between apps (IN)

| ID | Package | Status |
|---|---|---|
| IN-01 | `P2-01` | Planned |
| IN-02 | `P1-07` | Planned (High) |
| IN-03 | `P1-09` | Planned |
| IN-04 | `P1-10` | Planned |
| IN-05 | `P1-10` | Planned |
| IN-06 | `P1-09` | Planned |
| IN-07 | `P2-03` | Planned |
| IN-08 | `P2-03` | Planned |
| IN-09 | `P2-02` | Planned |
| IN-10 | `P1-09` | Planned |
| IN-11 | `P1-09` | Planned |
| IN-12 | `P3-03` | Planned (Phase 3) |
| IN-13 | `P1-07` | Planned |

### 6.4 Performance (PF)

| ID | Package | Status |
|---|---|---|
| PF-01 | `P1-05` | Planned (High) |
| PF-02 | `P2-04` | Planned |
| PF-03 | `P2-01` | Planned |
| PF-04 | `P2-04` | Planned |
| PF-05 | `P2-04` | Planned |
| PF-06 | `P2-03` | Planned |
| PF-07 | `P2-04` | Planned |
| PF-08 | `P2-04` | Planned |
| PF-09 | `P2-04` | Planned |
| PF-10 | `P2-04` | Planned |
| PF-11 | `P1-05` | Planned |
| PF-12 | `P2-04` | Planned |
| PF-13 | `P2-05` | Planned |
| PF-14 | `P2-04` | Planned |
| PF-15 | `P1-13` | Planned |
| PF-16 | `P2-02` | Planned |

### 6.5 Security (SEC)

| ID | Package | Status |
|---|---|---|
| SEC-01 | `P0-03` | Planned (Critical; mechanism is owner decision D1) |
| SEC-02 | `P1-08` | Planned (High) |
| SEC-03 | `P1-05` | Planned (High) |
| SEC-04 | `P1-06` | Planned (High) |
| SEC-05 | `P1-08` | Planned |
| SEC-06 | `P1-08` | Planned |
| SEC-07 | `P1-08` | Planned |
| SEC-08 | `P1-04` | Planned |
| SEC-09 | `P2-09` | Planned |
| SEC-10 | `P0-02` | Planned |
| SEC-11 | `P0-02` | Planned |
| SEC-12 | `P2-10` | Planned |
| SEC-13 | `P0-03` | Planned |
| SEC-14 | `P1-08` | Planned |
| SEC-15 | `P0-03` | Planned |
| SEC-16 | `P2-10` | Planned |
| SEC-17 | `P0-02` | Planned |
| SEC-18 | `P0-02` | Planned |
| SEC-19 | `P0-01` | Planned (Critical) |

### 6.6 Customer-facing problems (#1–#14 from CUSTOMER_EXPERIENCE.md §8)

| # | Problem | Package | Note |
|---|---|---|---|
| #1 | Submitted ratings disappear | `P2-01` | = CQ-04 |
| #2 | Loyalty checkbox sends boolean | `P1-04` | = CQ-03 |
| #3 | Promo validate 401 for a first-time guest | `P2-01` | Open the sign-in sheet before validating |
| #4 | Phone-number privacy exposure | `P0-03` | = SEC-01 |
| #5 | Checkout identity edits not persisted | `P1-10` | = IN-04, IN-05 |
| #6 | Green "Pin set" outside the radius | `P1-10` | Red indicator + disabled submit |
| #7 | Store settings not pushed to customers | `P2-01` | = IN-01 |
| #8 | Sold-out visibility mismatch | `P2-01` | = CQ-07 |
| #9 | Product Detail double-back and error states | `P2-01` | = CQ-06 |
| #10 | CartPanel guard, duplicate addresses, Clear Saved Data | `P2-01` | Three small fixes in one package |
| #11 | Tracking and order-history edge cases | `P2-01` (history + terminal UI), `P1-09` (unassign event), `P2-07` (vehicleInfo) | = CQ-05, CQ-23, IN-06 |
| #12 | Render free tier and optional Redis | `P1-05` | = PF-01, PF-11 |
| #13 | Idempotency only within a session | `P1-11` | Server payload-hash window + persisted key |
| #14 | Checkout phone regex | `P1-10` | = CQ-15 |

### 6.7 Already fixed or not to be re-planned (verified in Appendix A of the review)

| Earlier item | Status | Evidence in the current code |
|---|---|---|
| AUDIT C1: customer OTP never renders | **Already fixed** | `GET /orders/:id/otp` returns `{ otp }`; `TrackOrderScreen` parses it including `READY`. |
| AUDIT C2: rider creation 500 | **Already fixed** | `users.service.ts` no longer writes conflicting operators. |
| AUDIT C3: refresh race on reload | **Already fixed** (single-flight); multi-tab remains `CQ-13` | `apps/*/src/lib/api.ts`. |
| AUDIT C4: menu edit 100× price | **Already fixed** | `MenuPage.tsx` converts sizes/add-ons correctly. |
| AUDIT C5: `READY` 500 without Redis | **Already fixed** | `orders.service.ts` wraps the dispatch enqueue. |
| AUDIT C6: offline riders get offers / payload mismatch | **Already fixed** | Gateway joins only online riders; `setOnlineStatus` syncs the room; rider dashboard reads the API fields. |
| AUDIT C7: rider FCM and background GPS | **Partly fixed** (code + permissions; no `google-services.json`, no device test) | Tracked as `ST-04`, `IN-02` in `P1-07`. |
| AUDIT C8: push tap and nested-route reload | **Already fixed** | `push.ts` navigates correctly; Vite `base` fixed. |
| AUDIT H1: Throttler on WebSockets | **Already fixed** | `common/http-throttler.guard.ts`. |
| AUDIT H5: unrecoverable order states | **Mostly fixed** | Admin override, unassign and `DELIVERY_FAILED → READY` exist; `CQ-12` remains. |
| AUDIT H7: socket CORS/reconnect | **Already fixed** | Gateway CORS via ConfigService; admin reconnect handled. |
| AUDIT H9: order-number cold start | **Already fixed** | Atomic counter with recovery; simplification remains `CQ-16`. |
| AUDIT H10: Render free / static build | **Partly fixed** | Static builds fixed; free plan remains `PF-01` (`P1-05`). |
| AUDIT H6: passwordless takeover | **Open by design** | `SEC-01` (`P0-03`). |

`AUDIT_AND_ROADMAP.md` is outdated: its Phase 1 list is mostly done and should not be used as the work list. `CUSTOMER_EXPERIENCE.md` is the most current product document, and `REVIEW_REPORT.md` is the current engineering baseline.
