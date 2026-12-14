import { Module, Controller, Get, Post, Patch, Param, Body, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { MongooseModule } from '@nestjs/mongoose';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Model, Document } from 'mongoose';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@fastfood/shared-types';

import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';

class SetRiderStatusDto {
  @IsBoolean()
  isOnline!: boolean;
}

class SettleRiderDto {
  @IsInt()
  @Min(1)
  amountPaisa!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

class SetFixedSalaryDto {
  @IsInt()
  @Min(0)
  fixedSalaryPaisa!: number;
}

// ── Rider Schema ────────────────────────────
export type RiderDocument = Rider & Document;

@Schema({ timestamps: true })
export class Rider {
  @Prop({ required: true }) userId: string; // links to users collection
  @Prop({ default: false }) isOnline: boolean;
  @Prop({ default: 0 }) totalDeliveries: number;
  @Prop({ default: 0, min: 0 }) unsettledCashPaisa: number; // integer paisa (COD cash held by rider)
  @Prop({ default: 0, min: 0 }) fixedSalaryPaisa: number; // integer paisa, admin-managed fixed salary (not payroll)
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

// ── Rider Service ────────────────────────────
@Injectable()
export class RidersService {
  constructor(
    @InjectModel(Rider.name) private riderModel: Model<RiderDocument>,
    private usersService: UsersService,
  ) {}

  async setOnlineStatus(userId: string, isOnline: boolean) {
    await this.usersService.setOnlineStatus(userId, isOnline);
    return this.riderModel.findOneAndUpdate(
      { userId },
      { $set: { isOnline } },
      { upsert: true, new: true },
    );
  }

  async getDashboard(userId: string) {
    const rider = await this.riderModel.findOne({ userId }).lean();
    return {
      isOnline: rider?.isOnline ?? false,
      unsettledCashPaisa: rider?.unsettledCashPaisa ?? 0,
      totalDeliveries: rider?.totalDeliveries ?? 0,
      fixedSalaryPaisa: rider?.fixedSalaryPaisa ?? 0,
    };
  }

  async setFixedSalary(userId: string, fixedSalaryPaisa: number) {
    const updated = await this.riderModel.findOneAndUpdate(
      { userId },
      {
        $set: { fixedSalaryPaisa },
        $setOnInsert: { userId, isOnline: false, totalDeliveries: 0, unsettledCashPaisa: 0, settlements: [] },
      },
      { upsert: true, new: true },
    ).lean();
    return {
      userId,
      fixedSalaryPaisa: updated?.fixedSalaryPaisa ?? 0,
    };
  }

  async addUnsettledCash(userId: string, amountPaisa: number) {
    await this.riderModel.findOneAndUpdate(
      { userId },
      { $inc: { unsettledCashPaisa: amountPaisa, totalDeliveries: 1 } },
      { upsert: true },
    );
  }

  async getSettlements(userId: string) {
    const rider = await this.riderModel
      .findOne({ userId })
      .select('userId settlements unsettledCashPaisa fixedSalaryPaisa totalDeliveries')
      .lean();
    if (!rider) {
      return { userId, unsettledCashPaisa: 0, fixedSalaryPaisa: 0, totalDeliveries: 0, settlements: [] as any[] };
    }

    const rows = (rider.settlements ?? []).slice().reverse();
    const adminIds = [...new Set(rows.map((s: any) => String(s.settledBy)).filter(Boolean))];
    const admins = adminIds.length > 0
      ? await this.usersService.findManyByIds(adminIds)
      : [];
    const adminMap = new Map(admins.map((a) => [a._id, a]));

    return {
      userId,
      unsettledCashPaisa: rider.unsettledCashPaisa ?? 0,
      fixedSalaryPaisa: rider.fixedSalaryPaisa ?? 0,
      totalDeliveries: rider.totalDeliveries ?? 0,
      settlements: rows.map((s: any) => ({
        amountPaisa: Number(s.amountPaisa ?? 0),
        settledBy: String(s.settledBy ?? ''),
        settledByName: adminMap.get(String(s.settledBy ?? ''))?.name ?? null,
        note: s.note ?? '',
        settledAt: s.settledAt ? new Date(s.settledAt).toISOString() : null,
      })),
    };
  }
  async settleRider(userId: string, amountPaisa: number, adminId: string, note?: string) {
    const existing = await this.riderModel.findOne({ userId }).lean();
    if (!existing || (existing.unsettledCashPaisa ?? 0) <= 0) {
      throw new BadRequestException('Rider has no unsettled cash');
    }

    const updated = await this.riderModel.findOneAndUpdate(
      { userId, unsettledCashPaisa: { $gte: amountPaisa } },
      {
        $inc: { unsettledCashPaisa: -amountPaisa },
        $push: {
          settlements: {
            amountPaisa,
            settledBy: adminId,
            note,
            settledAt: new Date(),
          },
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new BadRequestException(
        `Settlement amount (${amountPaisa}) exceeds rider unsettled cash (${existing.unsettledCashPaisa})`,
      );
    }

    return {
      userId,
      settledAmountPaisa: amountPaisa,
      unsettledCashPaisa: updated.unsettledCashPaisa,
      totalDeliveries: updated.totalDeliveries,
    };
  }
}

// ── Rider Controller ─────────────────────────
@UseGuards(JwtAuthGuard)
@Controller('riders')
class RidersController {
  constructor(
    private readonly ridersService: RidersService,
    private readonly usersService: UsersService,
  ) {}

  @Get('dashboard')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getDashboard(@Request() req: any) {
    return this.ridersService.getDashboard(req.user.sub);
  }

  @Post('status')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  setStatus(@Request() req: any, @Body() body: SetRiderStatusDto) {
    return this.ridersService.setOnlineStatus(req.user.sub, body.isOnline);
  }

  @Get(':userId/settlements')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async getSettlements(@Param('userId') userId: string) {
    await this.usersService.findById(userId);
    return this.ridersService.getSettlements(userId);
  }

  @Post(':userId/settle')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  settleRider(
    @Request() req: any,
    @Param('userId') userId: string,
    @Body() dto: SettleRiderDto,
  ) {
    return this.ridersService.settleRider(userId, dto.amountPaisa, req.user.sub, dto.note);
  }

  @Patch(':userId/salary')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async setFixedSalary(
    @Param('userId') userId: string,
    @Body() dto: SetFixedSalaryDto,
  ) {
    const user = await this.usersService.findById(userId);
    if (user.role !== Role.RIDER) {
      throw new BadRequestException('Fixed salary can only be set for rider accounts');
    }
    return this.ridersService.setFixedSalary(userId, dto.fixedSalaryPaisa);
  }
}

// ── Riders Module ─────────────────────────────
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Rider.name, schema: RiderSchema }]),
    UsersModule,
  ],
  providers: [RidersService],
  controllers: [RidersController],
  exports: [RidersService],
})
export class RidersModule {}
