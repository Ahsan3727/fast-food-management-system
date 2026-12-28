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
import { RidersService } from '../riders/riders.module';
import { UsersService } from '../users/users.service';
import { MenuService } from '../menu/menu.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.module';
import { OrderOutboxService } from './outbox.service';
import { OrderCashExceptionService, type CashExceptionResolution } from './order-cash-exception.service';
import { SloMetricsService } from '../../common/metrics/slo-metrics.service';
import { CustomerReceivable, CustomerReceivableDocument, RiderDebit, RiderDebitDocument } from './receivables.schema';
import { withTransaction } from '../../common/mongo-transaction';
import { emitOrderEvent, resolveOrderOwner } from './order-owner';

export type { CashExceptionResolution };

@Injectable()
export class OrderDeliveryService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly ridersService: RidersService,
    private readonly usersService: UsersService,
    private readonly gateway: RealtimeGateway,
    private readonly notifications: NotificationsService,
    @Optional() private readonly menuService?: MenuService,
    @Optional() private readonly outbox?: OrderOutboxService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly cashExceptionService?: OrderCashExceptionService,
    @Optional() @InjectModel(CustomerReceivable.name) private readonly receivableModel?: Model<CustomerReceivableDocument>,
    @Optional() @InjectModel(RiderDebit.name) private readonly debitModel?: Model<RiderDebitDocument>,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly sloMetrics?: SloMetricsService,
  ) {}

  private getCashExceptions(): OrderCashExceptionService {
    return (
      this.cashExceptionService ??
      new OrderCashExceptionService(
        this.orderModel,
        this.ridersService,
        this.usersService,
        this.gateway,
        this.notifications,
        this.menuService,
        this.outbox,
        this.audit,
        this.receivableModel,
        this.debitModel,
        this.connection,
      )
    );
  }

  async verifyOtpAndDeliver(orderId: string, riderId: string, otp: string, cashCollectedPaisa: number) {
    const cleanOtp = otp.trim();
    if (!cleanOtp) throw new BadRequestException('OTP is required');

    const saved = await withTransaction(this.connection, async (session) => {
      const q = this.orderModel.findById(orderId).select('+deliveryOtp');
      if (session && typeof q?.session === 'function') q.session(session);
      const pre = q && typeof q.lean === 'function' ? await q.lean() : await q;

      if (!pre) throw new NotFoundException('Order not found');
      if (pre.riderId?.toString() !== riderId) throw new ForbiddenException('Not assigned rider');
      if (pre.status === OrderStatus.DELIVERED) throw new ConflictException('Order has already been delivered');
      if (pre.status !== OrderStatus.PICKED_UP) throw new BadRequestException('Order must be PICKED_UP before delivery');
      if ((pre.deliveryOtpAttempts ?? 0) >= 5) {
        throw new BadRequestException('Too many invalid OTP attempts. Contact support to complete delivery.');
      }

      const expectedPaisa = Number(pre.totalPaisa ?? 0);
      if ((pre.payment?.method === PaymentMethod.COD || !pre.payment?.method) && cashCollectedPaisa < expectedPaisa) {
        throw new ConflictException({
          statusCode: 409,
          code: 'CASH_MISMATCH',
          expectedPaisa,
          offeredPaisa: cashCollectedPaisa,
          shortfallPaisa: expectedPaisa - cashCollectedPaisa,
          message: `Cash offered (Rs. ${Math.round(cashCollectedPaisa / 100)}) is less than order total (Rs. ${Math.round(expectedPaisa / 100)}). Report a cash issue if customer cannot pay in full.`,
        });
      }

      const now = new Date();
      const updated = await this.orderModel.findOneAndUpdate(
        {
          _id: orderId,
          riderId,
          status: OrderStatus.PICKED_UP,
          deliveryOtp: cleanOtp,
          $or: [{ deliveryOtpAttempts: { $lt: 5 } }, { deliveryOtpAttempts: { $exists: false } }],
        },
        {
          $set: {
            status: OrderStatus.DELIVERED,
            deliveredAt: now,
            cashCollectedPaisa,
            cashOverPaisa: Math.max(0, cashCollectedPaisa - expectedPaisa),
            cashDiscrepancyPaisa: cashCollectedPaisa - expectedPaisa,
            'payment.amountCollectedPaisa': cashCollectedPaisa,
            'payment.status': PaymentStatus.COLLECTED,
          },
          $push: { statusHistory: { status: OrderStatus.DELIVERED, by: riderId, at: now } },
        },
        { new: true, ...(session ? { session } : {}) },
      );

      if (!updated) {
        const bumped = await this.orderModel.findOneAndUpdate(
          {
            _id: orderId,
            riderId,
            status: OrderStatus.PICKED_UP,
            $or: [{ deliveryOtpAttempts: { $lt: 5 } }, { deliveryOtpAttempts: { $exists: false } }],
          },
          { $inc: { deliveryOtpAttempts: 1 } },
          { new: true, ...(session ? { session } : {}) },
        );
        const remaining = Math.max(0, 5 - (bumped?.deliveryOtpAttempts ?? 5));
        throw new BadRequestException(
          remaining > 0
            ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
            : 'Too many invalid OTP attempts. Contact support to complete delivery.',
        );
      }

      const riderCreditPaisa = Math.min(Math.max(0, cashCollectedPaisa), expectedPaisa);
      await this.commitDeliveryAccounting(updated, riderId, riderCreditPaisa, session);
      return updated;
    });

    setImmediate(() => void this.outbox?.flushPending().catch(() => {}));
    this.sloMetrics?.recordDeliveryOutcome(true);
    return saved;
  }

  async adminDeliverOverride(orderId: string, adminId: string, cashCollectedPaisa: number, note?: string) {
    const saved = await withTransaction(this.connection, async (session) => {
      const q = this.orderModel.findById(orderId);
      if (session && typeof q?.session === 'function') q.session(session);
      const existing = q && typeof q.lean === 'function' ? await q.lean() : await q;

      if (!existing) throw new NotFoundException('Order not found');
      if (existing.status !== OrderStatus.PICKED_UP) {
        throw new BadRequestException('Only PICKED_UP orders can be completed via admin override');
      }
      if (!existing.riderId) throw new BadRequestException('Order has no assigned rider');

      const riderId = String(existing.riderId);
      const expectedPaisa = Number(existing.totalPaisa ?? 0);
      const now = new Date();
      const updated = await this.orderModel.findOneAndUpdate(
        { _id: orderId, status: OrderStatus.PICKED_UP },
        {
          $set: {
            status: OrderStatus.DELIVERED,
            deliveredAt: now,
            adminOverrideBy: adminId,
            cashCollectedPaisa,
            cashOverPaisa: Math.max(0, cashCollectedPaisa - expectedPaisa),
            cashDiscrepancyPaisa: cashCollectedPaisa - expectedPaisa,
            'payment.amountCollectedPaisa': cashCollectedPaisa,
            'payment.status': PaymentStatus.COLLECTED,
          },
          $push: {
            statusHistory: {
              status: OrderStatus.DELIVERED,
              by: adminId,
              at: now,
              note: note?.trim() || 'Completed via admin OTP override',
            },
          },
        },
        { new: true, ...(session ? { session } : {}) },
      );
      if (!updated) throw new ConflictException('Order status changed. Refresh and try again.');

      const riderCreditPaisa = Math.min(Math.max(0, cashCollectedPaisa), expectedPaisa);
      await this.commitDeliveryAccounting(updated, riderId, riderCreditPaisa, session);
      await this.audit
        ?.record({ actorId: adminId, action: 'order:admin_deliver_override', targetId: orderId, after: { cashCollectedPaisa, note } })
        .catch(() => {});
      return updated;
    });

    setImmediate(() => void this.outbox?.flushPending().catch(() => {}));
    this.sloMetrics?.recordDeliveryOutcome(true);
    return saved;
  }

  reportCashException(orderId: string, riderId: string, offeredPaisa: number, reason: string) {
    return this.getCashExceptions().reportCashException(orderId, riderId, offeredPaisa, reason);
  }

  adminResolveCashException(orderId: string, adminId: string, resolution: CashExceptionResolution, note?: string) {
    return this.getCashExceptions().adminResolveCashException(orderId, adminId, resolution, note);
  }

  private async commitDeliveryAccounting(
    saved: OrderDocument,
    riderId: string,
    cashLedgerCreditPaisa: number,
    session?: any,
  ) {
    if (riderId && (saved.payment?.method === PaymentMethod.COD || !saved.payment?.method) && cashLedgerCreditPaisa > 0) {
      if (session) await this.ridersService.addUnsettledCash(riderId, cashLedgerCreditPaisa, session);
      else await this.ridersService.addUnsettledCash(riderId, cashLedgerCreditPaisa);
    }

    const owner = resolveOrderOwner(saved);
    const earned = Number(saved.loyaltyPointsEarned ?? 0);
    if (
      owner.type === 'account' &&
      earned > 0 &&
      !saved.loyaltyAwarded &&
      typeof this.usersService.adjustLoyaltyPoints === 'function'
    ) {
      const claimed = await this.orderModel.findOneAndUpdate(
        { _id: saved._id, loyaltyAwarded: { $ne: true } },
        { $set: { loyaltyAwarded: true } },
        { ...(session ? { session } : {}) },
      );
      if (claimed) {
        if (session) await this.usersService.adjustLoyaltyPoints(owner.userId, earned, session);
        else await this.usersService.adjustLoyaltyPoints(owner.userId, earned).catch(() => {});
      }
    }

    if (this.outbox && session) {
      await this.outbox.enqueue({
        eventType: SocketEvents.ORDER_STATUS,
        order: saved,
        payload: { orderId: saved._id.toString(), status: OrderStatus.DELIVERED },
        statusForPush: OrderStatus.DELIVERED,
        session,
      });
    } else {
      await emitOrderEvent(
        this.gateway,
        this.notifications,
        this.usersService,
        saved,
        SocketEvents.ORDER_STATUS,
        { orderId: saved._id.toString(), status: OrderStatus.DELIVERED },
        OrderStatus.DELIVERED,
      );
    }
  }
}
