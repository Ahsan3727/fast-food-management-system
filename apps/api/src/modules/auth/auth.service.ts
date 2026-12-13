import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash, randomInt } from 'crypto';
import argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';
import { UsersService } from '../users/users.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { RefreshToken, RefreshTokenDocument } from './refresh-token.schema';
import { PhoneOtp, PhoneOtpDocument } from './phone-otp.schema';
import { Role } from '@fastfood/shared-types';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private config: ConfigService,
    @InjectModel(RefreshToken.name)
    private refreshTokenModel: Model<RefreshTokenDocument>,
    @InjectModel(PhoneOtp.name)
    private phoneOtpModel: Model<PhoneOtpDocument>,
  ) {}

  // ── Register (Staff / General) ──────────────────────────
  async register(name: string, phone: string, password: string, email?: string) {
    const existing = await this.usersService.findByPhone(phone);
    if (existing) throw new BadRequestException('Phone already registered');

    const hash = await argon2.hash(password);
    const user = await this.usersService.create({
      name,
      phone,
      email,
      password: hash,
      role: Role.CUSTOMER,
    });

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

  // ── Login (Staff / Rider / Admin with password) ────────
  async login(identifier: string, password: string) {
    const user =
      identifier.includes('@')
        ? await this.usersService.findByEmail(identifier)
        : await this.usersService.findByPhone(identifier);

    if (!user) throw new UnauthorizedException('Invalid credentials');
    if (user.isSuspended) throw new ForbiddenException('Account suspended');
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

  // ── Phone OTP: Request ──────────────────────────────────
  async requestOtp(phone: string) {
    const cleanPhone = phone.trim();
    if (!cleanPhone || cleanPhone.length < 7) {
      throw new BadRequestException('A valid phone number is required');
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

    // Generate secure 6-digit code: 100000 to 999999
    const code = randomInt(100000, 1000000).toString();
    const codeHash = createHash('sha256').update(code).digest('hex');
    const expiresAt = new Date(now + 5 * 60 * 1000); // 5-minute code lifetime
    const hourlyCount = windowActive ? existingOtp!.hourlyCount + 1 : 1;
    const hourlyWindowStart = windowActive ? existingOtp!.hourlyWindowStart : new Date(now);
    const rateLimitExpiresAt = windowActive && existingOtp!.rateLimitExpiresAt
      ? existingOtp!.rateLimitExpiresAt
      : new Date(now + ONE_HOUR_MS);

    const record = await this.phoneOtpModel.findOneAndUpdate(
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

    try {
      await this.dispatchOtpSms(cleanPhone, code);
    } catch (err) {
      if (record?._id) {
        await this.phoneOtpModel.updateOne({ _id: record._id }, { $unset: { codeHash: 1 } });
      }
      throw err;
    }

    return {
      success: true,
      message: 'Verification code sent',
      cooldownSeconds: 60,
    };
  }

  private async dispatchOtpSms(phone: string, code: string): Promise<void> {
    const twilioSid = this.config.get<string>('TWILIO_ACCOUNT_SID');
    const twilioToken = this.config.get<string>('TWILIO_AUTH_TOKEN');
    const twilioFrom = this.config.get<string>('TWILIO_FROM_NUMBER');
    const webhookUrl = this.config.get<string>('SMS_WEBHOOK_URL');
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    const allowDevLog = this.config.get<string>('ALLOW_DEV_OTP_LOG') === 'true';

    const message = `Your FastFood verification code is ${code}. It expires in 5 minutes.`;

    if (twilioSid && twilioToken && twilioFrom) {
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const body = new URLSearchParams({ To: phone, From: twilioFrom, Body: message });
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
        this.logger.error(`Twilio SMS failed (${res.status}): ${text}`);
        throw new ServiceUnavailableException('Unable to send verification SMS. Please try again later.');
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
        throw new ServiceUnavailableException('Unable to send verification SMS. Please try again later.');
      }
      return;
    }

    if (!isProd) {
      this.logger.warn(`[AUTH OTP] SMS verification code for ${phone}: ${code}`);
      return;
    }

    if (allowDevLog) {
      this.logger.error('ALLOW_DEV_OTP_LOG is ignored in production. Configure Twilio or SMS_WEBHOOK_URL.');
    }
    this.logger.error('No SMS provider configured (set TWILIO_* or SMS_WEBHOOK_URL)');
    throw new ServiceUnavailableException('SMS verification service is currently unavailable.');
  }

  // ── Phone OTP: Verify ───────────────────────────────────
  async verifyOtp(phone: string, code: string, name?: string) {
    const cleanPhone = phone.trim();
    const cleanCode = code.trim();

    if (!cleanPhone || !cleanCode) {
      throw new BadRequestException('Phone number and verification code are required');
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
      {
        $unset: { codeHash: 1 },
        $set: { attempts: 0 },
      },
      { new: true },
    );

    if (!matched) {
      const bumped = await this.phoneOtpModel.findOneAndUpdate(
        {
          _id: otpRecord._id,
          codeHash: otpRecord.codeHash,
          attempts: { $lt: 5 },
        },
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

    // Find or create customer user
    let user = await this.usersService.findByPhone(cleanPhone);
    if (user) {
      if (user.role !== Role.CUSTOMER || user.isSuspended) {
        throw new ForbiddenException('This phone number cannot be used for customer checkout');
      }
    } else {
      user = await this.usersService.create({
        name: name?.trim() || 'Customer',
        phone: cleanPhone,
        role: Role.CUSTOMER,
      });
    }

    const tokens = await this.issueTokens(user._id.toString(), user.role);
    return {
      ...tokens,
      user: {
        _id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        role: user.role,
      },
    };
  }

  // ── Refresh Token Rotation ─────────────────────────────
  async refresh(oldToken: string) {
    // Atomic rotation: exactly one concurrent refresh can consume the token.
    // The old read-then-delete version let two parallel requests both mint new
    // refresh tokens from the same token.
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
    if (user.isSuspended) {
      await this.refreshTokenModel.deleteMany({ userId: user._id.toString() }).exec();
      throw new ForbiddenException('Account suspended');
    }

    return this.issueTokens(user._id.toString(), user.role);
  }

  // ── Logout ─────────────────────────────────────────────
  async logout(userId: string) {
    await this.refreshTokenModel.deleteMany({ userId }).exec();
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
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await new this.refreshTokenModel({ userId, tokenHash: hash, expiresAt }).save();

    return { accessToken, refreshToken };
  }

  // Use fast SHA-256 for refresh token hashing (not argon2 — that's for passwords)
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
