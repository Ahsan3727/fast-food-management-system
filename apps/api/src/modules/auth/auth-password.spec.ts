import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import argon2 from 'argon2';
import { Role } from '@fastfood/shared-types';
import { AuthPasswordService } from './auth-password.service';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { hashOtpValue } from './auth-otp.helper';

describe('AuthPasswordService & AuthService OTP flows (WP-12)', () => {
  jest.setTimeout(20000);
  const mkConfig = (extra: Record<string, string> = {}) =>
    ({
      get: jest.fn((k: string) =>
        k === 'OTP_PEPPER_SECRET'
          ? 'test-otp-pepper-secret-min-16'
          : k === 'NODE_ENV'
            ? 'development'
            : extra[k],
      ),
    }) as any;

  describe('AuthPasswordService', () => {
    it('authenticates by email/phone, locks after 5 bad passwords, and clears attempts on success', async () => {
      const pwHash = await argon2.hash('CorrectPass123!');
      const usersService: any = {
        findByEmail: jest.fn().mockResolvedValue({
          _id: 'a1',
          email: 'admin@test.com',
          role: Role.ADMIN,
          password: pwHash,
          failedLoginAttempts: 4,
          isSuspended: false,
          isActive: true,
        }),
        findByPhone: jest.fn().mockResolvedValue(null),
        updateAuthFields: jest.fn().mockResolvedValue(undefined),
      };
      const tokenSvc: any = {
        issueTokens: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r' }),
        revokeAllSessionsForUser: jest.fn().mockResolvedValue(undefined),
      };
      const audit: any = { record: jest.fn().mockResolvedValue(undefined) };

      const svc = new AuthPasswordService(usersService, mkConfig(), tokenSvc, audit);

      await expect(svc.login('admin@test.com', 'WrongPass!', '127.0.0.1')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(usersService.updateAuthFields).toHaveBeenCalledWith(
        'a1',
        expect.objectContaining({ failedLoginAttempts: 5, loginLockedUntil: expect.any(Date) }),
      );

      usersService.findByEmail.mockResolvedValueOnce({
        _id: 'a1',
        role: Role.ADMIN,
        loginLockedUntil: new Date(Date.now() + 30_000),
      });
      await expect(svc.login('admin@test.com', 'CorrectPass123!')).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      usersService.findByEmail.mockResolvedValueOnce({
        _id: 'a1',
        name: 'Admin',
        email: 'admin@test.com',
        role: Role.ADMIN,
        password: pwHash,
        failedLoginAttempts: 2,
      });
      const ok = await svc.login('ADMIN@test.com', 'CorrectPass123!', '1.2.3.4');
      expect(ok.accessToken).toBe('a');
      expect(usersService.updateAuthFields).toHaveBeenLastCalledWith(
        'a1',
        { failedLoginAttempts: 0 },
        { loginLockedUntil: 1 },
      );

      await expect(svc.login('03001234567', 'x')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('manages customer PIN lifecycle with 5-attempt lockout', async () => {
      const pinHash = await argon2.hash('2580');
      const usersService: any = {
        findByPhone: jest.fn().mockResolvedValue({
          _id: 'c1',
          role: Role.CUSTOMER,
          pinHash,
          pinAttempts: 4,
          isSuspended: false,
        }),
        updateAuthFields: jest.fn().mockResolvedValue(undefined),
      };
      const tokenSvc: any = {
        completeCustomerVerification: jest.fn().mockResolvedValue({ accessToken: 'pin-tok' }),
      };

      const svc = new AuthPasswordService(usersService, mkConfig(), tokenSvc);

      await expect(svc.setCustomerPin('c1', '12')).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc.setCustomerPin('c1', '2580')).resolves.toEqual({ ok: true });

      await expect(svc.verifyCustomerPin('03001234567', '9999')).rejects.toThrow(
        /Too many invalid PIN attempts/,
      );
      expect(usersService.updateAuthFields).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ pinAttempts: 5, pinLockedUntil: expect.any(Date) }),
      );

      const res = await svc.verifyCustomerPin('03001234567', '2580', { sessionId: 's1' });
      expect(res.accessToken).toBe('pin-tok');
    });

    it('supports changePassword, forgotPassword, and HMAC-verified resetPassword', async () => {
      const oldHash = await argon2.hash('OldPass123!');
      const rawResetToken = 'deadbeefcafebabe';
      const tokenHash = createHmac('sha256', 'test-otp-pepper-secret-min-16')
        .update(rawResetToken)
        .digest('hex');

      const usersService: any = {
        findByIdWithSecrets: jest.fn().mockResolvedValue({ _id: 'r1', password: oldHash }),
        findByPhone: jest.fn().mockResolvedValue({
          _id: 'r1',
          role: Role.RIDER,
          phone: '+923001112233',
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: new Date(Date.now() + 300_000),
          isSuspended: false,
        }),
        updateAuthFields: jest.fn().mockResolvedValue(undefined),
      };
      const tokenSvc: any = {
        revokeAllSessionsForUser: jest.fn().mockResolvedValue(undefined),
      };
      const audit: any = { record: jest.fn().mockResolvedValue(undefined) };

      const svc = new AuthPasswordService(usersService, mkConfig(), tokenSvc, audit);

      await expect(svc.changePassword('r1', 'OldPass123!', 'short')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(svc.changePassword('r1', 'Wrong!', 'NewPass123!')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(svc.changePassword('r1', 'OldPass123!', 'NewPass123!')).resolves.toEqual({ ok: true });
      expect(tokenSvc.revokeAllSessionsForUser).toHaveBeenCalledWith('r1', 'password_changed');

      await expect(svc.forgotPassword('03001112233')).resolves.toEqual({ ok: true });
      await expect(svc.resetPassword('03001112233', 'bad-token', 'NewPass123!')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(svc.resetPassword('03001112233', rawResetToken, 'NewPass123!')).resolves.toEqual({
        ok: true,
      });
      expect(tokenSvc.revokeAllSessionsForUser).toHaveBeenCalledWith('r1', 'password_reset');
    });
  });

  describe('AuthService OTP request/verify & cooldown guards', () => {
    it('enforces phone block, 60s resend cooldown, hourly cap, and verifies valid OTP codes', async () => {
      const cfg = mkConfig();
      const goodHash = hashOtpValue(cfg, '+923001234567', '445566');

      const phoneOtpModel: any = {
        findOne: jest
          .fn()
          // 1st requestOtp: cooldown trigger
          .mockReturnValueOnce({
            exec: jest.fn().mockResolvedValue({ lastSentAt: new Date(Date.now() - 10_000) }),
          })
          // 2nd requestOtp: hourly cap
          .mockReturnValueOnce({
            exec: jest.fn().mockResolvedValue({
              lastSentAt: new Date(Date.now() - 120_000),
              hourlyWindowStart: new Date(Date.now() - 600_000),
              hourlyCount: 5,
            }),
          })
          // 3rd requestOtp: happy path
          .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) })
          // verifyOtp wrong attempt
          .mockReturnValueOnce({
            exec: jest.fn().mockResolvedValue({
              _id: 'otp1',
              codeHash: goodHash,
              attempts: 2,
              expiresAt: new Date(Date.now() + 120_000),
            }),
          })
          // verifyOtp success
          .mockReturnValueOnce({
            exec: jest.fn().mockResolvedValue({
              _id: 'otp1',
              codeHash: goodHash,
              attempts: 0,
              expiresAt: new Date(Date.now() + 120_000),
            }),
          }),
        findOneAndUpdate: jest
          .fn()
          .mockResolvedValueOnce({ _id: 'otp1' }) // requestOtp upsert
          .mockResolvedValueOnce(null) // wrong verify atomic miss
          .mockResolvedValueOnce({ attempts: 3 }) // increment attempts
          .mockResolvedValueOnce({ _id: 'otp1' }), // valid verify match
        updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      };

      const usersService: any = {
        isPhoneBlocked: jest.fn().mockResolvedValue(false),
        findByPhone: jest.fn().mockResolvedValue(null),
      };
      const abuse: any = { checkOtpRequestLimits: jest.fn().mockResolvedValue(undefined) };
      const tokenSvc: any = {
        completeCustomerVerification: jest.fn().mockResolvedValue({
          accessToken: 'ver-jwt',
          sessionLevel: 'verified',
        }),
      };

      const svc = new AuthService(
        usersService,
        {} as any,
        cfg,
        {} as any,
        phoneOtpModel,
        undefined,
        undefined,
        undefined,
        abuse,
        undefined,
        tokenSvc,
      );

      await expect(svc.requestOtp('03001234567')).rejects.toThrow(/Please wait/);
      await expect(svc.requestOtp('03001234567')).rejects.toThrow(/Hourly OTP limit/);
      await expect(svc.requestOtp('03001234567')).resolves.toMatchObject({
        ok: true,
        phone: '+923001234567',
      });

      await expect(svc.verifyOtp('03001234567', '000000')).rejects.toThrow(/2 attempts remaining/);
      const ok = await svc.verifyOtp('03001234567', '445566', 'Hamza', { sessionId: 's1' });
      expect(ok.accessToken).toBe('ver-jwt');
    });

    it('routes AuthController endpoints and delegates AuthService wrappers', async () => {
      const authSvc: any = {
        login: jest.fn().mockResolvedValue({ accessToken: 'a' }),
        guestSignIn: jest.fn().mockResolvedValue({ accessToken: 'g' }),
        requestOtp: jest.fn().mockResolvedValue({ ok: true }),
        verifyOtp: jest.fn().mockResolvedValue({ accessToken: 'v' }),
        setCustomerPin: jest.fn().mockResolvedValue({ ok: true }),
        verifyCustomerPin: jest.fn().mockResolvedValue({ accessToken: 'p' }),
        changePassword: jest.fn().mockResolvedValue({ ok: true }),
        forgotPassword: jest.fn().mockResolvedValue({ ok: true }),
        resetPassword: jest.fn().mockResolvedValue({ ok: true }),
        refresh: jest.fn().mockResolvedValue({ accessToken: 'r' }),
        logout: jest.fn().mockResolvedValue(undefined),
        logoutEverywhere: jest.fn().mockResolvedValue({ ok: true }),
      };
      const ctrl = new AuthController(authSvc);
      const userReq = {
        user: { sub: 'u1', userId: 'u1', role: Role.CUSTOMER, sessionLevel: 'limited' as const, sessionId: 's1' },
      };

      await ctrl.login({ identifier: 'a@b.com', password: 'password123' }, '1.1.1.1');
      await ctrl.guestSignIn({ phone: '03001234567', name: 'Ali', sessionId: 's1' }, '1.1.1.1');
      await ctrl.requestOtp({ phone: '03001234567' }, '1.1.1.1');
      await ctrl.verifyOtp({ phone: '03001234567', code: '123456' });
      await ctrl.setPin(userReq, { pin: '1234' });
      await ctrl.verifyPin({ phone: '03001234567', pin: '1234' });
      await ctrl.changePassword(userReq, { currentPassword: 'old', newPassword: 'newPassword' });
      await ctrl.forgotPassword({ identifier: 'a@b.com' });
      await ctrl.resetPassword({ identifier: 'a@b.com', token: 'tok', newPassword: 'newPassword' });
      await ctrl.refresh({ refreshToken: 'rt' });
      await ctrl.logout(userReq);
      await ctrl.logoutEverywhere(userReq);

      expect(authSvc.logout).toHaveBeenCalledWith('u1', 's1');
      expect(authSvc.logoutEverywhere).toHaveBeenCalledWith('u1');
    });
  });
});
