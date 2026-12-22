---

## 10. Go-live checklist

Every line must be **PASS** before a real customer uses the system. No exceptions, no "temporary" waivers. The owner signs and dates the completed list.

### Build and quality
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` green on the release commit.
- [ ] Integration specs and the lifecycle e2e green in CI.
- [ ] Coverage gates met; the report is attached to the release.
- [ ] OpenAPI drift check green; the generated client is current.
- [ ] No open Critical/High finding in §6; every Medium has a package or a signed acceptance.

### Security and secrets
- [ ] The archive is gone from the working tree and history; every leaked key is rotated (owner attestation in `docs/ops/secrets.md`).
- [ ] gitleaks green; GitHub push protection on.
- [ ] Returning-customer OTP verified; guest token scoped; device trust tested.
- [ ] Password reset works; last-admin guard tested; refresh family reuse detected.
- [ ] Separate settlement-QR secret; QR single-use; replay rejected.
- [ ] `pnpm audit --prod` has no High/Critical; Node 24 LTS.
- [ ] CSP/HSTS/frame/referrer/permissions headers verified on all three static sites (grade A).
- [ ] Upload magic-byte validation tested.
- [ ] Audit log records the privileged actions.

### Data and money
- [ ] Delivery finalisation transaction test green; reconciliation job runs and reports zero mismatches on staging.
- [ ] Restore drill dated within 100 days and passed.
- [ ] Rider ledger vs delivered COD totals reconciled: zero unexplained variance.
- [ ] Settlement (manual and QR) tested including double-tap and replay.
- [ ] Promo and loyalty refunds tested on cancellation.
- [ ] The worked example (§3.1) totals match on checkout, API, tracking, rider screen and admin drawer.

### Customer
- [ ] Order placed once under double-tap, timeout + reload, and flaky network.
- [ ] Tracking survives 2 min of airplane mode, app background/kill, and an API restart.
- [ ] OTP visible PREPARING→PICKED_UP; REJECTED/CANCELLED/FAILED show a reason and a call button.
- [ ] Out-of-radius pin is red and blocks submit; phone validation is identical in modal, checkout and API.
- [ ] Loyalty: 50 points show −Rs. 50 and are actually redeemed.
- [ ] Store-closed and maintenance states appear within 1 s of an admin change.
- [ ] Past orders paginate past 50; ratings persist; sold-out items are consistent.
- [ ] Cart survives reload; Clear Saved Data behaves exactly as labelled.

### Rider
- [ ] Offer arrives with the app killed (FCM) and with the screen off (background GPS).
- [ ] Offer expiry matches the server; accept race returns a clear message.
- [ ] OTP delivery works; 5 wrong attempts lock; re-dispatch resets and rotates.
- [ ] Rider auto-offline after 3 minutes; admin sees last-seen.
- [ ] Ledger and settlement QR correct; QR is single-use.

### Admin / kitchen
- [ ] The live board shows exceptions (failed, stuck, OTP-locked) and the actions work.
- [ ] Store settings save every field; the radius is pinned at 15 km and a 16 km payload is rejected.
- [ ] Promo create/edit works and shows used/limit.
- [ ] Menu CRUD works for admin/staff; images upload.
- [ ] Analytics revenue is by delivery day in Asia/Karachi.
- [ ] KOT prints (browser fallback at minimum).

### Operations
- [ ] API always-on; no cold start in 24 h; region table documented.
- [ ] Staging exists and the promotion path is documented.
- [ ] Sentry, uptime, alerts tested with a deliberate failure; the owner received the page.
- [ ] Queue depth, latency and 5xx dashboards live.
- [ ] Incident runbook, on-call rota and support WhatsApp/phone published.
- [ ] Backups verified; migration ledger in use.
- [ ] Privacy policy, terms, cancellation/refund policy online and linked from the apps.
- [ ] Play Console: customer and rider apps on internal/closed track, signed AAB, data-safety form, device matrix passed.

### Pilot
- [ ] 1 week of closed pilot with real riders and 10–20 friendly customers; every reported issue triaged.
- [ ] Pilot metrics: order success ≥ 99.5%, delivery completion ≥ 99%, crash-free ≥ 99.5%, no money discrepancy.
- [ ] Owner has a printed one-page "what to do when it breaks" card.
