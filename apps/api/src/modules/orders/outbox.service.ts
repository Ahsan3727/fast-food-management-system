import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { OrderStatus } from '@fastfood/shared-types';
import { OrderEvent, OrderEventDocument, OutboxPushMessage } from './order-event.schema';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { emitOrderEvent, OrderIdentityFields, resolveOrderOwner } from './order-owner';

export interface OutboxEnqueueInput {
  eventType: string;
  order: OrderIdentityFields;
  payload: Record<string, any>;
  statusForPush?: OrderStatus;
  pushMessage?: OutboxPushMessage;
  session?: ClientSession;
}

@Injectable()
export class OrderOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderOutboxService.name);
  private timer: NodeJS.Timeout | null = null;
  private draining = false;

  constructor(
    @InjectModel(OrderEvent.name) private readonly eventModel: Model<OrderEventDocument>,
    @Optional() private readonly gateway?: RealtimeGateway,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly usersService?: UsersService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test' && !this.timer) {
      this.timer = setInterval(() => {
        void this.flushPending();
      }, 3_000);
      this.timer.unref?.();
    }
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async enqueue(input: OutboxEnqueueInput): Promise<OrderEventDocument> {
    const orderId = String(input.order._id);
    const now = new Date();
    const owner = resolveOrderOwner(input.order);
    const doc = new this.eventModel({
      eventType: input.eventType,
      orderId,
      payload: input.payload,
      orderRef: {
        _id: orderId,
        orderNumber: input.order.orderNumber,
        customerId: owner.type === 'account' ? owner.userId : null,
        claimedByUserId: input.order.claimedByUserId ?? null,
        placedBySessionId: input.order.placedBySessionId ?? null,
        deviceFcmToken: input.order.deviceFcmToken ?? null,
        riderId: input.order.riderId ? String(input.order.riderId) : undefined,
      },
      pushStatus: input.statusForPush,
      pushMessage: input.pushMessage,
      status: 'pending',
      attempts: 0,
      nextRetryAt: now,
      expiresAt: new Date(now.getTime() + 30 * 86_400_000),
    });
    return doc.save(input.session ? { session: input.session } : undefined);
  }

  async flushPending(limit = 25): Promise<number> {
    if (this.draining) return 0;
    this.draining = true;
    let processed = 0;

    try {
      for (let i = 0; i < limit; i++) {
        const now = new Date();
        const claimed = await this.eventModel
          .findOneAndUpdate(
            { status: 'pending', nextRetryAt: { $lte: now } },
            { $set: { status: 'processing', nextRetryAt: new Date(now.getTime() + 30_000) } },
            { sort: { createdAt: 1 }, new: true },
          )
          .exec();
        if (!claimed) break;

        try {
          const ref: OrderIdentityFields = (claimed.orderRef as OrderIdentityFields) ?? {
            _id: claimed.orderId,
          };
          await emitOrderEvent(
            this.gateway,
            this.notifications,
            this.usersService,
            ref,
            claimed.eventType,
            claimed.payload,
            claimed.pushStatus as OrderStatus | undefined,
          );
          await this.eventModel.updateOne(
            { _id: claimed._id },
            { $set: { status: 'dispatched', dispatchedAt: new Date() }, $unset: { lastError: 1 } },
          );
          processed++;
        } catch (err: any) {
          const nextAttempts = (claimed.attempts ?? 0) + 1;
          const backoffMs = Math.min(60_000, 1000 * 2 ** nextAttempts);
          const dead = nextAttempts >= 10;
          await this.eventModel.updateOne(
            { _id: claimed._id },
            {
              $set: {
                status: dead ? 'dead' : 'pending',
                attempts: nextAttempts,
                nextRetryAt: new Date(Date.now() + backoffMs),
                lastError: String(err?.message ?? err).slice(0, 300),
              },
            },
          );
          this.logger.warn(`Outbox event ${claimed._id} retry=${nextAttempts} dead=${dead}: ${err?.message ?? err}`);
        }
      }
    } finally {
      this.draining = false;
    }

    return processed;
  }
}
