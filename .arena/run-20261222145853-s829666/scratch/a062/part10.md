
---

## 10. Go-live checklist

Every line must be **PASS** with evidence attached before real customers use the system. Any FAIL blocks the launch.

### A. Security and access

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| A1 | Exposed credentials rotated | Old keys fail; new keys work | Provider logs |
| A2 | Archive purged from history | `git log --all -- ...zip` empty | Command output |
| A3 | Secret scanning | gitleaks green on full history; push protection on | CI run |
| A4 | No `.env` or secret in the image | Trivy + manual layer check | CI run |
| A5 | Customer identity verified | Phone-only session cannot read history/addresses/points | Integration test |
| A6 | Password reset and change work | Rider and admin recover an account | Staging demo |
| A7 | Refresh-token reuse revokes the family | Test passes | Integration test |
| A8 | Self-suspend and last-admin guards | Both rejected | API test |
| A9 | Settlement QR secret separated and single-use | Replay rejected | Test |
| A10 | Per-account lockout | 5 failures back off | Test |
| A11 | Audit log | Staff/salary/suspension/settlement/settings entries | Admin page |
| A12 | Static security headers | Grade A on securityheaders.com | Scan |
| A13 | Upload magic-byte check | Fake image rejected | Test |
| A14 | Node LTS and dependencies | Node 24, audit clean/triaged | CI |

### B. Data and money

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| B1 | Delivery finalisation is atomic | Crash injection leaves no delivered order without a ledger entry | Integration test |
| B2 | Ledger is append-only and idempotent | One entry per delivered order | Integration test |
| B3 | Nightly reconciliation | Empty report on clean data; a seeded mismatch is reported | Job run |
| B4 | Promo consume/refund | Concurrent limit, cancel refund | Integration test |
| B5 | Loyalty | 50 points = Rs. 50; awarded once; refunded on cancel | Integration test |
| B6 | Settlement never overdraws | Concurrent settles, `$gte`, QR replay | Integration test |
| B7 | Idempotent order create | Reload + retry = one order | Integration test |
| B8 | Backup restore drill | Restored DB passes the smoke suite; duration recorded | Drill record |
| B9 | Revenue attributed to delivery | Midnight boundary test | Analytics test |

### C. Order loop and tracking

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| C1 | Lifecycle e2e | All assertions in section 8.4 pass | CI |
| C2 | Tracking survives network loss | Offline → online resumes with polling; no stale freeze | Device test |
| C3 | Tracking survives app kill | FCM tap opens tracking | Device test |
| C4 | Tracking survives API restart | Reconnect with refreshed JWT | Manual test |
| C5 | One socket per client | DevTools shows one connection | Manual |
| C6 | Room leave and join throttle | Leaving the screen leaves the room | Socket test |
| C7 | Polling fallback enabled | A polling-only client connects | Test |
| C8 | Terminal states honest | CANCELLED/REJECTED/DELIVERY_FAILED banners + next action | Component test |
| C9 | Rider GPS stale label | 30 s dim, 60 s gone | Component test |
| C10 | No fake ETA after failure | ETA replaced by status | Manual |

### D. Rider and settlement

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| D1 | Offer expiry | Sheet and server agree to the second | Device test |
| D2 | Presence sweep | Killed app offline within 5 min | Test |
| D3 | Re-dispatch resets OTP attempts | New rider delivers | Integration test |
| D4 | Background GPS | 20 min screen off, positions arrive | Device test |
| D5 | Push with app killed | Offer received and accepted | Device test |
| D6 | Cash ledger visible | Dashboard matches the ledger sum | Manual |
| D7 | Manual and QR settlement | Both settle exactly; double tap is idempotent | Staging demo |
| D8 | Battery drain acceptable | Recorded %/hour | Device test |

### E. Admin and kitchen

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| E1 | Settings save | Every field, 200 | Component + API test |
| E2 | Radius pinned | 16 km rejected; no input | API test |
| E3 | Promo create with cap | Works; table shows usage | Test |
| E4 | Board shows every active order | 500 history orders, active still visible | Test |
| E5 | Exceptions column | Failed/stuck orders appear | Test |
| E6 | Drawer shows notes, discrepancy, failure reason | Manual | Screenshot |
| E7 | Kitchen ticket prints | Real printer test | Photo |
| E8 | Staff page + audit | Create/suspend/list | Demo |

