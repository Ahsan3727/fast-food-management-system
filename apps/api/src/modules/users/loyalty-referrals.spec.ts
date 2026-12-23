import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import {
  LoyaltyReferralsService,
  computeLoyaltyTier,
  deriveReferralCode,
} from './loyalty-referrals.service';
import { UsersController } from './users.controller';

describe('WP-26 Loyalty Tiers, Referrals & Favourites', () => {
  const userId = '507f1f77bcf86cd799439011';
  const referrerId = '507f1f77bcf86cd799439022';
  const validOrderId = '507f1f77bcf86cd799439099';

  afterEach(() => {
    delete process.env.REFERRAL_BONUS_POINTS;
  });

  it('computes Bronze, Silver, and Gold tiers accurately', () => {
    expect(computeLoyaltyTier(0)).toEqual({
      tier: 'Bronze',
      lifetimeEarned: 0,
      nextTier: 'Silver',
      pointsToNextTier: 250,
      earnMultiplier: 1,
    });
    expect(computeLoyaltyTier(250)).toEqual({
      tier: 'Silver',
      lifetimeEarned: 250,
      nextTier: 'Gold',
      pointsToNextTier: 750,
      earnMultiplier: 1.25,
    });
    expect(computeLoyaltyTier(1250)).toEqual({
      tier: 'Gold',
      lifetimeEarned: 1250,
      nextTier: null,
      pointsToNextTier: 0,
      earnMultiplier: 1.5,
    });
    expect(computeLoyaltyTier(-15).tier).toBe('Bronze');
  });

  it('derives deterministic referral codes', () => {
    const code = deriveReferralCode(userId);
    expect(code).toMatch(/^FF-[A-F0-9]{6}$/);
    expect(deriveReferralCode(userId)).toBe(code);
    expect(deriveReferralCode(referrerId)).not.toBe(code);
  });

  it('builds loyalty summary and auto-populates missing referralCode', async () => {
    const userModel: any = {
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: userId,
          loyaltyPointsBalance: 120,
          loyaltyLifetimeEarned: 300,
          favoriteOrderIds: [validOrderId],
        }),
      }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };

    const svc = new LoyaltyReferralsService(userModel);
    const summary = await svc.getLoyaltySummary(userId);

    expect(summary.tier).toBe('Silver');
    expect(summary.referralCode).toBe(deriveReferralCode(userId));
    expect(summary.favoriteOrderIds).toEqual([validOrderId]);
    expect(userModel.updateOne).toHaveBeenCalledTimes(1);
  });

  it('applies referral code idempotently and credits both accounts', async () => {
    process.env.REFERRAL_BONUS_POINTS = '75';
    const refCode = deriveReferralCode(referrerId);
    const userModel: any = {
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: userId, name: 'Ahsan' }),
      }),
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: referrerId, name: 'Zara', referralCode: refCode }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: userId, loyaltyPointsBalance: 75 }),
      }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };

    const svc = new LoyaltyReferralsService(userModel);
    const res = await svc.applyReferralCode(userId, refCode.toLowerCase());

    expect(res).toEqual({
      applied: true,
      bonusPointsAwarded: 75,
      pointsBalance: 75,
      referrerName: 'Zara',
    });
    expect(userModel.updateOne).toHaveBeenCalledWith(
      { _id: referrerId },
      { $inc: { loyaltyPointsBalance: 75, loyaltyLifetimeEarned: 75 } },
    );
  });

  it('respects REFERRAL_BONUS_POINTS=0 without falling back to 50', async () => {
    process.env.REFERRAL_BONUS_POINTS = '0';
    const refCode = deriveReferralCode(referrerId);
    const userModel: any = {
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: userId, name: 'Ahsan' }),
      }),
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: referrerId, name: 'Zara', referralCode: refCode }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: userId, loyaltyPointsBalance: 0 }),
      }),
      updateOne: jest.fn(),
    };

    const svc = new LoyaltyReferralsService(userModel);
    const res = await svc.applyReferralCode(userId, refCode);
    expect(res.bonusPointsAwarded).toBe(0);
    expect(userModel.updateOne).not.toHaveBeenCalled();
  });

  it('rejects self-referral, invalid codes, unknown codes, and duplicate claims', async () => {
    const userModel: any = {
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: userId }),
      }),
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: userId }),
      }),
    };
    const svc = new LoyaltyReferralsService(userModel);

    await expect(svc.applyReferralCode(userId, 'ab')).rejects.toThrow(BadRequestException);
    await expect(svc.applyReferralCode(userId, 'FF-SELF01')).rejects.toThrow(BadRequestException);

    userModel.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    await expect(svc.applyReferralCode(userId, 'FF-MISS1')).rejects.toThrow(NotFoundException);

    userModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: userId, referredByUserId: referrerId }),
    });
    userModel.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: referrerId }),
    });
    await expect(svc.applyReferralCode(userId, 'FF-OK0001')).rejects.toThrow(ConflictException);
  });

  it('adds and removes favourite orders with validation and dedupe', async () => {
    const userModel: any = {
      findByIdAndUpdate: jest
        .fn()
        .mockReturnValueOnce({
          lean: jest.fn().mockResolvedValue({
            _id: userId,
            favoriteOrderIds: [validOrderId, validOrderId],
          }),
        })
        .mockReturnValueOnce({
          lean: jest.fn().mockResolvedValue({ _id: userId, favoriteOrderIds: [] }),
        }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    const svc = new LoyaltyReferralsService(userModel);

    await expect(svc.addFavoriteOrder(userId, 'not-an-id')).rejects.toThrow(BadRequestException);
    const added = await svc.addFavoriteOrder(userId, validOrderId);
    expect(added.favoriteOrderIds).toEqual([validOrderId]);
    expect(userModel.updateOne).toHaveBeenCalledWith(
      { _id: userId },
      { $set: { favoriteOrderIds: [validOrderId] } },
    );

    const removed = await svc.removeFavoriteOrder(userId, validOrderId);
    expect(removed.favoriteOrderIds).toEqual([]);
  });

  it('delegates loyalty and favourite endpoints from UsersController', async () => {
    const loyaltySvc: any = {
      getLoyaltySummary: jest.fn().mockResolvedValue({ tier: 'Gold' }),
      applyReferralCode: jest.fn().mockResolvedValue({ applied: true }),
      addFavoriteOrder: jest.fn().mockResolvedValue({ favoriteOrderIds: [validOrderId] }),
      removeFavoriteOrder: jest.fn().mockResolvedValue({ favoriteOrderIds: [] }),
    };
    const ctrl = new UsersController({} as any, loyaltySvc);
    const req = { user: { sub: userId } } as any;

    await expect(ctrl.getLoyaltySummary(req)).resolves.toEqual({ tier: 'Gold' });
    await expect(ctrl.applyReferral(req, { code: 'FF-ABC123' })).resolves.toEqual({ applied: true });
    await expect(ctrl.addFavoriteOrder(req, validOrderId)).resolves.toEqual({
      favoriteOrderIds: [validOrderId],
    });
    await expect(ctrl.removeFavoriteOrder(req, validOrderId)).resolves.toEqual({
      favoriteOrderIds: [],
    });

    const fallbackCtrl = new UsersController({} as any);
    await expect(fallbackCtrl.getLoyaltySummary(req)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
