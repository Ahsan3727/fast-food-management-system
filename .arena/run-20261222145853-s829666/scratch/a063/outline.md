# Outline check (against task.md, section by section)

Required 12 sections -> outline:
1. Executive summary -> §1
2. What 10/10 means -> §2 (per area: evidence + package mapping)
3. Target customer experience -> §3 (12 steps + failure matrix)
4. Rider/admin/backend flows -> §4 (4.1 rider, 4.2 admin, 4.3 backend)
5. Work packages by phase -> §5 (WP0.x, WP1.x, WP2.x, WP3.x)
6. Traceability: 87 IDs + 14 customer problems -> §6
7. Architecture Mermaid + keep/replace per layer -> §7
8. Quality strategy -> §8
9. Production operations -> §9
10. Go-live checklist -> §10
11. Decisions for owner -> §11
12. Timeline -> §12

Failure modes to make impossible:
- [ ] any of the 101 traceability entries missing
- [ ] re-planning already-fixed items (Appendix A list must appear as "already fixed")
- [ ] business rule broken: 15 km cap, COD only, OTP, Leaflet, paisa, server price
- [ ] generic advice without files/endpoints/tests
- [ ] claims not checked against code (verify with greps)
- [ ] no objective 10/10 evidence
- [ ] no failure-case coverage for ordering/tracking
- [ ] no acceptance criteria / rollback per package
- [ ] padding that hurts clarity
- [ ] sections out of order or missing
- [ ] contradicting numbers across sections
- [ ] forgetting all apps: customer, rider, admin, api, packages, android