### F. Customer experience

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| F1 | Pin outside radius | Red, submit disabled | Component test |
| F2 | Phone formats | All formats work everywhere | Component test |
| F3 | Identity edits persist | Name survives reload | Test |
| F4 | Rating appears once | No second submit | Component test |
| F5 | Order history page 2 | Older orders reachable | Test |
| F6 | Sold-out consistent | Home/menu/search/stock | Test |
| F7 | Cart panel guards | Store closed disables checkout | Test |
| F8 | Address duplicates | Re-saving updates instead of duplicating | Test |
| F9 | Store config pushes live | Banner updates < 2 s | Manual |
| F10 | Promo apply as a new guest | Sign-in sheet first, no 401 | Component test |
| F11 | Bundle and LCP budgets | Section 8.9 | Lighthouse CI |

### G. Infrastructure and operations

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| G1 | Always-on API | No sleep after 15 min idle | Uptime |
| G2 | Co-located regions | API/Atlas/Redis in one region; RTT recorded | `EVIDENCE.md` |
| G3 | Paid Redis | Queue and adapter on a paid tier | Dashboard |
| G4 | Staging with separate DB | Full deploy + smoke | CI |
| G5 | Migrations ledger | Up/down in staging | CI |
| G6 | Sentry and alerts | A deliberate 500 is captured and pages | Drill |
| G7 | Uptime alert | Stopped API pages in ≤ 2 min | Drill |
| G8 | SLOs and dashboards | p95, 5xx, queue depth visible | Screenshot |
| G9 | Incident runbook | Reviewed with the team | Sign-off |
| G10 | Rollback rehearsed | Previous deploy restored in staging | Record |
| G11 | Load test | Section 8.7 thresholds met | k6 report |

### H. Market, legal and training

| # | Check | Pass criteria | Evidence |
|---|---|---|---|
| H1 | Privacy policy and terms | Published URLs, Play Console data-safety form | URLs |
| H2 | Play Store builds | Both apps in internal testing; background location declared | Console |
| H3 | Pilot | ≥ 100 orders, 0 lost/double-charged, delivery success ≥ 99%, cash variance 0 | Pilot report |
| H4 | Staff trained | Admin, kitchen, settlement | Sign-off |
| H5 | Rider onboarding | Every rider passed a test delivery | Record |
| H6 | Support process | Phone/WhatsApp, hours, escalation | Document |
| H7 | 14 days no P1 | SLOs met | Monitoring |

### I. Documentation

| # | Check | Pass criteria |
|---|---|---|
| I1 | `README.md` | Clone → run → deploy in one page |
| I2 | `PROJECT.md` regenerated | Matches the code |
| I3 | `EVIDENCE.md` | Every claim in section 2 with command output |
| I4 | Runbooks | Incident, restore, rotation, release |
| I5 | Traceability | All 87 IDs + 14 problems closed |

---

## 11. Decisions for the owner

Each decision states the options, a recommendation and the cost. None changes a fixed business rule.

### D1 · How customers prove their identity

| Option | What the customer does | Security | Cost | UX |
|---|---|---|---|---|
| **A. SMS/WhatsApp OTP + device trust** (recommended) | First order: name + phone. New device or order history: 6-digit code. Known device: nothing. | Strong: closes the Critical takeover | Twilio SMS Pakistan roughly $0.04–0.08 per message, WhatsApp cheaper; at 20–60 codes/day ≈ $25–150/month. Setup 2–3 days. | One extra step on a new device |
| **B. 4-digit PIN** | Sets a PIN on the first order, enters it afterwards | Medium: phishable, needs OTP for reset anyway | $0 + 2 days | Small step every order unless the device is remembered |
| **C. Device trust only** | Nothing on the same device | Weak: a new device with the phone number gets in | $0 + 1 day | Zero friction |

**Recommendation:** A + C. Verify only when the device is new or history/addresses/points are requested; keep the first order frictionless. If SMS costs are a problem, start with B + C and add A when volume grows.

### D2 · Hosting region and monthly cost

| Option | Latency to Chiniot | Monthly cost | Effort |
|---|---|---|---|
| **A. Keep Render Singapore; move Atlas/Redis to Singapore** | ~120–180 ms RTT | API $7–15 + Redis $10–15 + Atlas M10 ~$57 (or M2 ~$9 + dumps) | 1 day |
| **B. Move all to Mumbai (`ap-south-1`)** (recommended) | ~40–80 ms RTT | Same components, roughly the same price; maybe $5–10 more for a Mumbai Redis | 1–2 days + a maintenance window |

**Recommendation:** B, because every user is in Pakistan and the region is the cheapest large latency win. If Atlas is already in Singapore and the owner wants to launch immediately, A is acceptable, but never split API and database across regions.

### D3 · Map tiles

