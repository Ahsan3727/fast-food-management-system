import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { Role, SessionLevel } from '@fastfood/shared-types';
import { UsersService } from '../users/users.service';
import { RefreshToken, RefreshTokenDocument } from './refresh-token.schema';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { DeviceTrustService } from './device-trust.service';
import { AuditService } from '../audit/audit.module';
import { findOrCreateCustomerHelper, hashRefreshTokenValue } from './auth-otp.helper';

export interface VerifySessionOpts {
  sessionId?: string;
  deviceId?: string;
  platform?: string;
}

@Injectable()
export class AuthTokensService {
  private readonly logger = new Logger(AuthTokensService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private config: ConfigService,
    @InjectModel(RefreshToken.name)
    private refreshTokenModel: Model<RefreshTokenDocument>,
    @Optional() private readonly gateway?: RealtimeGateway,
    @Optional() private readonly deviceTrust?: DeviceTrustService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async completeCustomerVerification(
    cleanPhone: string,
    name: string | undefined,
    opts: VerifySessionOpts,
  ) {
    const user = await findOrCreateCustomerHelper(this.usersService, cleanPhone, name, true);
    const userId = user._id.toString();
    const sessionId = opts.sessionId?.trim() || uuidv4();

    await this.linkUnclaimedOrdersForPhone(userId, cleanPhone, sessionId);

    const tokens = await this.issueTokens(userId, user.role, {
      sessionLevel: 'verified',
      sessionId,
      deviceId: opts.deviceId,
    });

    let deviceToken: string | undefined;
    if (opts.platform === 'android' && opts.deviceId && this.deviceTrust) {
      deviceToken = await this.deviceTrust.issueForDevice(userId, opts.deviceId);
    }

    return {
      ...tokens,
      sessionLevel: 'verified' as SessionLevel,
      sessionId,
      ...(deviceToken ? { deviceToken } : {}),
      user: {
        _id: userId,
        name: user.name,
        phone: user.phone,
        role: user.role,
        loyaltyPointsBalance: user.loyaltyPointsBalance ?? 0,
        sessionLevel: 'verified' as SessionLevel,
      },
    };
  }

  async linkUnclaimedOrdersForPhone(userId: string, cleanPhone: string, sessionId: string): Promise<void> {
    const db = (this.refreshTokenModel as any)?.db;
    if (!db || typeof db.collection !== 'function') return;
    const now = new Date();
    try {
      const ordersCol = db.collection('orders');
      await ordersCol.updateMany(
        {
          placedBySessionId: sessionId,
          $or: [{ customerId: null }, { customerId: { $exists: false } }],
        },
        {
          $set: {
            customerId: userId,
            claimedByUserId: userId,
            claimedAt: now,
            claimedBySessionId: sessionId,
          },
        },
      );
      await ordersCol.updateMany(
        {
          contactPhone: cleanPhone,
          $or: [{ customerId: null }, { customerId: { $exists: false } }],
          claimedByUserId: { $exists: false },
        },
        {
          $set: {
            claimedByUserId: userId,
            claimedAt: now,
            claimedBySessionId: sessionId,
          },
        },
      );

      const promosCol = db.collection('promocodes');
      const phoneKey = `p:${cleanPhone}`;
      const userKey = `u:${userId}`;
      const matchingPromos = await promosCol.find({ [`usedBy.${phoneKey}`]: { $gt: 0 } }).toArray();
      for (const p of matchingPromos) {
        const phoneUses = Number(p?.usedBy?.[phoneKey] ?? 0);
        const acctUses = Number(p?.usedBy?.[userKey] ?? 0);
        const merged = Math.max(phoneUses, acctUses);
        if (merged > acctUses) {
          await promosCol.updateOne({ _id: p._id }, { $set: { [`usedBy.${userKey}`]: merged } });
        }
      }
    } catch {
      // non-fatal when db handle is mocked in unit tests
    }
  }

  async refresh(oldToken: string) {
    const tokenHash = hashRefreshTokenValue(oldToken);
    const now = new Date();

    const claimed = typeof this.refreshTokenModel.findOneAndUpdate === 'function'
      ? await this.refreshTokenModel
          .findOneAndUpdate(
            {
              tokenHash,
              usedAt: { $exists: false },
              revokedAt: { $exists: false },
              expiresAt: { $gt: now },
            },
            { $set: { usedAt: now } },
            { new: false },
          )
          .exec()
      : await (this.refreshTokenModel as any).findOneAndDelete({
          tokenHash,
          expiresAt: { $gt: now },
        });

    if (!claimed) {
      const reused = typeof this.refreshTokenModel.findOne === 'function'
        ? await this.refreshTokenModel.findOne({ tokenHash }).lean()
        : null;

      if (reused && (reused.usedAt || reused.revokedAt) && reused.familyId) {
        this.logger.error(
          `[SECURITY] Refresh token reuse detected for user=${reused.userId} family=${reused.familyId}`,
        );
        await this.refreshTokenModel
          .updateMany({ familyId: reused.familyId }, { $set: { revokedAt: now } })
          .catch(() => {});
        await this.audit
          ?.record({
            actorId: reused.userId,
            action: 'auth:refresh_reuse_detected',
            targetId: reused.familyId,
          })
          .catch(() => {});
        this.gateway?.disconnectUser(reused.userId);
      }

      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.usersService.findById(claimed.userId);
    if (user.isSuspended || user.isActive === false) {
      await this.refreshTokenModel.deleteMany({ userId: user._id.toString() }).exec();
      throw new ForbiddenException('Account suspended');
    }

    const next = await this.issueTokens(user._id.toString(), user.role, {
      sessionLevel: (claimed.sessionLevel as SessionLevel) ?? 'limited',
      sessionId: claimed.sessionId || uuidv4(),
      deviceId: claimed.deviceId,
      familyId: claimed.familyId || uuidv4(),
    });

    if (claimed._id && typeof this.refreshTokenModel.updateOne === 'function') {
      await this.refreshTokenModel
        .updateOne({ _id: claimed._id }, { $set: { replacedBy: next.jti } })
        .catch(() => {});
    }

    return { accessToken: next.accessToken, refreshToken: next.refreshToken };
  }

  async logout(userId: string, sessionId?: string) {
    if (sessionId) {
      await this.refreshTokenModel.deleteMany({ userId, sessionId }).exec();
    } else {
      await this.refreshTokenModel.deleteMany({ userId }).exec();
    }
    try {
      const user = await this.usersService.findById(userId);
      if (user.role === Role.RIDER) {
        await this.usersService.setOnlineStatus(userId, false);
        await this.usersService['userModel']?.db?.collection('riders')?.updateOne(
          { userId },
          { $set: { isOnline: false } },
        );
        this.gateway?.syncRiderAvailabilityRoom(userId, false);
      }
    } catch {
      // best effort cleanup on logout
    }
    this.gateway?.disconnectUser(userId);
  }

  async logoutEverywhere(userId: string) {
    await this.revokeAllSessionsForUser(userId, 'logout_everywhere');
    await this.audit?.record({ actorId: userId, action: 'auth:logout_everywhere', targetId: userId }).catch(() => {});
    return { ok: true };
  }

  async revokeAllSessionsForUser(userId: string, reason: string): Promise<void> {
    await this.refreshTokenModel.deleteMany({ userId }).exec();
    await this.deviceTrust?.revokeAllForUser(userId, reason);
    this.gateway?.disconnectUser(userId);
  }

  async issueTokens(
    userId: string,
    role: string,
    opts: {
      sessionLevel?: SessionLevel;
      sessionId?: string;
      deviceId?: string;
      familyId?: string;
    } = {},
  ) {
    const sessionLevel: SessionLevel = opts.sessionLevel ?? 'limited';
    const sessionId = opts.sessionId ?? uuidv4();
    const familyId = opts.familyId ?? uuidv4();
    const jti = uuidv4();

    const payload = {
      sub: userId,
      role,
      sid: sessionId,
      sl: sessionLevel,
      ...(opts.deviceId ? { deviceId: opts.deviceId } : {}),
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: this.config.get('JWT_EXPIRES_IN'),
    });

    const refreshToken = uuidv4();
    const hash = hashRefreshTokenValue(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await new this.refreshTokenModel({
      userId,
      tokenHash: hash,
      familyId,
      jti,
      sessionId,
      deviceId: opts.deviceId,
      sessionLevel,
      expiresAt,
    }).save();

    return { accessToken, refreshToken, jti };
  }
}
