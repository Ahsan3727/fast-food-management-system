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
  fcmToken?: string;

  @Prop({ default: 0, min: 0 })
  loyaltyPointsBalance: number;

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
