import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { DiscountType } from '@fastfood/shared-types';

export type PromoCodeDocument = PromoCode & Document;

@Schema({ timestamps: true })
export class PromoCode {
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code: string;

  @Prop({ type: String, enum: DiscountType, default: DiscountType.PERCENT })
  discountType: DiscountType;

  @Prop({ required: true, min: 1 })
  discountValue: number; // 1-100 for percent, integer paisa for fixed

  @Prop({ default: 0, min: 0 })
  minOrderPaisa: number;

  @Prop({ type: Number, default: null })
  maxDiscountPaisa?: number | null;

  @Prop({ type: Number, default: null })
  usageLimit?: number | null;

  @Prop({ default: 0, min: 0 })
  usedCount: number;

  @Prop({ default: 1, min: 1 })
  perUserLimit: number;

  @Prop({ type: Object, default: {} })
  usedBy: Record<string, number>;

  @Prop({ type: Date, default: null })
  expiresAt?: Date | null;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ trim: true })
  description?: string;
}

export const PromoCodeSchema = SchemaFactory.createForClass(PromoCode);
