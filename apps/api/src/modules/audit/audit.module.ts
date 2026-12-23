import { Controller, Get, Global, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Role } from '@fastfood/shared-types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuditLog, AuditLogDocument, AuditLogSchema } from './audit-log.schema';

export interface AuditEntryInput {
  actorId: string;
  action: string;
  targetId?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string;
  ip?: string;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLogDocument>,
  ) {}

  async record(entry: AuditEntryInput): Promise<void> {
    await new this.auditModel({
      ...entry,
      at: new Date(),
    }).save();
  }

  async list(action?: string, targetId?: string, page = 1, limit = 50) {
    const filter: Record<string, unknown> = {};
    if (action?.trim()) filter.action = action.trim();
    if (targetId?.trim()) filter.targetId = targetId.trim();

    const safePage = Math.max(1, page || 1);
    const safeLimit = Math.min(Math.max(1, limit || 50), 100);
    const skip = (safePage - 1) * safeLimit;
    const [items, total] = await Promise.all([
      this.auditModel.find(filter).sort({ at: -1 }).skip(skip).limit(safeLimit).lean(),
      this.auditModel.countDocuments(filter),
    ]);
    return { items, total, page: safePage, limit: safeLimit };
  }
}

class ListAuditQueryDto {
  @IsOptional() @IsString() @MaxLength(80) action?: string;
  @IsOptional() @IsString() @MaxLength(80) targetId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  list(@Query() query: ListAuditQueryDto) {
    return this.auditService.list(query.action, query.targetId, query.page ?? 1, query.limit ?? 50);
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }])],
  providers: [AuditService],
  controllers: [AuditController],
  exports: [AuditService],
})
export class AuditModule {}
