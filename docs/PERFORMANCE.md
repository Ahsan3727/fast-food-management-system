# Performance & Load Testing

## Frontend Initial Bundle Budgets

Enforced in CI via `node scripts/check-bundle-budgets.mjs --strict`:

| App | Budget (Initial JS gzip) | Code-Splitting Strategy |
|---|---|---|
| `@fastfood/customer` | `<= 180.0 KB` | React.lazy route chunks, separate `vendor`, `query`, and `maps` (`leaflet`) chunks |
| `@fastfood/rider` | `<= 180.0 KB` | React.lazy heavy map/order views + `ResilientTileLayer` |
| `@fastfood/admin` | `<= 200.0 KB` | React.lazy analytics/dashboard routes + `vendor-recharts` & `vendor-forms` chunks |

Self-hosted fonts (`Inter`) replace Google Fonts CDN links across all apps so offline cold starts preserve typography without blocking network requests.

## API Latency Targets (500 Orders/Hour Scale)

| Endpoint / Flow | Target p95 | Enforcement |
|---|---|---|
| `POST /v1/orders` (create) | `<= 250 ms` (in-region) | `tests/load/order-lifecycle.js` k6 threshold |
| `GET /v1/menu` (cached) | `<= 80 ms` | `tests/load/menu-browse.js` k6 threshold |
| `GET /v1/orders/active` (admin board) | `<= 150 ms` | Structured logger + k6 threshold |
| Error rate at peak load | `< 1%` | k6 `http_req_failed` threshold |

## Running Load Tests (k6)

Scripts live in `tests/load/` (`smoke.js`, `menu-browse.js`, `order-lifecycle.js`) and CI workflow `.github/workflows/load.yml`:

```bash
# Smoke verification against staging
API_BASE_URL=https://staging-api.example.com/v1 k6 run tests/load/smoke.js

# 500 orders/hour mixed traffic & order lifecycle scenario
API_BASE_URL=https://staging-api.example.com/v1 k6 run tests/load/order-lifecycle.js
```

Never point load scenarios at the production cluster; always execute against staging (`render.staging.yaml`) and store JSON/HTML k6 summaries in CI workflow artifacts.
