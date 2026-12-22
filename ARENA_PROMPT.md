# Arena Prompt — Production-Ready Implementation Plan (10/10 Target)

---

## Run size

| Setting | Value |
|---|---|
| Command flag | `--agents 100` (the arena default) |
| Competitors | **100 agents** |
| Rounds | **7** single-elimination rounds |
| Total sub-agent calls | **about 595** |
| Wave size | 10 sub-agents at a time (default) |
| Smaller fallback | `--quick` = 16 agents, 4 rounds, about 91 sub-agent calls |


---

## How to run it

1. Open the project folder `D:\fast-food-management-system` in the tool where the arena skill is installed.
2. (Recommended) Turn on accept-edits mode for the run. The sub-agents write hundreds of files into `.arena/`, and each one asks for approval otherwise.
3. Paste the whole prompt below, starting with `/arena --agents 100`.
4. When it finishes, the winning plan is in `.arena/<run>/`, and `.arena/LATEST` points to that run.

> **Note:** starting a new run points `.arena/LATEST` at the new run. The older unfinished run `run-20261221204706-s20261222` stays as it is.

---

## Before you run it

- **Rotate the leaked credentials now.** `REVIEW_REPORT.md` (SEC-19) says the tracked `fast-food-management-system.zip` contains a real API `.env`: database, JWT, Cloudinary and Redis credentials. Change those keys now; don't wait for the plan.
- The prompt tells every agent never to open that zip or any `.env` file.

---

## The prompt (copy everything inside the block)

````text
/arena --agents 100 Write the final, production-ready IMPLEMENTATION PLAN for my fast-food delivery platform. If my developer partner follows the plan, an independent re-review using the same method as REVIEW_REPORT.md must score the system 10/10 in every area: code quality, structure, performance, security and market readiness. The most important goal: a customer can order food smoothly and track the order live from start to finish without any problems. But the plan must cover ALL apps, frontend and backend.

