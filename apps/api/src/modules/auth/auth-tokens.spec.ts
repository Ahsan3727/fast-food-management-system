import {
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { Role } from '@fastfood/shared-types';
import { AuthTokensService } from './auth-tokens.service';
import { DeviceTrustService } from './device-trust.service';
import {
  findOrCreateCustomerHelper,
  getOtpPepper,
  hashOtpValue,
  hashRefreshTokenValue,
  sendOtpDispatchMessage,
} from './auth-otp.helper';

describe('AuthTokensService, DeviceTrustService & auth-otp.helper (WP-12)', () => {
  const mkConfig = (overrides: Record<string, string> = {}) =>
    ({
      get: jest.fn((k: string) => overrides[k] ?? undefined),
    }) as any;

  describe('auth-otp.helper', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
      jest.restoreAllMocks();
    });

    it('hashes OTP with configured pepper and hashes refresh tokens with sha256', () => {
      const cfg = mkConfig({ OTP_PEPPER_SECRET: 'pepper-1234567890123456' });
      expect(getOtpPepper(cfg)).toBe('pepper-1234567890123456');
      expect(hashOtpValue(cfg, '+923001234567', '123456')).toHaveLength(64);
      expect(hashOtpValue(cfg, '+923001234567', '123456')).not.toBe(
        hashOtpValue(mkConfig({}), '+923001234567', '123456'),
      );
      expect(hashRefreshTokenValue('tok-abc')).toBe(
        createHash('sha256').update('tok-abc').digest('hex'),
      );
    });

    it('dispatches OTP via Twilio, SMS webhook, dev log, and fails closed in production', async () => {
      const logger = new Logger('TestOtp');

      global.fetch = jest.fn().mockResolvedValue({ ok: true, text: async () => '' }) as any;
      await sendOtpDispatchMessage(
        mkConfig({
          TWILIO_ACCOUNT_SID: 'AC123',
          TWILIO_AUTH_TOKEN: 'secret',
          TWILIO_FROM_NUMBER: '+1555123',
        }),
        logger,
        '+923001234567',
        '111222',
      );
      expect(global.fetch).toHaveBeenCalledTimes(1);

      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, text: async () => 'err' }) as any;
      await expect(
        sendOtpDispatchMessage(
          mkConfig({
            TWILIO_ACCOUNT_SID: 'AC123',
            TWILIO_AUTH_TOKEN: 'secret',
            TWILIO_WHATSAPP_FROM: '+1555999',
          }),
          logger,
          '+923001234567',
          '111222',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      global.fetch = jest.fn().mockResolvedValue({ ok: true }) as any;
      await sendOtpDispatchMessage(
        mkConfig({ SMS_WEBHOOK_URL: 'https://sms.example/hook', SMS_WEBHOOK_SECRET: 'sec' }),
        logger,
        '+923001234567',
        '111222',
      );

      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 502 }) as any;
      await expect(
        sendOtpDispatchMessage(
          mkConfig({ SMS_WEBHOOK_URL: 'https://sms.example/hook' }),
          logger,
          '+923001234567',
          '111222',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      await expect(
        sendOtpDispatchMessage(mkConfig({ NODE_ENV: 'development' }), logger, '+923001234567', '111222'),
      ).resolves.toBeUndefined();

      await expect(
        sendOtpDispatchMessage(mkConfig({ NODE_ENV: 'production' }), logger, '+923001234567', '111222'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('creates, renames, handles 11000 races, and blocks non-customer users in findOrCreateCustomerHelper', async () => {
      const usersSvc: any = {
        findByPhone: jest
          .fn()
          .mockResolvedValueOnce({ _id: 'u1', role: Role.CUSTOMER, name: 'Old', isSuspended: false, isActive: true })
          .mockResolvedValueOnce({ _id: 'u2', role: Role.ADMIN, isSuspended: false, isActive: true })
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ _id: 'u3', role: Role.CUSTOMER, name: 'RaceWinner', isSuspended: false }),
        updateProfile: jest.fn().mockResolvedValue({ _id: 'u1', role: Role.CUSTOMER, name: 'New Name' }),
        create: jest
          .fn()
          .mockResolvedValueOnce({ _id: 'u-new', role: Role.CUSTOMER, name: 'Fresh' })
          .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 })),
      };

      const renamed = await findOrCreateCustomerHelper(usersSvc, '+923001112223', 'New Name', true);
      expect(renamed.name).toBe('New Name');

      await expect(
        findOrCreateCustomerHelper(usersSvc, '+923001112223', 'Admin', false),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const created = await findOrCreateCustomerHelper(usersSvc, '+923001112224', 'Fresh', false);
      expect(created._id).toBe('u-new');

      const raced = await findOrCreateCustomerHelper(usersSvc, '+923001112225', 'Raced', false);
      expect(raced._id).toBe('u3');
    });
  });

  describe('DeviceTrustService', () => {
    it('issues, verifies with timing-safe comparison, slides expiry, and revokes trust tokens', async () => {
      let storedHash = '';
      const trustModel: any = {
        findOneAndUpdate: jest.fn().mockImplementation(async (_q: any, u: any) => {
          storedHash = u.$set.tokenHash;
          return { userId: 'u1', deviceId: 'dev-1', tokenHash: storedHash };
        }),
        findOne: jest.fn().mockImplementation(() => ({
          lean: jest.fn().mockResolvedValue({
            _id: 'dt1',
            tokenHash: storedHash,
            trustedUntil: new Date(Date.now() + 60_000),
          }),
        })),
        updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
        updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      };

      const svc = new DeviceTrustService(trustModel);
      const raw = await svc.issueForDevice('u1', 'dev-1');
      expect(raw.length).toBeGreaterThan(20);

      expect(await svc.verifyAndSlide('u1', 'dev-1', raw)).toBe(true);
      expect(trustModel.updateOne).toHaveBeenCalledTimes(1);
      expect(await svc.verifyAndSlide('u1', 'dev-1', 'wrong-token')).toBe(false);
      expect(await svc.verifyAndSlide('', 'dev-1', raw)).toBe(false);

      trustModel.findOne = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'dt1',
          tokenHash: storedHash,
          trustedUntil: new Date(Date.now() - 1000),
        }),
      });
      expect(await svc.verifyAndSlide('u1', 'dev-1', raw)).toBe(false);

      await svc.revokeAllForUser('u1', 'security');
      expect(trustModel.updateMany).toHaveBeenCalled();
    });
  });

  describe('AuthTokensService', () => {
    function buildService(extraTokenModel: Record<string, any> = {}) {
      const ordersUpdateMany = jest.fn().mockResolvedValue({ modifiedCount: 1 });
      const promosUpdateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });
      const RefreshTokenCtor: any = jest.fn().mockImplementation((doc: any) => ({
        ...doc,
        save: jest.fn().mockResolvedValue(doc),
      }));
      RefreshTokenCtor.db = {
        collection: jest.fn((name: string) => {
          if (name === 'orders') return { updateMany: ordersUpdateMany };
          if (name === 'promocodes') {
            return {
              find: jest.fn().mockReturnValue({
                toArray: jest.fn().mockResolvedValue([{ _id: 'p1', usedBy: { 'p:+923001234567': 2, 'u:u1': 0 } }]),
              }),
              updateOne: promosUpdateOne,
            };
          }
          return { updateMany: jest.fn() };
        }),
      };
      Object.assign(RefreshTokenCtor, extraTokenModel);

      const usersService: any = {
        findByPhone: jest.fn().mockResolvedValue({
          _id: 'u1',
          name: 'Ali',
          phone: '+923001234567',
          role: Role.CUSTOMER,
          loyaltyPointsBalance: 45,
          isSuspended: false,
        }),
        findById: jest.fn().mockResolvedValue({
          _id: 'u1',
          role: Role.RIDER,
          isSuspended: false,
          isActive: true,
        }),
        setOnlineStatus: jest.fn().mockResolvedValue(undefined),
        userModel: {
          db: { collection: jest.fn().mockReturnValue({ updateOne: jest.fn().mockResolvedValue({}) }) },
        },
      };
      const jwtService: any = { sign: jest.fn().mockReturnValue('signed.jwt.token') };
      const config = mkConfig({ JWT_SECRET: 's'.repeat(48), JWT_EXPIRES_IN: '15m' });
      const gateway: any = { syncRiderAvailabilityRoom: jest.fn(), disconnectUser: jest.fn() };
      const deviceTrust: any = {
        issueForDevice: jest.fn().mockResolvedValue('android-device-tok'),
        revokeAllForUser: jest.fn().mockResolvedValue(undefined),
      };
      const audit: any = { record: jest.fn().mockResolvedValue(undefined) };

      return {
        svc: new AuthTokensService(
          usersService,
          jwtService,
          config,
          RefreshTokenCtor,
          gateway,
          deviceTrust,
          audit,
        ),
        ordersUpdateMany,
        promosUpdateOne,
        gateway,
        deviceTrust,
        usersService,
      };
    }

    it('completes customer verification, claims session/phone orders & promos, and issues Android deviceToken', async () => {
      const { svc, ordersUpdateMany, promosUpdateOne, deviceTrust } = buildService();
      const res = await svc.completeCustomerVerification('+923001234567', 'Ali', {
        sessionId: 'sess-1',
        deviceId: 'dev-1',
        platform: 'android',
      });

      expect(res.sessionLevel).toBe('verified');
      expect(res.deviceToken).toBe('android-device-tok');
      expect(deviceTrust.issueForDevice).toHaveBeenCalledWith('u1', 'dev-1');
      expect(ordersUpdateMany).toHaveBeenCalledTimes(2);
      expect(promosUpdateOne).toHaveBeenCalled();
    });

    it('rotates refresh tokens and revokes entire family on reuse', async () => {
      const { svc, gateway } = buildService({
        findOneAndUpdate: jest
          .fn()
          .mockReturnValueOnce({
            exec: jest.fn().mockResolvedValue({
              _id: 'rt1',
              userId: 'u1',
              sessionLevel: 'verified',
              sessionId: 's1',
              familyId: 'fam-1',
            }),
          })
          .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) }),
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            userId: 'u1',
            familyId: 'fam-1',
            usedAt: new Date(),
          }),
        }),
        updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
        updateMany: jest.fn().mockResolvedValue({ modifiedCount: 2 }),
      });

      const rotated = await svc.refresh('old-refresh-token');
      expect(rotated.accessToken).toBe('signed.jwt.token');

      await expect(svc.refresh('reused-refresh-token')).rejects.toBeInstanceOf(UnauthorizedException);
      expect(gateway.disconnectUser).toHaveBeenCalledWith('u1');
    });

    it('rejects suspended users during refresh and supports logout / logoutEverywhere', async () => {
      const deleteExec = jest.fn().mockResolvedValue({ deletedCount: 1 });
      const { svc, usersService, gateway, deviceTrust } = buildService({
        findOneAndUpdate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ _id: 'rt2', userId: 'u1', familyId: 'f2' }),
        }),
        deleteMany: jest.fn().mockReturnValue({ exec: deleteExec }),
      });

      usersService.findById.mockResolvedValueOnce({ _id: 'u1', role: Role.CUSTOMER, isSuspended: true });
      await expect(svc.refresh('tok')).rejects.toBeInstanceOf(ForbiddenException);

      await svc.logout('u1');
      expect(usersService.setOnlineStatus).toHaveBeenCalledWith('u1', false);
      expect(gateway.syncRiderAvailabilityRoom).toHaveBeenCalledWith('u1', false);

      await svc.logoutEverywhere('u1');
      expect(deviceTrust.revokeAllForUser).toHaveBeenCalledWith('u1', 'logout_everywhere');
    });
  });
});
