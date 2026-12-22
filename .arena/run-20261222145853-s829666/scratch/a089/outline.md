# a089 working outline (scratch, not the deliverable)

## Final document structure
0. Header, how to use, assumptions
1. Executive summary (scorecard, five ideas, keep-list, path)
2. What 10/10 means (evidence per area -> WPs; universal gates; anti-evidence)
3. Target customer experience (12 stages + failure-mode playbook)
4. Rider, admin, backend flows (4.1 rider, 4.2 admin, 4.3 backend, 4.4 API surface, 4.5 socket catalogue, 4.6 data model)
5. Work packages (P0-01; P1-01..10; P2-01..14; P3-01..06)
6. Traceability (CQ 28, ST 11, IN 13, PF 16, SEC 19, CE 14; earlier audit fixed)
7. Architecture & technology (Mermaid, keep/replace table, consistency model, realtime, security, deployment)
8. Quality strategy
9. Production operations
10. Go-live checklist
11. Decisions for the owner
12. Timeline

## Key verified facts used
- 87 findings = 28 CQ + 11 ST + 13 IN + 16 PF + 19 SEC; CE 14 problems.
- Scores 7.0 / 7.0 / 6.5 / 4.5 / 5.5, overall 5.9.
- zip tracked in git (git ls-files) -> SEC-19; never opened.
- CQ-01: admin sends otpVerificationRequired, DTO lacks it; global forbidNonWhitelisted.
- CQ-02: maxUses vs usageLimit.
- CQ-03: redeemPoints boolean true; implicit conversion in main.ts.
- CQ-11: verifyOtpAndDeliver marks DELIVERED then finalizeDeliverySideEffects (no transaction; no withTransaction in repo).
- CQ-09: cashDiscrepancyPaisa top-level in order schema; admin reads payment.cashDiscrepancyPaisa.
- ST-11: DTO Max(100); store settings override constants in order create.
- IN-01: updateSettings emits only restaurant:main.
- IN-11: gateway transports ['websocket'].
- IN-10: handleDisconnect only logs.
- PF-01: render.yaml plan free, region singapore.
- PF-16: room joins never left; join:order DB read unthrottled.
- CQ-05: OrdersScreen page=1, limit state 20, Load more condition orders.length >= limit.
- CQ-13: per-tab single flight; refresh single-use.
- CQ-12: DELIVERY_FAILED -> READY clears riderId only.
- CQ-08: releaseStock sets isAvailable true.
- CQ-25/26: mocked persistence, no lifecycle e2e.
- Node 20 EOL; Docker node:20-slim; CI node 20.
- Bundles: rider 662KB/205.7KB gz; customer preload ~202KB gz; admin recharts 384KB/105.7KB gz.

## WP map (primary)
CQ: 01 P1-03; 02 P1-04; 03 P1-05; 04 P2-04; 05 P2-04; 06 P2-04; 07 P2-04; 08 P2-05; 09 P1-02; 10 P1-04; 11 P1-02; 12 P2-07; 13 P2-02; 14 P2-08; 15 P1-01; 16 P2-10; 17 P2-10; 18 P2-01; 19 P2-02; 20 P2-10; 21 P2-10; 22 P0-01/P2-12; 23 P2-10; 24 P2-08; 25 P2-03; 26 P2-03; 27 P2-03; 28 P2-10
ST: 01 P2-12; 02 P2-11; 03 P2-01; 04 P1-08; 05 P2-11; 06 P2-12; 07 P2-11; 08 P0-01/P2-12; 09 P2-10; 10 P2-13; 11 P1-03
IN: 01 P2-06; 02 P1-08; 03 P2-07; 04 P2-04; 05 P2-04; 06 P2-06; 07 P2-08; 08 P2-08; 09 P2-06; 10 P2-07; 11 P2-06; 12 P3-02; 13 P2-06
PF: 01 P1-06; 02 P2-09; 03 P2-09; 04 P2-05; 05 P2-05; 06 P2-08; 07 P2-05; 08 P2-06; 09 P1-06; 10 P2-06; 11 P1-06; 12 P2-09; 13 P2-03; 14 P2-06; 15 P1-06/P2-09; 16 P2-06
SEC: 01 P1-01; 02 P1-09; 03 P1-07; 04 P1-07; 05 P1-09; 06 P1-09; 07 P1-09; 08 P1-05; 09 P2-14; 10 P2-11; 11 P2-11; 12 P2-11; 13 P2-14; 14 P2-14; 15 P2-14; 16 P2-14; 17 P2-11; 18 P2-11; 19 P0-01
CE: 1 P2-04; 2 P1-05; 3 P1-04; 4 P1-01; 5 P2-04; 6 P2-04; 7 P2-06; 8 P2-04; 9 P2-04; 10 P2-04; 11 P2-04; 12 P1-06; 13 P1-10; 14 P1-01

## WPs
Phase 0: P0-01 secrets.
Phase 1: P1-01 identity/phone; P1-02 atomic delivery; P1-03 settings/radius; P1-04 promo; P1-05 loyalty/strict DTO; P1-06 hosting/region/redis; P1-07 backups/observability; P1-08 Android push/GPS; P1-09 auth lifecycle/QR key; P1-10 exactly-once ordering.
Phase 2: P2-01 OpenAPI contract; P2-02 shared api-client/socket; P2-03 test harness+load; P2-04 customer journey batch; P2-05 menu/stock/search; P2-06 realtime hardening; P2-07 dispatch/presence; P2-08 admin board/analytics; P2-09 frontend perf + create round trips; P2-10 code health/naming; P2-11 envs/CI/Node/headers/Docker; P2-12 docs/repo hygiene; P2-13 migrations; P2-14 security hardening/audit.
Phase 3: P3-01 SLO program; P3-02 web push/SW; P3-03 map tiles; P3-04 online payments; P3-05 smarter dispatch/shifts; P3-06 kitchen printing/multi-branch decision gate.
