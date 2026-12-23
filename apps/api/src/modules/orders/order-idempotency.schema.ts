import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type OrderIdempotencyDocument = OrderIdempotency & Document;

export type IdempotencyStatus = 'in_flight' | 'completed' | 'failed';

@Schema({ collection: 'order_idempotency', timestamps: true })
export class OrderIdempotency {
  @Prop({ required: true })
  ownerScope!: string; // sess:<sid> or usr:<userId>

  @Prop({ required: true })
  idempotencyKey!: string;

  @Prop({ required: true })
  requestHash!: string;

  @Prop({ type: String, enum: ['in_flight', 'completed', 'failed'], default: 'in_flight' })
  status!: IdempotencyStatus;

  @Prop({ required: true })
  leaseId!: string;

  @Prop({ required: true })
  leaseExpiresAt!: Date;

  @Prop()
  orderId?: string;

  @Prop({ type: Object })
  responseSnapshot?: Record<string, any>;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const OrderIdempotencySchema = SchemaFactory.createForClass(OrderIdempotency);
OrderIdempotencySchema.index({ ownerScope: 1, idempotencyKey: 1 }, { unique: true });
OrderIdempotencySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
