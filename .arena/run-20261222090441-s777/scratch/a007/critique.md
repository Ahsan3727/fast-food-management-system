# SELF-CRITIQUE of draft.md (against the brief)

## Requirements check
- [x] Executive summary with 5 scores
- [ ] One line on *why* each score (missing)
- [x] Top 10 list (but no severity, no file evidence)
- [ ] Detailed findings grouped by the six requested areas (draft only names them)
- [ ] Every finding needs severity + effort + concrete fix (draft has none)
- [ ] Technology table needs 6 columns exactly incl. migration effort
- [ ] Mermaid target architecture
- [ ] Phased roadmap Now / Next 1 month / Later
- [x] Assumptions section
- [ ] Standalone: remove "DRAFT 1 (not the deliverable)" and any working notes in final
- [ ] No changes to project files (kept: only scratch + final)

## Accuracy problems found in the draft
1. Nothing says CI is absent, good: `.github/workflows/ci.yml` DOES exist (lint, typecheck, tests, build, token check). Final must credit it and only fault it for missing dependency/secret scanning and no deploy stage.
2. Do NOT claim `statusBreakdown` is ignored in admin Analytics: it is rendered at line 394.
3. Do NOT claim OTP display / menu 100x / refresh race / rider socket are still broken: they are fixed in this checkout. Say so in "what is already good".
4. `redeemPoints` outcome depends on class-transformer implicit conversion; state both possible outcomes (400 or 1 point) instead of one.
5. `google-services.json` is gitignored by design; the finding is that a fresh build cannot enable FCM, not that it "leaked" or is "forgotten".
6. The 30s rider sheet vs 60s offer is confirmed at DeliveryRequestSheet.tsx:31-32 and orders.service.ts:1271.
7. Settings 400: confirmed statically (StoreAndPromosPage.tsx:107 vs UpdateStoreSettingsDto app-config.module.ts:46-69 vs forbidNonWhitelisted main.ts:55-62). Add the second instance: promo create sends `maxUses` (line 149) but DTO is `usageLimit` (promos.module.ts:42); the table reads `p.maxUses` (line 395) while the schema field is `usageLimit` (promo.schema.ts:25). This blocks promo creation too.
8. Secondary port: `listen` errors are async 'error' events; the `try/catch` does not catch EADDRINUSE. Confirm no error handler exists (main.ts:76-92).
9. `getMenu` sort by createdAt is a product-order issue, not just style.

## Missing analysis to add in the rewrite
- Severity/effort legend and per-finding format.
- "What is already strong" so the report is a fair review, not only a hit list.
- Load math for 500 orders/hour (what actually saturates: the free instance, not Mongo).
- Explicit answer to "how the apps work together" as a lifecycle table with break points.
- Rows for Admin/Rider/Customer-specific findings.
- Tech table verdicts with migration cost and risk.
- Roadmap items mapped to finding IDs so it is actionable.
- Explicit verification-limits note (no Node in this environment; static review only).

## Style
- Report reads as notes, not English sentences. Rewrite in full prose with tables.
- Keep headings exactly matching the six areas.