| Option | Cost | Risk |
|---|---|---|
| Public OSM tiles | $0 | Throttling or a blank map at any traffic spike; not intended for commercial use |
| **MapTiler / Stadia** (recommended) | Free tier (~100k tiles/month), then ~$25–100/month | Low; a URL swap |
| Self-hosted OSM | Server + storage ~$20–40/month + maintenance | Medium ops burden |

**Recommendation:** MapTiler now; self-host only if monthly volume makes it cheaper. Leaflet stays.

### D4 · Web push for the customer web app

Add a service worker + web push in Phase 3: cost $0–10/month (FCM web/VAPID), effort M. **Recommendation:** yes, after launch; the native app already has FCM and the web app works without it (polling fallback).

### D5 · Online payments

Keep COD only through Phase 3. When added, place it behind a `PaymentProvider` interface with EasyPaisa/JazzCash/card providers: 2–4 weeks of work plus 1.5–3% provider fees. **Recommendation:** do not add it before the COD loop is 10/10; it multiplies reconciliation and refund work.

### D6 · Multi-branch

Do not change the single-restaurant rule now. If the business opens a second branch, moving coordinates, radius, hours and menus into a `Branch` model is a 4–6 week project; until then 15 km is pinned in code and in the admin DTO.

### D7 · Rider GPS accuracy vs battery

| Option | Accuracy | Battery |
|---|---|---|
| High accuracy, 4 s | Best tracking | Highest drain |
| **Balanced, 4–8 s, distance filter 10 m** (recommended) | Good on the map | Noticeably better |

**Recommendation:** balanced with a foreground service; measure drain on a real device during the pilot and tune.

---

## 12. Timeline

Two developers, 16 weeks to a public launch, then Phase 3. Dev A is backend/infra, Dev B is frontend/mobile; the owner does decisions, device tests and the pilot. Effort assumes the review's sizes and no major scope change.

| Week | Dev A | Dev B | Milestone / exit test |
|---|---|---|---|
| 1 | `P0-01` rotation and purge; `P0-02` Node 24 and CI scanning | `P0-03` identity design + start; shared phone validator | Secrets rotated; gitleaks green |
| 2 | `P1-05` hosting, regions, backups; `P1-06` observability | `P0-03` finish; `P1-02` settings/radius; `P1-04` loyalty | Always-on + alert drill + restore drill |
| 3 | `P1-01` atomic finalisation; `P1-03` promos | `P1-12` OpenAPI start; first integration specs for `P1-01` | Money integration tests |
| 4 | `P1-08` auth lifecycle; `P1-11` idempotency | `P1-09` dispatch/presence; `P1-10` checkout | Auth and dispatch tests |
| 5 | `P1-12` finish; `P1-13` latency | `P1-07` Android push/background GPS (with owner device tests) | Real-device push + GPS; contract generated |
| 6 | `P2-06` staging; Phase 1 regression, load test, fixes | `P1-12` frontend migration; regression | **Phase 1 exit: supervised launch safe** |
| 7 | `P2-05` integration + lifecycle e2e | `P2-02` tracking resilience | Lifecycle e2e green in CI |
| 8 | `P2-07` module split start | `P2-03` live board; `P2-01` customer fixes | Board + tracking tests |
| 9 | `P2-07` api-client extraction | `P2-01` finish; `P2-04` lazy routes | Bundle budget 1 |
| 10 | `P2-04` menu cache, search, stock bulkWrite | `P2-04` frontend finish | Bundle + menu p95 budgets |
| 11 | `P2-09` audit/analytics | `P2-08` docs/tooling start | Audit log demo |
| 12 | `P2-08` migrations | `P2-10` headers/upload security | Full regression |
| 13 | Load test + restore drill + security checklist | Play Store internal testing | All evidence in `EVIDENCE.md` |
| 14 | Release candidate, go/no-go review | Pilot setup, staff/rider training | Go-live checklist green |
| 15–16 | Pilot ≥ 100 orders, daily triage, fixes | Same | **Public launch decision** |
| 17–24 | `P3-01`/`P3-02` payments and dispatch; `P3-07` SLOs | `P3-03` web push; `P3-04` tiles; `P3-05` printer | Market-leading phase |

**What can run in parallel:** security/ops work (A) with frontend contract fixes (B); test harness (B) with money paths (A); performance API work (A) with bundle work (B). **What cannot:** the region move before the backup drill; the OpenAPI client before the DTO fixes; the pilot before the go-live checklist.

**Slack:** the plan assumes a 15% buffer, built into weeks 6, 13 and 14. If a package slips, the launch-blocker rule is simple: nothing leaves Phase 1 until its exit test passes.
