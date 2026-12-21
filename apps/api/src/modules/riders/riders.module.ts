import {
  Module,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  Request,
  BadRequestException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Model, Document } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { OrderStatus, PaymentMethod, PaymentStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { RedisService } from '../../redis/redis.service';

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

class SettlementQrDto {
  @IsString()
  @MaxLength(512)
  token!: string;
}

const SETTLEMENT_QR_TTL_MS = 30 * 60 * 1000;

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

@Injectable()
export class RidersService {
  constructor(
    @InjectModel(Rider.name) private riderModel: Model<RiderDocument>,
    private usersService: UsersService,
    private config: ConfigService,
    @Optional() private readonly gateway?: RealtimeGateway,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async setOnlineStatus(userId: string, isOnline: boolean) {
    await this.usersService.setOnlineStatus(userId, isOnline);
    const updated = await this.riderModel.findOneAndUpdate(
      { userId },
      { $set: { isOnline } },
      { upsert: true, new: true },
    );
    this.gateway?.syncRiderAvailabilityRoom(userId, isOnline);
    if (!isOnline) {
      await this.redis?.deleteRiderLocation(userId);
    }
    this.gateway?.emitToRestaurant(SocketEvents.RIDER_STATUS_CHANGED, { userId, isOnline });
    return updated;
  }

  async getDashboard(userId: string) {
    const rider = await this.riderModel.findOne({ userId }).lean();
    return {
      isOnline: rider?.isOnline ?? false,
      unsettledCashPaisa: rider?.unsettledCashPaisa ?? 0,
      totalDeliveries: rider?.totalDeliveries ?? 0,
      fixedSalaryPaisa: rider?.fixedSalaryPaisa ?? 0,
      ratingAvg: rider?.ratingAvg ?? 0,
      ratingCount: rider?.ratingCount ?? 0,
    };
  }

  async setFixedSalary(userId: string, fixedSalaryPaisa: number) {
    const updated = await this.riderModel
      .findOneAndUpdate(
        { userId },
        {
          $set: { fixedSalaryPaisa },
          $setOnInsert: { userId, isOnline: false, totalDeliveries: 0, unsettledCashPaisa: 0, settlements: [] },
        },
        { upsert: true, new: true },
      )
      .lean();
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

  async applyRiderRating(userId: string, rating: number) {
    const updated = await this.riderModel.findOneAndUpdate(
      { userId },
      {
        $inc: { ratingCount: 1, ratingSum: rating },
        $setOnInsert: { userId, isOnline: false, totalDeliveries: 0, unsettledCashPaisa: 0, fixedSalaryPaisa: 0, settlements: [] },
      },
      { upsert: true, new: true },
    );
    if (updated && updated.ratingCount > 0) {
      const avg = Math.round((updated.ratingSum / updated.ratingCount) * 10) / 10;
      await this.riderModel.updateOne({ userId }, { $set: { ratingAvg: avg } });
    }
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
    const admins = adminIds.length > 0 ? await this.usersService.findManyByIds(adminIds) : [];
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

    // When balance reaches 0, mark collected COD orders as settled
    if (updated.unsettledCashPaisa === 0 && (this.riderModel as any)?.db?.collection) {
      try {
        await (this.riderModel as any).db.collection('orders').updateMany(
          {
            riderId: userId,
            status: OrderStatus.DELIVERED,
            'payment.method': PaymentMethod.COD,
            'payment.status': PaymentStatus.COLLECTED,
          },
          { $set: { 'payment.status': PaymentStatus.SETTLED } },
        );
      } catch {
        // non-fatal if db helper mocked in unit tests
      }
    }

    this.gateway?.emitToRestaurant(SocketEvents.RIDER_STATUS_CHANGED, { userId, unsettledCashPaisa: updated.unsettledCashPaisa });

    return {
      userId,
      settledAmountPaisa: amountPaisa,
      unsettledCashPaisa: updated.unsettledCashPaisa,
      totalDeliveries: updated.totalDeliveries,
    };
  }

  // ── Live Fleet Locations (for Admin Live Fleet Map) ────
  async getLiveFleetLocations() {
    const page = await this.usersService.listAllPaginated(Role.RIDER, 1, 100);
    const riders = page.items.filter((r) => !r.isSuspended);
    const riderIds = riders.map((r) => String(r._id));
    const locMap = this.redis
      ? await this.redis.getRiderLocations(riderIds)
      : new Map<string, { lat: number; lng: number; ts: number }>();

    let activeOrdersByRider = new Map<string, { orderId: string; orderNumber: string; status: string }>();
    if ((this.riderModel as any)?.db?.collection && riderIds.length > 0) {
      const activeOrders = await (this.riderModel as any).db
        .collection('orders')
        .find({
          riderId: { $in: riderIds },
          status: { $in: [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP] },
        })
        .project({ _id: 1, riderId: 1, orderNumber: 1, status: 1 })
        .toArray();
      activeOrdersByRider = new Map(
        activeOrders.map((o: any) => [
          String(o.riderId),
          { orderId: String(o._id), orderNumber: String(o.orderNumber), status: String(o.status) },
        ]),
      );
    }

    return riders.map((r) => {
      const id = String(r._id);
      const loc = locMap.get(id) ?? null;
      return {
        riderId: id,
        name: r.name,
        phone: r.phone ?? null,
        isOnline: Boolean(r.isOnline),
        location: loc,
        activeOrder: activeOrdersByRider.get(id) ?? null,
      };
    });
  }

  // ── Settlement QR ──────────────────────────────────────
  private signSettlementQr(userId: string, exp: number): string {
    return createHmac('sha256', this.config.get<string>('JWT_SECRET') ?? '')
      .update(`rider-settlement:${userId}:${exp}`)
      .digest('base64url');
  }

  createSettlementQr(userId: string) {
    const exp = Date.now() + SETTLEMENT_QR_TTL_MS;
    const payload = Buffer.from(JSON.stringify({ userId, exp })).toString('base64url');
    return {
      token: `${payload}.${this.signSettlementQr(userId, exp)}`,
      expiresAt: new Date(exp).toISOString(),
    };
  }

  private riderIdFromSettlementQr(token: string): string {
    const [payload, signature] = token.split('.');
    if (!payload || !signature) {
      throw new BadRequestException('Invalid settlement QR code');
    }

    let parsed: { userId?: string; exp?: number };
    try {
      parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid settlement QR code');
    }
    if (!parsed.userId || !parsed.exp) {
      throw new BadRequestException('Invalid settlement QR code');
    }

    const expected = Buffer.from(this.signSettlementQr(parsed.userId, parsed.exp));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new BadRequestException('Invalid settlement QR code');
    }
    if (parsed.exp < Date.now()) {
      throw new BadRequestException('Settlement QR code expired — ask the rider to refresh it');
    }
    return parsed.userId;
  }

  async previewSettlementQr(token: string) {
    const userId = this.riderIdFromSettlementQr(token);
    const user = await this.usersService.findById(userId);
    if (user.role !== Role.RIDER) {
      throw new BadRequestException('This QR code does not belong to a rider');
    }
    const rider = await this.riderModel.findOne({ userId }).lean();
    return {
      userId,
      name: user.name,
      phone: user.phone ?? null,
      unsettledCashPaisa: rider?.unsettledCashPaisa ?? 0,
      fixedSalaryPaisa: rider?.fixedSalaryPaisa ?? 0,
      totalDeliveries: rider?.totalDeliveries ?? 0,
    };
  }

  async settleBySettlementQr(token: string, adminId: string) {
    const userId = this.riderIdFromSettlementQr(token);
    const rider = await this.riderModel.findOne({ userId }).lean();
    const amountPaisa = rider?.unsettledCashPaisa ?? 0;

    if (amountPaisa <= 0) {
      return { userId, settledAmountPaisa: 0, unsettledCashPaisa: 0, alreadySettled: true };
    }

    try {
      const result = await this.settleRider(userId, amountPaisa, adminId, 'Settlement QR');
      return {
        userId,
        settledAmountPaisa: result.settledAmountPaisa,
        unsettledCashPaisa: result.unsettledCashPaisa,
        alreadySettled: false,
      };
    } catch (err) {
      // Handle concurrent double-tap safely: if balance became 0 while settling, treat as idempotent
      const latest = await this.riderModel.findOne({ userId }).lean();
      if ((latest?.unsettledCashPaisa ?? 0) === 0) {
        return { userId, settledAmountPaisa: 0, unsettledCashPaisa: 0, alreadySettled: true };
      }
      throw err;
    }
  }
}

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

  @Get('locations')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getFleetLocations() {
    return this.ridersService.getLiveFleetLocations();
  }

  @Get('settlement-qr')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getSettlementQr(@Request() req: any) {
    return this.ridersService.createSettlementQr(req.user.sub);
  }

  @Post('settlement-qr/preview')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  previewSettlementQr(@Body() dto: SettlementQrDto) {
    return this.ridersService.previewSettlementQr(dto.token);
  }

  @Post('settlement-qr/settle')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  settleBySettlementQr(@Request() req: any, @Body() dto: SettlementQrDto) {
    return this.ridersService.settleBySettlementQr(dto.token, req.user.sub);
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
  async settleRider(
    @Request() req: any,
    @Param('userId') userId: string,
    @Body() dto: SettleRiderDto,
  ) {
    const user = await this.usersService.findById(userId);
    if (user.role !== Role.RIDER) {
      throw new BadRequestException('Target user is not a rider');
    }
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
