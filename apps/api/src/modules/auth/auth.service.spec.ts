import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createHash } from 'crypto';
import { Role } from '@fastfood/shared-types';
import { AuthService } from './auth.service';

const user = (over: Record<string, unknown> = {}) => ({
  _id: { toString: () => 'user-1' },
  name: 'Existing',
  phone: '03001234567',
  role: Role.CUSTOMER,
  isSuspended: false,
  ...over,
});

function build(
  existingUser: ReturnType<typeof user> | null,
  existingOtp: Record<string, unknown> | null = null,
  overrides: {
    verifyMatch?: Record<string, unknown> | null;
    bumpedAttemptDoc?: Record<string, unknown> | null;
    refreshRecord?: Record<string, unknown> | null;
  } = {},
) {
  const users = {
    findByPhone: jest.fn().mockResolvedValue(existingUser),
    findById: jest.fn().mockResolvedValue(existingUser ?? user()),
    create: jest.fn(async (d: Record<string, unknown>) => ({
      _id: { toString: () => 'new-1' },
      ...d,
    })),
    updateProfile: jest.fn(),
  };
  const jwt = { sign: jest.fn().mockReturnValue('access-token') };
  const config = {
    get: jest.fn((k: string) => {
      if (k === 'NODE_ENV') return 'test';
      if (k === 'JWT_SECRET' || k === 'JWT_EXPIRES_IN') return 'x';
      return undefined;
    }),
  };

  const refreshModel: any = function () {
    return { save: jest.fn().mockResolvedValue(undefined) };
  };
  refreshModel.findOneAndDelete = jest.fn().mockReturnValue({
    exec: jest.fn().mockResolvedValue(overrides.refreshRecord ?? null),
  });
  refreshModel.deleteOne = jest.fn().mockResolvedValue({});
  refreshModel.deleteMany = jest.fn().mockReturnValue({
    exec: jest.fn().mockResolvedValue({}),
  });

  const phoneOtpModel: any = {
    findOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingOtp),
    }),
    findOneAndUpdate: jest.fn().mockImplementation((filter: any) => {
      if (filter.codeHash !== undefined && filter.expiresAt !== undefined) {
        return Promise.resolve(overrides.verifyMatch ?? null);
      }
      if (filter.attempts !== undefined) {
        return Promise.resolve(overrides.bumpedAttemptDoc ?? { attempts: 1 });
      }
      return Promise.resolve({ _id: 'otp-1' });
    }),
    updateOne: jest.fn().mockResolvedValue({}),
    deleteOne: jest.fn().mockResolvedValue({}),
  };

  const service = new AuthService(
    users as any,
    jwt as any,
    config as any,
    refreshModel,
    phoneOtpModel,
  );

  return { service, users, jwt, phoneOtpModel, refreshModel };
}

describe('AuthService.requestOtp and verifyOtp', () => {
  it('requests OTP successfully and sets a 1-hour rate-limit TTL', async () => {
    const { service, phoneOtpModel } = build(null);
    const res = await service.requestOtp('03001234567');
    expect(res.success).toBe(true);
    expect(res.cooldownSeconds).toBe(60);
    expect(phoneOtpModel.findOneAndUpdate).toHaveBeenCalledWith(
      { phone: '03001234567' },
      expect.objectContaining({
        $set: expect.objectContaining({
          hourlyCount: 1,
          attempts: 0,
          rateLimitExpiresAt: expect.any(Date),
        }),
      }),
      { upsert: true, new: true },
    );
  });

  it('enforces 60s cooldown if code was requested recently', async () => {
    const existingOtp = {
      phone: '03001234567',
      lastSentAt: new Date(Date.now() - 30_000),
      hourlyWindowStart: new Date(Date.now() - 30_000),
      hourlyCount: 1,
    };
    const { service } = build(null, existingOtp);
    await expect(service.requestOtp('03001234567')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enforces hourly cap of 5 OTPs even after the 5-minute code expired', async () => {
    const existingOtp = {
      phone: '03001234567',
      lastSentAt: new Date(Date.now() - 10 * 60_000),
      hourlyWindowStart: new Date(Date.now() - 30 * 60_000),
      hourlyCount: 5,
      expiresAt: new Date(Date.now() - 5 * 60_000),
    };
    const { service } = build(null, existingOtp);
    await expect(service.requestOtp('03001234567')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('resets hourlyCount to 1 once the 1-hour window has elapsed', async () => {
    const existingOtp = {
      phone: '03001234567',
      lastSentAt: new Date(Date.now() - 70 * 60_000),
      hourlyWindowStart: new Date(Date.now() - 70 * 60_000),
      hourlyCount: 5,
    };
    const { service, phoneOtpModel } = build(null, existingOtp);
    const res = await service.requestOtp('03001234567');
    expect(res.success).toBe(true);
    expect(phoneOtpModel.findOneAndUpdate).toHaveBeenCalledWith(
      { phone: '03001234567' },
      expect.objectContaining({
        $set: expect.objectContaining({ hourlyCount: 1 }),
      }),
      expect.any(Object),
    );
  });

  it('rejects verification if OTP expired or not found', async () => {
    const { service } = build(null, null);
    await expect(service.verifyOtp('03001234567', '123456')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('atomically increments attempts on wrong code and unsets codeHash on 5th failure', async () => {
    const validCode = '123456';
    const codeHash = createHash('sha256').update(validCode).digest('hex');
    const existingOtp = {
      _id: 'otp-1',
      phone: '03001234567',
      codeHash,
      attempts: 4,
      expiresAt: new Date(Date.now() + 60_000),
    };
    const { service, phoneOtpModel } = build(null, existingOtp, {
      verifyMatch: null,
      bumpedAttemptDoc: { attempts: 5 },
    });

    await expect(service.verifyOtp('03001234567', '999999')).rejects.toThrow(
      /Too many invalid attempts/i,
    );
    expect(phoneOtpModel.updateOne).toHaveBeenCalledWith(
      { _id: 'otp-1' },
      { $unset: { codeHash: 1 } },
    );
  });

  it('atomically consumes matching code without wiping hourly rate-limit document', async () => {
    const validCode = '654321';
    const codeHash = createHash('sha256').update(validCode).digest('hex');
    const existingOtp = {
      _id: 'otp-1',
      phone: '03001234567',
      codeHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    };
    const { service, phoneOtpModel } = build(user(), existingOtp, {
      verifyMatch: { _id: 'otp-1' },
    });
    const res = await service.verifyOtp('03001234567', '654321');
    expect(res.accessToken).toBe('access-token');
    expect(res.user.phone).toBe('03001234567');
    expect(phoneOtpModel.deleteOne).not.toHaveBeenCalled();
  });

  it('refuses to verify OTP into a staff account', async () => {
    const validCode = '654321';
    const codeHash = createHash('sha256').update(validCode).digest('hex');
    const existingOtp = {
      _id: 'otp-1',
      phone: '03001234567',
      codeHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    };
    const { service } = build(user({ role: Role.STAFF }), existingOtp, {
      verifyMatch: { _id: 'otp-1' },
    });
    await expect(service.verifyOtp('03001234567', '654321')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('AuthService.refresh suspension enforcement', () => {
  it('rejects token refresh for suspended accounts and clears tokens', async () => {
    const suspendedUser = user({ isSuspended: true });
    const { service, refreshModel } = build(suspendedUser, null, {
      refreshRecord: {
        _id: 'rt-1',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await expect(service.refresh('raw-refresh-token')).rejects.toBeInstanceOf(ForbiddenException);
    expect(refreshModel.deleteMany).toHaveBeenCalledWith({ userId: 'user-1' });
  });
});
