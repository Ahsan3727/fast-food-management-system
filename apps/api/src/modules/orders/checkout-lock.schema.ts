import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type CheckoutLockDocument = CheckoutLock & Document;

@Schema({ collection: 'checkout_locks', timestamps: false })
export class CheckoutLock {
  @Prop({ required: true })
  lockKey!: string;

  @Prop({ required: true })
  ownerToken!: string;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const CheckoutLockSchema = SchemaFactory.createForClass(CheckoutLock);
CheckoutLockSchema.index({ lockKey: 1 }, { unique: true });
CheckoutLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
