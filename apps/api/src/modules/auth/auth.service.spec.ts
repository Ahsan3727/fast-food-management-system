import { BadRequestException, ForbiddenException } from '@nestjs/common';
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
  overrides: { refreshRecord?: Record<string, unknown> | null } = {},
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

  const service = new AuthService(users as any, jwt as any, config as any, refreshModel);

  return { service, users, jwt, refreshModel };
}

describe('AuthService.guestSignIn', () => {
  it('creates a customer by normalized phone and name in a limited session without leaking account data', async () => {
    const { service, users } = build(null);
    const res = await service.guestSignIn('03001234567', '  Ali  ');

    expect(users.create).toHaveBeenCalledWith({
      name: 'Ali',
      phone: '+923001234567',
      role: Role.CUSTOMER,
    });
    expect(res.accessToken).toBe('access-token');
    expect(res.sessionLevel).toBe('limited');
    expect(res.user).toMatchObject({
      name: 'Ali',
      phone: '+92300****567',
      role: Role.CUSTOMER,
      sessionLevel: 'limited',
    });
    expect((res.user as any).loyaltyPointsBalance).toBeUndefined();
  });

  it('reuses an existing customer without creating a duplicate or leaking their stored name', async () => {
    const { service, users } = build(user());
    const res = await service.guestSignIn('03001234567', 'Different Name');

    expect(users.create).not.toHaveBeenCalled();
    expect(res.sessionLevel).toBe('limited');
    expect(res.hasAccount).toBe(true);
    expect(res.user).toMatchObject({ name: 'Different Name', phone: '+92300****567' });
  });

  it('rejects an invalid phone number', async () => {
    const { service } = build(null);
    await expect(service.guestSignIn('123')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses guest sign-in into a staff or suspended account', async () => {
    const staff = build(user({ role: Role.STAFF }));
    await expect(staff.service.guestSignIn('03001234567')).rejects.toBeInstanceOf(ForbiddenException);

    const suspended = build(user({ isSuspended: true }));
    await expect(suspended.service.guestSignIn('03001234567')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('AuthService.refresh suspension enforcement', () => {
  it('rejects token refresh for suspended accounts and clears tokens', async () => {
    const suspendedUser = user({ isSuspended: true });
    const { service, refreshModel } = build(suspendedUser, {
      refreshRecord: {
        _id: 'rt-1',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await expect(service.refresh('raw-refresh-token')).rejects.toBeInstanceOf(ForbiddenException);
    expect(refreshModel.deleteMany).toHaveBeenCalledWith({ userId: 'user-1' });
  });

  it('revokes entire token family and disconnects sockets on refresh token reuse detection', async () => {
    const existing = user();
    const users = {
      findByPhone: jest.fn().mockResolvedValue(existing),
      findById: jest.fn().mockResolvedValue(existing),
      create: jest.fn(),
      updateProfile: jest.fn(),
    };
    const refreshModel: any = function () {
      return { save: jest.fn().mockResolvedValue(undefined) };
    };
    refreshModel.findOneAndUpdate = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    refreshModel.findOne = jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        _id: 'rt-used',
        userId: 'user-1',
        familyId: 'fam-9',
        usedAt: new Date(),
      }),
    });
    refreshModel.updateMany = jest.fn().mockResolvedValue({});
    const gateway: any = { disconnectUser: jest.fn() };
    const audit: any = { record: jest.fn().mockResolvedValue(undefined) };

    const service = new AuthService(
      users as any,
      { sign: jest.fn().mockReturnValue('a') } as any,
      { get: jest.fn(() => 'x') } as any,
      refreshModel,
      undefined,
      undefined,
      gateway,
      undefined,
      undefined,
      audit,
    );

    await expect(service.refresh('stolen-reused-token')).rejects.toThrow('Invalid or expired refresh token');
    expect(refreshModel.updateMany).toHaveBeenCalledWith(
      { familyId: 'fam-9' },
      expect.objectContaining({ $set: expect.objectContaining({ revokedAt: expect.any(Date) }) }),
    );
    expect(gateway.disconnectUser).toHaveBeenCalledWith('user-1');
  });
});
