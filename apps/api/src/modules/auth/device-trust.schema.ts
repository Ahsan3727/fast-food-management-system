import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type DeviceTrustDocument = DeviceTrust & Document;

@Schema({ timestamps: true })
export class DeviceTrust {
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  deviceId: string;

  @Prop({ required: true })
  tokenHash: string;

  @Prop({ required: true })
  trustedUntil: Date;

  @Prop({ default: Date.now })
  lastSeenAt: Date;

  @Prop()
  revokedAt?: Date;

  @Prop()
  revokedReason?: string;
}

export const DeviceTrustSchema = SchemaFactory.createForClass(DeviceTrust);
DeviceTrustSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
DeviceTrustSchema.index({ trustedUntil: 1 }, { expireAfterSeconds: 0 });
