# Outline (working note, not the answer)

## Requirement checklist from the brief
- [ ] Exec summary: score /10 for code quality, structure, performance, security, market readiness + one line each
- [ ] Top 10 fixes, priority order
- [ ] Detailed findings grouped by six areas
- [ ] Tech table: Layer | Current | Keep or Replace | Recommended | Why | Migration effort
- [ ] Mermaid target architecture
- [ ] Roadmap Now / Next 1 month / Later
- [ ] Every finding: severity + effort + concrete fix + file:line
- [ ] No project edits, no secrets, stand-alone English report
- [ ] Contrarian pass: state the default answer, argue it down, keep what survives
- [ ] Clarity pass: plain words, obvious structure

## Report skeleton
0. Scope & assumptions (commit, docs stale, tests not run, .env not read)
1. Executive summary (scorecard + verdict)
2. The default answer, and what survives the argument (contrarian)
3. Top 10 fixes
4. Findings
   4.1 Code quality: god service, mega module, any-casts, swallowed errors, dead code, lint gaps, test gaps
   4.2 Structure: lockfiles, tracked dist, no README/docs drift, module boundaries/raw collections, shared contracts, conventions, fixed-area config
   4.3 Integration: admin settings 400, promo 400, redeemPoints, rating/ discrepancy/ pickup fields, unassign status, store config fan-out, sockets, GPS lifecycle, board cap, rejected tracker
   4.4 Speed/scalability: bundles, no cache, sequential create, push in request path, polling, map refit, Render free, Docker, users indexes, 500/hr fleet math
   4.5 Technology choices: table + keep/replace notes
   4.6 Security/prod readiness: phone-only auth, socket revalidation, throttler store, refresh sessions, observability, backups, push tokens, CSP, sanitizer, 2FA, legal
5. Target architecture (Mermaid)
6. Roadmap (Now / Next / Later)
7. What to keep
A. Verification notes

## Evidence gathered (high confidence)
- Admin saves settings -> sends otpVerificationRequired, DTO lacks it -> global forbidNonWhitelisted 400 (StoreAndPromosPage 107; app-config.module 46-69)
- Admin creates promo -> sends maxUses, DTO has usageLimit -> 400 (StoreAndPromosPage 149; promos.module 36-47)
- Checkout sends redeemPoints: true -> Number(true)=1 (CheckoutScreen 368; orders.controller 112-115)
- Delivered order + rider ledger not atomic (orders.service 833-886, 930-941)
- Rider can get 2 active orders via concurrent accept/assign (orders.service 668-697, 778-801; no unique index)
- Promo consumed after order save, failure swallowed (orders.service 225-233, 357-361; promos.module 157-183)
- payment.status stays COLLECTED on partial settlement (orders.service 842-846; riders.module 228-243)
- Android push dead without google-services.json (rider app build.gradle 47-54; file absent/gitignored)
- Render free plan (render.yaml 10)
- Customer auth = phone only by default (auth.service 71-100, 115-120 in app-config)
- Socket JWT only checked at handshake (realtime.gateway 92-134)
- Throttler in-memory (app.module 106-109)
- Refresh: all sessions deleted on logout, hardcoded 7d, refresh secret unused (auth.service 375-408)
- No README; 6 npm lockfiles; 188 tracked dist files
- Bundle: rider single 646.6 KB JS; customer ~699 KB initial JS incl maps
- No observability deps; pino unused
- Customer eslint only lints 4 file groups
- Shared packages have no tests
- StoreSettings can change Chiniot center/radius despite stated business invariant
