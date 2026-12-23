import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@fastfood/shared-types';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  function build(dbUser: any = { _id: { toString: () => 'u1' }, role: Role.CUSTOMER, isSuspended: false, isActive: true }) {
    const config: any = { get: jest.fn().mockReturnValue('test-secret') };
    const usersService: any = {
      findById: jest.fn().mockResolvedValue(dbUser),
    };
    return { strategy: new JwtStrategy(config, usersService), usersService };
  }

  it('fails closed by downgrading tokens missing sl claim to limited sessionLevel', async () => {
    const { strategy } = build();
    const user = await strategy.validate({ sub: 'u1', role: Role.CUSTOMER });
    expect(user).toMatchObject({
      sub: 'u1',
      userId: 'u1',
      role: Role.CUSTOMER,
      sessionLevel: 'limited',
      sessionId: 'legacy:u1',
    });
  });

  it('rejects tokens with an unknown sl claim', async () => {
    const { strategy } = build();
    await expect(
      strategy.validate({ sub: 'u1', role: Role.CUSTOMER, sl: 'admin-override' as any }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('preserves verified sessionLevel, sid, and deviceId when present', async () => {
    const { strategy } = build();
    const user = await strategy.validate({
      sub: 'u1',
      role: Role.CUSTOMER,
      sl: 'verified',
      sid: 'sess-123',
      deviceId: 'dev-1',
    });
    expect(user).toEqual({
      sub: 'u1',
      userId: 'u1',
      role: Role.CUSTOMER,
      sessionId: 'sess-123',
      deviceId: 'dev-1',
      sessionLevel: 'verified',
    });
  });

  it('rejects suspended or inactive users', async () => {
    const suspended = build({ _id: { toString: () => 'u1' }, role: Role.CUSTOMER, isSuspended: true });
    await expect(suspended.strategy.validate({ sub: 'u1', role: Role.CUSTOMER, sl: 'verified' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
