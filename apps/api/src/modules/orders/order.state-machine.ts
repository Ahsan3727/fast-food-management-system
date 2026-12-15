import { OrderStatus, Role } from '@fastfood/shared-types';

/**
 * Order state machine.
 * Key: current status → Value: allowed next statuses and who can trigger them.
 * The server is the ONLY authority on status changes.
 */

type AllowedTransition = { to: OrderStatus; roles: Role[] };

export const ORDER_TRANSITIONS: Partial<Record<OrderStatus, AllowedTransition[]>> = {
  [OrderStatus.PLACED]: [
    { to: OrderStatus.ACCEPTED, roles: [Role.ADMIN, Role.STAFF] },
    { to: OrderStatus.REJECTED, roles: [Role.ADMIN, Role.STAFF] },
    { to: OrderStatus.CANCELLED, roles: [Role.CUSTOMER, Role.ADMIN, Role.STAFF] },
  ],
  [OrderStatus.ACCEPTED]: [
    { to: OrderStatus.PREPARING, roles: [Role.ADMIN, Role.STAFF] },
    { to: OrderStatus.CANCELLED, roles: [Role.ADMIN, Role.STAFF] },
  ],
  [OrderStatus.PREPARING]: [
    { to: OrderStatus.READY, roles: [Role.ADMIN, Role.STAFF] },
    { to: OrderStatus.CANCELLED, roles: [Role.ADMIN, Role.STAFF] },
  ],
  [OrderStatus.READY]: [
    // RIDER_ASSIGNED is intentionally NOT reachable through the generic
    // transition endpoint: rider assignment must be atomic and also set
    // riderId. Use POST /orders/:id/accept (rider) or /assign-rider (staff).
    { to: OrderStatus.CANCELLED, roles: [Role.ADMIN, Role.STAFF] },
  ],
  [OrderStatus.RIDER_ASSIGNED]: [
    { to: OrderStatus.PICKED_UP, roles: [Role.RIDER] },
    { to: OrderStatus.CANCELLED, roles: [Role.ADMIN] },
  ],
  [OrderStatus.PICKED_UP]: [
    { to: OrderStatus.DELIVERY_FAILED, roles: [Role.RIDER] },
  ],
};

export function canTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  const allowed = ORDER_TRANSITIONS[from] ?? [];
  return allowed.some((t) => t.to === to && t.roles.includes(role));
}
