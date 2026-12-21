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
  it('creates a customer by normalized phone and name without any verification code when OTP is not required', async () => {
    const { service, users } = build(null);
    const res = await service.guestSignIn('03001234567', '  Ali  ');

    expect(users.create).toHaveBeenCalledWith({
      name: 'Ali',
      phone: '+923001234567',
      role: Role.CUSTOMER,
    });
    expect(res.accessToken).toBe('access-token');
    expect(res.user).toMatchObject({ name: 'Ali', phone: '+923001234567', role: Role.CUSTOMER });
  });

  it('reuses an existing customer and does not create a duplicate', async () => {
    const { service, users } = build(user());
    const res = await service.guestSignIn('03001234567', 'Different Name');

    expect(users.create).not.toHaveBeenCalled();
    expect(res.user).toMatchObject({ name: 'Existing', phone: '03001234567' });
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
});
