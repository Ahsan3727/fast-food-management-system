import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';
import { Role, SessionLevel } from '@fastfood/shared-types';
import { isValidCanonicalPakistaniPhone, normalizePakistaniPhone } from '@fastfood/utils';
import { UsersService } from '../users/users.service';
import { AuditService } from '../audit/audit.module';
import { AuthTokensService, VerifySessionOpts } from './auth-tokens.service';
import { getOtpPepper, sendOtpDispatchMessage } from './auth-otp.helper';

@Injectable()
export class AuthPasswordService {
  private readonly logger = new Logger(AuthPasswordService.name);

  constructor(
    private usersService: UsersService,
    private config: ConfigService,
    private tokenSvc: AuthTokensService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async login(identifier: string, password: string, ip?: string) {
    const trimmed = identifier.trim();
    const user = trimmed.includes('@')
      ? await this.usersService.findByEmail(trimmed.toLowerCase())
      : await this.usersService.findByPhone(trimmed);

    if (!user) throw new UnauthorizedException('Invalid credentials');
    if (user.isSuspended || user.isActive === false) {
      throw new ForbiddenException('Account suspended or inactive');
    }

    if (user.loginLockedUntil && new Date(user.loginLockedUntil).getTime() > Date.now()) {
      const waitSec = Math.ceil((new Date(user.loginLockedUntil).getTime() - Date.now()) / 1000);
      throw new ForbiddenException(`Too many failed login attempts. Try again in ${waitSec} seconds.`);
    }

    if (!user.password) throw new UnauthorizedException('Invalid credentials');

    const valid = await argon2.verify(user.password, password);
    if (!valid) {
      const nextAttempts = Number(user.failedLoginAttempts ?? 0) + 1;
      const set: Record<string, unknown> = { failedLoginAttempts: nextAttempts };
      if (nextAttempts >= 5) {
        const lockSec = Math.min(900, 60 * Math.pow(2, nextAttempts - 5));
        set.loginLockedUntil = new Date(Date.now() + lockSec * 1000);
      }
      await this.usersService.updateAuthFields(user._id.toString(), set).catch(() => {});
      throw new UnauthorizedException('Invalid credentials');
    }

    if ((user.failedLoginAttempts ?? 0) > 0 || user.loginLockedUntil) {
      await this.usersService
        .updateAuthFields(user._id.toString(), { failedLoginAttempts: 0 }, { loginLockedUntil: 1 })
        .catch(() => {});
    }

    const sessionId = uuidv4();
    const tokens = await this.tokenSvc.issueTokens(user._id.toString(), user.role, {
      sessionLevel: 'verified',
      sessionId,
    });
    await this.audit
      ?.record({ actorId: user._id.toString(), action: 'auth:login', ip })
      .catch(() => {});

    return {
      ...tokens,
      sessionLevel: 'verified' as SessionLevel,
      sessionId,
      user: {
        _id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
        sessionLevel: 'verified' as SessionLevel,
      },
    };
  }

  async setCustomerPin(userId: string, pin: string): Promise<{ ok: true }> {
    if (!/^\d{4,6}$/.test(pin.trim())) {
      throw new BadRequestException('PIN must be 4 to 6 digits');
    }
    const pinHash = await argon2.hash(pin.trim());
    await this.usersService.updateAuthFields(userId, { pinHash, pinAttempts: 0 }, { pinLockedUntil: 1 });
    return { ok: true };
  }

  async verifyCustomerPin(phone: string, pin: string, opts: VerifySessionOpts = {}) {
    const cleanPhone = normalizePakistaniPhone(phone);
    if (!cleanPhone || !isValidCanonicalPakistaniPhone(cleanPhone)) {
      throw new BadRequestException('A valid 11-digit Pakistani mobile number is required');
    }
    const user = await this.usersService.findByPhone(cleanPhone);
    if (!user || user.role !== Role.CUSTOMER || user.isSuspended || user.isActive === false) {
      throw new UnauthorizedException('Invalid phone number or PIN');
    }
    if (user.pinLockedUntil && new Date(user.pinLockedUntil).getTime() > Date.now()) {
      throw new ForbiddenException('PIN locked after too many wrong attempts. Please verify via OTP.');
    }
    if (!user.pinHash) {
      throw new BadRequestException('No PIN configured for this account. Use phone OTP instead.');
    }
    const ok = await argon2.verify(user.pinHash, pin.trim());
    if (!ok) {
      const nextAttempts = Number(user.pinAttempts ?? 0) + 1;
      const set: Record<string, unknown> = { pinAttempts: nextAttempts };
      if (nextAttempts >= 5) {
        set.pinLockedUntil = new Date(Date.now() + 30 * 60 * 1000);
      }
      await this.usersService.updateAuthFields(user._id.toString(), set).catch(() => {});
      throw new UnauthorizedException(
        nextAttempts >= 5
          ? 'Too many invalid PIN attempts. Please verify with an OTP code.'
          : 'Invalid phone number or PIN',
      );
    }

    await this.usersService
      .updateAuthFields(user._id.toString(), { pinAttempts: 0 }, { pinLockedUntil: 1 })
      .catch(() => {});

    return this.tokenSvc.completeCustomerVerification(cleanPhone, undefined, opts);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    if (newPassword.trim().length < 8) {
      throw new BadRequestException('New password must be at least 8 characters');
    }
    const user = await this.usersService.findByIdWithSecrets(userId);
    if (!user.password) {
      throw new BadRequestException('Password login is not enabled on this account');
    }
    const valid = await argon2.verify(user.password, currentPassword);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const passwordHash = await argon2.hash(newPassword.trim());
    await this.usersService.updateAuthFields(
      userId,
      { password: passwordHash, failedLoginAttempts: 0 },
      { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, loginLockedUntil: 1 },
    );
    await this.tokenSvc.revokeAllSessionsForUser(userId, 'password_changed');
    await this.audit?.record({ actorId: userId, action: 'auth:change_password', targetId: userId }).catch(() => {});
    return { ok: true };
  }

  async forgotPassword(identifier: string) {
    const trimmed = identifier.trim();
    const user = trimmed.includes('@')
      ? await this.usersService.findByEmail(trimmed.toLowerCase())
      : await this.usersService.findByPhone(trimmed);

    if (!user || user.role === Role.CUSTOMER || user.isSuspended || user.isActive === false) {
      return { ok: true };
    }

    const rawToken = randomBytes(16).toString('hex');
    const tokenHash = createHmac('sha256', getOtpPepper(this.config)).update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await this.usersService.updateAuthFields(user._id.toString(), {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: expiresAt,
    });

    if (user.phone) {
      await sendOtpDispatchMessage(
        this.config,
        this.logger,
        user.phone,
        rawToken,
        `Your FastFood password reset token is ${rawToken}. It expires in 15 minutes.`,
      ).catch(() => {});
    }

    await this.audit
      ?.record({ actorId: user._id.toString(), action: 'auth:forgot_password', targetId: user._id.toString() })
      .catch(() => {});
    return { ok: true };
  }

  async resetPassword(identifier: string, token: string, newPassword: string) {
    if (newPassword.trim().length < 8) {
      throw new BadRequestException('New password must be at least 8 characters');
    }
    const trimmed = identifier.trim();
    const user = trimmed.includes('@')
      ? await this.usersService.findByEmail(trimmed.toLowerCase())
      : await this.usersService.findByPhone(trimmed);

    if (
      !user ||
      !user.passwordResetTokenHash ||
      !user.passwordResetExpiresAt ||
      new Date(user.passwordResetExpiresAt).getTime() <= Date.now()
    ) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const expected = Buffer.from(user.passwordResetTokenHash, 'hex');
    const given = Buffer.from(
      createHmac('sha256', getOtpPepper(this.config)).update(token.trim()).digest('hex'),
      'hex',
    );
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const passwordHash = await argon2.hash(newPassword.trim());
    await this.usersService.updateAuthFields(
      user._id.toString(),
      { password: passwordHash, failedLoginAttempts: 0 },
      { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, loginLockedUntil: 1 },
    );
    await this.tokenSvc.revokeAllSessionsForUser(user._id.toString(), 'password_reset');
    await this.audit
      ?.record({ actorId: user._id.toString(), action: 'auth:reset_password', targetId: user._id.toString() })
      .catch(() => {});
    return { ok: true };
  }
}
