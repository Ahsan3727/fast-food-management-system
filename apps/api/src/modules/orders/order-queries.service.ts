import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ACTIVE_ORDER_STATUSES, OrderStatus, Role } from '@fastfood/shared-types';
import { phoneLookupCandidates, RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import { Order, OrderDocument } from './order.schema';
import { UsersService } from '../users/users.service';
import { RedisService } from '../../redis/redis.service';
import { AppConfigService } from '../app-config/app-config.module';
import { assertCustomerAccess, resolveOrderOwner } from './order-owner';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';

@Injectable()
export class OrderQueriesService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly usersService: UsersService,
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly appConfig?: AppConfigService,
  ) {}

  async enrichOrders<T extends { customerId?: any; riderId?: any; contactName?: string; contactPhone?: string }>(
    orders: T[],
    opts: { includeCustomer: boolean; includeRider: boolean },
  ) {
    if (orders.length === 0 || (!opts.includeCustomer && !opts.includeRider)) return orders;

    const ids: string[] = [];
    for (const o of orders) {
      const owner = resolveOrderOwner(o);
      if (opts.includeCustomer && owner.type === 'account') ids.push(owner.userId);
      if (opts.includeRider && o.riderId) ids.push(String(o.riderId));
    }

    const users =
      typeof this.usersService.findManyByIds === 'function' && ids.length > 0
        ? await this.usersService.findManyByIds(ids)
        : [];
    const userMap = new Map(users.map((u) => [u._id, u]));

    return orders.map((o) => {
      const out: any = { ...o };
      if (opts.includeCustomer) {
        const owner = resolveOrderOwner(o);
        const cust = owner.type === 'account' ? userMap.get(owner.userId) : null;
        if (cust) {
          out.customer = cust;
          out.customerName = cust.name || o.contactName;
          out.customerPhone = cust.phone || o.contactPhone;
        } else if (o.contactName || o.contactPhone) {
          out.customer = { _id: '', name: o.contactName || 'Customer', phone: o.contactPhone };
          out.customerName = o.contactName;
          out.customerPhone = o.contactPhone;
        }
      }
      if (opts.includeRider && o.riderId) {
        const rider = userMap.get(String(o.riderId));
        if (rider) {
          out.rider = rider;
          out.riderName = rider.name;
          out.riderPhone = rider.phone;
        }
      }
      return out;
    });
  }

  async listForCustomer(user: AuthenticatedUser, isLegacyString: boolean, page = 1, limit = 20, statusFilter?: string) {
    const safePage = Math.max(1, Math.floor(page) || 1);
    const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 20), 50);
    const skip = (safePage - 1) * safeLimit;

    const filter: Record<string, unknown> =
      user.sessionLevel === 'limited'
        ? { placedBySessionId: user.sessionId }
        : isLegacyString
          ? { customerId: user.userId }
          : { $or: [{ customerId: user.userId }, { placedBySessionId: user.sessionId }] };

    if (statusFilter === 'active') filter.status = { $in: ACTIVE_ORDER_STATUSES };
    else if (statusFilter && Object.values(OrderStatus).includes(statusFilter as OrderStatus)) filter.status = statusFilter;

    return this.orderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean();
  }

  async getById(orderId: string, user: AuthenticatedUser) {
    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');

    if (user.role === Role.CUSTOMER) assertCustomerAccess(order, user);
    else if (user.role === Role.RIDER && order.riderId?.toString() !== user.userId) {
      throw new ForbiddenException('Access denied');
    }

    const includeCustomer = user.role === Role.ADMIN || user.role === Role.STAFF || user.role === Role.RIDER;
    const includeRider = user.role === Role.ADMIN || user.role === Role.STAFF || user.role === Role.CUSTOMER;
    const [enriched] = await this.enrichOrders([order], { includeCustomer, includeRider });
    return enriched;
  }

  async getTrackingSnapshot(orderId: string, user: AuthenticatedUser) {
    const order = await this.getById(orderId, user);
    const [riderLoc, storeCfg] = await Promise.all([
      order.riderId && this.redisService ? this.redisService.getRiderLocation(String(order.riderId)) : Promise.resolve(null),
      this.appConfig && typeof this.appConfig.getPublicConfig === 'function'
        ? this.appConfig.getPublicConfig().catch(() => null)
        : Promise.resolve(null),
    ]);
    return {
      orderId: String(order._id),
      status: order.status,
      estimatedPrepMinutes: order.estimatedPrepMinutes ?? null,
      estimatedDeliveryMinutes: order.estimatedDeliveryMinutes ?? null,
      estimatedDeliveryAt: order.estimatedDeliveryAt ?? null,
      cashException: order.cashException ?? null,
      riderLocation: riderLoc,
      riderStartLocation: order.riderStartLocation ?? null,
      restaurantLocation: {
        lat: storeCfg?.restaurantLat ?? RESTAURANT_LAT,
        lng: storeCfg?.restaurantLng ?? RESTAURANT_LNG,
      },
    };
  }

  async listAll(status?: OrderStatus, page = 1, limit = 50, search?: string) {
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;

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

      const orClauses: Record<string, unknown>[] = [{ orderNumber: regex }, { contactName: regex }];
      if (phoneCandidates.length > 0) orClauses.push({ contactPhone: { $in: phoneCandidates } });
      if (matchedCustomerIds.length > 0) orClauses.push({ customerId: { $in: matchedCustomerIds } });
      filter.$or = orClauses;
    }

    const safePage = Math.max(1, Math.floor(page) || 1);
    const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 50), 100);
    const skip = (safePage - 1) * safeLimit;
    const [orders, total] = await Promise.all([
      this.orderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean(),
      this.orderModel.countDocuments(filter),
    ]);
    const items = await this.enrichOrders(orders, { includeCustomer: true, includeRider: true });
    return { items, total, page: safePage, limit: safeLimit };
  }

  async getActiveOrders() {
    const orders = await this.orderModel
      .find({ $or: [{ status: { $in: ACTIVE_ORDER_STATUSES } }, { 'cashException.status': 'open' }] })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    const items = await this.enrichOrders(orders, { includeCustomer: true, includeRider: true });
    return { items, total: items.length };
  }

  async getTodaySummary() {
    const PKT_OFFSET_MS = 5 * 3_600_000;
    const pktNow = new Date(Date.now() + PKT_OFFSET_MS);
    const startPktDay = new Date(Date.UTC(pktNow.getUTCFullYear(), pktNow.getUTCMonth(), pktNow.getUTCDate()));
    const startUtc = new Date(startPktDay.getTime() - PKT_OFFSET_MS);

    const [todayOrdersCount, activeOrdersCount, revAgg] = await Promise.all([
      this.orderModel.countDocuments({ createdAt: { $gte: startUtc } }),
      this.orderModel.countDocuments({ status: { $in: ACTIVE_ORDER_STATUSES } }),
      this.orderModel.aggregate([
        {
          $match: {
            status: OrderStatus.DELIVERED,
            $or: [{ deliveredAt: { $gte: startUtc } }, { deliveredAt: { $exists: false }, createdAt: { $gte: startUtc } }],
          },
        },
        { $group: { _id: null, revenuePaisa: { $sum: '$totalPaisa' }, count: { $sum: 1 } } },
      ]),
    ]);

    const revRow = Array.isArray(revAgg) ? revAgg[0] : null;
    return {
      todayOrdersCount,
      todayDeliveredCount: Number(revRow?.count ?? 0),
      todayRevenuePaisa: Number(revRow?.revenuePaisa ?? 0),
      activeOrdersCount,
    };
  }

  async getAvailableOrders() {
    return this.orderModel
      .find({ status: OrderStatus.READY, riderId: null })
      .sort({ createdAt: 1 })
      .select('-deliveryOtp -deliveryAddress.addressLine -deliveryAddress.landmark')
      .lean();
  }

  async getRiderActiveOrder(riderId: string) {
    const order = await this.orderModel
      .findOne({ riderId, status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] } })
      .lean();
    if (!order) return null;
    const [enriched] = await this.enrichOrders([order], { includeCustomer: true, includeRider: false });
    return enriched;
  }
}
