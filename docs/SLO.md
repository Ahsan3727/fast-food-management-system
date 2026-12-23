# Observability SLOs & Error Budgets (`WP-21`)

## 1. Service Level Indicators & Objectives

| SLO Name | SLI Definition | 28-Day Target | Monthly Error Budget |
|---|---|---|---|
| `api_availability` | Proportion of HTTP requests not returning `5xx` | **99.9%** | `0.1%` (~40 min/mo) |
| `order_create_success` | Successful `POST /v1/orders` creations divided by total checkout submissions | **99.9%** | `0.1%` |
| `delivery_completion` | Orders reaching `DELIVERED` vs total `DELIVERED + DELIVERY_FAILED` | **99.9%** | `0.1%` |
| `tracking_freshness` | Rider GPS telemetry frames received within `<= 15s` age threshold | **99.5%** | `0.5%` |

## 2. Live Instrumentation Endpoints

Admin-authenticated runtime telemetry exposed via [`MetricsController`](../apps/api/src/common/metrics/slo-metrics.service.ts):

- `GET /v1/metrics/slo` — JSON SLO summary with `actual`, `burnRate`, `errorBudgetRemainingRatio`, `freezeRecommended`, and `httpLatencyMs` (`p50` / `p95`).
- `GET /v1/metrics/prometheus` — Prometheus exposition format (`fastfood_http_requests_total`, `fastfood_http_5xx_total`, `fastfood_slo_burn_rate`, `fastfood_http_latency_p95_ms`).

## 3. Burn-Rate Alerts & Error Budget Policy

| Severity | Multi-Window Condition | Action |
|---|---|---|
| **SEV-1 Page** | `burnRate >= 14.4` over 1h AND 5m | Page on-call; verify `/v1/health`, roll back recent deploy, pause ordering if data at risk. |
| **SEV-2 Ticket** | `burnRate >= 2.0` over 6h | Investigate 5xx/latency logs and Sentry errors next business morning. |
| **Error Budget Freeze** | `freezeRecommended: true` (`burnRate >= 1.0`) | Halt non-reliability feature launches until root-cause fixes restore error budget margin. |
