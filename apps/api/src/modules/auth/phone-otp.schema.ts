import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type PhoneOtpDocument = PhoneOtp & Document;

@Schema({ timestamps: true })
export class PhoneOtp {
  @Prop({ required: true, unique: true })
  phone: string;

  @Prop()
  codeHash?: string;

  @Prop({ default: 'login' })
  purpose?: string;

  @Prop()
  orderId?: string;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ default: Date.now })
  lastSentAt: Date;

  @Prop({ default: 1 })
  hourlyCount: number;

  @Prop({ default: Date.now })
  hourlyWindowStart: Date;

  @Prop()
  expiresAt?: Date;

  @Prop({ required: true, index: { expires: '0s' } })
  rateLimitExpiresAt: Date;
}

export const PhoneOtpSchema = SchemaFactory.createForClass(PhoneOtp);
