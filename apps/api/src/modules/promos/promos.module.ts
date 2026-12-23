import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DiscountType, Role } from '@fastfood/shared-types';
import { normalizePakistaniPhone } from '@fastfood/utils';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { SessionScopeGuard } from '../../common/guards/session-scope.guard';
import { PromoCode, PromoCodeDocument, PromoCodeSchema } from './promo.schema';

export class CreatePromoDto {
  @IsString() @MinLength(2) @MaxLength(32) code!: string;
  @IsEnum(DiscountType) discountType!: DiscountType;
  @IsInt() @Min(1) discountValue!: number;
  @IsOptional() @IsInt() @Min(0) minOrderPaisa?: number;
  @IsOptional() @IsInt() @Min(1) maxDiscountPaisa?: number | null;
  @IsOptional() @IsInt() @Min(1) usageLimit?: number | null;
  @IsOptional() @IsInt() @Min(1) perUserLimit?: number;
  @IsOptional() @IsDateString() expiresAt?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MaxLength(200) description?: string;
}

export class UpdatePromoDto {
  @IsOptional() @IsEnum(DiscountType) discountType?: DiscountType;
  @IsOptional() @IsInt() @Min(1) discountValue?: number;
  @IsOptional() @IsInt() @Min(0) minOrderPaisa?: number;
  @IsOptional() @IsInt() @Min(1) maxDiscountPaisa?: number | null;
  @IsOptional() @IsInt() @Min(1) usageLimit?: number | null;
  @IsOptional() @IsInt() @Min(1) perUserLimit?: number;
  @IsOptional() @IsDateString() expiresAt?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MaxLength(200) description?: string;
}

class ValidatePromoDto {
  @IsString() @MinLength(2) @MaxLength(40) code!: string;
  @IsInt() @Min(0) subtotalPaisa!: number;
  @IsOptional() @IsString() @MaxLength(20) phone?: string;
}

@Injectable()
export class PromosService {
  constructor(
    @InjectModel(PromoCode.name) private promoModel: Model<PromoCodeDocument>,
  ) {}

  async listAll() {
    return this.promoModel.find({}).sort({ createdAt: -1 }).lean();
  }

  async create(dto: CreatePromoDto) {
    const code = dto.code.trim().toUpperCase();
    if (dto.discountType === DiscountType.PERCENT && dto.discountValue > 100) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }
    const existing = await this.promoModel.findOne({ code }).lean();
    if (existing) {
      throw new ConflictException(`Promo code "${code}" already exists`);
    }
    return new this.promoModel({
      ...dto,
      code,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
    }).save();
  }

  async update(id: string, dto: UpdatePromoDto) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid promo ID');
    if (dto.discountType === DiscountType.PERCENT && dto.discountValue && dto.discountValue > 100) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }
    const updates: Record<string, unknown> = { ...dto };
    if (dto.expiresAt !== undefined) {
      updates.expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    }
    const updated = await this.promoModel
      .findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true })
      .lean();
    if (!updated) throw new NotFoundException('Promo code not found');
    return updated;
  }

  async remove(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid promo ID');
    const deleted = await this.promoModel.findByIdAndDelete(id).lean();
    if (!deleted) throw new NotFoundException('Promo code not found');
    return { deleted: true, _id: id };
  }

  async validateAndCompute(rawCode: string, subtotalPaisa: number, userId: string) {
    const code = rawCode.trim().toUpperCase();
    if (!code) throw new BadRequestException('Promo code is required');

    const promo = await this.promoModel.findOne({ code }).lean();
    if (!promo || !promo.isActive) {
      throw new BadRequestException('Invalid or inactive promo code');
    }
    if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('This promo code has expired');
    }
    if (promo.usageLimit != null && promo.usedCount >= promo.usageLimit) {
      throw new BadRequestException('This promo code has reached its redemption limit');
    }
    const userUses = Number(promo.usedBy?.[userId] ?? 0);
    if (promo.perUserLimit != null && userUses >= promo.perUserLimit) {
      throw new BadRequestException('You have already used this promo code');
    }
    if (subtotalPaisa < (promo.minOrderPaisa ?? 0)) {
      const minRs = Math.round((promo.minOrderPaisa ?? 0) / 100);
      throw new BadRequestException(`Minimum order of Rs. ${minRs} is required for this promo code`);
    }

    let discountPaisa =
      promo.discountType === DiscountType.PERCENT
        ? Math.round((subtotalPaisa * promo.discountValue) / 100)
        : promo.discountValue;

    if (promo.maxDiscountPaisa != null && promo.maxDiscountPaisa > 0) {
      discountPaisa = Math.min(discountPaisa, promo.maxDiscountPaisa);
    }
    discountPaisa = Math.max(0, Math.min(discountPaisa, subtotalPaisa));

    return {
      code: promo.code,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      discountPaisa,
      description: promo.description ?? '',
    };
  }

  async consume(code: string, trackingKey: string, session?: ClientSession): Promise<void> {
    const clean = code.trim().toUpperCase();
    const q = this.promoModel.findOne({ code: clean });
    if (session) q.session(session);
    const promo = await q.lean();
    if (!promo || !promo.isActive) {
      throw new BadRequestException('Promo code is no longer available');
    }
    if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('This promo code has expired');
    }

    const filter: Record<string, unknown> = {
      _id: promo._id,
      isActive: true,
    };
    const andClauses: Record<string, unknown>[] = [];
    if (promo.usageLimit != null) {
      andClauses.push({ usedCount: { $lt: promo.usageLimit } });
    }
    if (promo.perUserLimit != null) {
      andClauses.push({
        $or: [
          { [`usedBy.${trackingKey}`]: { $exists: false } },
          { [`usedBy.${trackingKey}`]: { $lt: promo.perUserLimit } },
        ],
      });
    }
    if (andClauses.length > 0) {
      filter.$and = andClauses;
    }

    const updated = await this.promoModel.findOneAndUpdate(
      filter,
      {
        $inc: {
          usedCount: 1,
          [`usedBy.${trackingKey}`]: 1,
        },
      },
      { new: true, ...(session ? { session } : {}) },
    );
    if (!updated) {
      throw new BadRequestException('Promo code limit reached');
    }
  }

  async refund(code: string, trackingKey: string, session?: ClientSession): Promise<void> {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    await this.promoModel.updateOne(
      { code: clean, usedCount: { $gt: 0 }, [`usedBy.${trackingKey}`]: { $gt: 0 } },
      {
        $inc: {
          usedCount: -1,
          [`usedBy.${trackingKey}`]: -1,
        },
      },
      session ? { session } : undefined,
    );
  }
}

@UseGuards(JwtAuthGuard, SessionScopeGuard)
@Controller('promos')
export class PromosController {
  constructor(private readonly promos: PromosService) {}

  @Post('validate')
  @Public()
  validate(@Request() req: any, @Body() dto: ValidatePromoDto) {
    const cleanPhone = dto.phone ? normalizePakistaniPhone(dto.phone) : '';
    const key = req?.user?.sub
      ? `u:${req.user.sub}`
      : cleanPhone
        ? `p:${cleanPhone}`
        : 'anonymous';
    return this.promos.validateAndCompute(dto.code, dto.subtotalPaisa, key);
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  listAll() {
    return this.promos.listAll();
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  create(@Body() dto: CreatePromoDto) {
    return this.promos.create(dto);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdatePromoDto) {
    return this.promos.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.promos.remove(id);
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: PromoCode.name, schema: PromoCodeSchema }])],
  providers: [PromosService],
  controllers: [PromosController],
  exports: [PromosService],
})
export class PromosModule {}
