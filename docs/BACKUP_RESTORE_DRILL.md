# Quarterly Backup & Redis-Wipe Drill Record

## Drill Procedure (`WP-19` / §9.3)

1. Restore latest MongoDB Atlas continuous snapshot into an isolated scratch/staging cluster.
2. Point staging API (`render.staging.yaml`) at the restored snapshot + run `pnpm --filter @fastfood/api migrations:status`.
3. Compare collection counts (`orders`, `users`, `riders`, `promocodes`) against snapshot baseline totals.
4. Flush staging Redis (`FLUSHALL`) while at least 1 test order is `READY` with expired `dispatch.offerExpiresAt` and 1 `order_events` document is `pending`.
5. Confirm within 20s:
   - `DispatchSweeperService` re-escalates `ORDER_NO_RIDER` from MongoDB.
   - `OrderOutboxService` flushes pending outbox events to `dispatched`.

## Drill Log

| Date (PKT) | Restored Snapshot Time | Collection Count Match | Redis-Wipe Recovery Time | Executor | Result |
|---|---|---|---|---|---|
| *Scheduled before public launch* | — | — | — | Owner / Ops | Pending live Atlas cluster |
