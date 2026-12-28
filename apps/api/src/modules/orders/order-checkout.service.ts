import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model } from 'mongoose';
import { createHash, randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import {
  ACTIVE_ORDER_STATUSES,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
  SocketEvents,
} from '@fastfood/shared-types';
import { isValidCanonicalPakistaniPhone, normalizePakistaniPhone } from '@fastfood/utils';
import { Order, OrderDocument } from './order.schema';
import { OrderCounter, OrderCounterDocument } from './order-counter.schema';
import { OrderIdempotency, OrderIdempotencyDocument } from './order-idempotency.schema';
import { CheckoutLock, CheckoutLockDocument } from './checkout-lock.schema';
import { MenuService } from '../menu/menu.service';
import { UsersService } from '../users/users.service';
import { PromosService } from '../promos/promos.module';
import { AppConfigService } from '../app-config/app-config.module';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { RedisService } from '../../redis/redis.service';
import { AbuseService } from '../../common/abuse/abuse.module';
import { OrderQuoteService } from './order-quote.service';
import { OrderOutboxService } from './outbox.service';
import { SloMetricsService } from '../../common/metrics/slo-metrics.service';
import { withTransaction } from '../../common/mongo-transaction';
import {
  acquireCheckoutLock,
  claimOrderIdempotencyLease,
  completeOrderIdempotencyLease,
  releaseCheckoutLock,
} from './order-idempotency.helper';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';

export interface CreateOrderInput {
  items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[];
  deliveryAddress: { lat: number; lng: number; addressLine: string; landmark?: string };
  payment: { method: string };
  notes?: string;
  promoCode?: string;
  redeemPoints?: number;
  idempotencyKey?: string;
  contactName?: string;
  contactPhone?: string;
  deviceFcmToken?: string;
}

@Injectable()
export class OrderCheckoutService {
  private readonly logger = new Logger(OrderCheckoutService.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(OrderCounter.name) private readonly counterModel: Model<OrderCounterDocument>,
    private readonly menuService: MenuService,
    private readonly usersService: UsersService,
    private readonly gateway: RealtimeGateway,
    private readonly quoteService: OrderQuoteService,
    @Optional() private readonly promosService?: PromosService,
    @Optional() private readonly appConfig?: AppConfigService,
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly abuseService?: AbuseService,
    @Optional() private readonly outbox?: OrderOutboxService,
    @Optional() @InjectModel(OrderIdempotency.name) private readonly idempotencyModel?: Model<OrderIdempotencyDocument>,
    @Optional() @InjectModel(CheckoutLock.name) private readonly checkoutLockModel?: Model<CheckoutLockDocument>,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly sloMetrics?: SloMetricsService,
  ) {}

  private async getNextOrderNumber(session?: ClientSession): Promise<string> {
    if (this.counterModel?.findOneAndUpdate) {
      const counter = await this.counterModel.findOneAndUpdate(
        { _id: 'order_number' },
        { $inc: { seq: 1 } },
        { upsert: true, new: true, ...(session ? { session } : {}) },
      );
      if (counter?.seq) return `FD-${counter.seq}`;
    }
    return `FD-${1001 + randomInt(1, 9000)}`;
  }

  private hashPayload(body: CreateOrderInput, cleanPhone?: string): string {
    const canonical = {
      items: body.items.map((i) => ({
        menuItemId: i.menuItemId,
        quantity: i.quantity,
        sizeLabel: i.sizeLabel ?? '',
        addOns: [...(i.addOns ?? [])].sort(),
      })),
      deliveryAddress: {
        lat: Number(body.deliveryAddress.lat),
        lng: Number(body.deliveryAddress.lng),
        addressLine: body.deliveryAddress.addressLine.trim(),
        landmark: body.deliveryAddress.landmark?.trim() ?? '',
      },
      promoCode: body.promoCode?.trim().toUpperCase() ?? '',
      redeemPoints: Math.max(0, Math.floor(body.redeemPoints ?? 0)),
      notes: body.notes?.trim() ?? '',
      contactPhone: cleanPhone ?? '',
    };
    return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  }

  async create(actor: string | AuthenticatedUser, body: CreateOrderInput, ip?: string) {
    const user: AuthenticatedUser =
      typeof actor === 'string'
        ? { sub: actor, userId: actor, role: Role.CUSTOMER, sessionId: `legacy:${actor}`, sessionLevel: 'verified' }
        : actor;

    const idempotencyKey = body.idempotencyKey?.trim() || undefined;
    if (idempotencyKey && idempotencyKey.length > 128) {
      throw new BadRequestException('Idempotency key is too long (max 128 characters)');
    }

    const reqMethod = (body.payment?.method || PaymentMethod.COD) as PaymentMethod;
    if (reqMethod !== PaymentMethod.COD && process.env.ONLINE_PAYMENTS_ENABLED !== 'true') {
      throw new BadRequestException('Cash on delivery (COD) is currently the only enabled payment method');
    }

    await this.abuseService?.assertOrderingNotPaused();

    let custUser: any = null;
    try {
      custUser = await this.usersService.findById(user.userId);
    } catch {
      custUser = null;
    }
    if (custUser?.isSuspended || custUser?.isActive === false) {
      throw new ForbiddenException('Account is suspended');
    }

    const rawContactPhone = body.contactPhone?.trim() || custUser?.phone || '';
    const cleanPhone = rawContactPhone ? normalizePakistaniPhone(rawContactPhone) : '';
    if (body.contactPhone && (!cleanPhone || !isValidCanonicalPakistaniPhone(cleanPhone))) {
      throw new BadRequestException('Valid contact phone number is required');
    }
    if (cleanPhone && typeof this.usersService.isPhoneBlocked === 'function') {
      const blocked = await this.usersService.isPhoneBlocked(cleanPhone);
      if (blocked) throw new ForbiddenException('This phone number has been blocked from ordering');
    }

    const contactName = body.contactName?.trim() || custUser?.name || 'Customer';
    const isVerified = user.sessionLevel === 'verified';
    const ownerScope = isVerified ? `usr:${user.userId}` : `sess:${user.sessionId}`;
    const requestHash = this.hashPayload(body, cleanPhone);
    const leaseId = uuidv4();

    if (idempotencyKey && !this.idempotencyModel) {
      const dup = await this.orderModel
        .findOne(isVerified ? { idempotencyKey, customerId: user.userId } : { idempotencyKey, placedBySessionId: user.sessionId })
        .lean();
      if (dup) return dup;
    }

    if (idempotencyKey && this.idempotencyModel) {
      const claimed = await claimOrderIdempotencyLease({
        idempotencyModel: this.idempotencyModel,
        orderModel: this.orderModel,
        ownerScope,
        idempotencyKey,
        requestHash,
        leaseId,
      });
      if (claimed.existingOrder) return claimed.existingOrder;
    }

    const lockToken = uuidv4();
    await acquireCheckoutLock({
      lockModel: this.checkoutLockModel,
      redisService: this.redisService,
      lockKey: ownerScope,
      ownerToken: lockToken,
    });

    try {
      await this.abuseService?.checkOrderCreateLimits({ ip, deviceId: user.deviceId, contactPhone: cleanPhone, isVerified });

      const order = await withTransaction(this.connection, async (session) => {
        const storeCfgPre = this.appConfig ? await this.appConfig.getPublicConfig() : null;
        const maxActiveCod = storeCfgPre?.maxActiveCodOrders ?? 2;

        if (typeof this.orderModel.countDocuments === 'function' && (storeCfgPre || !isVerified)) {
          const identityFilter = isVerified
            ? { customerId: user.userId, status: { $in: ACTIVE_ORDER_STATUSES } }
            : { placedBySessionId: user.sessionId, status: { $in: ACTIVE_ORDER_STATUSES } };
          const activeCount = await this.orderModel.countDocuments(identityFilter);
          if (activeCount >= maxActiveCod) {
            throw new BadRequestException(
              `You already have ${activeCount} active orders in progress. Please wait for delivery before placing another.`,
            );
          }

          if (!isVerified && cleanPhone) {
            const phoneActiveCount = await this.orderModel.countDocuments({
              contactPhone: cleanPhone,
              status: { $in: ACTIVE_ORDER_STATUSES },
            });
            if (phoneActiveCount >= maxActiveCod) {
              const restPhone = storeCfgPre?.restaurantPhone || process.env.RESTAURANT_PHONE || '+92 300 1234567';
              if (this.abuseService) this.abuseService.throwPhoneBusy(restPhone, phoneActiveCount);
              throw new ConflictException({
                statusCode: 409,
                code: 'PHONE_BUSY',
                canVerify: true,
                restaurantPhone: restPhone,
                message: `This phone number already has ${phoneActiveCount} active orders. Verify via OTP or call ${restPhone}.`,
              });
            }
          }
        }

        const promoIdentityKey = isVerified ? `u:${user.userId}` : cleanPhone ? `p:${cleanPhone}` : `u:${user.userId}`;
        const quote = await this.quoteService.computeQuote({
          items: body.items,
          deliveryAddress: body.deliveryAddress,
          promoCode: body.promoCode,
          redeemPoints: body.redeemPoints,
          userId: user.userId,
          promoIdentityKey,
          isVerified,
        });

        let stockReserved = false;
        if (typeof (this.menuService as any).reserveStock === 'function') {
          await (this.menuService as any).reserveStock(body.items, session);
          stockReserved = true;
        }

        let loyaltyDeducted = false;
        if (quote.loyaltyPointsUsed > 0 && typeof this.usersService.adjustLoyaltyPoints === 'function') {
          try {
            if (session) await this.usersService.adjustLoyaltyPoints(user.userId, -quote.loyaltyPointsUsed, session);
            else await this.usersService.adjustLoyaltyPoints(user.userId, -quote.loyaltyPointsUsed);
            loyaltyDeducted = true;
          } catch (err) {
            if (!session && stockReserved && typeof (this.menuService as any).releaseStock === 'function') {
              await (this.menuService as any).releaseStock(body.items);
            }
            throw err;
          }
        }

        if (quote.promoCode && this.promosService) {
          await this.promosService.consume(quote.promoCode, promoIdentityKey, session);
        }

        const otp = randomInt(100000, 1000000).toString();
        let savedOrder: any;
        let attempts = 0;

        while (attempts < 3) {
          attempts++;
          const orderNumber = await this.getNextOrderNumber(session);
          try {
            savedOrder = await new this.orderModel({
              orderNumber,
              customerId: isVerified ? user.userId : null,
              placedBySessionId: user.sessionId,
              contactName,
              contactPhone: cleanPhone || undefined,
              ...(body.deviceFcmToken?.trim() ? { deviceFcmToken: body.deviceFcmToken.trim() } : {}),
              ...(idempotencyKey ? { checkoutClaimId: `${ownerScope}:${idempotencyKey}` } : {}),
              status: OrderStatus.PLACED,
              items: quote.itemSnapshots,
              subtotalPaisa: quote.subtotalPaisa,
              deliveryFeePaisa: quote.deliveryFeePaisa,
              promoCode: quote.promoCode,
              promoConsumed: Boolean(quote.promoCode),
              discountPaisa: quote.discountPaisa,
              loyaltyPointsUsed: quote.loyaltyPointsUsed,
              loyaltyDiscountPaisa: quote.loyaltyDiscountPaisa,
              loyaltyPointsEarned: quote.loyaltyPointsEarned,
              loyaltyAwarded: false,
              totalPaisa: quote.totalPaisa,
              deliveryAddress: body.deliveryAddress,
              payment: { method: body.payment.method ?? PaymentMethod.COD, status: PaymentStatus.PENDING },
              estimatedPrepMinutes: quote.estimatedPrepMinutes,
              estimatedDeliveryMinutes: quote.etaMinutes,
              estimatedDeliveryAt: quote.estimatedDeliveryAt,
              stockReserved,
              notes: body.notes,
              idempotencyKey,
              deliveryOtp: otp,
              statusHistory: [{ status: OrderStatus.PLACED, by: isVerified ? user.userId : `session:${user.sessionId}`, at: new Date() }],
            }).save(session ? { session } : undefined);
            break;
          } catch (err: any) {
            if (err?.code === 11000 && err?.keyPattern?.orderNumber && attempts < 3) continue;
            if (!session) {
              if (stockReserved && typeof (this.menuService as any).releaseStock === 'function') {
                await (this.menuService as any).releaseStock(body.items).catch(() => {});
              }
              if (loyaltyDeducted && typeof this.usersService.adjustLoyaltyPoints === 'function') {
                await this.usersService.adjustLoyaltyPoints(user.userId, quote.loyaltyPointsUsed).catch(() => {});
              }
            }
            if (err?.code === 11000 && idempotencyKey) {
              const dupFilter = isVerified
                ? { idempotencyKey, customerId: user.userId }
                : { idempotencyKey, placedBySessionId: user.sessionId };
              const dup = await this.orderModel.findOne(dupFilter).lean();
              if (dup) return dup;
            }
            throw err;
          }
        }

        const plainSnapshot = typeof savedOrder?.toObject === 'function' ? savedOrder.toObject() : savedOrder;
        if (plainSnapshot && 'deliveryOtp' in plainSnapshot) delete plainSnapshot.deliveryOtp;

        if (this.outbox && session) {
          await this.outbox.enqueue({
            eventType: SocketEvents.ORDER_NEW,
            order: savedOrder,
            payload: {
              orderId: savedOrder._id.toString(),
              orderNumber: savedOrder.orderNumber,
              totalPaisa: savedOrder.totalPaisa,
              itemCount: savedOrder.items.length,
              customerName: contactName,
              customerPhone: cleanPhone || undefined,
            },
            session,
          });
        }

        if (idempotencyKey && this.idempotencyModel) {
          await completeOrderIdempotencyLease({
            idempotencyModel: this.idempotencyModel,
            ownerScope,
            idempotencyKey,
            leaseId,
            orderId: savedOrder._id.toString(),
            responseSnapshot: plainSnapshot,
            session,
          });
        }

        return savedOrder;
      });

      if (this.outbox && this.connection) {
        setImmediate(() => void this.outbox?.flushPending().catch(() => {}));
      } else {
        this.gateway.emitToRestaurant(SocketEvents.ORDER_NEW, {
          orderId: order._id.toString(),
          orderNumber: order.orderNumber,
          totalPaisa: order.totalPaisa,
          itemCount: order.items?.length ?? body.items.length,
          customerName: contactName,
          customerPhone: cleanPhone || undefined,
        });
      }

      this.sloMetrics?.recordOrderCreate(true);
      return order;
    } catch (err) {
      this.sloMetrics?.recordOrderCreate(false);
      if (idempotencyKey && this.idempotencyModel) {
        await this.idempotencyModel
          .updateOne({ ownerScope, idempotencyKey, leaseId, status: 'in_flight' }, { $set: { status: 'failed' } })
          .catch(() => {});
      }
      throw err;
    } finally {
      await releaseCheckoutLock({ lockModel: this.checkoutLockModel, redisService: this.redisService, lockKey: ownerScope, ownerToken: lockToken });
    }
  }
}
