---

## 7. Architecture and technology

### 7.1 Target architecture

Kept from today: the pnpm/Turborepo monorepo, NestJS modular monolith, MongoDB/Mongoose, Redis/BullMQ, Socket.IO, the three React/Vite apps, Capacitor, Leaflet, FCM, Cloudinary. Added: staging, paid always-on hosting, Mongo transactions + an outbox fallback, reconciliation, observability, audit, web push, and a generated API contract.

```mermaid
flowchart LR
  subgraph Clients
    CW["Customer web<br/>React + Vite + SW/web push"]
    CA["Customer Android<br/>Capacitor + FCM"]
    AW["Admin web<br/>React + Vite"]
    RA["Rider Android<br/>Capacitor + background GPS + FCM"]
  end

  subgraph Edge
    CDN["Static hosting / CDN<br/>customer · admin · rider"]
    API["NestJS API<br/>REST /v1 + Socket.IO<br/>always-on · one region"]
  end

  subgraph Data
    MDB[("MongoDB Atlas<br/>replica set · PITR backups")]
    RDS[("Redis<br/>cache · BullMQ · socket adapter<br/>rate limits · presence · QR jti")]
  end

  subgraph Workers
    WK["BullMQ workers<br/>dispatch · presence · reconciliation<br/>notifications"]
  end

  subgraph External
    FCM["Firebase Cloud Messaging"]
    CLD["Cloudinary"]
    OBS["Sentry · uptime · pino logs"]
    SECS["Secret store<br/>CI secrets + gitleaks"]
    MAPS["Map tiles<br/>OSM-compatible provider"]
  end

  CW --> CDN --> API
  CA --> API
  AW --> CDN
  RA --> API
  API --> MDB
  API --> RDS
  API --> FCM
  API --> CLD
  API --> MAPS
  API --> OBS
  RDS --> WK
  WK --> FCM
  WK --> API
  MDB --> WK
  SECS --> API
```

### 7.2 Keep/replace decisions per layer

Every "replace" gives the measurable benefit, the migration effort and the risk, as required.

