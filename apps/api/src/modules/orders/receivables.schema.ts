import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type CustomerReceivableDocument = CustomerReceivable & Document;
export type RiderDebitDocument = RiderDebit & Document;

@Schema({ collection: 'customer_receivables', timestamps: true })
export class CustomerReceivable {
  @Prop({ required: true })
  orderId!: string;

  @Prop({ required: true })
  orderNumber!: string;

  @Prop()
  customerId?: string;

  @Prop()
  contactPhone?: string;

  @Prop({ required: true, min: 1 })
  amountPaisa!: number;

  @Prop({ type: String, enum: ['open', 'collected', 'waived'], default: 'open' })
  status!: 'open' | 'collected' | 'waived';

  @Prop({ required: true })
  createdBy!: string;

  @Prop()
  note?: string;
}

export const CustomerReceivableSchema = SchemaFactory.createForClass(CustomerReceivable);
CustomerReceivableSchema.index({ orderId: 1 }, { unique: true });
CustomerReceivableSchema.index({ status: 1, createdAt: -1 });

@Schema({ collection: 'rider_debits', timestamps: true })
export class RiderDebit {
  @Prop({ required: true })
  orderId!: string;

  @Prop({ required: true })
  orderNumber!: string;

  @Prop({ required: true })
  riderId!: string;

  @Prop({ required: true, min: 1 })
  amountPaisa!: number;

  @Prop({ type: String, enum: ['open', 'settled'], default: 'open' })
  status!: 'open' | 'settled';

  @Prop({ required: true })
  createdBy!: string;

  @Prop()
  note?: string;
}

export const RiderDebitSchema = SchemaFactory.createForClass(RiderDebit);
RiderDebitSchema.index({ orderId: 1 }, { unique: true });
RiderDebitSchema.index({ riderId: 1, status: 1 });
