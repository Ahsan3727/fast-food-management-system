import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type RiderDocument = Rider & Document;

@Schema({ timestamps: true })
export class Rider {
  @Prop({ required: true }) userId: string;
  @Prop({ default: false }) isOnline: boolean;
  @Prop({ default: 0 }) totalDeliveries: number;
  @Prop({ default: 0, min: 0 }) unsettledCashPaisa: number;
  @Prop({ default: 0, min: 0 }) fixedSalaryPaisa: number;
  @Prop({ default: 0, min: 0, max: 5 }) ratingAvg: number;
  @Prop({ default: 0, min: 0 }) ratingCount: number;
  @Prop({ default: 0, min: 0 }) ratingSum: number;
  @Prop({
    type: [
      {
        amountPaisa: Number,
        settledBy: String,
        note: String,
        settledAt: Date,
      },
    ],
    default: [],
  })
  settlements: {
    amountPaisa: number;
    settledBy: string;
    note?: string;
    settledAt: Date;
  }[];
}

export const RiderSchema = SchemaFactory.createForClass(Rider);
RiderSchema.index({ userId: 1 }, { unique: true });
