# FastFood Platform — Final Implementation Plan

**Repository:** `D:\fast-food-management-system` · reviewed commit `6a62b15` (code unchanged at `8466a8a`; only arena bookkeeping differs)
**Plan date:** 22 December 2026
**Audience:** the developer partner implementing this, the owner paying for it, and the independent reviewer who will re-score it.
**Goal:** an independent re-review using the method in `REVIEW_REPORT.md` scores **10/10** in code quality, structure, performance, security and market readiness, with one non-negotiable business outcome: **a customer can order food and track it live from start to finish without any problems.**

**Sources read for this plan:** `REVIEW_REPORT.md` (87 findings: CQ-01..28, ST-01..11, IN-01..13, PF-01..16, SEC-01..19), `CUSTOMER_EXPERIENCE.md` (14 customer-facing problems), `PROJECT.md`, `CLAUDE.md`, `AUDIT_AND_ROADMAP.md`, `render.yaml`, `Dockerfile`, `turbo.json`, `pnpm-workspace.yaml`, `.github/workflows/ci.yml`, and the source files named throughout (read on disk at the reviewed commit).

---

## Assumptions (stated once, because they shape the plan)

1. **The business rules are constraints, not options.** One restaurant in Chiniot; delivery only inside 15 km; COD only for launch; rider cash ledger and settlement; 6-digit doorstep OTP; Leaflet + OpenStreetMap-style maps; FCM push; money in integer paisa; the server decides the final price. Nothing in this plan changes them. Where a rule could be widened (the 15 km radius), the plan makes it *harder* to change, not easier.
2. **The stack stays.** NestJS, MongoDB/Mongoose, Redis/BullMQ, Socket.IO, React/Vite/TanStack Query/Zustand, Capacitor, Leaflet. No rewrite. Replacements are limited to infrastructure and practice, and each is justified with benefit, effort and risk in §7.
3. **Team and budget.** A small team: 1–2 developers (one backend-leaning, one frontend-leaning) plus the owner part-time. Costs in this plan are estimates in USD/PKR and must be confirmed with providers; they are marked "est.".
4. **Scale.** 100–500 orders/day, 5–20 riders, one kitchen, one city. The plan is sized for that, not for a marketplace.
5. **The re-review is static.** The original review was a read of the code plus committed build output and configuration; it did not execute the test suite (Node/pnpm were not on its PATH). So "10/10 evidence" in this plan means evidence that a static reviewer can *see in the repository*: committed tests, CI workflow definitions, coverage configuration, budgets, index definitions, migration files, drill records and runbooks. Promises do not count.
6. **Secrets are never handled in this document.** The tracked release archive and the `.env` files are referred to by name only. Rotating the values is an owner/ops action (Phase 0).
