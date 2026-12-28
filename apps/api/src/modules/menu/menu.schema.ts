import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type CategoryDocument = Category & Document;
export type MenuItemDocument = MenuItem & Document;

@Schema({ timestamps: true })
export class Category {
  @Prop({ required: true, trim: true }) name: string;
  @Prop() icon?: string;
  @Prop() image?: string;
  @Prop({ default: 0 }) sortOrder: number;
  @Prop({ default: true }) isActive: boolean;
}

export const CategorySchema = SchemaFactory.createForClass(Category);

@Schema({ timestamps: true })
export class MenuItem {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ trim: true }) description?: string;
  @Prop({ required: true }) categoryId: string;
  @Prop({ required: true, type: Number, min: 0 })
  basePrice: number; // integer paisa
  @Prop() image?: string;
  @Prop() emoji?: string;
  @Prop({ default: true }) isAvailable: boolean;
  @Prop({ default: false }) autoSoldOut?: boolean;
  @Prop({ default: false }) isDeal?: boolean;

  @Prop({ type: Number, default: null, min: 0 })
  originalPrice?: number | null; // integer paisa compare-at price

  @Prop({ trim: true, maxlength: 30 })
  dealBadge?: string;

  // Optional inventory count (null = unlimited)
  @Prop({ type: Number, default: null, min: 0 })
  stockCount?: number | null;

  @Prop({ default: 15, min: 1, max: 180 })
  prepTimeMinutes: number;

  @Prop({ default: 0, min: 0, max: 5 })
  ratingAvg: number;

  @Prop({ default: 0, min: 0 })
  ratingCount: number;

  @Prop({ default: 0, min: 0 })
  ratingSum: number;

  @Prop({
    type: [{ label: String, price: { type: Number, min: 0 } }],
    default: [],
  })
  sizes: { label: string; price: number }[];

  @Prop({
    type: [{ label: String, price: { type: Number, min: 0 } }],
    default: [],
  })
  addOns: { label: string; price: number }[];
}

export const MenuItemSchema = SchemaFactory.createForClass(MenuItem);
MenuItemSchema.index({ categoryId: 1, isAvailable: 1 });
MenuItemSchema.index({ isDeal: 1, isAvailable: 1 });
MenuItemSchema.index({ name: 'text', description: 'text' });
