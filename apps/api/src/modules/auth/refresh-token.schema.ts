import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import type { SessionLevel } from '@fastfood/shared-types';

export type RefreshTokenDocument = RefreshToken & Document;

@Schema({ timestamps: true })
export class RefreshToken {
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  tokenHash: string;

  @Prop({ required: true })
  familyId: string;

  @Prop({ required: true })
  jti: string;

  @Prop({ required: true })
  sessionId: string;

  @Prop()
  deviceId?: string;

  @Prop({ type: String, enum: ['limited', 'verified'], default: 'limited' })
  sessionLevel: SessionLevel;

  @Prop()
  usedAt?: Date;

  @Prop()
  replacedBy?: string;

  @Prop()
  revokedAt?: Date;

  @Prop({ required: true })
  expiresAt: Date;
}

export const RefreshTokenSchema = SchemaFactory.createForClass(RefreshToken);

RefreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
RefreshTokenSchema.index({ userId: 1 });
RefreshTokenSchema.index({ tokenHash: 1 });
RefreshTokenSchema.index({ familyId: 1 });
RefreshTokenSchema.index({ sessionId: 1 });
