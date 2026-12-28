import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { OrderStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { Order, OrderDocument } from '../modules/orders/order.schema';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { UsersService } from '../modules/users/users.service';
import { DISPATCH_OFFER_TTL_MS } from './rider-dispatch.processor';

const RIDER_STALE_OFFLINE_MS = 5 * 60 * 1000;

@Injectable()
export class DispatchSweeperService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DispatchSweeperService.name);
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @Optional() private readonly gateway?: RealtimeGateway,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly usersService?: UsersService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test' && !this.timer) {
      this.timer = setInterval(() => {
        void this.sweep();
      }, 15_000);
      this.timer.unref?.();
    }
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sweep(): Promise<{ expiredOffers: number; offlinedRiders: number }> {
    if (this.sweeping) return { expiredOffers: 0, offlinedRiders: 0 };
    this.sweeping = true;
    let expiredOffers = 0;
    let offlinedRiders = 0;

    try {
      const now = new Date();

      // 1. Escalate unaccepted READY orders whose dispatch offer window expired
      const staleOrders = await this.orderModel
        .find({
          status: OrderStatus.READY,
          $or: [{ riderId: null }, { riderId: { $exists: false } }],
          'dispatch.offerExpiresAt': { $lte: now },
        })
        .select('_id orderNumber totalPaisa items deliveryAddress')
        .limit(20)
        .lean();

      if (staleOrders.length > 0) {
        const onlineRiders = this.usersService ? await this.usersService.findOnlineRiders() : [];
        const tokens = onlineRiders.map((r) => r.fcmToken).filter((t): t is string => Boolean(t));

        for (const ord of staleOrders) {
          const orderId = String(ord._id);
          const nextExpiresAt = new Date(Date.now() + DISPATCH_OFFER_TTL_MS);
          const claimed = await this.orderModel.findOneAndUpdate(
            { _id: ord._id, status: OrderStatus.READY, 'dispatch.offerExpiresAt': { $lte: now } },
            {
              $set: {
                'dispatch.lastOfferAt': now,
                'dispatch.offerExpiresAt': nextExpiresAt,
              },
              $inc: { 'dispatch.attemptCount': 1 },
            },
          );
          if (!claimed) continue;

          expiredOffers++;
          this.gateway?.emitToRestaurant(SocketEvents.ORDER_NO_RIDER, {
            orderId,
            orderNumber: ord.orderNumber,
            message: `No rider accepted order #${ord.orderNumber} within 45 seconds`,
          });
          this.gateway?.emitToAvailableRiders?.(SocketEvents.DELIVERY_REQUEST, {
            orderId,
            orderNumber: ord.orderNumber,
            totalPaisa: (ord as any).totalPaisa ?? 0,
            itemCount: Array.isArray((ord as any).items) ? (ord as any).items.length : 1,
            deliveryAddress: (ord as any).deliveryAddress,
            expiresAt: nextExpiresAt.toISOString(),
          });
          if (tokens.length > 0 && this.notifications) {
            await this.notifications
              .sendToTokens(
                tokens,
                'Urgent — Delivery Needed',
                `Order #${ord.orderNumber} is waiting for pickup`,
                { type: 'DELIVERY_REQUEST_URGENT', orderId },
              )
              .catch(() => {});
          }
        }
      }

      // 2. Auto-offline riders whose lastSeenAt has been stale > 5 minutes and have no active delivery (§9.4)
      const staleCutoff = new Date(Date.now() - RIDER_STALE_OFFLINE_MS);
      const usersCol = this.orderModel.db?.collection('users');
      const ridersCol = this.orderModel.db?.collection('riders');
      if (usersCol) {
        const staleRiders = await usersCol
          .find({
            role: Role.RIDER,
            isOnline: true,
            lastSeenAt: { $lte: staleCutoff },
          })
          .project({ _id: 1 })
          .limit(50)
          .toArray();

        if (staleRiders.length > 0) {
          const staleIds = staleRiders.map((r: any) => String(r._id));
          const activeDeliveries = await this.orderModel
            .find({
              riderId: { $in: staleIds },
              status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] },
            })
            .select('riderId')
            .lean();
          const busySet = new Set(activeDeliveries.map((o) => String(o.riderId)));
          const idleIds = staleIds.filter((id) => !busySet.has(id));

          for (const id of idleIds) {
            await usersCol.updateOne({ _id: staleRiders.find((r: any) => String(r._id) === id)!._id }, { $set: { isOnline: false } });
            if (ridersCol) {
              await ridersCol.updateOne({ userId: id }, { $set: { isOnline: false } });
            }
            this.gateway?.syncRiderAvailabilityRoom(id, false);
            this.gateway?.emitToRestaurant(SocketEvents.RIDER_STATUS_CHANGED, { userId: id, isOnline: false });
            offlinedRiders++;
          }
          if (offlinedRiders > 0) {
            this.logger.log(`Auto-offlined ${offlinedRiders} stale inactive rider(s)`);
          }
        }
      }
    } catch (err: any) {
      this.logger.warn(`Dispatch sweep notice: ${err?.message ?? err}`);
    } finally {
      this.sweeping = false;
    }

    return { expiredOffers, offlinedRiders };
  }
}
