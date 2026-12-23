import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { Role } from '@fastfood/shared-types';

export type UserDocument = User & Document;

export interface SavedAddressEntry {
  id: string;
  label: string;
  lat: number;
  lng: number;
  addressLine: string;
  landmark?: string;
  isDefault?: boolean;
}

export interface DeviceTokenEntry {
  token: string;
  sessionId: string;
  platform: string;
  createdAt: Date;
  lastSeenAt: Date;
}

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ unique: true, sparse: true, trim: true, lowercase: true })
  email?: string;

  @Prop({ unique: true, sparse: true, trim: true })
  phone?: string;

  @Prop({ select: false })
  password?: string;

  @Prop({ select: false })
  pinHash?: string;

  @Prop({ select: false, default: 0 })
  pinAttempts?: number;

  @Prop({ select: false })
  pinLockedUntil?: Date;

  @Prop({ select: false })
  passwordResetTokenHash?: string;

  @Prop({ select: false })
  passwordResetExpiresAt?: Date;

  @Prop({ select: false, default: 0 })
  failedLoginAttempts?: number;

  @Prop({ select: false })
  loginLockedUntil?: Date;

  @Prop({ type: String, enum: Role, default: Role.CUSTOMER })
  role: Role;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ default: false })
  isSuspended: boolean;

  @Prop()
  suspensionReason?: string;

  @Prop({ default: false })
  isOnline: boolean;

  @Prop()
  lastSeenAt?: Date;

  @Prop()
  vehicleInfo?: string;

  @Prop()
  fcmToken?: string;

  @Prop({ type: Array, default: [] })
  deviceTokens: DeviceTokenEntry[];

  @Prop({ default: 0, min: 0 })
  loyaltyPointsBalance: number;

  @Prop({ default: 0, min: 0 })
  loyaltyLifetimeEarned: number;

  @Prop({ unique: true, sparse: true, trim: true, uppercase: true })
  referralCode?: string;

  @Prop()
  referredByUserId?: string;

  @Prop({ default: false })
  referralRewardGranted: boolean;

  @Prop({ type: [String], default: [] })
  favoriteOrderIds: string[];

  @Prop({ type: Object })
  savedAddress?: {
    lat: number;
    lng: number;
    addressLine: string;
    landmark?: string;
  };

  @Prop({ type: Array, default: [] })
  savedAddresses: SavedAddressEntry[];
}

export const UserSchema = SchemaFactory.createForClass(User);
