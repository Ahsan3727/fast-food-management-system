Do a full review of my fast-food delivery platform: how well the code is written, how the project is structured, and which technologies it should use to be faster and ready for real customers. Give me one prioritised report I can act on.

## The project
- Monorepo at D:\fast-food-management-system (pnpm 9 workspaces + Turborepo, TypeScript 5.6, Node >= 20).
- Apps:
  - D:\fast-food-management-system\apps\api      (backend API, real-time Socket.IO gateway)
  - D:\fast-food-management-system\apps\customer (customer ordering app, Vite + React, packaged with Capacitor for Android)
  - D:\fast-food-management-system\apps\rider    (rider delivery app, Vite + React, Capacitor)
  - D:\fast-food-management-system\apps\admin    (restaurant admin panel)
- Shared packages: packages\shared-types, packages\ui, packages\utils
- Read these first for context: PROJECT.md, CLAUDE.md, AUDIT_AND_ROADMAP.md, turbo.json, pnpm-workspace.yaml, Dockerfile, render.yaml, .github\workflows.
- Also at the repo root: CUSTOMER_EXPERIENCE.md, an earlier customer-point-of-view overview of the customer app. Use it as context if helpful, but verify every claim against the code on disk.
- Business rules that must stay: one restaurant in Chiniot (Pakistan), 15 km delivery radius, cash on delivery, rider cash ledger and settlement, live rider tracking on Leaflet + OpenStreetMap, push notifications via FCM.

## What I want reviewed
1. Code quality: correctness bugs, error handling, type safety, duplicated code, dead code, naming, test coverage gaps. Point to specific files and lines.
2. Structure: monorepo layout, how the apps share types and UI, module boundaries in the API, folder conventions, coupling between the apps, config and env handling.
3. How the apps work together: the order lifecycle from customer to admin to rider to delivered, socket events, auth across apps. Find places where it breaks or gets out of sync.
4. Speed and scalability: API latency, database queries and indexes, caching, socket fan-out, bundle size, mobile start-up time, map and tracking performance, behaviour under load (e.g. 500 orders per hour at peak).
5. Technology choices: for each layer (backend framework, database/ORM, cache/queue, real-time, frontend framework/state, mobile packaging, maps, hosting/CI), say whether to keep or replace it. For anything you would replace, name the alternative and give the measurable benefit, the migration cost and the risk. Don't recommend a rewrite unless the gain is clearly worth it.
6. Security and production readiness: auth/JWT, input validation, rate limiting, secrets, logging/monitoring, backups.

## Rules
- Base every finding on the real code on disk. Quote the file path (and line where you can). No generic advice that could apply to any project.
- Don't change any project files. This is a review, not an implementation.
- Each finding gets a severity (Critical / High / Medium / Low), the effort (S/M/L), and a concrete fix.

## What done looks like
One Markdown report with:
1. Executive summary: overall score out of 10 for code quality, structure, performance, security and market readiness, with one line on each.
2. Top 10 most important fixes, in priority order.
3. Detailed findings grouped by the six areas above.
4. A technology recommendation table: Layer | Current | Keep or Replace | Recommended | Why (speed/cost/scale) | Migration effort.
5. A target architecture diagram (Mermaid) and a phased roadmap (Now / Next 1 month / Later).

## Constraints
- Write the final answer only as the Markdown report itself.
- Do not create, edit, or delete any project files outside your arena directory.
- Do not include secrets or real credentials.
- Write in clear English.
- The report must stand alone without this conversation.
