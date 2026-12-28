import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomInt } from 'crypto';
import { OrderStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { RESTAURANT_ADDRESS, RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import { Order, OrderDocument } from './order.schema';
import { canTransition } from './order.state-machine';
import { MenuService } from '../menu/menu.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { UsersService } from '../users/users.service';
import { PromosService } from '../promos/promos.module';
import { AppConfigService } from '../app-config/app-config.module';
import { RedisService } from '../../redis/redis.service';
import { RiderShiftService } from '../riders/rider-shift.service';
import { SloMetricsService } from '../../common/metrics/slo-metrics.service';
import { rankDispatchCandidates } from './smart-dispatch.helper';
import {
  DISPATCH_OFFER_TTL_MS,
  JOB_DISPATCH_OFFER,
  RIDER_DISPATCH_QUEUE,
} from '../../jobs/rider-dispatch.processor';
import { emitOrderEvent, resolveOrderOwner } from './order-owner';

@Injectable()
export class OrderDispatchService {
  private readonly logger = new Logger(OrderDispatchService.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly menuService: MenuService,
    private readonly notifications: NotificationsService,
    private readonly gateway: RealtimeGateway,
    private readonly usersService: UsersService,
    @Optional() @InjectQueue(RIDER_DISPATCH_QUEUE) private readonly dispatchQueue?: Queue | null,
    @Optional() private readonly promosService?: PromosService,
    @Optional() private readonly appConfig?: AppConfigService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly shiftService?: RiderShiftService,
    @Optional() private readonly sloMetrics?: SloMetricsService,
  ) {}

  async releaseResourcesOnCancel(order: any, toStatus: OrderStatus): Promise<void> {
    if (toStatus !== OrderStatus.CANCELLED && toStatus !== OrderStatus.REJECTED) return;

    const preCookState =
      !order.status ||
      order.status === OrderStatus.PLACED ||
      order.status === OrderStatus.ACCEPTED;
    if (preCookState && order.stockReserved && typeof (this.menuService as any).releaseStock === 'function') {
      await (this.menuService as any).releaseStock(order.items).catch(() => {});
    }
    const owner = resolveOrderOwner(order);
    if (
      owner.type === 'account' &&
      (order.loyaltyPointsUsed ?? 0) > 0 &&
      typeof this.usersService.adjustLoyaltyPoints === 'function'
    ) {
      await this.usersService.adjustLoyaltyPoints(owner.userId, order.loyaltyPointsUsed).catch(() => {});
    }
    if (order.promoConsumed && order.promoCode && this.promosService) {
      const promoKey = owner.type === 'account' ? `u:${owner.userId}` : `p:${order.contactPhone ?? ''}`;
      if (promoKey !== 'p:') {
        await this.promosService.refund(order.promoCode, promoKey).catch(() => {});
      }
      await this.orderModel.updateOne({ _id: order._id }, { $set: { promoConsumed: false } }).catch(() => {});
    }
  }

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
      throw new BadRequestException(`Cannot move from ${order.status} → ${toStatus} as ${role}`);
    }

    const previousStatus = order.status;
    const set: Record<string, unknown> = { status: toStatus };
    if (toStatus === OrderStatus.REJECTED && note) set.rejectionReason = note;
    if (toStatus === OrderStatus.CANCELLED && note) set.cancellationReason = note;
    if (toStatus === OrderStatus.DELIVERY_FAILED && note) set.failureReason = note;
    if (previousStatus === OrderStatus.DELIVERY_FAILED && toStatus === OrderStatus.READY) {
      set.riderId = null;
      set.riderStartLocation = null;
      set.deliveryOtp = randomInt(100000, 1000000).toString();
      set.deliveryOtpAttempts = 0;
    }

    const saved = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: previousStatus },
      { $set: set, $push: { statusHistory: { status: toStatus, by: actorId, at: new Date(), note } } },
      { new: true },
    );
    if (!saved) throw new ConflictException('Order status changed. Refresh and try again.');

    await this.releaseResourcesOnCancel(order, toStatus);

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
      await this.notifyRiderCancelled(order.riderId.toString(), saved);
    }

    await this.handlePostTransition(saved);
    return saved;
  }

  private async notifyRiderCancelled(riderId: string, saved: any) {
    try {
      const rider = await this.usersService.findById(riderId);
      if (rider?.fcmToken && typeof (this.notifications as any).notifyOrderCancelledToRider === 'function') {
        await (this.notifications as any).notifyOrderCancelledToRider(rider.fcmToken, saved.orderNumber, saved._id.toString());
      }
    } catch {
      // non-fatal
    }
  }

  private async resolveRiderStartLocation(riderId: string) {
    try {
      const liveGps =
        this.redis && typeof this.redis.getRiderLocation === 'function'
          ? await this.redis.getRiderLocation(riderId).catch(() => null)
          : null;
      if (liveGps && Number.isFinite(liveGps.lat) && Number.isFinite(liveGps.lng)) {
        return { lat: liveGps.lat, lng: liveGps.lng, capturedAt: new Date() };
      }
    } catch {
      // fall through to restaurant origin
    }
    const storeCfg =
      this.appConfig && typeof this.appConfig.getPublicConfig === 'function'
        ? await this.appConfig.getPublicConfig().catch(() => null)
        : null;
    return {
      lat: storeCfg?.restaurantLat ?? RESTAURANT_LAT,
      lng: storeCfg?.restaurantLng ?? RESTAURANT_LNG,
      capturedAt: new Date(),
    };
  }

  async assignRider(orderId: string, riderId: string, actorId: string) {
    const rider = await this.usersService.findById(riderId);
    if (!rider || rider.role !== Role.RIDER || rider.isSuspended || rider.isActive === false) {
      throw new BadRequestException('Target user is not an active rider');
    }

    if (typeof this.orderModel.findOne === 'function') {
      const existingActive = await this.orderModel
        .findOne({ riderId, _id: { $ne: orderId }, status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] } })
        .lean();
      if (existingActive) {
        throw new ConflictException(`Rider already has an active delivery (#${existingActive.orderNumber})`);
      }
    }

    const riderStartLocation = await this.resolveRiderStartLocation(riderId);
    const order = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.READY, riderId: null },
      {
        $set: { status: OrderStatus.RIDER_ASSIGNED, riderId, riderStartLocation },
        $push: { statusHistory: { status: OrderStatus.RIDER_ASSIGNED, by: actorId, at: new Date(), note: `Assigned to rider ${rider.name}` } },
      },
      { new: true },
    );
    if (!order) throw new ConflictException('Order already assigned or not in READY status');

    this.gateway.emitToAvailableRiders(SocketEvents.DELIVERY_REQUEST_CANCELLED, {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      reason: 'accepted',
    });

    if (rider.fcmToken) {
      await this.notifications.notifyRiderDeliveryRequest(rider.fcmToken, order.orderNumber, order._id.toString());
    }
    this.gateway.emitToCustomer(riderId, SocketEvents.ORDER_STATUS, {
      orderId: order._id.toString(),
      status: OrderStatus.RIDER_ASSIGNED,
      riderId,
    });
    await emitOrderEvent(
      this.gateway,
      this.notifications,
      this.usersService,
      order,
      SocketEvents.ORDER_STATUS,
      { orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED, riderId },
      OrderStatus.RIDER_ASSIGNED,
    );
    return order;
  }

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
        $set: {
          status: OrderStatus.READY,
          riderId: null,
          riderStartLocation: null,
          deliveryOtp: randomInt(100000, 1000000).toString(),
          deliveryOtpAttempts: 0,
          'dispatch.lastUnassignedAt': new Date(),
          'dispatch.unassignedReason': reason?.trim() || 'Rider unassigned by kitchen/admin',
        },
        $push: { statusHistory: { status: OrderStatus.READY, by: actorId, at: new Date(), note: reason?.trim() || 'Rider unassigned by kitchen/admin' } },
      },
      { new: true },
    );
    if (!saved) throw new ConflictException('Order status changed. Refresh and try again.');

    const payload = {
      orderId: saved._id.toString(),
      orderNumber: saved.orderNumber,
      status: OrderStatus.READY,
      reason: reason?.trim() || 'Finding another rider for your order',
    };
    this.gateway.emitToCustomer(previousRiderId, SocketEvents.DELIVERY_UNASSIGNED, payload);
    this.gateway.emitToCustomer(previousRiderId, SocketEvents.ORDER_STATUS, {
      orderId: saved._id.toString(),
      status: OrderStatus.CANCELLED,
    });
    await emitOrderEvent(this.gateway, this.notifications, this.usersService, saved, SocketEvents.DELIVERY_UNASSIGNED, payload);

    await this.handlePostTransition(saved);
    return saved;
  }

  async riderAccept(orderId: string, riderId: string) {
    const rider = await this.usersService.findById(riderId);
    if (rider.role !== Role.RIDER || rider.isSuspended || rider.isActive === false) {
      throw new ForbiddenException('Rider account is not active');
    }
    if (rider.isOnline === false) throw new ForbiddenException('Go online before accepting delivery orders');

    if (typeof this.orderModel.findOne === 'function') {
      const existingActive = await this.orderModel
        .findOne({ riderId, status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] } })
        .lean();
      if (existingActive) throw new ConflictException(`Complete your active delivery (#${existingActive.orderNumber}) first`);
    }

    const riderStartLocation = await this.resolveRiderStartLocation(riderId);
    const order = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.READY, riderId: null },
      { $set: { status: OrderStatus.RIDER_ASSIGNED, riderId, riderStartLocation }, $push: { statusHistory: { status: OrderStatus.RIDER_ASSIGNED, by: riderId, at: new Date() } } },
      { new: true },
    );
    if (!order) throw new ConflictException('Order already taken or not available');

    this.gateway.emitToAvailableRiders(SocketEvents.DELIVERY_REQUEST_CANCELLED, {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      reason: 'accepted',
    });
    await emitOrderEvent(
      this.gateway,
      this.notifications,
      this.usersService,
      order,
      SocketEvents.ORDER_STATUS,
      { orderId: order._id.toString(), status: OrderStatus.RIDER_ASSIGNED, riderId },
      OrderStatus.RIDER_ASSIGNED,
    );
    return order;
  }

  private async handlePostTransition(order: OrderDocument): Promise<void> {
    const orderId = order._id.toString();
    const { status, orderNumber } = order;

    await emitOrderEvent(
      this.gateway,
      this.notifications,
      this.usersService,
      order,
      SocketEvents.ORDER_STATUS,
      { orderId, status },
      status,
    );

    if (status === OrderStatus.DELIVERY_FAILED) {
      this.sloMetrics?.recordDeliveryOutcome(false);
    }

    if (status === OrderStatus.READY) {
      const storeCfg = this.appConfig ? await this.appConfig.getPublicConfig() : null;
      const rawRiders = await this.usersService.findOnlineRiders();
      const riderIds = rawRiders.map((r: any) => r._id.toString());
      const liveLocs =
        this.redis && riderIds.length > 0 && typeof this.redis.getRiderLocations === 'function'
          ? await this.redis.getRiderLocations(riderIds).catch(() => new Map())
          : new Map();
      const restLat = storeCfg?.restaurantLat ?? RESTAURANT_LAT;
      const restLng = storeCfg?.restaurantLng ?? RESTAURANT_LNG;
      const ranked = rankDispatchCandidates(
        rawRiders.map((r: any) => {
          const rid = r._id.toString();
          const gps = liveLocs.get(rid);
          return {
            rider: r,
            userId: rid,
            lat: gps?.lat,
            lng: gps?.lng,
            activeOrderCount: r.activeOrderCount ?? 0,
            lastOfferAt: r.lastOfferAt ?? null,
            offersToday: r.offersToday ?? 0,
            onShift: r.isOnline !== false,
          };
        }),
        { lat: restLat, lng: restLng },
        { smartDispatchEnabled: process.env.SMART_DISPATCH_ENABLED !== 'false' },
      );
      const onlineRiders = ranked.map((x) => x.rider);
      const riderFcmTokens: Record<string, string> = {};
      const offerExpiresAt = new Date(Date.now() + DISPATCH_OFFER_TTL_MS);

      if (this.shiftService && riderIds.length > 0) {
        await this.shiftService.recordOfferDispatched(riderIds);
      }

      if (typeof this.orderModel.updateOne === 'function') {
        await this.orderModel
          .updateOne(
            { _id: orderId },
            { $set: { 'dispatch.lastOfferAt': new Date(), 'dispatch.offerExpiresAt': offerExpiresAt }, $inc: { 'dispatch.attemptCount': 1 } },
          )
          .catch(() => {});
      }

      this.gateway.emitToAvailableRiders(SocketEvents.DELIVERY_REQUEST, {
        orderId,
        orderNumber,
        totalPaisa: order.totalPaisa,
        itemCount: order.items.length,
        pickupAddress: storeCfg?.restaurantAddress ?? RESTAURANT_ADDRESS,
        restaurantLat: storeCfg?.restaurantLat ?? RESTAURANT_LAT,
        restaurantLng: storeCfg?.restaurantLng ?? RESTAURANT_LNG,
        deliveryAddress: { lat: order.deliveryAddress?.lat, lng: order.deliveryAddress?.lng },
        expiresAt: offerExpiresAt.toISOString(),
      });

      for (const rider of onlineRiders) { if (rider.fcmToken) riderFcmTokens[rider._id.toString()] = rider.fcmToken; }
      const tokens = Object.values(riderFcmTokens);
      if (tokens.length) {
        await this.notifications.notifyRiderDeliveryRequest(tokens[0], orderNumber, orderId);
        if (tokens.length > 1) {
          await this.notifications.sendToTokens(tokens.slice(1), 'New Delivery Request', `Order #${orderNumber} is ready for pickup`, { type: 'DELIVERY_REQUEST', orderId });
        }
      }

      if (this.dispatchQueue) {
        await this.dispatchQueue
          .add(JOB_DISPATCH_OFFER, { orderId, orderNumber, riderFcmTokens }, { delay: DISPATCH_OFFER_TTL_MS, attempts: 1, removeOnComplete: true, removeOnFail: true })
          .catch((err: any) => this.logger.warn(`Dispatch timeout queue unavailable (Redis offline): ${err?.message ?? err}`));
      }
    }
  }
}
