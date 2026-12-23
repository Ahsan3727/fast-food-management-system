import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AbuseCounterDocument = AbuseCounter & Document;

@Schema({ timestamps: false })
export class AbuseCounter {
  @Prop({ required: true })
  key: string;

  @Prop({ required: true })
  windowStart: Date;

  @Prop({ required: true, default: 1 })
  count: number;

  @Prop({ required: true })
  expiresAt: Date;
}

export const AbuseCounterSchema = SchemaFactory.createForClass(AbuseCounter);
AbuseCounterSchema.index({ key: 1, windowStart: 1 }, { unique: true });
AbuseCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
