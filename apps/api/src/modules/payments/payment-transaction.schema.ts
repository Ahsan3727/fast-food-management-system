import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { PaymentMethod, PaymentStatus } from '@fastfood/shared-types';

export type PaymentTransactionDocument = PaymentTransaction & Document;

@Schema({ timestamps: true })
export class PaymentTransaction {
  @Prop({ required: true, index: true })
  orderId: string;

  @Prop({ required: true })
  orderNumber: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  method: PaymentMethod;

  @Prop({ required: true, unique: true })
  intentId: string;

  @Prop()
  externalTxId?: string;

  @Prop({ required: true, min: 0 })
  amountPaisa: number;

  @Prop({ default: 0, min: 0 })
  refundedPaisa: number;

  @Prop({ type: String, enum: PaymentStatus, default: PaymentStatus.PENDING })
  status: PaymentStatus;

  @Prop({ type: [String], default: [] })
  webhookEventIds: string[];

  @Prop()
  refundReason?: string;
}

export const PaymentTransactionSchema = SchemaFactory.createForClass(PaymentTransaction);
PaymentTransactionSchema.index({ method: 1, status: 1, createdAt: -1 });
