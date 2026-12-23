import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type OrderEventDocument = OrderEvent & Document;
export type OutboxStatus = 'pending' | 'processing' | 'dispatched' | 'dead';

export interface OutboxEmitTarget {
  rooms?: string[];
  event: string;
  payload: Record<string, any>;
}

export interface OutboxPushMessage {
  userId?: string;
  tokens?: string[];
  title: string;
  body: string;
  data?: Record<string, string>;
}

@Schema({ collection: 'order_events', timestamps: true })
export class OrderEvent {
  @Prop({ required: true })
  eventType!: string;

  @Prop({ required: true })
  orderId!: string;

  @Prop({ type: Object, required: true })
  payload!: Record<string, any>;

  @Prop({ type: Object })
  orderRef?: Record<string, any>;

  @Prop()
  pushStatus?: string;

  @Prop({ type: Object })
  pushMessage?: OutboxPushMessage;

  @Prop({ type: String, enum: ['pending', 'processing', 'dispatched', 'dead'], default: 'pending' })
  status!: OutboxStatus;

  @Prop({ default: 0 })
  attempts!: number;

  @Prop({ required: true })
  nextRetryAt!: Date;

  @Prop()
  lastError?: string;

  @Prop()
  dispatchedAt?: Date;

  @Prop()
  expiresAt?: Date;
}

export const OrderEventSchema = SchemaFactory.createForClass(OrderEvent);
OrderEventSchema.index({ status: 1, nextRetryAt: 1 });
OrderEventSchema.index({ orderId: 1, createdAt: 1 });
OrderEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
