import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_ADDRESS,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
} from '@fastfood/utils';

export type StoreSettingsDocument = StoreSettings & Document;

@Schema({ timestamps: true })
export class StoreSettings {
  @Prop({ required: true, unique: true, default: 'default' })
  key: string;

  @Prop({ default: 'FastFood' })
  restaurantName: string;

  @Prop({ default: '+92 300 1234567' })
  restaurantPhone: string;

  @Prop({ default: RESTAURANT_ADDRESS })
  restaurantAddress: string;

  @Prop({ default: RESTAURANT_LAT })
  restaurantLat: number;

  @Prop({ default: RESTAURANT_LNG })
  restaurantLng: number;

  @Prop({ default: MAX_DELIVERY_RADIUS_KM, min: 1, max: 15 })
  maxDeliveryRadiusKm: number;

  @Prop({ default: false })
  otpVerificationRequired: boolean;

  @Prop({ default: 10000, min: 0 })
  deliveryFeePaisa: number;

  @Prop({ default: 100000, min: 0 })
  freeDeliveryOverPaisa: number;

  @Prop({ default: 0, min: 0 })
  minOrderPaisa: number;

  @Prop({ default: true })
  isOpen: boolean;

  @Prop({ default: '' })
  closedReason: string;

  @Prop({ default: false })
  busyMode: boolean;

  @Prop({ default: 15, min: 0, max: 120 })
  busyExtraMinutes: number;

  @Prop({ default: '00:00' })
  openingTime: string;

  @Prop({ default: '23:59' })
  closingTime: string;

  @Prop({ default: 15, min: 5, max: 120 })
  basePrepMinutes: number;

  @Prop({ default: 2, min: 1, max: 10 })
  maxActiveCodOrders: number;

  @Prop({ default: true })
  loyaltyEnabled: boolean;

  @Prop({ default: 5, min: 0, max: 50 })
  loyaltyEarnRatePercent: number;

  @Prop({ default: 100, min: 1, max: 10000 })
  loyaltyPointValuePaisa: number;

  @Prop({ default: false })
  maintenanceMode: boolean;

  @Prop({ default: '1.0.0' })
  minVersion: string;

  @Prop({ default: '1.0.0' })
  riderMinVersion: string;

  @Prop({ default: '1.0.0' })
  customerLatestVersion: string;

  @Prop({ default: '' })
  customerUpdateUrl: string;

  @Prop({ default: '1.0.0' })
  riderLatestVersion: string;

  @Prop({ default: '' })
  riderUpdateUrl: string;

  @Prop({ default: '' })
  customerOtaVersion: string;

  @Prop({ default: '' })
  customerOtaUrl: string;

  @Prop({ default: '' })
  customerOtaChecksum: string;

  @Prop({ default: '' })
  riderOtaVersion: string;

  @Prop({ default: '' })
  riderOtaUrl: string;

  @Prop({ default: '' })
  riderOtaChecksum: string;
}

export const StoreSettingsSchema = SchemaFactory.createForClass(StoreSettings);
