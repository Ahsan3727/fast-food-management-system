import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  Logger,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash, randomInt } from 'crypto';
import argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Role } from '@fastfood/shared-types';
import { normalizePakistaniPhone } from '@fastfood/utils';
import { UsersService } from '../users/users.service';
import { RefreshToken, RefreshTokenDocument } from './refresh-token.schema';
import { PhoneOtp, PhoneOtpDocument } from './phone-otp.schema';
import { AppConfigService } from '../app-config/app-config.module';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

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
  ) {}

  // ── Login (Staff / Rider / Admin with password) ────────
  async login(identifier: string, password: string) {
    const trimmed = identifier.trim();
    const user = trimmed.includes('@')
      ? await this.usersService.findByEmail(trimmed.toLowerCase())
      : await this.usersService.findByPhone(trimmed);

    if (!user) throw new UnauthorizedException('Invalid credentials');
    if (user.isSuspended || user.isActive === false) {
      throw new ForbiddenException('Account suspended or inactive');
    }
    if (!user.password) throw new UnauthorizedException('Invalid credentials');

    const valid = await argon2.verify(user.password, password);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    const tokens = await this.issueTokens(user._id.toString(), user.role);
    return {
      ...tokens,
      user: {
        _id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
      },
    };
  }

  // ── Customer guest sign-in (fallback when SMS/WhatsApp OTP is not configured) ──
  async guestSignIn(phone: string, name?: string) {
    if (this.appConfig?.isOtpRequired()) {
      throw new ForbiddenException('Phone OTP verification is required to sign in');
    }

    const cleanPhone = normalizePakistaniPhone(phone);
    if (!cleanPhone || cleanPhone.length < 7) {
      throw new BadRequestException('A valid phone number is required');
    }

    if (typeof this.usersService.isPhoneBlocked === 'function') {
      const blocked = await this.usersService.isPhoneBlocked(cleanPhone);
      if (blocked) {
        throw new ForbiddenException('This phone number has been blocked from ordering');
      }
    }

    const user = await this.findOrCreateCustomer(cleanPhone, name, false);
    const tokens = await this.issueTokens(user._id.toString(), user.role);
    return {
      ...tokens,
      user: {
        _id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        role: user.role,
        loyaltyPointsBalance: user.loyaltyPointsBalance ?? 0,
      },
    };
  }

  // ── Phone OTP: Request (Twilio SMS / WhatsApp or SMS Webhook) ──
  async requestOtp(phone: string) {
    if (!this.phoneOtpModel) {
      throw new ServiceUnavailableException('Phone OTP service is unavailable');
    }
    const cleanPhone = normalizePakistaniPhone(phone);
    if (!cleanPhone || cleanPhone.length < 7) {
      throw new BadRequestException('A valid phone number is required');
    }

    if (typeof this.usersService.isPhoneBlocked === 'function') {
      const blocked = await this.usersService.isPhoneBlocked(cleanPhone);
      if (blocked) {
        throw new ForbiddenException('This phone number has been blocked from ordering');
      }
    }

    const existingUser = await this.usersService.findByPhone(cleanPhone);
    if (existingUser && (existingUser.role !== Role.CUSTOMER || existingUser.isSuspended || existingUser.isActive === false)) {
      throw new ForbiddenException('This phone number cannot be used for customer checkout');
    }

    const existingOtp = await this.phoneOtpModel.findOne({ phone: cleanPhone }).exec();
    const now = Date.now();
    const ONE_HOUR_MS = 3_600_000;

    if (existingOtp) {
      const msSinceLast = now - new Date(existingOtp.lastSentAt).getTime();
      if (msSinceLast < 60_000) {
        const remainingSec = Math.ceil((60_000 - msSinceLast) / 1000);
        throw new BadRequestException(`Please wait ${remainingSec} seconds before requesting a new code`);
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
    const codeHash = createHash('sha256').update(code).digest('hex');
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

  private async dispatchOtpMessage(phone: string, code: string): Promise<void> {
    const twilioSid = this.config.get<string>('TWILIO_ACCOUNT_SID');
    const twilioToken = this.config.get<string>('TWILIO_AUTH_TOKEN');
    const twilioWaFrom = this.config.get<string>('TWILIO_WHATSAPP_FROM');
    const twilioSmsFrom = this.config.get<string>('TWILIO_FROM_NUMBER');
    const webhookUrl = this.config.get<string>('SMS_WEBHOOK_URL');
    const isProd = this.config.get<string>('NODE_ENV') === 'production';

    const message = `Your FastFood verification code is ${code}. It expires in 5 minutes.`;

    if (twilioSid && twilioToken && (twilioWaFrom || twilioSmsFrom)) {
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const useWhatsApp = Boolean(twilioWaFrom);
      const from = useWhatsApp
        ? twilioWaFrom!.startsWith('whatsapp:') ? twilioWaFrom! : `whatsapp:${twilioWaFrom!}`
        : twilioSmsFrom!;
      const to = useWhatsApp ? `whatsapp:${phone}` : phone;
      const body = new URLSearchParams({ To: to, From: from, Body: message });

      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        this.logger.error(`Twilio OTP failed (${res.status}): ${text}`);
        throw new ServiceUnavailableException('Unable to send verification code. Please try again later.');
      }
      return;
    }

    if (webhookUrl) {
      const secret = this.config.get<string>('SMS_WEBHOOK_SECRET');
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        },
        body: JSON.stringify({ phone, code, message }),
      });
      if (!res.ok) {
        this.logger.error(`SMS webhook failed (${res.status})`);
        throw new ServiceUnavailableException('Unable to send verification code. Please try again later.');
      }
      return;
    }

    if (!isProd) {
      this.logger.warn(`[AUTH OTP] Dev verification code for ${phone}: ${code}`);
      return;
    }

    this.logger.error('No SMS/WhatsApp provider configured');
    throw new ServiceUnavailableException('OTP verification service is currently unavailable.');
  }

  // ── Phone OTP: Verify ──────────────────────────────────
  async verifyOtp(phone: string, code: string, name?: string) {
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

    const inputHash = createHash('sha256').update(cleanCode).digest('hex');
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

    const user = await this.findOrCreateCustomer(cleanPhone, name, true);
    const tokens = await this.issueTokens(user._id.toString(), user.role);
    return {
      ...tokens,
      user: {
        _id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        role: user.role,
        loyaltyPointsBalance: user.loyaltyPointsBalance ?? 0,
      },
    };
  }

  private async findOrCreateCustomer(cleanPhone: string, name?: string, allowRename = false) {
    let user = await this.usersService.findByPhone(cleanPhone);
    if (user) {
      if (user.role !== Role.CUSTOMER || user.isSuspended || user.isActive === false) {
        throw new ForbiddenException('This phone number cannot be used for customer checkout');
      }
      const cleanName = name?.trim();
      if (
        allowRename &&
        cleanName &&
        cleanName.length >= 2 &&
        cleanName !== user.name &&
        typeof this.usersService.updateProfile === 'function'
      ) {
        const updated = await this.usersService.updateProfile(user._id.toString(), { name: cleanName });
        if (updated) user = updated;
      }
      return user;
    }

    try {
      return await this.usersService.create({
        name: name?.trim() || 'Customer',
        phone: cleanPhone,
        role: Role.CUSTOMER,
      });
    } catch (err: any) {
      // Handle parallel first-time guest/OTP sign-in race cleanly
      if (err?.code === 11000) {
        const raced = await this.usersService.findByPhone(cleanPhone);
        if (raced) {
          if (raced.role !== Role.CUSTOMER || raced.isSuspended || raced.isActive === false) {
            throw new ForbiddenException('This phone number cannot be used for customer checkout');
          }
          return raced;
        }
      }
      throw err;
    }
  }

  // ── Refresh Token Rotation ─────────────────────────────
  async refresh(oldToken: string) {
    const record = await this.refreshTokenModel
      .findOneAndDelete({
        tokenHash: this.hashToken(oldToken),
        expiresAt: { $gt: new Date() },
      })
      .exec();

    if (!record) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.usersService.findById(record.userId);
    if (user.isSuspended || user.isActive === false) {
      await this.refreshTokenModel.deleteMany({ userId: user._id.toString() }).exec();
      throw new ForbiddenException('Account suspended');
    }

    return this.issueTokens(user._id.toString(), user.role);
  }

  // ── Logout ─────────────────────────────────────────────
  async logout(userId: string) {
    await this.refreshTokenModel.deleteMany({ userId }).exec();
    try {
      const user = await this.usersService.findById(userId);
      if (user.role === Role.RIDER) {
        await this.usersService.setOnlineStatus(userId, false);
        await this.usersService['userModel']?.db?.collection('riders')?.updateOne(
          { userId },
          { $set: { isOnline: false } },
        );
        this.gateway?.syncRiderAvailabilityRoom(userId, false);
      }
    } catch {
      // best effort cleanup on logout
    }
    this.gateway?.disconnectUser(userId);
  }

  // ── Helpers ────────────────────────────────────────────
  async issueTokens(userId: string, role: string) {
    const payload = { sub: userId, role };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: this.config.get('JWT_EXPIRES_IN'),
    });

    const refreshToken = uuidv4();
    const hash = this.hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await new this.refreshTokenModel({ userId, tokenHash: hash, expiresAt }).save();

    return { accessToken, refreshToken };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
