import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { OrderStatus, PaymentMethod, PaymentStatus } from '@fastfood/shared-types';

export type OrderDocument = Order & Document;

@Schema({ timestamps: true })
export class Order {
  @Prop({ required: true, unique: true })
  orderNumber: string; // e.g. FD-1042

  @Prop({ required: true })
  customerId: string;

  @Prop()
  riderId?: string;

  @Prop({ type: String, enum: OrderStatus, default: OrderStatus.PLACED })
  status: OrderStatus;

  @Prop({ type: Array, default: [] })
  items: {
    menuItemId: string;
    name: string;
    image?: string;
    sizeLabel?: string;
    addOns: string[];
    unitPricePaisa: number;
    quantity: number;
    lineTotalPaisa: number;
  }[];

  @Prop({ default: 0, min: 0 })
  subtotalPaisa: number;

  @Prop({ default: 0, min: 0 })
  deliveryFeePaisa: number;

  @Prop({ required: true, min: 0 })
  totalPaisa: number; // integer paisa — never decimals

  @Prop({ type: Object, required: true })
  deliveryAddress: {
    lat: number;
    lng: number;
    addressLine: string;
    landmark?: string;
  };

  @Prop({ type: Object })
  payment: {
    method: PaymentMethod;
    status: PaymentStatus;
    amountCollectedPaisa?: number;
  };

  @Prop() notes?: string;
  @Prop() rejectionReason?: string;
  @Prop() cancellationReason?: string;
  @Prop() failureReason?: string;

  // OTP shown to customer, never sent to rider
  @Prop({ select: false })
  deliveryOtp?: string;

  @Prop({ default: 0 })
  deliveryOtpAttempts: number;

  // Idempotency key — prevents duplicate orders. Uniqueness is enforced per
  // customer by the compound partial index below, not globally: two customers
  // may legitimately generate the same client-side key.
  @Prop()
  idempotencyKey?: string;

  @Prop({ type: Array, default: [] })
  statusHistory: {
    status: string;
    by: string;
    at: Date;
    note?: string;
  }[];
}

export const OrderSchema = SchemaFactory.createForClass(Order);

// Indexes for common query patterns
OrderSchema.index({ customerId: 1, createdAt: -1 });
OrderSchema.index({ status: 1, createdAt: -1 });
OrderSchema.index({ riderId: 1, status: 1 });
// Analytics aggregates filter on createdAt alone. The compound indexes above
// cannot serve a range on their second field, so without this each dashboard
// load scans the whole collection.
OrderSchema.index({ createdAt: -1 });

// Partial index: only orders that actually carry a key are indexed, so the
// (large) set of legacy/key-less orders never collides on a null value.
OrderSchema.index(
  { customerId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $exists: true } } },
);
