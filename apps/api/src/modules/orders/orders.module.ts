import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { Order, OrderSchema } from './order.schema';
import { OrderCounter, OrderCounterSchema } from './order-counter.schema';
import { OrderIdempotency, OrderIdempotencySchema } from './order-idempotency.schema';
import { CheckoutLock, CheckoutLockSchema } from './checkout-lock.schema';
import { OrderEvent, OrderEventSchema } from './order-event.schema';
import {
  CustomerReceivable,
  CustomerReceivableSchema,
  RiderDebit,
  RiderDebitSchema,
} from './receivables.schema';
import { OrdersService } from './orders.service';
import { OrdersController } from './orders.controller';
import { OrderCheckoutService } from './order-checkout.service';
import { OrderDeliveryService } from './order-delivery.service';
import { OrderCashExceptionService } from './order-cash-exception.service';
import { OrderDispatchService } from './order-dispatch.service';
import { OrderQueriesService } from './order-queries.service';
import { OrderQuoteService } from './order-quote.service';
import { OrderOutboxService } from './outbox.service';
import { OrderRecoveryService } from './order-recovery.service';
import { OrderAnalyticsService } from './order-analytics.service';
import { ReconciliationService } from './reconciliation.service';
import { MenuModule } from '../menu/menu.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RealtimeModule } from '../../realtime/realtime.module';
import { UsersModule } from '../users/users.module';
import { RidersModule } from '../riders/riders.module';
import { PromosModule } from '../promos/promos.module';
import { AuthModule } from '../auth/auth.module';
import { RIDER_DISPATCH_QUEUE } from '../../jobs/rider-dispatch.processor';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: OrderCounter.name, schema: OrderCounterSchema },
      { name: OrderIdempotency.name, schema: OrderIdempotencySchema },
      { name: CheckoutLock.name, schema: CheckoutLockSchema },
      { name: OrderEvent.name, schema: OrderEventSchema },
      { name: CustomerReceivable.name, schema: CustomerReceivableSchema },
      { name: RiderDebit.name, schema: RiderDebitSchema },
    ]),
    MenuModule,
    NotificationsModule,
    RealtimeModule,
    UsersModule,
    RidersModule,
    PromosModule,
    AuthModule,
    BullModule.registerQueue({ name: RIDER_DISPATCH_QUEUE }),
  ],
  providers: [
    OrdersService,
    OrderCheckoutService,
    OrderDeliveryService,
    OrderCashExceptionService,
    OrderDispatchService,
    OrderQueriesService,
    OrderQuoteService,
    OrderOutboxService,
    OrderRecoveryService,
    OrderAnalyticsService,
    ReconciliationService,
  ],
  controllers: [OrdersController],
  exports: [OrdersService, OrderOutboxService],
})
export class OrdersModule {}
