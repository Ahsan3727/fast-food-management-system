# Incident Runbook

## Severity Levels

- **SEV-1 (Ordering / Dispatch Halted):** `/v1/health` failing, 5xx > 5%, or customer checkout broken.
- **SEV-2 (Degraded):** Push notifications / Redis down, map tile rate-limiting, slow admin board.

## Immediate Triage Steps

### 1. API Down (`/v1/health` failing)
1. Inspect Render / container logs (`GET /v1/health` reports `mongo` and `redis` probe states).
2. If caused by a recent release, immediately execute Render Rollback / redeploy previous Docker image digest (`render.yaml` / Render dashboard -> *Rollback to previous deploy*).
3. Verify MongoDB Atlas connectivity and IP allowlists (`0.0.0.0/0` or Render egress).

### 2. Emergency Ordering Circuit Breaker (`ORDERING_PAUSED`)
When kitchen/rider capacity collapses or an external outage impacts order integrity:
1. Set `ORDERING_PAUSED=true` in API environment variables (or toggle store open/closed in Admin Store Settings).
2. Existing active orders continue progressing to delivery and tracking stays reachable (`/orders/:id/track`); new `POST /v1/orders` calls fail cleanly with HTTP `503`.

### 3. Rider Dispatch Stalled / Stuck `READY` Orders
1. Check `/v1/health`: if Redis is degraded, `DispatchSweeperService` handles `45s` offer escalation automatically from MongoDB every `15s`.
2. Staff can manually assign an online rider via Admin Order Drawer -> *Assign Rider*.

### 4. Doorstep Cash Mismatch / OTP Lockout
- **OTP locked (5 wrong attempts):** Admin verifies customer identity via phone and executes *Admin Deliver Override* (`POST /v1/orders/:id/admin-deliver-override`).
- **Cash shortage at doorstep:** Rider files *Report Cash Shortage / Issue* (`POST /v1/orders/:id/cash-exception`); Admin resolves in Order Drawer via `accept_shortage`, `charge_rider`, `customer_receivable`, or `reverse_cash`.
