# Real-Device Android Testing Checklist (`WP-07`, `WP-16`)

Verify on a physical Android device before promoting a release build from Play Console Internal Testing to Production:

## 1. Customer App (`apps/customer`)
- **Cold-start persistence:** Sign in (guest or OTP), force-close app, wait 20 minutes or clear in-memory token -> cold open refreshes once cleanly via single-flight refresh (`@fastfood/api-client`) without logging out.
- **Keystore isolation:** Trusted device token (`ff_trusted_device_token`) stored strictly in native Keystore bridge, never in `localStorage`.
- **Order lifecycle & OTP:** Place order -> open tracking -> confirm map renders tiles cleanly with offline banner handling (`ResilientTileLayer` / `VITE_MAP_TILE_URL`) -> confirm 6-digit delivery OTP stays visible under maintenance/force-update banner gates.
- **FCM Push:** Receive status push notification (`ACCEPTED`, `READY`, `PICKED_UP`, `DELIVERED`) with app backgrounded and killed; tapping deep-links to `/orders/:id/track`.

## 2. Rider App (`apps/rider`)
- **Duty presence & heartbeat:** Go online -> lock screen for 3 minutes -> confirm rider remains visible in Admin Fleet Roster with recent `lastSeenAt`. Confirm going offline is blocked while holding an active order.
- **FCM urgent offer:** Background Rider App -> dispatch order from Admin -> confirm system notification sound/vibration & offer sheet countdown matching server `expiresAt`.
- **Background GPS:** Pick up order (`PICKED_UP`) -> lock screen & travel 100m -> confirm `BackgroundGeolocation` watcher continues updating customer tracking map and cleans up `removeWatcher` on `DELIVERED`.
- **Offline delivery safety:** Disable mobile data -> attempt handover -> delivery remains blocked (`PICKED_UP`), unsettled cash unchanged, clear offline banner shown.

## 3. Release Verification Record

| Build Tag | Device / Android OS | Tester | Pass/Fail & Notes |
|---|---|---|---|
| `v1.0.0-rc1` | *Pending owner physical device test* | — | Awaiting signed keystore & physical handset run |
