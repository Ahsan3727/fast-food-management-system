import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { DeviceTrust, DeviceTrustDocument } from './device-trust.schema';

const TRUST_DURATION_MS = 90 * 24 * 60 * 60 * 1000;

@Injectable()
export class DeviceTrustService {
  constructor(
    @InjectModel(DeviceTrust.name) private readonly trustModel: Model<DeviceTrustDocument>,
  ) {}

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  /**
   * Issues or refreshes a 90-day sliding trust token for native Android/iOS Keystore
   * storage. Web clients never receive device trust tokens.
   */
  async issueForDevice(userId: string, deviceId: string): Promise<string> {
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(rawToken);
    const now = new Date();
    const trustedUntil = new Date(now.getTime() + TRUST_DURATION_MS);

    await this.trustModel.findOneAndUpdate(
      { userId, deviceId },
      {
        $set: {
          tokenHash,
          trustedUntil,
          lastSeenAt: now,
        },
        $unset: { revokedAt: 1, revokedReason: 1 },
      },
      { upsert: true, new: true },
    );

    return rawToken;
  }

  /** Validates a presented device trust token and slides trustedUntil by 90 days on hit. */
  async verifyAndSlide(userId: string, deviceId: string, rawToken: string): Promise<boolean> {
    if (!userId || !deviceId || !rawToken) return false;
    const record = await this.trustModel.findOne({ userId, deviceId }).lean();
    if (!record || record.revokedAt) return false;
    if (!record.trustedUntil || new Date(record.trustedUntil).getTime() <= Date.now()) {
      return false;
    }

    const expected = Buffer.from(record.tokenHash, 'hex');
    const given = Buffer.from(this.hashToken(rawToken), 'hex');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      return false;
    }

    const now = new Date();
    await this.trustModel.updateOne(
      { _id: record._id },
      {
        $set: {
          lastSeenAt: now,
          trustedUntil: new Date(now.getTime() + TRUST_DURATION_MS),
        },
      },
    );
    return true;
  }

  async revokeAllForUser(userId: string, reason = 'user_revoked'): Promise<void> {
    const now = new Date();
    await this.trustModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: now, revokedReason: reason } },
    );
  }
}
