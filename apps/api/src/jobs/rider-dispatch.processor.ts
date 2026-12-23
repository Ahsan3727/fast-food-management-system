import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit, Optional } from '@nestjs/common';
import { Job } from 'bullmq';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Order, OrderDocument } from '../modules/orders/order.schema';
import { OrderStatus, SocketEvents } from '@fastfood/shared-types';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { UsersService } from '../modules/users/users.service';

export const RIDER_DISPATCH_QUEUE = 'rider-dispatch';
export const JOB_DISPATCH_OFFER = 'dispatch-offer';
export const DISPATCH_OFFER_TTL_MS = 45_000;

export interface DispatchOfferPayload {
  orderId: string;
  orderNumber: string;
  riderFcmTokens: Record<string, string>;
}

@Processor(RIDER_DISPATCH_QUEUE, {
  stalledInterval: 30_000,
  drainDelay: 5_000,
  skipVersionCheck: true,
})
export class RiderDispatchProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(RiderDispatchProcessor.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly gateway: RealtimeGateway,
    private readonly notifications: NotificationsService,
    @Optional() private readonly usersService?: UsersService,
  ) {
    super();
  }

  onModuleInit() {
    this.worker.on('error', (err) => {
      this.logger.warn(`BullMQ worker notice: ${err.message}`);
    });
  }

  async process(job: Job<DispatchOfferPayload>): Promise<void> {
    if (job.name !== JOB_DISPATCH_OFFER) return;

    const { orderId, orderNumber, riderFcmTokens } = job.data;

    const order = await this.orderModel.findById(orderId).lean();
    if (!order) return;

    if (order.status !== OrderStatus.READY) {
      this.logger.log(`Order ${orderNumber} already handled (${order.status}) — no reassign needed`);
      return;
    }

    this.logger.warn(`⚠️ Order ${orderNumber} has no rider after 45s — alerting admin`);
    this.gateway.server?.to('restaurant:main').emit(SocketEvents.ORDER_NO_RIDER, {
      orderId,
      orderNumber,
      message: `No rider accepted order #${orderNumber} within 45 seconds`,
    });

    // Query fresh online riders so offline/suspended riders are excluded and newly-online ones get alerted
    let tokens: string[] = [];
    if (this.usersService) {
      const freshOnline = await this.usersService.findOnlineRiders();
      tokens = freshOnline.map((r) => r.fcmToken).filter((t): t is string => Boolean(t));
    } else {
      tokens = Object.values(riderFcmTokens);
    }

    await this.notifications.sendToTokens(
      tokens,
      '🚨 Urgent — Delivery Needed',
      `Order #${orderNumber} still needs a rider — please accept!`,
      { type: 'DELIVERY_REQUEST_URGENT', orderId },
    );
  }
}
