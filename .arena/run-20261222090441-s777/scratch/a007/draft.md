# DRAFT 1 (not the deliverable)

## Assumptions
- Reviewed working tree HEAD 6a62b15.
- Node/pnpm unavailable, so no test/build/lint execution.
- Single restaurant Chiniot, 15 km, COD, PKR paisa, Leaflet/OSM, FCM are fixed constraints.

## Scores
- Code quality 7, Structure 7, Performance 7, Security 6, Market readiness 5.

## Top fixes
1. Render free plan -> always-on + Redis.
2. Store settings save 400 (otpVerificationRequired not in DTO).
3. Customer phone verification before launch.
4. FCM google-services.json missing.
5. Transactions for delivery + ledger + loyalty.
6. Observability + backups.
7. Checkout redeemPoints boolean.
8. releaseStock re-enables 86'd items.
9. Secondary port crash.
10. Rider delivery:request payload mismatch.

## Code quality findings
- Settings 400.
- redeemPoints.
- No transaction.
- releaseStock.
- secondary port.
- OrderDrawer cash discrepancy path.
- Revenue by createdAt.
- `as any` duck typing.
- Dead empty if in listAll.
- Unused Zod schemas.
- Text index unused.
- Customer eslint subset.
- Customer boot gate.
- Deps misplaced (capacitor cli, @types/uuid).
- JWT_REFRESH_EXPIRES_IN ignored / secret unused.
- Earnings "Week" label.
- platform.ts duplicated.

## Structure
- 188 tracked dist files + zip.
- Dual package consumption (API dist vs frontends src).
- riders.module.ts monolith.
- dual rider online state + raw collections.
- stale docs / no README.
- duplicated api/socket boilerplate across apps.
- no OpenAPI.
- start.ps1 uses npm/npx.
- menu item sort by createdAt.

## Integration
- OTP display fixed (verified).
- Menu 100x fixed.
- refresh race fixed.
- rider socket app-level fixed.
- remaining: delivery:request field mismatch, 30s vs 60s, STORE_CONFIG_UPDATED only admin, two customer sockets, CANCELLED-on-unassign, pendingOffer overwritten.
- FCM native cannot register.
- note payment status.

## Performance
- Render free.
- Redis optional.
- no menu caching.
- admin board limit 100 & invalidate storms.
- eager imports customer/rider.
- MapFitBounds refit on GPS.
- autoIndex.
- Google fonts CDN.
- OSM tile policy.
- WS transports mismatch.
- no load tests.

## Security/production
- phone takeover.
- no observability.
- no backups.
- WS token lifetime/rate limit.
- allowBackup true.
- CGNAT per-IP limits.
- settlement QR replay (low).
- no admin audit log.
- refresh reuse detection.
- no dependency scanning.
- Android release signing/minify.
- no staging.
- static site headers.

## Tech table
NestJS keep; MongoDB keep + transactions; Redis keep/required; Socket.IO keep; React/Vite keep; TanStack/Zustand keep; Capacitor keep; Leaflet keep / replace tiles; FCM keep; Cloudinary keep; Render replace tier; GitHub Actions keep + add scanning; pnpm/Turbo keep; custom JWT keep + OTP; class-validator/Joi keep, drop unused Zod; Jest/Vitest keep + add Playwright.

## Architecture mermaid
Clients -> API/WS -> Mongo/Redis -> BullMQ -> FCM/Cloudinary -> Sentry/metrics, backup.

## Roadmap
Now / Next / Later.
