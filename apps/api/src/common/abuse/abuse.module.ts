import {
  BadRequestException,
  ConflictException,
  Global,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Module,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AbuseCounter, AbuseCounterDocument, AbuseCounterSchema } from './abuse.schema';

@Injectable()
export class AbuseService {
  private readonly logger = new Logger(AbuseService.name);

  constructor(
    @InjectModel(AbuseCounter.name) private readonly counterModel: Model<AbuseCounterDocument>,
    @Optional() private readonly config?: ConfigService,
  ) {}

  isOrderingPaused(): boolean {
    const v = this.config?.get<string>('ORDERING_PAUSED') ?? process.env.ORDERING_PAUSED;
    return v === 'true';
  }

  assertOrderingNotPaused(): void {
    if (this.isOrderingPaused()) {
      throw new ServiceUnavailableException(
        'Online ordering is temporarily paused. Please call the restaurant directly for assistance.',
      );
    }
  }

  /**
   * Atomically increments a tumbling-window counter in MongoDB (`abuse_counters`).
   * Rejects when count exceeds `limit` and logs high-volume triggers.
   */
  async incrementAndCheck(
    key: string,
    windowMs: number,
    limit: number,
    message = 'Too many requests. Please wait before trying again.',
  ): Promise<number> {
    const now = Date.now();
    const bucketMs = Math.floor(now / windowMs) * windowMs;
    const windowStart = new Date(bucketMs);
    const expiresAt = new Date(bucketMs + windowMs + 60_000);

    const updated = await this.counterModel
      .findOneAndUpdate(
        { key, windowStart },
        {
          $inc: { count: 1 },
          $setOnInsert: { expiresAt },
        },
        { upsert: true, new: true },
      )
      .lean();

    const count = Number(updated?.count ?? 1);
    if (count > limit) {
      if (count > 50 || count % 10 === 1) {
        this.logger.warn(`Abuse cap exceeded for ${key}: ${count}/${limit}`);
      }
      throw new HttpException(
        { statusCode: HttpStatus.TOO_MANY_REQUESTS, code: 'RATE_LIMIT_EXCEEDED', message },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return count;
  }

  /**
   * Enforce WP-02b durable checkout rate limits (Mongo-backed, survives Redis flushes
   * and client deviceId rotation).
   */
  async checkOrderCreateLimits(opts: {
    ip?: string;
    deviceId?: string;
    contactPhone: string;
    isVerified: boolean;
  }): Promise<void> {
    this.assertOrderingNotPaused();

    if (opts.ip) {
      await this.incrementAndCheck(
        `order:ip:1m:${opts.ip}`,
        60_000,
        5,
        'Too many orders submitted from this network. Please wait a minute.',
      );
      await this.incrementAndCheck(
        `order:ip:1h:${opts.ip}`,
        3_600_000,
        20,
        'Hourly order limit reached from this network.',
      );
      await this.incrementAndCheck(
        `order:ip:24h:${opts.ip}`,
        86_400_000,
        50,
        'Daily order limit reached from this network.',
      );
    }

    if (opts.deviceId) {
      await this.incrementAndCheck(
        `order:device:24h:${opts.deviceId}`,
        86_400_000,
        10,
        'Daily device order limit reached.',
      );
    }

    if (!opts.isVerified && opts.contactPhone) {
      await this.incrementAndCheck(
        `order:phone:24h:${opts.contactPhone}`,
        86_400_000,
        5,
        'Daily unverified order limit reached for this phone number. Verify your number via OTP to place more orders.',
      );
    }
  }

  async checkGuestSignInLimits(ip?: string, captchaToken?: string): Promise<void> {
    if (!ip) return;
    await this.incrementAndCheck(`guest:ip:1m:${ip}`, 60_000, 5);
    await this.incrementAndCheck(`guest:ip:1h:${ip}`, 3_600_000, 20);

    const recent10m = await this.incrementAndCheck(`guest:ip:10m:${ip}`, 600_000, 100);
    const captchaSecret =
      this.config?.get<string>('CAPTCHA_SECRET') ?? process.env.CAPTCHA_SECRET;
    if (recent10m > 3 && captchaSecret) {
      if (!captchaToken?.trim()) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'CAPTCHA_REQUIRED',
          message: 'Please complete the security verification before continuing.',
        });
      }
      const ok = await this.verifyTurnstileOrHcaptcha(captchaSecret, captchaToken, ip);
      if (!ok) {
        throw new BadRequestException('Captcha verification failed. Please try again.');
      }
    }
  }

  async checkOtpRequestLimits(phone: string, ip?: string): Promise<void> {
    if (phone) {
      await this.incrementAndCheck(
        `otp:phone:10m:${phone}`,
        600_000,
        3,
        'Too many verification requests for this phone. Wait a few minutes before retrying.',
      );
      await this.incrementAndCheck(
        `otp:phone:24h:${phone}`,
        86_400_000,
        10,
        'Daily OTP limit reached for this phone number.',
      );
    }
    if (ip) {
      await this.incrementAndCheck(
        `otp:ip:1h:${ip}`,
        3_600_000,
        10,
        'Too many OTP requests from this network.',
      );
    }
  }

  throwPhoneBusy(restaurantPhone: string, activeCount: number): never {
    throw new ConflictException({
      statusCode: 409,
      code: 'PHONE_BUSY',
      canVerify: true,
      restaurantPhone,
      activeCount,
      message:
        'There are already active orders in progress for this phone number. Verify your number to place another order, or call the restaurant for help.',
    });
  }

  private async verifyTurnstileOrHcaptcha(secret: string, token: string, ip?: string): Promise<boolean> {
    try {
      const url =
        (this.config?.get<string>('CAPTCHA_VERIFY_URL') ?? process.env.CAPTCHA_VERIFY_URL) ||
        'https://challenges.cloudflare.com/turnstile/v0/siteverify';
      const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      if (!res.ok) return false;
      const json = (await res.json()) as { success?: boolean };
      return Boolean(json?.success);
    } catch {
      return false;
    }
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: AbuseCounter.name, schema: AbuseCounterSchema }])],
  providers: [AbuseService],
  exports: [AbuseService],
})
export class AbuseModule {}