| Layer | Current | Decision | Recommended | Benefit (with numbers) | Migration effort | Risk |
|---|---|---|---|---|---|---|
| **Hosting & region** | Render free, Singapore; Atlas/Redis regions undocumented | **Replace** | Render Starter always-on; Atlas M10+ and paid Redis **co-located** with the API. Phase 1: all Singapore. Move all three to Mumbai only if measured p95 misses the budget | Removes the idle-sleep/dropped-WebSocket class entirely. Client RTT: Chiniot→Singapore 120–180 ms vs Chiniot→Mumbai 40–80 ms (estimates) → ~80–100 ms saved per API call, ~0.3–0.5 s across a 4-call checkout. Cost est. $7 + $57 + $10 ≈ **$74/month** | S–M: plan change + dashboard, 1 maintenance window if the DB region moves | Low–medium: cost; a DB region move needs a restore from backup |
| **Database** | Atlas + Mongoose, no transactions | **Keep, harden** | Same + multi-document transactions for delivery/order money writes, an outbox fallback, backups, reviewed indexes | No lost rider cash or loyalty points on a crash; a nightly reconciliation catches drift. Atlas replica sets already support it (0 extra cost beyond the M10 backup tier) | M: transaction helper, session threading through 3 services, tests | Medium: transaction retries and standalone-Mongo fallback |
| **Cache/queue** | Redis + BullMQ (dispatch only) | **Keep, expand** | Paid Redis; BullMQ for dispatch, presence, reconciliation, notification retries, settlement export | Menu cache removes most menu DB reads (target ≥ 90% hit ratio → ~80% fewer menu reads in the load test); presence and reconciliation reuse the same queue. Queue depth alert > 100 | S–M | Low: monitor queue depth and failed jobs |
| **Real-time** | Socket.IO + Redis adapter, WebSocket-only, per-rider fan-out | **Keep, fix** | Socket.IO with polling fallback, batched fleet snapshots (1/s), `leave:order`, throttled `join:order` | At 125 riders × 10 staff tabs the current per-rider fan-out is ~430 message deliveries/s; a 1 s fleet snapshot is ~10/s. Room leak fixed | S (minutes for transports) + M for batching | Low: polling increases connections slightly |
| **API contract** | Hand-written DTOs + hand-written frontend types | **Replace** | `@nestjs/swagger` → `openapi.json` → generated typed client in `packages/api-client` | The 4 confirmed contract bugs (CQ-01/02/03/15) become compile errors; 42 DTO classes become one documented contract; removes 4+ duplicated type sites | M–L (~6–8 days) | Medium: client churn across 3 apps; migrate admin first |
| **Observability** | Console logs + `/health` | **Replace/Add** | Sentry (API + 3 apps, PII-scrubbed), pino with request IDs, uptime monitor, metrics endpoint, alerts | From 0 error tracking/0 request IDs/0 uptime alerts to every 5xx with a request ID and a page within 5 min. Retention 14 days logs, 30 days Sentry | M (~3 days) | Medium: PII in error payloads → scrub in `beforeSend` |
| **Maps / tiles** | Leaflet + public OSM tiles | **Keep Leaflet; replace tiles** | Leaflet + a commercial or self-hosted OSM-compatible tile source (key in env, attribution) | Public OSM tiles are best-effort and can be throttled/blocked; a blank map breaks tracking. Free tiers are roughly 100k–200k tiles/month (confirm per provider); paid plans start around $25–50/month (est.) | S–M (~2 h code + account) | Low–medium: provider terms on caching/offline |
| **Push** | FCM native only; no `google-services.json`; no web push | **Keep, complete** | FCM native (CI secret) + web push (VAPID) for the customer web app | A killed rider app still gets offers; a closed customer tab still gets status updates. Today native push cannot work at all in the APK | S + device testing | Low: device matrix |
| **Auth** | Custom JWT + refresh rotation, phone-only guest | **Keep, harden** | Same + OTP/device trust, scoped guest token, password reset, token family reuse detection, separate settlement key | Account takeover by phone number closed; no password lockout; stolen refresh token revokes the family | M | Medium: identity UX changes conversion → feature flag + device trust |
| **Payments** | COD only | **Keep** (business rule) | COD; provider abstraction in Phase 3 | No change to the COD ledger; online payments are additive later | L when added | Medium when added |
| **Frontend stack** | React 18/Vite/TanStack/Zustand | **Keep** | Same + lazy routes, local fonts, shared api-client | Bundle budgets: customer ≤ 160 KB gzip initial, rider ≤ 170 KB, admin ≤ 200 KB | S–M | Low |
| **Mobile packaging** | Capacitor 8 | **Keep** | Same + CI-built APK/AAB | A React Native rewrite would cost months with no measured gain for a map + forms app | S | Low |
| **Admin charts/printing** | Recharts, browser 80 mm print | **Keep** | Same; print bridge in Phase 3 | Adequate for one kitchen; no rewrite | S | Low |
| **Runtime** | Node 20 (EOL April 2026) | **Replace/upgrade** | Node 24 LTS (22 if a dependency lags) | Security patches resume; no benchmarked speed claim | S (~0.5–1 day): Docker, CI, engines, `.nvmrc`, rebuild `argon2` | Low–medium: native addon rebuild |
| **Testing** | Jest/Vitest, mocked persistence, no coverage gate | **Keep, extend** | + real-Mongo integration specs, lifecycle e2e, coverage gate, k6, Lighthouse | Today no API test touches Mongo semantics; the money paths are where mock/production divergence loses cash | M (~4–5 days) | Medium: e2e flakiness → pin versions |

### 7.3 Data model changes (new collections and fields)

| Collection / field | Purpose | Package |
|---|---|---|
| `AuditLog {actorId, action, targetId, before, after, at, ip, userAgent}` | Append-only privileged-action trail | P2-02 |
| `promo_redemptions {promoId, userId, orderId, createdAt}` unique `(promoId, orderId)`, index `(promoId, userId)` | Atomic promo accounting and refund | P1-06 |
| `ReconciliationReport {date, riderId, expectedPaisa, ledgerPaisa, diffPaisa, orderId, kind, createdAt}` | Nightly money reconciliation | P1-03 |
| `LedgerOutbox {orderId, kind, payload, appliedAt, attempts}` | Fallback when transactions are unavailable | P1-03 |
| `Order.deliveredAt`, `Order.ledgerAppliedAt`, `Order.checkoutSessionId` | Correct revenue day, reconciliation, guest-token scope | P1-03, P1-01, P2-05 |
| `Order.rating` read-back (already stored) | Rating UI | P1-20 |
| `RefreshToken.familyId`, `jti`, `usedAt`, `revokedAt` | Reuse detection | P1-13 |
| `User.trustedDevices[{deviceHash, createdAt, expiresAt}]`, `User.lastSeenAt` | Device trust; rider presence display | P1-01, P1-14 |
| `StoreSettings` radius clamped at 15 km | Business rule enforcement | P1-04 |
| `migrations` ledger | Migration history | P2-08 |

No collection is dropped. All changes are additive, which keeps rollback simple.
