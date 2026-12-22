# DRAFT (working notes, findings-first, not the final)

Reviewed: monorepo at HEAD 6a62b15 (working tree has an uncommitted riders.module.spec.ts change and untracked CUSTOMER_EXPERIENCE.md/.arena). All 4 apps, 3 packages, render.yaml, Dockerfile, CI, docs. Read-only.

## Raw findings

### Code quality
- Checkout sends `redeemPoints: true` (CheckoutScreen.tsx:368) while API expects int (orders.controller.ts:112-115) and floors (orders.service.ts:238). UI estimates discount for ALL available points (CheckoutScreen.tsx:116-119). Result: either 400 or 1-point redemption while UI promised more. High, S.
- Cash ledger: finalizeDeliverySideEffects credits saved.totalPaisa to rider unsettled cash (orders.service.ts:939-941), stores cashCollected discrepancy at root (935) but OrderDrawer reads payment.cashDiscrepancyPaisa (OrderDrawer.tsx:294-296). Ledger never includes actual cash. Settlement marks ALL delivered collected COD orders settled when aggregate reaches 0 (riders.module.ts:229-243). High, M.
- Delivery completion order update then separate rider ledger increment (orders.service.ts:833-887, 930-941; riders.module.ts:148-154). No transaction. Crash => delivered but cash not booked. High, M.
- releaseStock sets isAvailable true unconditionally (menu.service.ts:291-294) => cancelling resurrects 86'd items. Med, S.
- Public getMenu/search don't filter inactive categories (menu.service.ts:62-69, 95-99) while order validation does (198-200). Med, S.
- JWT_REFRESH_SECRET required (app.module.ts:38) but unused; JWT_REFRESH_EXPIRES_IN unused; refresh TTL hardcoded 7d (auth.service.ts:402-404). Med, S.
- Promo validate then consume after order save, consume failure swallowed (orders.service.ts:357-361; promos.module.ts:157-183). Med, M.
- OrdersService 1187 lines, `(this.menuService as any)` duck typing (orders.service.ts:275-287, 1009-1014). Med, M.
- Rating avg read-modify-write (menu.service.ts:298-310; riders.module.ts:156-169). Low, S.
- logout uses usersService['userModel'] and duplicates rider offline logic (auth.service.ts:380-385). Low, S.
- Crash between stock reserve and order save leaks stock (orders.service.ts:273-329). Low, M.
- Docs stale: PROJECT.md:271-274 says OTP endpoints 404 but auth.controller.ts:51-64 has them; PROJECT.md:70 says packages/ui not in checkout but it is; AUDIT lists fixed bugs. Low, S.
- 2 socket connections in customer (App.tsx:103 + TrackOrderScreen.tsx:132). Med, S.

### Structure
- riders.module.ts = 434 lines, schema+DTO+service+controller+module in one file. Med, S.
- shared-types schemas.ts (Zod) unused anywhere; zod dep in all apps. Med, S.
- API/socket URL bootstrap copy-pasted 3x (customer/admin/rider lib/api.ts). Med, S.
- 6 package-lock.json in pnpm workspace. Low, S.
- packages/ui main = src/index.ts, no build; shared-types/utils build to dist. Low, M.
- env handling split ConfigService/process.env/Joi/inline. Med, S.
- tests mock everything (contract.e2e-spec.ts:51-140); no real Mongo/Redis integration. Med, M.
- workspace packages consumed both via vite/ts path aliases to src AND via file: deps; turbo/render still build them. Low/Med, S.
- docs/README drift. Low.

### Cross-app
- delivery:request payload only deliveryAddress {lat,lng} (orders.service.ts:1267-1270) but rider sheet expects addressLine (DeliveryRequestSheet.tsx:96) and dispatch store has restaurantAddress/dropArea (dispatch.store.ts:8-16). Med, S.
- UI offer 30s (DeliveryRequestSheet.tsx:32) vs server 60s (orders.service.ts:1271, 1297). Low, S.
- customer 2 sockets. Med.
- admin board newest 100 orders only (DashboardPage.tsx:41; listAll sorts desc orders.service.ts:508) => old active orders vanish. Med, S.
- terminal status tracker step||1 (TrackOrderScreen.tsx:195; enums.ts:161-187). Low.
- auth stores inconsistent persistence (admin.store.ts:44-47; customer auth.store.ts:95-102; rider auth.store.ts:38-41). Med.
- single fcmToken per user (user.schema.ts:46-47; users.service.ts:205-213) multi-device loses push. Med.
- Earnings "Week" label vs lifetime data (EarningsScreen.tsx:48,104; riders.module.ts:119-129). Low.
- server socket transports websocket only (realtime.gateway.ts:35) while clients advertise polling. Low.
- No end-to-end contract test across apps. Med.

### Speed/scalability
- Render free plan sleeps, drops WS (render.yaml:9-10). High, S.
- FCM awaited in request path (orders.service.ts:707-713, 811-814, 1247-1252, 1280-1289). Med, S.
- bundles: customer index 357KB + maps 154KB + vendor 155KB; rider one 662KB chunk; admin recharts 384KB (local dist). Med, S-M. Eager imports customer App.tsx:16-25, rider App.tsx:13-17. Google Fonts external (index.html:9-11 in each).
- no menu/app-config Redis cache (15s in-process only app-config.module.ts:151-172). Med, S.
- analytics 4 aggregations (orders.service.ts:1110-1157). Low, M.
- worker in API process (jobs.module.ts:24-37). Med, S.
- 3 Redis client groups (app.module.ts:75-103; realtime.gateway.ts:70-88; redis.service.ts:22-31). Low.
- text index unused, regex search (menu.schema.ts:60 vs menu.service.ts:78-99). Low.
- No load test. Med, S.
- OSM public tiles single dependency. Low/Med.

### Tech
- Table rows (12).
- Deep dives: Mongo vs Postgres; Capacitor vs RN; Leaflet/OSM vs Google Maps.
- No routing engine (restaurant.ts:10-52 Haversine/ETA).

### Security/production
- CRITICAL: tracked fast-food-management-system.zip contains apps/api/.env (2549 bytes) + all app .env files (verified entry list only, did not open). Rotate + purge + gitleaks.
- Guest sign-in takeover (auth.service.ts:71-100; isOtpRequired app-config.module.ts:115-120; render.yaml no SMS). High, M.
- No backups/retention. High, S-M.
- No monitoring/log aggregation; pino unused (api/package.json:49-50). High, S.
- refresh token in localStorage (customer auth.store.ts:95-102, rider:40, admin:46) + no CSP in index.html. Med, M.
- CORS localhost always allowed (cors.ts:3,21). Low.
- throttler in-memory (app.module.ts:106-109). Low.
- health reveals DB/Redis (health.module.ts:16-27). Low.
- socket auth only at connect (realtime.gateway.ts:92-134). Low.
- Android allowBackup true (AndroidManifest.xml:5). Low.
- no gitleaks/dependency audit in CI (ci.yml). Low.
- no immutable admin audit log. Med.
- Dockerfile ships dev deps/full repo (Dockerfile:29-32). Low.
- secondary port listener (main.ts:76-92) bypasses socket upgrade, ops confusion. Low.

## Scores (subjective but reasoned)
code 7, structure 7.5, performance 6.5, security 5, market readiness 6 => overall 6.5.
