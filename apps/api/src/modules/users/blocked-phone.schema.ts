import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BlockedPhoneDocument = BlockedPhone & Document;

@Schema({ timestamps: true })
export class BlockedPhone {
  @Prop({ required: true, unique: true, trim: true })
  phone: string;

  @Prop({ trim: true })
  reason?: string;

  @Prop()
  blockedBy?: string;
}

export const BlockedPhoneSchema = SchemaFactory.createForClass(BlockedPhone);
