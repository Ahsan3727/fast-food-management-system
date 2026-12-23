import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash } from 'crypto';
import { User, UserDocument } from './user.schema';

export type LoyaltyTier = 'Bronze' | 'Silver' | 'Gold';

export interface LoyaltyTierInfo {
  tier: LoyaltyTier;
  lifetimeEarned: number;
  nextTier: LoyaltyTier | null;
  pointsToNextTier: number;
  earnMultiplier: number;
}

export function computeLoyaltyTier(lifetimeEarned = 0): LoyaltyTierInfo {
  const safeEarned = Math.max(0, Math.floor(Number(lifetimeEarned) || 0));
  if (safeEarned >= 1000) {
    return {
      tier: 'Gold',
      lifetimeEarned: safeEarned,
      nextTier: null,
      pointsToNextTier: 0,
      earnMultiplier: 1.5,
    };
  }
  if (safeEarned >= 250) {
    return {
      tier: 'Silver',
      lifetimeEarned: safeEarned,
      nextTier: 'Gold',
      pointsToNextTier: 1000 - safeEarned,
      earnMultiplier: 1.25,
    };
  }
  return {
    tier: 'Bronze',
    lifetimeEarned: safeEarned,
    nextTier: 'Silver',
    pointsToNextTier: 250 - safeEarned,
    earnMultiplier: 1.0,
  };
}

export function deriveReferralCode(userId: string): string {
  const digest = createHash('sha256').update(String(userId)).digest('hex').toUpperCase();
  return `FF-${digest.slice(0, 6)}`;
}

@Injectable()
export class LoyaltyReferralsService {
  constructor(@InjectModel(User.name) private readonly userModel: Model<UserDocument>) {}

  async getLoyaltySummary(userId: string) {
    const user = await this.userModel.findById(userId).lean();
    if (!user) throw new NotFoundException('User not found');

    let referralCode = user.referralCode;
    if (!referralCode) {
      referralCode = deriveReferralCode(userId);
      await this.userModel
        .updateOne(
          {
            _id: userId,
            $or: [{ referralCode: { $exists: false } }, { referralCode: null }, { referralCode: '' }],
          },
          { $set: { referralCode } },
        )
        .catch(() => {});
    }

    const tierInfo = computeLoyaltyTier(user.loyaltyLifetimeEarned ?? user.loyaltyPointsBalance ?? 0);
    return {
      pointsBalance: user.loyaltyPointsBalance ?? 0,
      referralCode,
      referredByUserId: user.referredByUserId ?? null,
      referralRewardGranted: Boolean(user.referralRewardGranted),
      favoriteOrderIds: Array.isArray(user.favoriteOrderIds) ? user.favoriteOrderIds : [],
      ...tierInfo,
    };
  }

  async applyReferralCode(userId: string, rawCode: string) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code || code.length < 4) {
      throw new BadRequestException('Invalid referral code');
    }

    const [me, referrer] = await Promise.all([
      this.userModel.findById(userId).lean(),
      this.userModel.findOne({ referralCode: code }).lean(),
    ]);
    if (!me) throw new NotFoundException('User not found');
    if (!referrer) throw new NotFoundException('Referral code not found');
    if (referrer._id.toString() === userId) {
      throw new BadRequestException('You cannot apply your own referral code');
    }
    if (me.referredByUserId) {
      throw new ConflictException('Referral code already applied to this account');
    }

    const rawBonus = Number(process.env.REFERRAL_BONUS_POINTS ?? 50);
    const bonus = Number.isFinite(rawBonus) ? Math.max(0, Math.floor(rawBonus)) : 50;
    const claimed = await this.userModel
      .findOneAndUpdate(
        {
          _id: userId,
          $or: [{ referredByUserId: { $exists: false } }, { referredByUserId: null }],
          referralRewardGranted: { $ne: true },
        },
        {
          $set: { referredByUserId: referrer._id.toString(), referralRewardGranted: true },
          ...(bonus > 0
            ? { $inc: { loyaltyPointsBalance: bonus, loyaltyLifetimeEarned: bonus } }
            : {}),
        },
        { new: true },
      )
      .lean();

    if (!claimed) {
      throw new ConflictException('Referral bonus was already claimed');
    }
    if (bonus > 0) {
      await this.userModel
        .updateOne(
          { _id: referrer._id },
          { $inc: { loyaltyPointsBalance: bonus, loyaltyLifetimeEarned: bonus } },
        )
        .catch(() => {});
    }

    return {
      applied: true,
      bonusPointsAwarded: bonus,
      pointsBalance: claimed.loyaltyPointsBalance ?? 0,
      referrerName: referrer.name,
    };
  }

  async addFavoriteOrder(userId: string, orderId: string) {
    if (!Types.ObjectId.isValid(orderId)) {
      throw new BadRequestException('Invalid order id');
    }
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        {
          $push: {
            favoriteOrderIds: {
              $each: [orderId],
              $slice: -10,
            },
          },
        },
        { new: true },
      )
      .lean();
    if (!updated) throw new NotFoundException('User not found');
    const unique = [...new Set(updated.favoriteOrderIds ?? [])];
    if (unique.length !== (updated.favoriteOrderIds?.length ?? 0)) {
      await this.userModel.updateOne({ _id: userId }, { $set: { favoriteOrderIds: unique } });
    }
    return { favoriteOrderIds: unique };
  }

  async removeFavoriteOrder(userId: string, orderId: string) {
    const updated = await this.userModel
      .findByIdAndUpdate(userId, { $pull: { favoriteOrderIds: orderId } }, { new: true })
      .lean();
    if (!updated) throw new NotFoundException('User not found');
    return { favoriteOrderIds: updated.favoriteOrderIds ?? [] };
  }
}
