import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  Logger,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomInt } from 'crypto';
import { Order, OrderDocument } from './order.schema';
import { OrderCounter, OrderCounterDocument } from './order-counter.schema';
import { OrderStatus, PaymentMethod, PaymentStatus, Role, SocketEvents } from '@fastfood/shared-types';
import {
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_ADDRESS,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
  calculateHaversineDistanceKm,
  estimateDeliveryEtaMinutes,
  phoneLookupCandidates,
} from '@fastfood/utils';
import { canTransition } from './order.state-machine';
import { MenuService } from '../menu/menu.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { UsersService } from '../users/users.service';
import { RidersService } from '../riders/riders.module';
import { RIDER_DISPATCH_QUEUE, JOB_DISPATCH_OFFER } from '../../jobs/rider-dispatch.processor';
import { envInt } from '../../common/env';
import { PromosService } from '../promos/promos.module';
import { AppConfigService } from '../app-config/app-config.module';
import { RedisService } from '../../redis/redis.service';

@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);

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
  ) {}

  async onModuleInit() {
    await this.seedOrderCounter().catch(() => { /* safe in test/offline mode */ });
  }

  private async seedOrderCounter(): Promise<void> {
    const existing = await this.counterModel?.findOne?.({ _id: 'order_number' })?.lean?.();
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
      // fallback to 1000
    }
    await this.counterModel.findOneAndUpdate(
      { _id: 'order_number' },
      { $max: { seq: highest } },
      { upsert: true, new: true },
    );
  }

  private async getNextOrderNumber(): Promise<string> {
    let counter = await this.counterModel.findOneAndUpdate(
      { _id: 'order_number' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true },
    );

    if (counter.seq === 1) {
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
        // Fallback to 1000
      }

      await this.counterModel.findOneAndUpdate(
        { _id: 'order_number' },
        { $max: { seq: highest } },
        { new: true, upsert: true },
      );
      counter = await this.counterModel.findOneAndUpdate(
        { _id: 'order_number' },
        { $inc: { seq: 1 } },
        { new: true, upsert: true },
      );
      if (counter.seq <= highest) {
        counter = await this.counterModel.findOneAndUpdate(
          { _id: 'order_number' },
          { $set: { seq: highest + 1 } },
          { new: true },
        ) ?? counter;
      }
    }

    return `FD-${counter.seq}`;
  }

  // ── Create Order ───────────────────────────────────────
  async create(customerId: string, body: {
    items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[];
    deliveryAddress: { lat: number; lng: number; addressLine: string; landmark?: string };
    payment: { method: string };
    notes?: string;
    promoCode?: string;
    redeemPoints?: number;
    idempotencyKey?: string;
  }) {
    const idempotencyKey = body.idempotencyKey?.trim() || undefined;
    if (idempotencyKey && idempotencyKey.length > 128) {
      throw new BadRequestException('Idempotency key is too long (max 128 characters)');
    }
    if (idempotencyKey) {
      const dup = await this.orderModel
        .findOne({ idempotencyKey, customerId })
        .lean();
      if (dup) return dup;
    }

    const storeCfg = this.appConfig
      ? await this.appConfig.assertStoreAcceptingOrders()
      : null;

    const restLat = storeCfg?.restaurantLat ?? RESTAURANT_LAT;
    const restLng = storeCfg?.restaurantLng ?? RESTAURANT_LNG;
    const maxRadiusKm = storeCfg?.maxDeliveryRadiusKm ?? MAX_DELIVERY_RADIUS_KM;

    // Fetch customer record for blocklist & loyalty checks
    let custUser: any = null;
    try {
      custUser = await this.usersService.findById(customerId);
    } catch {
      custUser = null;
    }
    if (custUser?.isSuspended || custUser?.isActive === false) {
      throw new ForbiddenException('Account is suspended');
    }
    if (custUser?.phone && typeof this.usersService.isPhoneBlocked === 'function') {
      const blocked = await this.usersService.isPhoneBlocked(custUser.phone);
      if (blocked) {
        throw new ForbiddenException('This phone number has been blocked from ordering');
      }
    }

    // Active COD order limit per customer (prevents fake-order flooding)
    const maxActiveCod = storeCfg?.maxActiveCodOrders ?? 2;
    if (typeof this.orderModel.countDocuments === 'function' && storeCfg) {
      const activeCount = await this.orderModel.countDocuments({
        customerId,
        status: {
          $in: [
            OrderStatus.PLACED,
            OrderStatus.ACCEPTED,
            OrderStatus.PREPARING,
            OrderStatus.READY,
            OrderStatus.RIDER_ASSIGNED,
            OrderStatus.PICKED_UP,
          ],
        },
      });
      if (activeCount >= maxActiveCod) {
        throw new BadRequestException(
          `You already have ${activeCount} active orders in progress. Please wait for delivery before placing another.`,
        );
      }
    }

    // Validate delivery service area
    const distanceKm = calculateHaversineDistanceKm(
      restLat,
      restLng,
      body.deliveryAddress.lat,
      body.deliveryAddress.lng,
    );
    if (distanceKm > maxRadiusKm) {
      throw new BadRequestException(
        `Delivery address is outside our delivery area (${Math.round(distanceKm)} km away, maximum is ${maxRadiusKm} km)`,
      );
    }

    // Server calculates price — never trusting the client
    const priced = await this.menuService.validateCartAndPrice(body.items);
    const { itemSnapshots, totalPaisa: subtotalPaisa } = priced;
    const maxPrepMinutes = (priced as any).maxPrepMinutes ?? storeCfg?.basePrepMinutes ?? 15;

    const minOrderPaisa = storeCfg?.minOrderPaisa ?? 0;
    if (minOrderPaisa > 0 && subtotalPaisa < minOrderPaisa) {
      throw new BadRequestException(
        `Minimum order is Rs. ${Math.round(minOrderPaisa / 100)}`,
      );
    }

    // Optional promo code discount
    let appliedPromoCode: string | undefined;
    let discountPaisa = 0;
    if (body.promoCode?.trim() && this.promosService) {
      const promoResult = await this.promosService.validateAndCompute(
        body.promoCode,
        subtotalPaisa,
        customerId,
      );
      appliedPromoCode = promoResult.code;
      discountPaisa = promoResult.discountPaisa;
    }

    // Optional loyalty points redemption
    let loyaltyPointsUsed = 0;
    let loyaltyDiscountPaisa = 0;
    const reqPoints = Math.max(0, Math.floor(body.redeemPoints ?? 0));
    if (reqPoints > 0 && (storeCfg?.loyaltyEnabled ?? true)) {
      const pointValuePaisa = storeCfg?.loyaltyPointValuePaisa ?? 100;
      const availablePoints = Number(custUser?.loyaltyPointsBalance ?? 0);
      if (reqPoints > availablePoints) {
        throw new BadRequestException(`You only have ${availablePoints} loyalty points available`);
      }
      const remainingAfterPromo = Math.max(0, subtotalPaisa - discountPaisa);
      const maxUsablePoints = Math.floor(remainingAfterPromo / pointValuePaisa);
      loyaltyPointsUsed = Math.min(reqPoints, maxUsablePoints);
      loyaltyDiscountPaisa = loyaltyPointsUsed * pointValuePaisa;
    }

    // Delivery fee uses pre-discount subtotal so promos don't accidentally cancel free delivery
    const freeThreshold = storeCfg?.freeDeliveryOverPaisa ?? envInt(process.env.FREE_DELIVERY_OVER_PAISA, 100000);
    const standardFee = storeCfg?.deliveryFeePaisa ?? envInt(process.env.DELIVERY_FEE_PAISA, 10000);
    const deliveryFeePaisa = subtotalPaisa >= freeThreshold ? 0 : standardFee;
    const totalPaisa = Math.max(0, subtotalPaisa - discountPaisa - loyaltyDiscountPaisa) + deliveryFeePaisa;

    // Dynamic ETA from kitchen queue depth + distance
    let activeKitchenOrders = 0;
    if (typeof this.orderModel.countDocuments === 'function' && storeCfg) {
      activeKitchenOrders = await this.orderModel.countDocuments({
        status: { $in: [OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING] },
      });
    }
    const eta = estimateDeliveryEtaMinutes({
      distanceKm,
      activeKitchenOrders,
      basePrepMinutes: Math.max(maxPrepMinutes, storeCfg?.basePrepMinutes ?? 15),
      busyMode: storeCfg?.busyMode ?? false,
      busyExtraMinutes: storeCfg?.busyExtraMinutes ?? 15,
    });
    const estimatedDeliveryAt = new Date(Date.now() + eta.totalMinutes * 60_000);

    // Reserve finite stock if configured on MenuService
    let stockReserved = false;
    if (typeof (this.menuService as any).reserveStock === 'function') {
      await (this.menuService as any).reserveStock(body.items);
      stockReserved = true;
    }

    let loyaltyDeducted = false;
    if (loyaltyPointsUsed > 0 && typeof this.usersService.adjustLoyaltyPoints === 'function') {
      try {
        await this.usersService.adjustLoyaltyPoints(customerId, -loyaltyPointsUsed);
        loyaltyDeducted = true;
      } catch (err) {
        if (stockReserved && typeof (this.menuService as any).releaseStock === 'function') {
          await (this.menuService as any).releaseStock(body.items);
        }
        throw err;
      }
    }

    const otp = randomInt(100000, 1000000).toString();
    const earnRate = (storeCfg?.loyaltyEnabled ?? true) ? (storeCfg?.loyaltyEarnRatePercent ?? 5) : 0;
    const pointValue = storeCfg?.loyaltyPointValuePaisa ?? 100;
    const potentialEarnPoints =
      earnRate > 0 ? Math.floor(((subtotalPaisa - discountPaisa) * earnRate) / 100 / pointValue) : 0;

    let order: any;
    let attempts = 0;
    while (attempts < 3) {
      attempts++;
      const orderNumber = await this.getNextOrderNumber();
      try {
        order = await new this.orderModel({
          orderNumber,
          customerId,
          status: OrderStatus.PLACED,
          items: itemSnapshots,
          subtotalPaisa,
          deliveryFeePaisa,
          promoCode: appliedPromoCode,
          discountPaisa,
          loyaltyPointsUsed,
          loyaltyDiscountPaisa,
          loyaltyPointsEarned: Math.max(0, potentialEarnPoints),
          loyaltyAwarded: false,
          totalPaisa,
          deliveryAddress: body.deliveryAddress,
          payment: { method: body.payment.method ?? PaymentMethod.COD, status: PaymentStatus.PENDING },
          estimatedPrepMinutes: eta.prepMinutes,
          estimatedDeliveryMinutes: eta.totalMinutes,
          estimatedDeliveryAt,
          stockReserved,
          notes: body.notes,
          idempotencyKey,
          deliveryOtp: otp,
          statusHistory: [{ status: OrderStatus.PLACED, by: customerId, at: new Date() }],
        }).save();
        break;
      } catch (err: any) {
        if (err?.code === 11000 && idempotencyKey) {
          if (stockReserved && typeof (this.menuService as any).releaseStock === 'function') {
            await (this.menuService as any).releaseStock(body.items);
          }
          if (loyaltyDeducted && typeof this.usersService.adjustLoyaltyPoints === 'function') {
            await this.usersService.adjustLoyaltyPoints(customerId, loyaltyPointsUsed).catch(() => {});
          }
          const dup = await this.orderModel.findOne({ idempotencyKey, customerId }).lean();
          if (dup) return dup;
          throw new ConflictException('This order was already submitted');
        }
        // Retry if duplicate orderNumber collided at cold start
        if (err?.code === 11000 && err?.keyPattern?.orderNumber && attempts < 3) {
          continue;
        }
        if (stockReserved && typeof (this.menuService as any).releaseStock === 'function') {
          await (this.menuService as any).releaseStock(body.items);
        }
        if (loyaltyDeducted && typeof this.usersService.adjustLoyaltyPoints === 'function') {
          await this.usersService.adjustLoyaltyPoints(customerId, loyaltyPointsUsed).catch(() => {});
        }
        throw err;
      }
    }

    if (appliedPromoCode && this.promosService) {
      await this.promosService.consume(appliedPromoCode, customerId).catch((e) => {
        this.logger.warn(`Promo consumption notice: ${e?.message ?? e}`);
      });
    }

    this.gateway.emitToRestaurant(SocketEvents.ORDER_NEW, {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      totalPaisa: order.totalPaisa,
      itemCount: order.items.length,
      customerName: custUser?.name,
      customerPhone: custUser?.phone,
    });

    return order;
  }

  private async enrichOrders<T extends { customerId?: any; riderId?: any }>(
    orders: T[],
    opts: { includeCustomer: boolean; includeRider: boolean },
  ): Promise<
    Array<
      T & {
        customer?: { _id: string; name: string; phone?: string };
        customerName?: string;
        customerPhone?: string;
        rider?: { _id: string; name: string; phone?: string };
        riderName?: string;
        riderPhone?: string;
      }
    >
  > {
    if (orders.length === 0 || (!opts.includeCustomer && !opts.includeRider)) {
      return orders;
    }

    const ids: string[] = [];
    for (const o of orders) {
      if (opts.includeCustomer && o.customerId) ids.push(o.customerId.toString());
      if (opts.includeRider && o.riderId) ids.push(o.riderId.toString());
    }

    const users = typeof this.usersService.findManyByIds === 'function'
      ? await this.usersService.findManyByIds(ids)
      : [];
    const userMap = new Map(users.map((u) => [u._id, u]));

    return orders.map((o) => {
      const out: any = { ...o };
      if (opts.includeCustomer && o.customerId) {
        const cust = userMap.get(o.customerId.toString());
        if (cust) {
          out.customer = cust;
          out.customerName = cust.name;
          out.customerPhone = cust.phone;
        }
      }
      if (opts.includeRider && o.riderId) {
        const rider = userMap.get(o.riderId.toString());
        if (rider) {
          out.rider = rider;
          out.riderName = rider.name;
          out.riderPhone = rider.phone;
        }
      }
      return out;
    });
  }

  // ── Customer: list orders ──────────────────────────────
  async listForCustomer(customerId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, Math.floor(page) || 1);
    const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 20), 50);
    const skip = (safePage - 1) * safeLimit;
    return this.orderModel
      .find({ customerId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean();
  }

  // ── Get order by ID (with ownership check) ─────────────
  async getById(orderId: string, userId: string, role: Role) {
    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');

    if (role === Role.CUSTOMER && order.customerId.toString() !== userId) {
      throw new ForbiddenException('Access denied');
    }
    if (role === Role.RIDER && order.riderId?.toString() !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const includeCustomer = role === Role.ADMIN || role === Role.STAFF || role === Role.RIDER;
    const includeRider = role === Role.ADMIN || role === Role.STAFF || role === Role.CUSTOMER;
    const [enriched] = await this.enrichOrders([order], { includeCustomer, includeRider });
    return enriched;
  }

  // ── Initial tracking info + cached rider GPS ───────────
  async getTrackingSnapshot(orderId: string, userId: string, role: Role) {
    const order = await this.getById(orderId, userId, role);
    const riderLoc =
      order.riderId && this.redisService
        ? await this.redisService.getRiderLocation(String(order.riderId))
        : null;
    return {
      orderId: String(order._id),
      status: order.status,
      estimatedPrepMinutes: order.estimatedPrepMinutes ?? null,
      estimatedDeliveryMinutes: order.estimatedDeliveryMinutes ?? null,
      estimatedDeliveryAt: order.estimatedDeliveryAt ?? null,
      riderLocation: riderLoc,
    };
  }

  // ── Admin: all orders (paginated + server search) ──────
  async listAll(status?: OrderStatus, page = 1, limit = 50, search?: string) {
    const filter: Record<string, unknown> = {};
    if (status) filter['status'] = status;

    const term = search?.trim();
    if (term) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const phoneCandidates = phoneLookupCandidates(term);

      let matchedCustomerIds: string[] = [];
      if (typeof this.usersService.listAllPaginated === 'function') {
        const custRes = await this.usersService.listAllPaginated(Role.CUSTOMER, 1, 50, term);
        matchedCustomerIds = custRes.items.map((u) => String(u._id));
      }

      const orClauses: Record<string, unknown>[] = [{ orderNumber: regex }];
      if (matchedCustomerIds.length > 0) {
        orClauses.push({ customerId: { $in: matchedCustomerIds } });
      }
      if (phoneCandidates.length > 0 && matchedCustomerIds.length === 0) {
        // already covered via listAllPaginated
      }
      filter['$or'] = orClauses;
    }

    const safePage = Math.max(1, Math.floor(page) || 1);
    const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 50), 100);
    const skip = (safePage - 1) * safeLimit;
    const [orders, total] = await Promise.all([
      this.orderModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean(),
      this.orderModel.countDocuments(filter),
    ]);
    const items = await this.enrichOrders(orders, { includeCustomer: true, includeRider: true });
    return { items, total, page: safePage, limit: safeLimit };
  }

  // ── Admin: Today's accurate PKT summary (no 100-row cap) ─
  async getTodaySummary() {
    const PKT_OFFSET_MS = 5 * 3_600_000;
    const pktNow = new Date(Date.now() + PKT_OFFSET_MS);
    const startPktDay = new Date(
      Date.UTC(pktNow.getUTCFullYear(), pktNow.getUTCMonth(), pktNow.getUTCDate()),
    );
    const fromUtc = new Date(startPktDay.getTime() - PKT_OFFSET_MS);

    const [agg] = await this.orderModel.aggregate([
      { $match: { createdAt: { $gte: fromUtc } } },
      {
        $group: {
          _id: null,
          todayOrdersCount: { $sum: 1 },
          todayDeliveredCount: {
            $sum: { $cond: [{ $eq: ['$status', OrderStatus.DELIVERED] }, 1, 0] },
          },
          todayRevenuePaisa: {
            $sum: { $cond: [{ $eq: ['$status', OrderStatus.DELIVERED] }, '$totalPaisa', 0] },
          },
          activeOrdersCount: {
            $sum: {
              $cond: [
                {
                  $in: [
                    '$status',
                    [
                      OrderStatus.PLACED,
                      OrderStatus.ACCEPTED,
                      OrderStatus.PREPARING,
                      OrderStatus.READY,
                      OrderStatus.RIDER_ASSIGNED,
                      OrderStatus.PICKED_UP,
                    ],
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    return {
      todayOrdersCount: Number(agg?.todayOrdersCount ?? 0),
      todayDeliveredCount: Number(agg?.todayDeliveredCount ?? 0),
      todayRevenuePaisa: Number(agg?.todayRevenuePaisa ?? 0),
      activeOrdersCount: Number(agg?.activeOrdersCount ?? 0),
    };
  }

  // ── State transition (all actors) ─────────────────────
  async transition(orderId: string, toStatus: OrderStatus, actorId: string, role: Role, note?: string) {
    if (toStatus === OrderStatus.DELIVERED) {
      throw new BadRequestException('Use /orders/:id/deliver with delivery OTP to complete delivery');
    }

    const order = await this.orderModel.findById(orderId);
    if (!order) throw new NotFoundException('Order not found');

    if (role === Role.RIDER && order.riderId?.toString() !== actorId) {
      throw new ForbiddenException('Not assigned rider');
    }

    if (!canTransition(order.status, toStatus, role)) {
      throw new BadRequestException(
        `Cannot move from ${order.status} → ${toStatus} as ${role}`,
      );
    }

    const previousStatus = order.status;
    const set: Record<string, unknown> = { status: toStatus };
    if (toStatus === OrderStatus.REJECTED && note) set.rejectionReason = note;
    if (toStatus === OrderStatus.CANCELLED && note) set.cancellationReason = note;
    if (toStatus === OrderStatus.DELIVERY_FAILED && note) set.failureReason = note;
    // If re-dispatching from DELIVERY_FAILED -> READY, clear previous rider assignment
    if (previousStatus === OrderStatus.DELIVERY_FAILED && toStatus === OrderStatus.READY) {
      set.riderId = null;
    }

    const saved = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: previousStatus },
      {
        $set: set,
        $push: {
          statusHistory: { status: toStatus, by: actorId, at: new Date(), note },
        },
      },
      { new: true },
    );

    if (!saved) {
      throw new ConflictException('Order status changed. Refresh and try again.');
    }

    if (
      (toStatus === OrderStatus.CANCELLED || toStatus === OrderStatus.REJECTED) &&
      order.stockReserved &&
      typeof (this.menuService as any).releaseStock === 'function'
    ) {
      await (this.menuService as any).releaseStock(order.items).catch(() => {});
    }
    if (
      (toStatus === OrderStatus.CANCELLED || toStatus === OrderStatus.REJECTED) &&
      (order.loyaltyPointsUsed ?? 0) > 0 &&
      typeof this.usersService.adjustLoyaltyPoints === 'function'
    ) {
      await this.usersService.adjustLoyaltyPoints(order.customerId.toString(), order.loyaltyPointsUsed).catch(() => {});
    }

    if (toStatus === OrderStatus.CANCELLED && previousStatus === OrderStatus.READY) {
      this.gateway.emitToAvailableRiders(SocketEvents.DELIVERY_REQUEST_CANCELLED, {
        orderId: saved._id.toString(),
        orderNumber: saved.orderNumber,
        reason: 'cancelled',
      });
    }
    if (toStatus === OrderStatus.CANCELLED && order.riderId) {
      this.gateway.emitToCustomer(order.riderId.toString(), SocketEvents.ORDER_STATUS, {
        orderId: saved._id.toString(),
        status: OrderStatus.CANCELLED,
      });
      try {
        const rider = await this.usersService.findById(order.riderId.toString());
        if (rider?.fcmToken && typeof (this.notifications as any).notifyOrderCancelledToRider === 'function') {
          await (this.notifications as any).notifyOrderCancelledToRider(
            rider.fcmToken,
            saved.orderNumber,
            saved._id.toString(),
          );
        }
      } catch {
        // non-fatal
      }
    }

    await this.handlePostTransition(saved, actorId);
    return saved;
  }

  // ── Admin / Staff: assign specific rider ──────────────
  async assignRider(orderId: string, riderId: string, actorId: string) {
    const rider = await this.usersService.findById(riderId);
    if (!rider || rider.role !== Role.RIDER || rider.isSuspended || rider.isActive === false) {
      throw new BadRequestException('Target user is not an active rider');
    }

    if (typeof this.orderModel.findOne === 'function') {
      const existingActive = await this.orderModel
        .findOne({
          riderId,
          _id: { $ne: orderId },
          status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] },
        })
        .lean();
      if (existingActive) {
        throw new ConflictException(`Rider already has an active delivery (#${existingActive.orderNumber})`);
      }
    }

    const order = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.READY, riderId: null },
      {
        $set: { status: OrderStatus.RIDER_ASSIGNED, riderId },
        $push: {
          statusHistory: {
            status: OrderStatus.RIDER_ASSIGNED,
            by: actorId,
            at: new Date(),
            note: `Assigned to rider ${rider.name}`,
          },
        },
      },
      { new: true },
    );

    if (!order) throw new ConflictException('Order already assigned or not in READY status');

    this.gateway.emitToAvailableRiders(SocketEvents.DELIVERY_REQUEST_CANCELLED, {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      reason: 'accepted',
    });

    const customer = await this.usersService.findById(order.customerId.toString());
    if (customer?.fcmToken) {
      await this.notifications.notifyCustomerOrderStatus(
        customer.fcmToken, order.orderNumber, OrderStatus.RIDER_ASSIGNED, order._id.toString(),
      );
    }
    if (rider.fcmToken) {
      await this.notifications.notifyRiderDeliveryRequest(rider.fcmToken, order.orderNumber, order._id.toString());
    }
    this.gateway.emitToCustomer(order.customerId.toString(), SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED,
    });
    this.gateway.emitToOrder(order._id.toString(), SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED, riderId,
    });
    this.gateway.emitToCustomer(riderId, SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED, riderId,
    });
    this.gateway.emitToRestaurant(SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED, riderId,
    });

    return order;
  }

  // ── Admin / Staff: unassign rider back to READY ───────
  async unassignRider(orderId: string, actorId: string, reason?: string) {
    const existing = await this.orderModel.findById(orderId).lean();
    if (!existing) throw new NotFoundException('Order not found');
    if (existing.status !== OrderStatus.RIDER_ASSIGNED || !existing.riderId) {
      throw new BadRequestException('Only RIDER_ASSIGNED orders can be unassigned before pickup');
    }

    const previousRiderId = String(existing.riderId);
    const saved = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.RIDER_ASSIGNED, riderId: previousRiderId },
      {
        $set: { status: OrderStatus.READY, riderId: null },
        $push: {
          statusHistory: {
            status: OrderStatus.READY,
            by: actorId,
            at: new Date(),
            note: reason?.trim() || 'Rider unassigned by kitchen/admin',
          },
        },
      },
      { new: true },
    );

    if (!saved) {
      throw new ConflictException('Order status changed. Refresh and try again.');
    }

    this.gateway.emitToCustomer(previousRiderId, SocketEvents.ORDER_STATUS, {
      orderId: saved._id.toString(),
      status: OrderStatus.CANCELLED,
    });

    await this.handlePostTransition(saved, actorId);
    return saved;
  }

  // ── Rider accept (ATOMIC — prevents race condition) ────
  async riderAccept(orderId: string, riderId: string) {
    const rider = await this.usersService.findById(riderId);
    if (rider.role !== Role.RIDER || rider.isSuspended || rider.isActive === false) {
      throw new ForbiddenException('Rider account is not active');
    }
    if (rider.isOnline === false) {
      throw new ForbiddenException('Go online before accepting delivery orders');
    }

    if (typeof this.orderModel.findOne === 'function') {
      const existingActive = await this.orderModel
        .findOne({
          riderId,
          status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] },
        })
        .lean();
      if (existingActive) {
        throw new ConflictException(`Complete your active delivery (#${existingActive.orderNumber}) first`);
      }
    }

    const order = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.READY, riderId: null },
      {
        $set: { status: OrderStatus.RIDER_ASSIGNED, riderId },
        $push: {
          statusHistory: { status: OrderStatus.RIDER_ASSIGNED, by: riderId, at: new Date() },
        },
      },
      { new: true },
    );

    if (!order) throw new ConflictException('Order already taken or not available');

    this.gateway.emitToAvailableRiders(SocketEvents.DELIVERY_REQUEST_CANCELLED, {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      reason: 'accepted',
    });

    const customer = await this.usersService.findById(order.customerId.toString());
    if (customer?.fcmToken) {
      await this.notifications.notifyCustomerOrderStatus(
        customer.fcmToken, order.orderNumber, OrderStatus.RIDER_ASSIGNED, order._id.toString(),
      );
    }
    this.gateway.emitToCustomer(order.customerId.toString(), SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED,
    });
    this.gateway.emitToOrder(order._id.toString(), SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED, riderId,
    });
    this.gateway.emitToRestaurant(SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED, riderId,
    });

    return order;
  }

  // ── Delivery: verify OTP (ATOMIC + attempt cap) ───────
  async verifyOtpAndDeliver(orderId: string, riderId: string, otp: string, cashCollectedPaisa: number) {
    const cleanOtp = otp.trim();
    if (!cleanOtp) throw new BadRequestException('OTP is required');

    const saved = await this.orderModel.findOneAndUpdate(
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
          'payment.amountCollectedPaisa': cashCollectedPaisa,
          'payment.status': PaymentStatus.COLLECTED,
        },
        $push: {
          statusHistory: { status: OrderStatus.DELIVERED, by: riderId, at: new Date() },
        },
      },
      { new: true },
    );

    if (!saved) {
      const existing = await this.orderModel.findById(orderId).select('+deliveryOtp');
      if (!existing) throw new NotFoundException('Order not found');
      if (existing.riderId?.toString() !== riderId) throw new ForbiddenException('Not assigned rider');
      if (existing.status === OrderStatus.DELIVERED) {
        throw new ConflictException('Order has already been delivered');
      }
      if (existing.status !== OrderStatus.PICKED_UP) {
        throw new BadRequestException('Order must be PICKED_UP before delivery');
      }
      if ((existing.deliveryOtpAttempts ?? 0) >= 5) {
        throw new BadRequestException('Too many invalid OTP attempts. Contact support to complete delivery.');
      }

      const bumped = await this.orderModel.findOneAndUpdate(
        {
          _id: orderId,
          riderId,
          status: OrderStatus.PICKED_UP,
          $or: [{ deliveryOtpAttempts: { $lt: 5 } }, { deliveryOtpAttempts: { $exists: false } }],
        },
        { $inc: { deliveryOtpAttempts: 1 } },
        { new: true },
      );
      const remaining = Math.max(0, 5 - (bumped?.deliveryOtpAttempts ?? 5));
      throw new BadRequestException(
        remaining > 0
          ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'Too many invalid OTP attempts. Contact support to complete delivery.',
      );
    }

    await this.finalizeDeliverySideEffects(saved, riderId, cashCollectedPaisa);
    return saved;
  }

  // ── Admin override delivery (e.g. after 5 OTP failures) ─
  async adminDeliverOverride(orderId: string, adminId: string, cashCollectedPaisa: number, note?: string) {
    const existing = await this.orderModel.findById(orderId).lean();
    if (!existing) throw new NotFoundException('Order not found');
    if (existing.status !== OrderStatus.PICKED_UP) {
      throw new BadRequestException('Only PICKED_UP orders can be completed via admin override');
    }
    if (!existing.riderId) {
      throw new BadRequestException('Order has no assigned rider');
    }

    const saved = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.PICKED_UP },
      {
        $set: {
          status: OrderStatus.DELIVERED,
          adminOverrideBy: adminId,
          'payment.amountCollectedPaisa': cashCollectedPaisa,
          'payment.status': PaymentStatus.COLLECTED,
        },
        $push: {
          statusHistory: {
            status: OrderStatus.DELIVERED,
            by: adminId,
            at: new Date(),
            note: note?.trim() || 'Completed via admin OTP override',
          },
        },
      },
      { new: true },
    );

    if (!saved) {
      throw new ConflictException('Order status changed. Refresh and try again.');
    }

    await this.finalizeDeliverySideEffects(saved, String(existing.riderId), cashCollectedPaisa);
    return saved;
  }

  private async finalizeDeliverySideEffects(saved: any, riderId: string, cashCollectedPaisa: number) {
    const discrepancy = cashCollectedPaisa - (saved.totalPaisa ?? 0);
    if (discrepancy !== 0 && typeof this.orderModel.updateOne === 'function') {
      await this.orderModel.updateOne(
        { _id: saved._id },
        { $set: { cashDiscrepancyPaisa: discrepancy } },
      ).catch(() => {});
    }

    if (saved.payment?.method === PaymentMethod.COD || !saved.payment?.method) {
      await this.ridersService.addUnsettledCash(riderId, saved.totalPaisa);
    }

    // Award loyalty points atomically once
    const earned = Number(saved.loyaltyPointsEarned ?? 0);
    if (
      earned > 0 &&
      !saved.loyaltyAwarded &&
      typeof this.orderModel.findOneAndUpdate === 'function' &&
      typeof this.usersService.adjustLoyaltyPoints === 'function'
    ) {
      const claimed = await this.orderModel.findOneAndUpdate(
        { _id: saved._id, loyaltyAwarded: { $ne: true } },
        { $set: { loyaltyAwarded: true } },
      );
      if (claimed) {
        await this.usersService.adjustLoyaltyPoints(saved.customerId.toString(), earned).catch(() => {});
      }
    }

    const customer = await this.usersService.findById(saved.customerId.toString());
    if (customer?.fcmToken) {
      await this.notifications.notifyCustomerOrderStatus(
        customer.fcmToken, saved.orderNumber, OrderStatus.DELIVERED, saved._id.toString(),
      );
    }
    this.gateway.emitToCustomer(saved.customerId.toString(), SocketEvents.ORDER_STATUS, {
      orderId: saved._id.toString(), status: OrderStatus.DELIVERED,
    });
    this.gateway.emitToOrder(saved._id.toString(), SocketEvents.ORDER_STATUS, {
      orderId: saved._id.toString(), status: OrderStatus.DELIVERED,
    });
    this.gateway.emitToRestaurant(SocketEvents.ORDER_STATUS, {
      orderId: saved._id.toString(), status: OrderStatus.DELIVERED,
    });
  }

  // ── Customer: rate delivered order ─────────────────────
  async rateOrder(
    orderId: string,
    customerId: string,
    foodRating: number,
    riderRating?: number,
    comment?: string,
  ) {
    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId.toString() !== customerId) throw new ForbiddenException('Access denied');
    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException('Only delivered orders can be rated');
    }
    if (order.rating) {
      throw new ConflictException('Order has already been rated');
    }

    const ratingObj = {
      foodRating,
      ...(riderRating != null ? { riderRating } : {}),
      ...(comment?.trim() ? { comment: comment.trim() } : {}),
      ratedAt: new Date(),
    };

    const updated = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.DELIVERED, rating: { $exists: false } },
      { $set: { rating: ratingObj } },
      { new: true },
    );
    if (!updated) throw new ConflictException('Order has already been rated');

    if (typeof (this.menuService as any).applyFoodRating === 'function') {
      const itemIds = (order.items ?? []).map((i: any) => String(i.menuItemId));
      await (this.menuService as any).applyFoodRating(itemIds, foodRating).catch(() => {});
    }
    if (riderRating != null && order.riderId && typeof (this.ridersService as any).applyRiderRating === 'function') {
      await (this.ridersService as any).applyRiderRating(String(order.riderId), riderRating).catch(() => {});
    }

    return updated;
  }

  // ── Customer: cancel ───────────────────────────────────
  async cancel(orderId: string, customerId: string, reason: string) {
    const order = await this.orderModel.findById(orderId);
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId.toString() !== customerId) throw new ForbiddenException('Access denied');

    if (!canTransition(order.status, OrderStatus.CANCELLED, Role.CUSTOMER)) {
      throw new BadRequestException(
        `Orders can only be cancelled while in PLACED status (current: ${order.status}). For assistance, please call the restaurant directly.`,
      );
    }

    const saved = await this.orderModel.findOneAndUpdate(
      { _id: orderId, customerId, status: order.status },
      {
        $set: { status: OrderStatus.CANCELLED, cancellationReason: reason },
        $push: {
          statusHistory: { status: OrderStatus.CANCELLED, by: customerId, at: new Date(), note: reason },
        },
      },
      { new: true },
    );

    if (!saved) {
      throw new ConflictException('Order status changed. Please refresh before cancelling.');
    }

    if (order.stockReserved && typeof (this.menuService as any).releaseStock === 'function') {
      await (this.menuService as any).releaseStock(order.items).catch(() => {});
    }
    if ((order.loyaltyPointsUsed ?? 0) > 0 && typeof this.usersService.adjustLoyaltyPoints === 'function') {
      await this.usersService.adjustLoyaltyPoints(customerId, order.loyaltyPointsUsed).catch(() => {});
    }

    this.gateway.emitToOrder(saved._id.toString(), SocketEvents.ORDER_STATUS, {
      orderId: saved._id.toString(), status: OrderStatus.CANCELLED,
    });
    this.gateway.emitToRestaurant(SocketEvents.ORDER_STATUS, {
      orderId: saved._id.toString(), status: OrderStatus.CANCELLED,
    });

    if (saved.riderId) {
      this.gateway.emitToCustomer(saved.riderId.toString(), SocketEvents.ORDER_STATUS, {
        orderId: saved._id.toString(), status: OrderStatus.CANCELLED,
      });
    }

    return saved;
  }

  // ── Get order OTP (for customer tracking screen only) ──
  async getOtpForCustomer(orderId: string, customerId: string): Promise<string> {
    const order = await this.orderModel.findById(orderId).select('+deliveryOtp');
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId.toString() !== customerId) throw new ForbiddenException('Access denied');
    return order.deliveryOtp ?? '';
  }

  // ── Rider: available orders list (NO customer PII or street address) ──
  async getAvailableOrders() {
    return this.orderModel
      .find({ status: OrderStatus.READY, riderId: null })
      .sort({ createdAt: 1 })
      .select('-deliveryOtp -deliveryAddress.addressLine -deliveryAddress.landmark')
      .lean();
  }

  // ── Rider: active order ───────────────────────────────
  async getRiderActiveOrder(riderId: string) {
    const order = await this.orderModel
      .findOne({
        riderId,
        status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] },
      })
      .lean();
    if (!order) return null;
    const [enriched] = await this.enrichOrders([order], { includeCustomer: true, includeRider: false });
    return enriched;
  }

  // ── Admin analytics (Asia/Karachi UTC+5) ────────────────
  async getAnalytics(days = 30) {
    const safeDays = Math.min(Math.max(Math.floor(days) || 30, 1), 365);
    const PKT_OFFSET_MS = 5 * 3_600_000;
    const pktNow = new Date(Date.now() + PKT_OFFSET_MS);
    const startPktDay = new Date(
      Date.UTC(pktNow.getUTCFullYear(), pktNow.getUTCMonth(), pktNow.getUTCDate() - (safeDays - 1)),
    );
    const fromUtc = new Date(startPktDay.getTime() - PKT_OFFSET_MS);

    const [revenueDaily, statusData, hourlyRaw, topItemsRaw] = await Promise.all([
      this.orderModel.aggregate([
        { $match: { createdAt: { $gte: fromUtc }, status: OrderStatus.DELIVERED } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Karachi' } },
            revenuePaisa: { $sum: '$totalPaisa' },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      this.orderModel.aggregate([
        { $match: { createdAt: { $gte: fromUtc } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.orderModel.aggregate([
        { $match: { createdAt: { $gte: fromUtc } } },
        {
          $group: {
            _id: { $hour: { date: '$createdAt', timezone: 'Asia/Karachi' } },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      this.orderModel.aggregate([
        { $match: { createdAt: { $gte: fromUtc }, status: OrderStatus.DELIVERED } },
        { $unwind: '$items' },
        {
          $group: {
            _id: { $ifNull: ['$items.menuItemId', '$items.name'] },
            name: { $first: '$items.name' },
            qty: { $sum: { $ifNull: ['$items.quantity', 1] } },
            revenuePaisa: {
              $sum: {
                $ifNull: [
                  '$items.lineTotalPaisa',
                  { $multiply: [{ $ifNull: ['$items.unitPricePaisa', 0] }, { $ifNull: ['$items.quantity', 1] }] },
                ],
              },
            },
          },
        },
        { $sort: { qty: -1 } },
        { $limit: 5 },
      ]),
    ]);

    const dailyMap = new Map<string, { revenuePaisa: number; count: number }>(
      revenueDaily.map((d) => [String(d._id), { revenuePaisa: d.revenuePaisa ?? 0, count: d.count ?? 0 }]),
    );

    const revenueTrend = Array.from({ length: safeDays }, (_, i) => {
      const dayUtc = new Date(startPktDay.getTime() + i * 86_400_000);
      const isoDate = dayUtc.toISOString().slice(0, 10);
      const label = dayUtc.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const entry = dailyMap.get(isoDate);
      return {
        isoDate,
        date: label,
        revenuePaisa: entry?.revenuePaisa ?? 0,
        orders: entry?.count ?? 0,
      };
    });

    const hourMap = new Map<number, number>(hourlyRaw.map((h) => [Number(h._id), Number(h.orders ?? 0)]));
    const hourlyBreakdown = Array.from({ length: 24 }, (_, h) => ({
      hour: `${String(h).padStart(2, '0')}:00`,
      orders: hourMap.get(h) ?? 0,
    }));

    const totalRevenuePaisa = revenueDaily.reduce((s, r) => s + (r.revenuePaisa ?? 0), 0);
    const deliveredCount = revenueDaily.reduce((s, r) => s + (r.count ?? 0), 0);
    const totalOrdersCount = statusData.reduce((s, r) => s + (r.count ?? 0), 0);
    const avgOrderValuePaisa = deliveredCount > 0 ? Math.round(totalRevenuePaisa / deliveredCount) : 0;

    let ratingStats: { avgFoodRating: number; avgRiderRating: number; ratedOrdersCount: number } | undefined;
    try {
      const ratingAgg = await this.orderModel.aggregate([
        { $match: { createdAt: { $gte: fromUtc }, 'rating.foodRating': { $exists: true } } },
        {
          $group: {
            _id: null,
            avgFood: { $avg: '$rating.foodRating' },
            avgRider: { $avg: '$rating.riderRating' },
            count: { $sum: 1 },
          },
        },
      ]);
      const rRow = Array.isArray(ratingAgg) ? ratingAgg[0] : null;
      if (rRow) {
        ratingStats = {
          avgFoodRating: Math.round((Number(rRow.avgFood ?? 0)) * 10) / 10,
          avgRiderRating: Math.round((Number(rRow.avgRider ?? 0)) * 10) / 10,
          ratedOrdersCount: Number(rRow.count ?? 0),
        };
      }
    } catch {
      // safe in unit test mocks with fixed aggregate count
    }

    return {
      rangeDays: safeDays,
      timezone: 'Asia/Karachi',
      summary: {
        totalRevenuePaisa,
        deliveredCount,
        totalOrdersCount,
        avgOrderValuePaisa,
        ...(ratingStats ?? {}),
      },
      revenueTrend,
      statusBreakdown: statusData.map((s) => ({ status: String(s._id), count: Number(s.count ?? 0) })),
      hourlyBreakdown,
      topItems: topItemsRaw.map((it) => ({
        menuItemId: String(it._id),
        name: String(it.name ?? 'Menu Item'),
        qty: Number(it.qty ?? 0),
        revenuePaisa: Number(it.revenuePaisa ?? 0),
      })),
    };
  }

  // ── Private: post-transition side-effects ─────────────
  private async handlePostTransition(order: OrderDocument, _actorId: string): Promise<void> {
    const orderId = order._id.toString();
    const { status, orderNumber, customerId } = order;

    this.gateway.emitToCustomer(customerId.toString(), SocketEvents.ORDER_STATUS, {
      orderId, status,
    });
    this.gateway.emitToOrder(orderId, SocketEvents.ORDER_STATUS, {
      orderId, status,
    });
    this.gateway.emitToRestaurant(SocketEvents.ORDER_STATUS, { orderId, status });

    const customer = await this.usersService.findById(customerId.toString());
    if (customer?.fcmToken) {
      await this.notifications.notifyCustomerOrderStatus(
        customer.fcmToken, orderNumber, status, orderId,
      );
    }

    if (status === OrderStatus.READY) {
      const storeCfg = this.appConfig ? await this.appConfig.getPublicConfig() : null;
      const onlineRiders = await this.usersService.findOnlineRiders();
      const riderFcmTokens: Record<string, string> = {};

      this.gateway.emitToAvailableRiders(SocketEvents.DELIVERY_REQUEST, {
        orderId,
        orderNumber,
        totalPaisa: order.totalPaisa,
        itemCount: order.items.length,
        pickupAddress: storeCfg?.restaurantAddress ?? RESTAURANT_ADDRESS,
        restaurantLat: storeCfg?.restaurantLat ?? RESTAURANT_LAT,
        restaurantLng: storeCfg?.restaurantLng ?? RESTAURANT_LNG,
        deliveryAddress: {
          lat: order.deliveryAddress?.lat,
          lng: order.deliveryAddress?.lng,
        },
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });

      for (const rider of onlineRiders) {
        if (rider.fcmToken) {
          riderFcmTokens[rider._id.toString()] = rider.fcmToken;
        }
      }
      const tokens = Object.values(riderFcmTokens);
      if (tokens.length) {
        await this.notifications.notifyRiderDeliveryRequest(tokens[0], orderNumber, orderId);
        if (tokens.length > 1) {
          await this.notifications.sendToTokens(
            tokens.slice(1),
            '🏍️ New Delivery Request',
            `Order #${orderNumber} is ready for pickup`,
            { type: 'DELIVERY_REQUEST', orderId },
          );
        }
      }

      if (this.dispatchQueue) {
        try {
          await this.dispatchQueue.add(
            JOB_DISPATCH_OFFER,
            { orderId, orderNumber, riderFcmTokens },
            { delay: 60_000, attempts: 1, removeOnComplete: true, removeOnFail: true },
          );
        } catch (err: any) {
          this.logger.warn(`Dispatch timeout queue unavailable (Redis offline): ${err?.message ?? err}`);
        }
      }
    }
  }
}
