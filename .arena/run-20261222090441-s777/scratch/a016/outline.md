# Outline for final (restructured from draft)

Order changed from findings-first to user-first: the reader is the owner/lead dev who needs
to know what to do next, so the verdict and the short list come before the evidence.

0. Title, scope line, "If you only do three things" (rotate secrets, fix cash, pay for hosting)
1. Assumptions (single restaurant, COD, pilot definition, line numbers as of this tree)
2. Executive summary
   - Scorecard table (code, structure, performance, security, market readiness, overall)
   - The two honest readings (dialectic) then the synthesis verdict
   - What is already strong (short, so the critique is credible)
3. Top 10 fixes, priority-ordered table with severity/effort/where
4. Detailed findings, six required areas, each finding: ID, severity, effort, location, problem, fix
   A. Code quality (correctness/money first, then typing, then dead/stale)
   B. Structure (module boundaries, packages, config, tests, repo hygiene)
   C. How the apps work together (contract drift, sockets, board cap, auth, multi-device)
   D. Speed & scalability (hosting, FCM, bundles, cache, worker, indexes, load test)
   E. Technology choices (the required table + three dialectic deep-dives:
      Mongo vs Postgres, Capacitor vs React Native, Leaflet/OSM vs Google Maps)
   F. Security & production readiness (zip secrets first, then takeover, backups, monitoring,
      token storage, smaller items)
5. Target architecture (Mermaid)
6. Phased roadmap Now / Next 1 month / Later, plus "what not to do"
7. Go-live checklist (10 checkboxes)

Style decisions for the rewrite:
- Every claim has a path:line or a measured number.
- Rupee examples for money bugs.
- Severity + effort on every finding.
- No generic advice; no secrets; no mention of models, cards or competitors.
- Keep the report standalone: explain the stack briefly at the top.
