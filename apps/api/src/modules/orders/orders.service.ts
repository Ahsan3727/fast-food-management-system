import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Order, OrderDocument } from './order.schema';
import { OrderCounter, OrderCounterDocument } from './order-counter.schema';
import { OrderStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { canTransition } from './order.state-machine';
import { MenuService } from '../menu/menu.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { UsersService } from '../users/users.service';
import { RidersService } from '../riders/riders.module';
import { RIDER_DISPATCH_QUEUE } from '../../jobs/rider-dispatch.processor';
import { PromosService } from '../promos/promos.module';
import { AppConfigService } from '../app-config/app-config.module';
import { RedisService } from '../../redis/redis.service';
import { AbuseService } from '../../common/abuse/abuse.module';
import { AuditService } from '../audit/audit.module';
import { OrderCheckoutService, CreateOrderInput } from './order-checkout.service';
import { OrderDeliveryService } from './order-delivery.service';
import { CashExceptionResolution, OrderCashExceptionService } from './order-cash-exception.service';
import { OrderDispatchService } from './order-dispatch.service';
import { OrderQueriesService } from './order-queries.service';
import { OrderQuoteService, QuoteInput } from './order-quote.service';
import { OrderAnalyticsService } from './order-analytics.service';
import { OrderOutboxService } from './outbox.service';
import { OrderIdempotency, OrderIdempotencyDocument } from './order-idempotency.schema';
import { CheckoutLock, CheckoutLockDocument } from './checkout-lock.schema';
import { CustomerReceivable, CustomerReceivableDocument, RiderDebit, RiderDebitDocument } from './receivables.schema';
import { actorRef, assertCustomerAccess, emitOrderEvent, ownerFilter } from './order-owner';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';

@Injectable()
export class OrdersService implements OnModuleInit {
  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(OrderCounter.name) private counterModel: Model<OrderCounterDocument>,
    private menuService: MenuService,
    private notifications: NotificationsService,
    private gateway: RealtimeGateway,
    private usersService: UsersService,
    private ridersService: RidersService,
    @Optional() @InjectQueue(RIDER_DISPATCH_QUEUE) private dispatchQueue: Queue | null,
    @Optional() private promosService?: PromosService,
    @Optional() private appConfig?: AppConfigService,
    @Optional() private redisService?: RedisService,
    @Optional() private checkoutService?: OrderCheckoutService,
    @Optional() private deliveryService?: OrderDeliveryService,
    @Optional() private cashExceptionService?: OrderCashExceptionService,
    @Optional() private dispatchService?: OrderDispatchService,
    @Optional() private queriesService?: OrderQueriesService,
    @Optional() private quoteService?: OrderQuoteService,
    @Optional() private analyticsService?: OrderAnalyticsService,
    @Optional() private outboxService?: OrderOutboxService,
    @Optional() private abuseService?: AbuseService,
    @Optional() private auditService?: AuditService,
    @Optional() @InjectModel(OrderIdempotency.name) private idempotencyModel?: Model<OrderIdempotencyDocument>,
    @Optional() @InjectModel(CheckoutLock.name) private checkoutLockModel?: Model<CheckoutLockDocument>,
    @Optional() @InjectModel(CustomerReceivable.name) private receivableModel?: Model<CustomerReceivableDocument>,
    @Optional() @InjectModel(RiderDebit.name) private riderDebitModel?: Model<RiderDebitDocument>,
    @Optional() @InjectConnection() private connection?: Connection,
  ) {}

  private normalizeActor(actorOrId: string | AuthenticatedUser, role = Role.CUSTOMER): AuthenticatedUser {
    if (typeof actorOrId !== 'string') return actorOrId;
    return { sub: actorOrId, userId: actorOrId, role, sessionId: `legacy:${actorOrId}`, sessionLevel: 'verified' };
  }

  private getQuote(): OrderQuoteService {
    return this.quoteService ?? new OrderQuoteService(this.orderModel, this.menuService, this.usersService, this.promosService, this.appConfig);
  }

  private getCheckout(): OrderCheckoutService {
    return (
      this.checkoutService ??
      new OrderCheckoutService(
        this.orderModel, this.counterModel, this.menuService, this.usersService, this.gateway, this.getQuote(),
        this.promosService, this.appConfig, this.redisService, this.abuseService, this.outboxService,
        this.idempotencyModel, this.checkoutLockModel, this.connection,
      )
    );
  }

  private getCashExceptions(): OrderCashExceptionService {
    return (
      this.cashExceptionService ??
      new OrderCashExceptionService(
        this.orderModel, this.ridersService, this.usersService, this.gateway, this.notifications,
        this.menuService, this.outboxService, this.auditService, this.receivableModel, this.riderDebitModel, this.connection,
        this.promosService,
      )
    );
  }

  private getDelivery(): OrderDeliveryService {
    return (
      this.deliveryService ??
      new OrderDeliveryService(
        this.orderModel, this.ridersService, this.usersService, this.gateway, this.notifications,
        this.menuService, this.outboxService, this.auditService, this.getCashExceptions(),
        this.receivableModel, this.riderDebitModel, this.connection,
      )
    );
  }

  private getDispatch(): OrderDispatchService {
    return (
      this.dispatchService ??
      new OrderDispatchService(
        this.orderModel, this.menuService, this.notifications, this.gateway, this.usersService,
        this.dispatchQueue, this.promosService, this.appConfig, this.redisService,
      )
    );
  }

  private getQueries(): OrderQueriesService {
    return this.queriesService ?? new OrderQueriesService(this.orderModel, this.usersService, this.redisService, this.appConfig);
  }

  private getAnalyticsSvc(): OrderAnalyticsService {
    return this.analyticsService ?? new OrderAnalyticsService(this.orderModel);
  }

  async onModuleInit() {
    const existing = await this.counterModel?.findOne?.({ _id: 'order_number' })?.lean?.().catch(() => null);
    if (existing) return;
    let highest = 1000;
    try {
      const [latest] = await this.orderModel.aggregate([
        { $match: { orderNumber: /^FD-\d+$/ } },
        { $addFields: { seq: { $toInt: { $substrCP: ['$orderNumber', 3, 20] } } } },
        { $sort: { seq: -1 } },
        { $limit: 1 },
      ]);
      if (latest?.seq) highest = Math.max(highest, Number(latest.seq));
    } catch {
      // safe offline/test fallback
    }
    await this.counterModel?.findOneAndUpdate?.({ _id: 'order_number' }, { $max: { seq: highest } }, { upsert: true, new: true }).catch(() => {});
  }

  quote(actorOrId: string | AuthenticatedUser, body: Omit<QuoteInput, 'userId' | 'isVerified'>) {
    const user = this.normalizeActor(actorOrId);
    return this.getQuote().computeQuote({ ...body, userId: user.userId, isVerified: user.sessionLevel === 'verified' });
  }

  create(actorOrId: string | AuthenticatedUser, body: CreateOrderInput, ip?: string) {
    return this.getCheckout().create(actorOrId, body, ip);
  }

  listForCustomer(actorOrId: string | AuthenticatedUser, page = 1, limit = 20, statusFilter?: string) {
    return this.getQueries().listForCustomer(this.normalizeActor(actorOrId), typeof actorOrId === 'string', page, limit, statusFilter);
  }

  getById(orderId: string, actorOrId: string | AuthenticatedUser, role?: Role) {
    return this.getQueries().getById(orderId, this.normalizeActor(actorOrId, role ?? Role.CUSTOMER));
  }

  getTrackingSnapshot(orderId: string, actorOrId: string | AuthenticatedUser, role?: Role) {
    return this.getQueries().getTrackingSnapshot(orderId, this.normalizeActor(actorOrId, role ?? Role.CUSTOMER));
  }

  listAll(status?: OrderStatus, page = 1, limit = 50, search?: string) {
    return this.getQueries().listAll(status, page, limit, search);
  }

  getActiveOrders() {
    return this.getQueries().getActiveOrders();
  }

  getTodaySummary() {
    return this.getQueries().getTodaySummary();
  }

  getAvailableOrders() {
    return this.getQueries().getAvailableOrders();
  }

  getRiderActiveOrder(riderId: string) {
    return this.getQueries().getRiderActiveOrder(riderId);
  }

  transition(orderId: string, toStatus: OrderStatus, actorId: string, role: Role, note?: string) {
    return this.getDispatch().transition(orderId, toStatus, actorId, role, note);
  }

  assignRider(orderId: string, riderId: string, actorId: string) {
    return this.getDispatch().assignRider(orderId, riderId, actorId);
  }

  unassignRider(orderId: string, actorId: string, reason?: string) {
    return this.getDispatch().unassignRider(orderId, actorId, reason);
  }

  riderAccept(orderId: string, riderId: string) {
    return this.getDispatch().riderAccept(orderId, riderId);
  }

  verifyOtpAndDeliver(orderId: string, riderId: string, otp: string, cashCollectedPaisa: number) {
    return this.getDelivery().verifyOtpAndDeliver(orderId, riderId, otp, cashCollectedPaisa);
  }

  adminDeliverOverride(orderId: string, adminId: string, cashCollectedPaisa: number, note?: string) {
    return this.getDelivery().adminDeliverOverride(orderId, adminId, cashCollectedPaisa, note);
  }

  reportCashException(orderId: string, riderId: string, offeredPaisa: number, reason: string) {
    return this.getDelivery().reportCashException(orderId, riderId, offeredPaisa, reason);
  }

  adminResolveCashException(orderId: string, adminId: string, resolution: CashExceptionResolution, note?: string) {
    return this.getDelivery().adminResolveCashException(orderId, adminId, resolution, note);
  }

  async rateOrder(orderId: string, actorOrId: string | AuthenticatedUser, foodRating: number, riderRating?: number, comment?: string) {
    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');
    assertCustomerAccess(order, this.normalizeActor(actorOrId));
    if (order.status !== OrderStatus.DELIVERED) throw new BadRequestException('Only delivered orders can be rated');
    if (order.rating) throw new ConflictException('Order has already been rated');

    const ratingObj = { foodRating, ...(riderRating != null ? { riderRating } : {}), ...(comment?.trim() ? { comment: comment.trim() } : {}), ratedAt: new Date() };
    const updated = await this.orderModel.findOneAndUpdate({ _id: orderId, status: OrderStatus.DELIVERED, rating: { $exists: false } }, { $set: { rating: ratingObj } }, { new: true });
    if (!updated) throw new ConflictException('Order has already been rated');

    if (typeof (this.menuService as any).applyFoodRating === 'function') {
      await (this.menuService as any).applyFoodRating((order.items ?? []).map((i: any) => String(i.menuItemId)), foodRating).catch(() => {});
    }
    if (riderRating != null && order.riderId && typeof (this.ridersService as any).applyRiderRating === 'function') {
      await (this.ridersService as any).applyRiderRating(String(order.riderId), riderRating).catch(() => {});
    }
    return updated;
  }

  async cancel(orderId: string, actorOrId: string | AuthenticatedUser, reason: string) {
    const order = await this.orderModel.findById(orderId);
    if (!order) throw new NotFoundException('Order not found');
    const user = this.normalizeActor(actorOrId);
    assertCustomerAccess(order, user);
    if (!canTransition(order.status, OrderStatus.CANCELLED, Role.CUSTOMER)) {
      throw new BadRequestException(`Orders can only be cancelled while in PLACED status (current: ${order.status}). For assistance, please call the restaurant directly.`);
    }

    const saved = await this.orderModel.findOneAndUpdate(
      { _id: orderId, ...ownerFilter(order), status: order.status },
      { $set: { status: OrderStatus.CANCELLED, cancellationReason: reason }, $push: { statusHistory: { status: OrderStatus.CANCELLED, by: actorRef(user), at: new Date(), note: reason } } },
      { new: true },
    );
    if (!saved) throw new ConflictException('Order status changed. Please refresh before cancelling.');

    await this.getDispatch().releaseResourcesOnCancel(order, OrderStatus.CANCELLED);
    await emitOrderEvent(this.gateway, this.notifications, this.usersService, saved, SocketEvents.ORDER_STATUS, { orderId: saved._id.toString(), status: OrderStatus.CANCELLED });
    if (saved.riderId) {
      this.gateway.emitToCustomer(saved.riderId.toString(), SocketEvents.ORDER_STATUS, { orderId: saved._id.toString(), status: OrderStatus.CANCELLED });
    }
    return saved;
  }

  async getOtpForCustomer(orderId: string, actorOrId: string | AuthenticatedUser): Promise<string> {
    const order = await this.orderModel.findById(orderId).select('+deliveryOtp');
    if (!order) throw new NotFoundException('Order not found');
    assertCustomerAccess(order, this.normalizeActor(actorOrId));
    return order.deliveryOtp ?? '';
  }

  getAnalytics(days = 30) {
    return this.getAnalyticsSvc().getAnalytics(days);
  }

  exportAnalyticsCsv(days = 30) {
    return this.getAnalyticsSvc().exportCsv(days);
  }
}
