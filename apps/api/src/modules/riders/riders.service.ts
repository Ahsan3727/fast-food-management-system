import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { OrderStatus, PaymentMethod, PaymentStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { Rider, RiderDocument } from './rider.schema';
import { SettlementQrNonce, SettlementQrNonceDocument } from './settlement-qr-nonce.schema';
import { UsersService } from '../users/users.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { RedisService } from '../../redis/redis.service';
import { AuditService } from '../audit/audit.module';

const SETTLEMENT_QR_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class RidersService {
  private readonly logger = new Logger(RidersService.name);
  private warnedFallbackSecret = false;

  constructor(
    @InjectModel(Rider.name) private riderModel: Model<RiderDocument>,
    private usersService: UsersService,
    private config: ConfigService,
    @Optional() private readonly gateway?: RealtimeGateway,
    @Optional() private readonly redis?: RedisService,
    @Optional() @InjectModel(SettlementQrNonce.name) private nonceModel?: Model<SettlementQrNonceDocument>,
    @Optional() private readonly audit?: AuditService,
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
    await this.audit
      ?.record({ actorId: 'admin', action: 'rider:set_salary', targetId: userId, after: { fixedSalaryPaisa } })
      .catch(() => {});
    return { userId, fixedSalaryPaisa: updated?.fixedSalaryPaisa ?? 0 };
  }

  async addUnsettledCash(userId: string, amountPaisa: number, session?: any) {
    await this.riderModel.findOneAndUpdate(
      { userId },
      { $inc: { unsettledCashPaisa: amountPaisa, totalDeliveries: 1 } },
      { upsert: true, ...(session ? { session } : {}) },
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
        $push: { settlements: { amountPaisa, settledBy: adminId, note, settledAt: new Date() } },
      },
      { new: true },
    );

    if (!updated) {
      throw new BadRequestException(
        `Settlement amount (${amountPaisa}) exceeds rider unsettled cash (${existing.unsettledCashPaisa})`,
      );
    }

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
    await this.audit
      ?.record({
        actorId: adminId,
        action: 'rider:settle_cash',
        targetId: userId,
        before: { unsettledCashPaisa: existing.unsettledCashPaisa },
        after: { settledAmountPaisa: amountPaisa, unsettledCashPaisa: updated.unsettledCashPaisa, note },
      })
      .catch(() => {});

    return {
      userId,
      settledAmountPaisa: amountPaisa,
      unsettledCashPaisa: updated.unsettledCashPaisa,
      totalDeliveries: updated.totalDeliveries,
    };
  }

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
      return {
        riderId: id,
        name: r.name,
        phone: r.phone ?? null,
        isOnline: Boolean(r.isOnline),
        location: locMap.get(id) ?? null,
        activeOrder: activeOrdersByRider.get(id) ?? null,
      };
    });
  }

  private getPrimarySettlementSecret(): string {
    const dedicated = this.config.get<string>('SETTLEMENT_QR_SECRET');
    if (dedicated) return dedicated;
    if (!this.warnedFallbackSecret) {
      this.warnedFallbackSecret = true;
      this.logger.warn('SETTLEMENT_QR_SECRET unset; falling back to JWT_SECRET (configure dedicated secret for production)');
    }
    return this.config.get<string>('JWT_SECRET') ?? '';
  }

  private getVerifySettlementSecrets(): string[] {
    const primary = this.getPrimarySettlementSecret();
    const prev = this.config.get<string>('SETTLEMENT_QR_SECRET_PREVIOUS');
    return prev && prev !== primary ? [primary, prev] : [primary];
  }

  private signSettlementQrWithSecret(userId: string, exp: number, jti: string, secret: string): string {
    return createHmac('sha256', secret).update(`rider-settlement:${userId}:${exp}:${jti}`).digest('base64url');
  }

  createSettlementQr(userId: string) {
    const exp = Date.now() + SETTLEMENT_QR_TTL_MS;
    const jti = uuidv4();
    const payload = Buffer.from(JSON.stringify({ userId, exp, jti })).toString('base64url');
    const sig = this.signSettlementQrWithSecret(userId, exp, jti, this.getPrimarySettlementSecret());
    return { token: `${payload}.${sig}`, expiresAt: new Date(exp).toISOString() };
  }

  private parseAndVerifySettlementQr(token: string): { userId: string; exp: number; jti: string } {
    const [payload, signature] = token.split('.');
    if (!payload || !signature) throw new BadRequestException('Invalid settlement QR code');

    let parsed: { userId?: string; exp?: number; jti?: string };
    try {
      parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid settlement QR code');
    }
    if (!parsed.userId || !parsed.exp || !parsed.jti) throw new BadRequestException('Invalid settlement QR code');

    const given = Buffer.from(signature);
    const valid = this.getVerifySettlementSecrets().some((secret) => {
      const expected = Buffer.from(this.signSettlementQrWithSecret(parsed.userId!, parsed.exp!, parsed.jti!, secret));
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
    if (!valid) throw new BadRequestException('Invalid settlement QR code');
    if (parsed.exp < Date.now()) throw new BadRequestException('Settlement QR code expired — ask the rider to refresh it');
    return { userId: parsed.userId, exp: parsed.exp, jti: parsed.jti };
  }

  async previewSettlementQr(token: string) {
    const { userId } = this.parseAndVerifySettlementQr(token);
    const user = await this.usersService.findById(userId);
    if (user.role !== Role.RIDER) throw new BadRequestException('This QR code does not belong to a rider');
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
    const { userId, exp, jti } = this.parseAndVerifySettlementQr(token);
    const rider = await this.riderModel.findOne({ userId }).lean();
    const amountPaisa = rider?.unsettledCashPaisa ?? 0;

    if (amountPaisa <= 0) {
      return { userId, settledAmountPaisa: 0, unsettledCashPaisa: 0, alreadySettled: true };
    }

    if (this.nonceModel) {
      try {
        await this.nonceModel.create({
          jti,
          riderId: userId,
          consumedBy: adminId,
          consumedAt: new Date(),
          expiresAt: new Date(exp),
        });
      } catch (err: any) {
        if (err?.code === 11000) {
          throw new BadRequestException('Settlement QR code has already been used — ask the rider to refresh it');
        }
        throw err;
      }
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
      const latest = await this.riderModel.findOne({ userId }).lean();
      if ((latest?.unsettledCashPaisa ?? 0) === 0) {
        return { userId, settledAmountPaisa: 0, unsettledCashPaisa: 0, alreadySettled: true };
      }
      throw err;
    }
  }
}