## Read these first (absolute paths)
- D:\fast-food-management-system\REVIEW_REPORT.md: full engineering review (commit 6a62b15). Current scores: Code quality 7.0, Structure 7.0, Performance 6.5, Security 4.5, Market readiness 5.5, overall 5.9/10. It has 87 findings with IDs: CQ-01..CQ-28, ST-01..ST-11, IN-01..IN-13, PF-01..PF-16, SEC-01..SEC-19. It also has a technology table (section 4), a target architecture and roadmap (section 5), and Appendix A, which lists what is already fixed.
- D:\fast-food-management-system\CUSTOMER_EXPERIENCE.md: the full customer journey (10 stages), every screen and state, the business rules, and 14 customer-facing problems in section 8 (#1..#14).
- Also: PROJECT.md, CLAUDE.md, AUDIT_AND_ROADMAP.md (partly outdated; the review's Appendix A says which items are fixed), render.yaml, Dockerfile, turbo.json, pnpm-workspace.yaml, .github\workflows.

## The system
- pnpm + Turborepo monorepo at D:\fast-food-management-system, TypeScript strict.
- apps\api: NestJS 10, MongoDB/Mongoose 8, Redis + BullMQ, Socket.IO with the Redis adapter, JWT + refresh rotation, FCM, Cloudinary.
- apps\customer: React 18 + Vite + TanStack Query + Zustand, web app plus Capacitor Android app. Ordering, checkout with a map pin, live tracking, delivery OTP, orders, profile.
- apps\rider: React + Vite + Capacitor. Delivery offers, navigation, OTP delivery, cash ledger, settlement QR, background GPS.
- apps\admin: React + Vite + Recharts. Live order board, menu, riders, store settings, promos, analytics, kitchen ticket printing.
- packages\shared-types, packages\ui, packages\utils.

## Fixed business rules. The plan must NOT change these
- One restaurant in Chiniot, Punjab. Delivery only within a 15 km radius (it must not become admin-editable beyond 15 km, see ST-11).
- Cash on delivery only for now. Online payments may only appear as a later item, behind a provider abstraction, without breaking COD.
- Rider cash ledger and settlement, the 6-digit doorstep delivery OTP, Leaflet + OpenStreetMap-style maps, FCM push.
- Money is always integer paisa, and the server decides the final price.

## Rules for every agent
1. Check every claim against the code on disk. Line numbers may have shifted, so follow the identifiers. If a finding is already fixed or wrong, say so with evidence. Don't plan work that is already done.
2. Do NOT modify project files. The output is a plan, not code.
3. NEVER open, extract or print the contents of fast-food-management-system.zip or any .env file. They contain real secrets (SEC-19). Refer to them by name only.
4. Keep the current stack unless replacing something gives a clearly measurable gain that is worth its cost. Every "replace" decision needs: the benefit, the migration effort and the risk. No full rewrites.
5. Be concrete: name the exact files, modules, endpoints, schemas, socket events and tests. Generic advice that could apply to any project counts as a failure.

## What the plan must contain
1. **Executive summary**: current score versus target for each area, and the main ideas that get each one to 10.
2. **What "10/10" means**: for each of the 5 areas, the objective evidence a re-reviewer would need to see (e.g. zero Critical/High findings left, coverage numbers, latency budgets met, a restore drill done, every secret rotated). Then map each piece of evidence to the work packages that produce it.
3. **Target customer experience** (most important section): the ideal flow step by step. Open the app → browse/search → customise → cart → checkout with map pin → identity check → place order → live tracking (status, rider on the map, ETA, OTP) → handover → rating → reorder. For each step, cover: what the customer sees, the loading, empty, offline and error states, the backend calls and socket events behind it, and the problems it closes. The order must never be lost, charged twice, or show a different total from what is collected at the door. Tracking must keep working through network loss, app background/kill, and server restarts.
4. **Rider, admin and backend flows** at the same level of detail: dispatch, offer expiry, rider online/offline status, failed delivery and re-dispatch, cash ledger, settlement, live board exceptions, store settings, promos, analytics.
5. **Work packages** grouped into phases: Phase 0 emergency (security/secrets), Phase 1 launch blockers, Phase 2 public launch, Phase 3 market-leading. Each package needs: ID, title, app(s), files/modules touched, finding IDs closed, approach, acceptance criteria that can be tested, the tests to add, effort (S/M/L), dependencies, risk, and how to roll it back.
6. **Traceability matrix**: EVERY finding ID (CQ-01..28, ST-01..11, IN-01..13, PF-01..16, SEC-01..19) and every customer problem #1..#14 → the work package that closes it, or "already fixed" / "won't fix" with a reason. Nothing may be missing.
7. **Architecture and technology**: the target architecture as a Mermaid diagram. Keep/replace decisions per layer (hosting and region, database transactions/outbox, cache/queue, real-time, API contract, observability, maps tiles, push, auth), with numbers.
8. **Quality strategy**: unit, integration (real Mongo), order-lifecycle end-to-end tests, frontend component tests, load tests (k6/Artillery), real-device Android tests, coverage gates, performance budgets (API p95, bundle sizes, time to first screen) enforced in CI.
9. **Production operations**: environments (dev/staging/prod), CI/CD release gates, secrets management, backups and restore drill, monitoring/alerts/SLOs, incident runbook, data migrations, Play Store release steps.
10. **Go-live checklist**: a pass/fail list that must be fully green before real customers use the system.
11. **Decisions for the owner**: anything that trades user experience against security or cost (e.g. customer OTP by SMS/WhatsApp vs PIN vs device trust, hosting region and monthly cost). Give the options, a recommendation and the cost of each.
12. **Timeline**: a realistic week-by-week sequence for a small team (1–2 developers), showing which items can run in parallel.

## How the plan should be judged
- Completeness: every finding and customer problem is accounted for. A missing ID is a serious defect.
- Correctness: claims and file references match the real code, nothing already fixed is planned again, and no business rule is broken.
- Customer outcome: ordering and live tracking are reliable, fast and trustworthy in every failure case.
- 10/10 credibility: each area has objective evidence and the work that produces it, not just promises.
- Actionability: a developer can start on Monday from this document without asking questions. Packages are ordered by risk, with clear acceptance tests.
- Realism: effort, cost and sequence are believable for a small team. No unnecessary rewrites.

## Output
One self-contained Markdown document, structured exactly as the 12 sections above, written in clear, simple English that my developer partner can follow.
````
