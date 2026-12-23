import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AuditLogDocument = AuditLog & Document;

@Schema({ timestamps: false })
export class AuditLog {
  @Prop({ required: true })
  actorId: string;

  @Prop({ required: true })
  action: string;

  @Prop()
  targetId?: string;

  @Prop({ type: Object })
  before?: Record<string, unknown> | null;

  @Prop({ type: Object })
  after?: Record<string, unknown> | null;

  @Prop()
  reason?: string;

  @Prop()
  ip?: string;

  @Prop({ default: Date.now })
  at: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ at: -1 });
AuditLogSchema.index({ action: 1, at: -1 });
AuditLogSchema.index({ targetId: 1, at: -1 });
