# Spot checks against HEAD (source files identical to reviewed commit 6a62b15; later commits only touched .arena)

Confirmed open at HEAD:
- SEC-19: fast-food-management-system.zip tracked (git ls-files); 188 tracked dist files.
- SEC-08: main.ts ValidationPipe enableImplicitConversion true.
- PF-01/PF-15: render.yaml plan free, region singapore.
- PF-14: main.ts secondary HTTP listener on 5000/8080.
- ST-11: UpdateStoreSettingsDto maxDeliveryRadiusKm Min(1) Max(100); orders prefer stored settings.
- CQ-01: admin sends otpVerificationRequired; DTO has no such field.
- CQ-02: admin sends maxUses / reads p.maxUses; schema/DTO use usageLimit.
- CQ-03: CheckoutScreen sends redeemPoints true; preview subtracts full points.
- CQ-06: ProductDetail passes onClose and onAdded both navigate(-1).
- CX#6: locConfirmed set without radius check; only submit rejects.
- IN-05: pendingValues used after modal auth.
- CX#13: idempotency key regenerated when payload changes / remount.
- CQ-11: order set DELIVERED, then finalizeDeliverySideEffects updates rider ledger + loyalty separately, no transaction/outbox.
- CQ-09: cashDiscrepancyPaisa written top-level; admin OrderDrawer reads payment.cashDiscrepancyPaisa.
- CQ-12: DELIVERY_FAILED -> READY clears riderId only (deliveryOtpAttempts not reset).
- IN-03: server offer 60s; rider sheet counts down 30s.
- IN-07/IN-08: admin board groups only some statuses; fetches /orders?limit=100.
- IN-09: second socket inside TrackOrderScreen.
- IN-10: gateway handleDisconnect only logs.
- IN-11: gateway transports ['websocket'].
- PF-16: no leave handler; join:order DB read per message; fleet broadcasts per rider event.
- CQ-23: TrackOrder renders order.rider.vehicleInfo; users projection lacks it.
- SEC-11: Dockerfile node:20-slim, CI node 20.
- SEC-17: Dockerfile pnpm install without --prod; copies /app wholesale.
- SEC-07: settlement QR HMAC uses JWT_SECRET.
- SEC-14: settlement QR payload {userId, exp} with no jti/nonce.
- SEC-04: only console logger + /v1/health; no Sentry/metrics/uptime in repo.
- CI: lint/typecheck/tests/build only; no audit, secret scan, Docker build, coverage.

Already fixed per review Appendix A (do not re-plan): old AUDIT C1-C6, C8, H1, H5, H7, H9. Partly: C7/H10.

Docs: PROJECT.md and AUDIT_AND_ROADMAP.md are stale (ST-01); CUSTOMER_EXPERIENCE.md is current.
Never opened: fast-food-management-system.zip, any .env file.
