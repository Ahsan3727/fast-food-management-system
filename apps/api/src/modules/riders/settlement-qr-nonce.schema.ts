import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type SettlementQrNonceDocument = SettlementQrNonce & Document;

/**
 * Single-use settlement QR nonces (`SEC-14`). Prevents replay of captured
 * settlement QR tokens after an admin completes a cash settlement.
 */
@Schema({ collection: 'settlement_qr_nonces', timestamps: false })
export class SettlementQrNonce {
  @Prop({ required: true })
  jti!: string;

  @Prop({ required: true })
  riderId!: string;

  @Prop({ required: true })
  consumedBy!: string;

  @Prop({ required: true })
  consumedAt!: Date;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const SettlementQrNonceSchema = SchemaFactory.createForClass(SettlementQrNonce);
SettlementQrNonceSchema.index({ jti: 1 }, { unique: true });
SettlementQrNonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
