import { ForbiddenException } from '@nestjs/common';
import { OrderStatus, Role } from '@fastfood/shared-types';
import { AuthenticatedUser } from '../auth/types/authenticated-user';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';

export type OrderOwner =
  | { type: 'account'; userId: string }
  | { type: 'session'; sessionId: string };

export interface OrderIdentityFields {
  _id: any;
  orderNumber?: string;
  customerId?: any;
  claimedByUserId?: any;
  placedBySessionId?: string | null;
  deviceFcmToken?: string | null;
  riderId?: any;
}

/**
 * Single authoritative resolver for order ownership (`WP-02`).
 * Reads `customerId` only inside this module; other order code should call these helpers.
 */
export function resolveOrderOwner(order: Pick<OrderIdentityFields, 'customerId' | 'placedBySessionId'>): OrderOwner {
  if (order.customerId) {
    return { type: 'account', userId: String(order.customerId) };
  }
  return { type: 'session', sessionId: String(order.placedBySessionId ?? '') };
}

/** Returns a Mongo query fragment matching the current owner of `order` for atomic updates. */
export function ownerFilter(order: Pick<OrderIdentityFields, 'customerId' | 'placedBySessionId'>): Record<string, unknown> {
  const owner = resolveOrderOwner(order);
  if (owner.type === 'account') {
    return { customerId: owner.userId };
  }
  return { placedBySessionId: owner.sessionId, $or: [{ customerId: null }, { customerId: { $exists: false } }] };
}

export function actorRef(user: Pick<AuthenticatedUser, 'userId' | 'sessionId' | 'sessionLevel' | 'role'>): string {
  if (user.role === Role.CUSTOMER && user.sessionLevel === 'limited') {
    return `session:${user.sessionId}`;
  }
  return `user:${user.userId}`;
}

export function assertCustomerAccess(order: OrderIdentityFields, user: AuthenticatedUser): void {
  if (user.role !== Role.CUSTOMER) return;

  if (user.sessionLevel === 'limited') {
    if (!order.placedBySessionId || order.placedBySessionId !== user.sessionId) {
      throw new ForbiddenException('Access denied');
    }
    return;
  }

  // Verified customer session: owns account orders, claimed orders, or unclaimed orders from this session
  const matchesAccount = Boolean(order.customerId && String(order.customerId) === user.userId);
  const matchesClaimed = Boolean(order.claimedByUserId && String(order.claimedByUserId) === user.userId);
  const matchesSession = Boolean(
    !order.customerId && order.placedBySessionId && order.placedBySessionId === user.sessionId,
  );
  if (!matchesAccount && !matchesClaimed && !matchesSession) {
    throw new ForbiddenException('Access denied');
  }
}

export async function emitOrderEvent(
  gateway: RealtimeGateway | undefined,
  notifications: NotificationsService | undefined,
  usersService: UsersService | undefined,
  order: OrderIdentityFields,
  event: string,
  payload: Record<string, unknown>,
  statusForPush?: OrderStatus,
): Promise<void> {
  const orderId = String(order._id);
  const owner = resolveOrderOwner(order);

  if (owner.type === 'account') {
    gateway?.emitToCustomer?.(owner.userId, event, payload);
  }
  if (order.placedBySessionId) {
    gateway?.emitToSession?.(order.placedBySessionId, event, payload);
  }
  gateway?.emitToOrder?.(orderId, event, payload);
  gateway?.emitToRestaurant?.(event, payload);
  if (order.riderId) {
    gateway?.emitToCustomer?.(String(order.riderId), event, payload);
  }

  if (statusForPush && notifications) {
    const pushTargets = new Set<string>();
    if (order.deviceFcmToken) {
      pushTargets.add(order.deviceFcmToken);
    }
    if (owner.type === 'account' && usersService) {
      try {
        const customer = await usersService.findById(owner.userId);
        if (Array.isArray((customer as any)?.deviceTokens)) {
          for (const dt of (customer as any).deviceTokens) {
            if (dt?.token) pushTargets.add(dt.token);
          }
        }
        if (customer?.fcmToken && !pushTargets.size) {
          pushTargets.add(customer.fcmToken);
        }
      } catch {
        // non-fatal push lookup
      }
    }
    const [first, ...rest] = [...pushTargets];
    if (first) {
      await notifications
        .notifyCustomerOrderStatus(first, String(order.orderNumber ?? ''), statusForPush, orderId)
        .catch(() => {});
    }
    if (rest.length > 0 && typeof notifications.sendToTokens === 'function') {
      await notifications
        .sendToTokens(rest, `Order #${order.orderNumber ?? ''}`, `Status: ${statusForPush}`, {
          type: 'ORDER_STATUS',
          orderId,
          status: statusForPush,
        })
        .catch(() => {});
    }
  }
}
