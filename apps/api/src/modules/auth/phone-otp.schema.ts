import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type PhoneOtpDocument = PhoneOtp & Document;

@Schema({ timestamps: true })
export class PhoneOtp {
  @Prop({ required: true, unique: true })
  phone: string;

  @Prop()
  codeHash?: string;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ default: Date.now })
  lastSentAt: Date;

  @Prop({ default: 1 })
  hourlyCount: number;

  @Prop({ default: Date.now })
  hourlyWindowStart: Date;

  // Code expiry (5 min) — checked in app logic, NOT TTL-deleted, so hourlyCount survives 5 minutes
  @Prop()
  expiresAt?: Date;

  // Hourly rate-limit window TTL (1 hour) — Mongo deletes idle documents only after the full hour
  @Prop({ required: true, index: { expires: '0s' } })
  rateLimitExpiresAt: Date;
}

export const PhoneOtpSchema = SchemaFactory.createForClass(PhoneOtp);
