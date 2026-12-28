import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { OrderStatus, PaymentMethod, PaymentStatus } from '@fastfood/shared-types';

export type OrderDocument = Order & Document;

@Schema({ timestamps: true })
export class Order {
  @Prop({ required: true, unique: true })
  orderNumber: string; // e.g. FD-1042

  @Prop({ type: String, required: false, default: null })
  customerId?: string | null;

  @Prop()
  placedBySessionId?: string;

  @Prop()
  contactName?: string;

  @Prop()
  contactPhone?: string;

  @Prop()
  checkoutClaimId?: string;

  @Prop()
  claimedByUserId?: string;

  @Prop()
  claimedAt?: Date;

  @Prop()
  claimedBySessionId?: string;

  @Prop()
  riderId?: string;

  @Prop({ type: Object })
  riderStartLocation?: {
    lat: number;
    lng: number;
    capturedAt?: Date;
  };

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

  @Prop()
  promoCode?: string;

  @Prop({ default: 0, min: 0 })
  discountPaisa: number;

  @Prop({ default: 0, min: 0 })
  loyaltyPointsUsed: number;

  @Prop({ default: 0, min: 0 })
  loyaltyDiscountPaisa: number;

  @Prop({ default: 0, min: 0 })
  loyaltyPointsEarned: number;

  @Prop({ default: false })
  loyaltyAwarded: boolean;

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

  @Prop({ default: 0 })
  cashDiscrepancyPaisa: number;

  @Prop()
  cashCollectedPaisa?: number;

  @Prop()
  cashOverPaisa?: number;

  @Prop({ type: Object })
  cashException?: {
    expectedPaisa: number;
    offeredPaisa: number;
    discrepancyPaisa: number;
    reason: string;
    reportedBy: string;
    reportedAt: Date;
    status: 'open' | 'resolved';
    resolution?: 'accept_shortage' | 'charge_rider' | 'customer_receivable' | 'reverse_cash';
    resolvedBy?: string;
    resolvedAt?: Date;
    resolutionNote?: string;
  };

  @Prop({ default: false })
  promoConsumed?: boolean;

  @Prop()
  deliveredAt?: Date;

  @Prop({ type: Object })
  dispatch?: {
    lastOfferAt?: Date;
    offerExpiresAt?: Date;
    attemptCount: number;
    lastUnassignedAt?: Date;
    unassignedReason?: string;
  };

  @Prop()
  adminOverrideBy?: string;

  @Prop()
  estimatedPrepMinutes?: number;

  @Prop()
  estimatedDeliveryMinutes?: number;

  @Prop()
  estimatedDeliveryAt?: Date;

  @Prop({ default: false })
  stockReserved?: boolean;

  @Prop({ type: Object })
  rating?: {
    foodRating: number;
    riderRating?: number;
    comment?: string;
    ratedAt: Date;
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

OrderSchema.index({ customerId: 1, createdAt: -1 });
OrderSchema.index({ placedBySessionId: 1, status: 1, createdAt: -1 });
OrderSchema.index({ contactPhone: 1, createdAt: -1 });
OrderSchema.index({ claimedByUserId: 1, createdAt: -1 });
OrderSchema.index({ status: 1, createdAt: -1 });
OrderSchema.index({ status: 1, deliveredAt: 1 });
OrderSchema.index({ riderId: 1, status: 1 });
OrderSchema.index({ createdAt: -1 });
OrderSchema.index(
  { checkoutClaimId: 1 },
  { unique: true, partialFilterExpression: { checkoutClaimId: { $exists: true } } },
);
OrderSchema.index(
  { placedBySessionId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $exists: true } } },
);
