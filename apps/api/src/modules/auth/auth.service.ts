import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  Logger,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Role, SessionLevel } from '@fastfood/shared-types';
import {
  isValidCanonicalPakistaniPhone,
  maskPhone,
  normalizePakistaniPhone,
} from '@fastfood/utils';
import { UsersService } from '../users/users.service';
import { RefreshToken, RefreshTokenDocument } from './refresh-token.schema';
import { PhoneOtp, PhoneOtpDocument } from './phone-otp.schema';
import { AppConfigService } from '../app-config/app-config.module';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { DeviceTrustService } from './device-trust.service';
import { AbuseService } from '../../common/abuse/abuse.module';
import { AuditService } from '../audit/audit.module';
import { AuthTokensService, VerifySessionOpts } from './auth-tokens.service';
import { AuthPasswordService } from './auth-password.service';
import {
  findOrCreateCustomerHelper,
  hashOtpValue,
  sendOtpDispatchMessage,
} from './auth-otp.helper';

export interface GuestSignInOpts {
  deviceId?: string;
  deviceToken?: string;
  platform?: string;
  ip?: string;
  captchaToken?: string;
  sessionId?: string;
}

export type { VerifySessionOpts } from './auth-tokens.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private fallbackTokens?: AuthTokensService;
  private fallbackPasswords?: AuthPasswordService;

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private config: ConfigService,
    @InjectModel(RefreshToken.name)
    private refreshTokenModel: Model<RefreshTokenDocument>,
    @Optional() @InjectModel(PhoneOtp.name)
    private phoneOtpModel?: Model<PhoneOtpDocument>,
    @Optional() private readonly appConfig?: AppConfigService,
    @Optional() private readonly gateway?: RealtimeGateway,
    @Optional() private readonly deviceTrust?: DeviceTrustService,
    @Optional() private readonly abuse?: AbuseService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly tokenSvc?: AuthTokensService,
    @Optional() private readonly passwordSvc?: AuthPasswordService,
  ) {}

  private getTokens(): AuthTokensService {
    if (this.tokenSvc) return this.tokenSvc;
    if (!this.fallbackTokens) {
      this.fallbackTokens = new AuthTokensService(
        this.usersService,
        this.jwtService,
        this.config,
        this.refreshTokenModel,
        this.gateway,
        this.deviceTrust,
        this.audit,
      );
    }
    return this.fallbackTokens;
  }

  private getPasswords(): AuthPasswordService {
    if (this.passwordSvc) return this.passwordSvc;
    if (!this.fallbackPasswords) {
      this.fallbackPasswords = new AuthPasswordService(
        this.usersService,
        this.config,
        this.getTokens(),
        this.audit,
      );
    }
    return this.fallbackPasswords;
  }

  async login(identifier: string, password: string, ip?: string) {
    return this.getPasswords().login(identifier, password, ip);
  }

  async guestSignIn(phone: string, name?: string, opts: GuestSignInOpts = {}) {
    await this.abuse?.checkGuestSignInLimits(opts.ip, opts.captchaToken);

    const cleanPhone = normalizePakistaniPhone(phone);
    if (!cleanPhone || !isValidCanonicalPakistaniPhone(cleanPhone)) {
      throw new BadRequestException('A valid 11-digit Pakistani mobile number is required');
    }

    if (typeof this.usersService.isPhoneBlocked === 'function') {
      const blocked = await this.usersService.isPhoneBlocked(cleanPhone);
      if (blocked) {
        throw new ForbiddenException('This phone number has been blocked from ordering');
      }
    }

    const existing = await this.usersService.findByPhone(cleanPhone);
    const user = await findOrCreateCustomerHelper(this.usersService, cleanPhone, name, false);
    const userId = user._id.toString();

    let sessionLevel: SessionLevel = 'limited';
    if (
      opts.platform === 'android' &&
      opts.deviceId &&
      opts.deviceToken &&
      this.deviceTrust &&
      existing
    ) {
      const trusted = await this.deviceTrust.verifyAndSlide(userId, opts.deviceId, opts.deviceToken);
      if (trusted) {
        sessionLevel = 'verified';
      }
    }

    const sessionId = opts.sessionId?.trim() || uuidv4();
    const tokens = await this.issueTokens(userId, user.role, {
      sessionLevel,
      sessionId,
      deviceId: opts.deviceId,
    });

    if (sessionLevel === 'verified') {
      return {
        ...tokens,
        sessionLevel,
        sessionId,
        hasAccount: Boolean(existing),
        user: {
          _id: userId,
          name: user.name,
          phone: user.phone,
          role: user.role,
          loyaltyPointsBalance: user.loyaltyPointsBalance ?? 0,
          sessionLevel,
        },
      };
    }

    const displayName = name?.trim() || user.name || 'Customer';
    return {
      ...tokens,
      sessionLevel,
      sessionId,
      hasAccount: Boolean(existing),
      verificationRecommended: Boolean(existing),
      user: {
        _id: userId,
        name: displayName,
        phone: maskPhone(cleanPhone),
        role: user.role,
        sessionLevel,
      },
    };
  }

  async requestOtp(phone: string, ip?: string) {
    if (!this.phoneOtpModel) {
      throw new ServiceUnavailableException('Phone OTP service is unavailable');
    }
    const cleanPhone = normalizePakistaniPhone(phone);
    if (!cleanPhone || !isValidCanonicalPakistaniPhone(cleanPhone)) {
      throw new BadRequestException('A valid 11-digit Pakistani mobile number is required');
    }

    await this.abuse?.checkOtpRequestLimits(cleanPhone, ip);

    if (typeof this.usersService.isPhoneBlocked === 'function') {
      const blocked = await this.usersService.isPhoneBlocked(cleanPhone);
      if (blocked) {
        throw new ForbiddenException('This phone number has been blocked from ordering');
      }
    }

    const existingUser = await this.usersService.findByPhone(cleanPhone);
    if (
      existingUser &&
      (existingUser.role !== Role.CUSTOMER ||
        existingUser.isSuspended ||
        existingUser.isActive === false)
    ) {
      throw new ForbiddenException('This phone number cannot be used for customer checkout');
    }

    const existingOtp = await this.phoneOtpModel.findOne({ phone: cleanPhone }).exec();
    const now = Date.now();
    const ONE_HOUR_MS = 3_600_000;

    if (existingOtp) {
      const msSinceLast = now - new Date(existingOtp.lastSentAt).getTime();
      if (msSinceLast < 60_000) {
        const remainingSec = Math.ceil((60_000 - msSinceLast) / 1000);
        throw new BadRequestException(
          `Please wait ${remainingSec} seconds before requesting a new code`,
        );
      }
    }

    const windowStartMs = existingOtp?.hourlyWindowStart
      ? new Date(existingOtp.hourlyWindowStart).getTime()
      : 0;
    const windowActive = Boolean(existingOtp && windowStartMs > 0 && now - windowStartMs < ONE_HOUR_MS);

    if (windowActive && existingOtp!.hourlyCount >= 5) {
      throw new BadRequestException('Hourly OTP limit reached. Please try again later.');
    }

    const code = randomInt(100000, 1000000).toString();
    const codeHash = hashOtpValue(this.config, cleanPhone, code);
    const expiresAt = new Date(now + 5 * 60 * 1000);
    const hourlyCount = windowActive ? existingOtp!.hourlyCount + 1 : 1;
    const hourlyWindowStart = windowActive ? existingOtp!.hourlyWindowStart : new Date(now);
    const rateLimitExpiresAt =
      windowActive && existingOtp!.rateLimitExpiresAt
        ? existingOtp!.rateLimitExpiresAt
        : new Date(now + ONE_HOUR_MS);

    await this.phoneOtpModel.findOneAndUpdate(
      { phone: cleanPhone },
      {
        $set: {
          codeHash,
          purpose: 'login',
          attempts: 0,
          lastSentAt: new Date(now),
          hourlyCount,
          hourlyWindowStart,
          expiresAt,
          rateLimitExpiresAt,
        },
      },
      { upsert: true, new: true },
    );

    await this.dispatchOtpMessage(cleanPhone, code);
    return { ok: true, phone: cleanPhone, expiresInSeconds: 300 };
  }

  async dispatchOtpMessage(phone: string, code: string, customMessage?: string): Promise<void> {
    return sendOtpDispatchMessage(this.config, this.logger, phone, code, customMessage);
  }

  async verifyOtp(phone: string, code: string, name?: string, opts: VerifySessionOpts = {}) {
    if (!this.phoneOtpModel) {
      throw new ServiceUnavailableException('Phone OTP service is unavailable');
    }
    const cleanPhone = normalizePakistaniPhone(phone);
    const cleanCode = code.trim();
    if (!cleanPhone || !cleanCode) {
      throw new BadRequestException('Phone number and verification code are required');
    }

    if (typeof this.usersService.isPhoneBlocked === 'function') {
      const blocked = await this.usersService.isPhoneBlocked(cleanPhone);
      if (blocked) {
        throw new ForbiddenException('This phone number has been blocked from ordering');
      }
    }

    const otpRecord = await this.phoneOtpModel.findOne({ phone: cleanPhone }).exec();
    if (!otpRecord || !otpRecord.codeHash || !otpRecord.expiresAt || otpRecord.expiresAt < new Date()) {
      if (otpRecord?.codeHash) {
        await this.phoneOtpModel.updateOne({ _id: otpRecord._id }, { $unset: { codeHash: 1 } });
      }
      throw new BadRequestException('Verification code has expired. Please request a new code.');
    }

    if ((otpRecord.attempts ?? 0) >= 5) {
      await this.phoneOtpModel.updateOne({ _id: otpRecord._id }, { $unset: { codeHash: 1 } });
      throw new BadRequestException('Too many invalid attempts. Please request a new code.');
    }

    const inputHash = hashOtpValue(this.config, cleanPhone, cleanCode);
    const matched = await this.phoneOtpModel.findOneAndUpdate(
      {
        _id: otpRecord._id,
        codeHash: inputHash,
        attempts: { $lt: 5 },
        expiresAt: { $gt: new Date() },
      },
      { $unset: { codeHash: 1 }, $set: { attempts: 0 } },
      { new: true },
    );

    if (!matched) {
      const bumped = await this.phoneOtpModel.findOneAndUpdate(
        { _id: otpRecord._id, codeHash: otpRecord.codeHash, attempts: { $lt: 5 } },
        { $inc: { attempts: 1 } },
        { new: true },
      );
      const attemptsNow = bumped?.attempts ?? 5;
      if (attemptsNow >= 5) {
        await this.phoneOtpModel.updateOne({ _id: otpRecord._id }, { $unset: { codeHash: 1 } });
      }
      const remaining = Math.max(0, 5 - attemptsNow);
      throw new BadRequestException(
        remaining > 0
          ? `Invalid code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'Too many invalid attempts. Please request a new code.',
      );
    }

    return this.getTokens().completeCustomerVerification(cleanPhone, name, opts);
  }

  setCustomerPin(userId: string, pin: string) {
    return this.getPasswords().setCustomerPin(userId, pin);
  }

  verifyCustomerPin(phone: string, pin: string, opts: VerifySessionOpts = {}) {
    return this.getPasswords().verifyCustomerPin(phone, pin, opts);
  }

  changePassword(userId: string, currentPassword: string, newPassword: string) {
    return this.getPasswords().changePassword(userId, currentPassword, newPassword);
  }

  forgotPassword(identifier: string) {
    return this.getPasswords().forgotPassword(identifier);
  }

  resetPassword(identifier: string, token: string, newPassword: string) {
    return this.getPasswords().resetPassword(identifier, token, newPassword);
  }

  refresh(oldToken: string) {
    return this.getTokens().refresh(oldToken);
  }

  logout(userId: string, sessionId?: string) {
    return this.getTokens().logout(userId, sessionId);
  }

  logoutEverywhere(userId: string) {
    return this.getTokens().logoutEverywhere(userId);
  }

  issueTokens(
    userId: string,
    role: string,
    opts: {
      sessionLevel?: SessionLevel;
      sessionId?: string;
      deviceId?: string;
      familyId?: string;
    } = {},
  ) {
    return this.getTokens().issueTokens(userId, role, opts);
  }
}
