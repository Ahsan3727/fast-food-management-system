import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type OrderCounterDocument = HydratedDocument<OrderCounter>;

@Schema({ collection: 'order_counters', timestamps: true })
export class OrderCounter {
  @Prop({ required: true, unique: true })
  _id: string;

  @Prop({ required: true, default: 1000 })
  seq: number;
}

export const OrderCounterSchema = SchemaFactory.createForClass(OrderCounter);
