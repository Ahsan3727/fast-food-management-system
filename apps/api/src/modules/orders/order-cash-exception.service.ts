import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { OrderStatus, PaymentMethod, PaymentStatus, SocketEvents } from '@fastfood/shared-types';
import { Order, OrderDocument } from './order.schema';
import {
  CustomerReceivable,
  CustomerReceivableDocument,
  RiderDebit,
  RiderDebitDocument,
} from './receivables.schema';
import { RidersService } from '../riders/riders.module';
import { UsersService } from '../users/users.service';
import { MenuService } from '../menu/menu.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.module';
import { PromosService } from '../promos/promos.module';
import { OrderOutboxService } from './outbox.service';
import { withTransaction } from '../../common/mongo-transaction';
import { emitOrderEvent, resolveOrderOwner } from './order-owner';

export type CashExceptionResolution =
  | 'accept_shortage'
  | 'charge_rider'
  | 'customer_receivable'
  | 'reverse_cash';

@Injectable()
export class OrderCashExceptionService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly ridersService: RidersService,
    private readonly usersService: UsersService,
    private readonly gateway: RealtimeGateway,
    private readonly notifications: NotificationsService,
    @Optional() private readonly menuService?: MenuService,
    @Optional() private readonly outbox?: OrderOutboxService,
    @Optional() private readonly audit?: AuditService,
    @Optional() @InjectModel(CustomerReceivable.name) private readonly receivableModel?: Model<CustomerReceivableDocument>,
    @Optional() @InjectModel(RiderDebit.name) private readonly debitModel?: Model<RiderDebitDocument>,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly promosService?: PromosService,
  ) {}

  async reportCashException(orderId: string, riderId: string, offeredPaisa: number, reason: string) {
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      throw new BadRequestException('Please describe why full cash was not collected');
    }

    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');
    if (order.riderId?.toString() !== riderId) throw new ForbiddenException('Not assigned rider');
    if (order.status !== OrderStatus.PICKED_UP) {
      throw new BadRequestException('Cash issue can only be reported while delivering (PICKED_UP)');
    }

    const expectedPaisa = Number(order.totalPaisa ?? 0);
    const now = new Date();
    const cashException = {
      expectedPaisa,
      offeredPaisa,
      discrepancyPaisa: offeredPaisa - expectedPaisa,
      reason: cleanReason,
      reportedBy: riderId,
      reportedAt: now,
      status: 'open' as const,
    };

    const updated = await this.orderModel.findOneAndUpdate(
      { _id: orderId, riderId, status: OrderStatus.PICKED_UP },
      {
        $set: { cashDiscrepancyPaisa: cashException.discrepancyPaisa, cashException },
        $push: {
          statusHistory: {
            status: OrderStatus.PICKED_UP,
            by: riderId,
            at: now,
            note: `Cash exception reported: offered Rs. ${Math.round(offeredPaisa / 100)} vs Rs. ${Math.round(expectedPaisa / 100)} (${cleanReason})`,
          },
        },
      },
      { new: true },
    );
    if (!updated) throw new ConflictException('Order status changed');

    await emitOrderEvent(this.gateway, this.notifications, this.usersService, updated, SocketEvents.ORDER_STATUS, {
      orderId,
      orderNumber: updated.orderNumber,
      status: updated.status,
      cashException,
    });
    return updated;
  }

  async adminResolveCashException(
    orderId: string,
    adminId: string,
    resolution: CashExceptionResolution,
    note?: string,
  ) {
    const updated = await withTransaction(this.connection, async (session) => {
      const q = this.orderModel.findById(orderId);
      if (session && typeof q?.session === 'function') q.session(session);
      const existing = q && typeof q.lean === 'function' ? await q.lean() : await q;

      if (!existing) throw new NotFoundException('Order not found');
      if (!existing.cashException || existing.cashException.status !== 'open') {
        throw new BadRequestException('Order does not have an open cash exception');
      }

      const riderId = String(existing.riderId ?? existing.cashException.reportedBy ?? '');
      const expectedPaisa = Number(existing.totalPaisa ?? 0);
      const offeredPaisa = Number(existing.cashException.offeredPaisa ?? 0);
      const shortfallPaisa = Math.max(0, expectedPaisa - offeredPaisa);
      const now = new Date();
      const resolvedException = {
        ...existing.cashException,
        status: 'resolved' as const,
        resolution,
        resolvedBy: adminId,
        resolvedAt: now,
        resolutionNote: note?.trim(),
      };

      if (resolution === 'reverse_cash') {
        const cancelled = await this.orderModel.findOneAndUpdate(
          { _id: orderId, 'cashException.status': 'open' },
          {
            $set: {
              status: OrderStatus.CANCELLED,
              cancellationReason: note?.trim() || 'Reversed due to uncollected COD cash',
              cashCollectedPaisa: 0,
              cashException: resolvedException,
              promoConsumed: false,
              'payment.status': PaymentStatus.PENDING,
            },
            $push: {
              statusHistory: {
                status: OrderStatus.CANCELLED,
                by: adminId,
                at: now,
                note: `Cash exception reversed: ${note?.trim() || 'Order cancelled'}`,
              },
            },
          },
          { new: true, ...(session ? { session } : {}) },
        );
        if (!cancelled) throw new ConflictException('Order already updated');
        const preCookState =
          !existing.status ||
          existing.status === OrderStatus.PLACED ||
          existing.status === OrderStatus.ACCEPTED;
        if (preCookState && existing.stockReserved && typeof this.menuService?.releaseStock === 'function') {
          await this.menuService.releaseStock(existing.items, session).catch(() => {});
        }
        const cancelOwner = resolveOrderOwner(existing);
        if (
          cancelOwner.type === 'account' &&
          (existing.loyaltyPointsUsed ?? 0) > 0 &&
          typeof this.usersService.adjustLoyaltyPoints === 'function'
        ) {
          if (session) await this.usersService.adjustLoyaltyPoints(cancelOwner.userId, existing.loyaltyPointsUsed, session);
          else await this.usersService.adjustLoyaltyPoints(cancelOwner.userId, existing.loyaltyPointsUsed).catch(() => {});
        }
        if (existing.promoConsumed && existing.promoCode && this.promosService) {
          const promoKey = cancelOwner.type === 'account' ? `u:${cancelOwner.userId}` : `p:${existing.contactPhone ?? ''}`;
          if (promoKey !== 'p:') {
            await this.promosService.refund(existing.promoCode, promoKey).catch(() => {});
          }
        }
        await this.outbox?.enqueue({
          eventType: SocketEvents.ORDER_STATUS,
          order: cancelled,
          payload: { orderId, status: OrderStatus.CANCELLED, cashException: resolvedException },
          statusForPush: OrderStatus.CANCELLED,
          session,
        });
        return cancelled;
      }

      // Option A: credit only actual collected cash to unsettledCashPaisa; shortfall is tracked separately in RiderDebit / CustomerReceivable
      const collectedPaisa = Math.min(Math.max(0, offeredPaisa), expectedPaisa);
      const delivered = await this.orderModel.findOneAndUpdate(
        { _id: orderId, 'cashException.status': 'open' },
        {
          $set: {
            status: OrderStatus.DELIVERED,
            deliveredAt: now,
            adminOverrideBy: adminId,
            cashCollectedPaisa: offeredPaisa,
            cashDiscrepancyPaisa: offeredPaisa - expectedPaisa,
            cashException: resolvedException,
            'payment.amountCollectedPaisa': offeredPaisa,
            'payment.status': PaymentStatus.COLLECTED,
          },
          $push: {
            statusHistory: {
              status: OrderStatus.DELIVERED,
              by: adminId,
              at: now,
              note: `Cash exception resolved (${resolution})${note?.trim() ? `: ${note.trim()}` : ''}`,
            },
          },
        },
        { new: true, ...(session ? { session } : {}) },
      );
      if (!delivered) throw new ConflictException('Order already updated');

      if (resolution === 'customer_receivable' && shortfallPaisa > 0 && this.receivableModel) {
        await new this.receivableModel({
          orderId,
          orderNumber: existing.orderNumber,
          customerId: existing.customerId ? String(existing.customerId) : undefined,
          contactPhone: existing.contactPhone,
          amountPaisa: shortfallPaisa,
          status: 'open',
          createdBy: adminId,
          note: note?.trim(),
        }).save(session ? { session } : undefined);
      }
      if (resolution === 'charge_rider' && shortfallPaisa > 0 && this.debitModel && riderId) {
        await new this.debitModel({
          orderId,
          orderNumber: existing.orderNumber,
          riderId,
          amountPaisa: shortfallPaisa,
          status: 'open',
          createdBy: adminId,
          note: note?.trim(),
        }).save(session ? { session } : undefined);
      }

      if (riderId && (delivered.payment?.method === PaymentMethod.COD || !delivered.payment?.method) && collectedPaisa > 0) {
        if (session) await this.ridersService.addUnsettledCash(riderId, collectedPaisa, session);
        else await this.ridersService.addUnsettledCash(riderId, collectedPaisa);
      }
      const owner = resolveOrderOwner(delivered);
      const earned = Number(delivered.loyaltyPointsEarned ?? 0);
      if (owner.type === 'account' && earned > 0 && !delivered.loyaltyAwarded && typeof this.usersService.adjustLoyaltyPoints === 'function') {
        const claimed = await this.orderModel.findOneAndUpdate(
          { _id: delivered._id, loyaltyAwarded: { $ne: true } },
          { $set: { loyaltyAwarded: true } },
          { ...(session ? { session } : {}) },
        );
        if (claimed) {
          if (session) await this.usersService.adjustLoyaltyPoints(owner.userId, earned, session);
          else await this.usersService.adjustLoyaltyPoints(owner.userId, earned).catch(() => {});
        }
      }

      await this.outbox?.enqueue({
        eventType: SocketEvents.ORDER_STATUS,
        order: delivered,
        payload: { orderId: delivered._id.toString(), status: OrderStatus.DELIVERED, cashException: resolvedException },
        statusForPush: OrderStatus.DELIVERED,
        session,
      });
      await this.audit
        ?.record({ actorId: adminId, action: 'order:resolve_cash_exception', targetId: orderId, after: { resolution, collectedPaisa, shortfallPaisa, note } })
        .catch(() => {});
      return delivered;
    });

    setImmediate(() => void this.outbox?.flushPending().catch(() => {}));
    return updated;
  }
}
