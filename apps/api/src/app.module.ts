import path from 'node:path';
import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerStorage } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bullmq';
import Joi from 'joi';
import Redis from 'ioredis';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mongoSanitize = require('express-mongo-sanitize');

import { HttpThrottlerGuard } from './common/http-throttler.guard';
import { SessionScopeGuard } from './common/guards/session-scope.guard';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { MenuModule } from './modules/menu/menu.module';
import { OrdersModule } from './modules/orders/orders.module';
import { RidersModule } from './modules/riders/riders.module';
import { PromosModule } from './modules/promos/promos.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RealtimeModule } from './realtime/realtime.module';
import { HealthModule } from './modules/health/health.module';
import { AppConfigModule } from './modules/app-config/app-config.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { RedisModule } from './redis/redis.module';
import { JobsModule } from './jobs/jobs.module';
import { AuditModule } from './modules/audit/audit.module';
import { AbuseModule } from './common/abuse/abuse.module';
import { MetricsModule } from './common/metrics/metrics.module';

/** Lightweight Redis-backed ThrottlerStorage when REDIS_URL is set (PF-09). */
class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly fallback = new Map<string, { totalHits: number; expiresAt: number }>();

  constructor(private readonly redis: Redis | null) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ) {
    const storeKey = `throttle:${throttlerName}:${key}`;
    if (this.redis && this.redis.status === 'ready') {
      try {
        const tx = this.redis.multi();
        tx.incr(storeKey);
        tx.pttl(storeKey);
        const res = await tx.exec();
        const totalHits = Number(res?.[0]?.[1] ?? 1);
        let timeToExpire = Number(res?.[1]?.[1] ?? -1);
        if (timeToExpire < 0) {
          await this.redis.pexpire(storeKey, ttl);
          timeToExpire = ttl;
        }
        const isBlocked = blockDuration > 0 && totalHits > limit;
        if (isBlocked) {
          await this.redis.pexpire(storeKey, blockDuration);
        }
        return {
          totalHits,
          timeToExpire,
          isBlocked,
          timeToBlockExpire: isBlocked ? blockDuration : 0,
        };
      } catch {
        // fall through to in-process map on transient Redis glitch
      }
    }

    const now = Date.now();
    const cur = this.fallback.get(storeKey);
    const active = cur && cur.expiresAt > now ? cur : { totalHits: 0, expiresAt: now + ttl };
    active.totalHits += 1;
    this.fallback.set(storeKey, active);
    if (this.fallback.size > 5000) {
      for (const [k, v] of this.fallback.entries()) {
        if (v.expiresAt <= now) this.fallback.delete(k);
      }
    }
    return {
      totalHits: active.totalHits,
      timeToExpire: Math.max(0, active.expiresAt - now),
      isBlocked: false,
      timeToBlockExpire: 0,
    };
  }
}

@Module({
  imports: [
    // ── Config with validation + explicit env path resolution (ST-05) ──
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(__dirname, '../../.env'),
        path.resolve(process.cwd(), 'apps/api/.env'),
        '.env',
      ],
      validationSchema: Joi.object({
        PORT: Joi.number().default(5000),
        NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
        MONGO_URI: Joi.string().required(),
        JWT_SECRET: Joi.string().min(48).required(),
        JWT_REFRESH_SECRET: Joi.string().min(48).required(),
        JWT_EXPIRES_IN: Joi.string().default('15m'),
        JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
        SETTLEMENT_QR_SECRET: Joi.string().min(32).optional(),
        SETTLEMENT_QR_SECRET_PREVIOUS: Joi.string().min(32).optional(),
        OTP_PEPPER_SECRET: Joi.string().min(16).optional(),
        CUSTOMER_OTP_MODE: Joi.string().valid('off', 'returning_only', 'always').default('returning_only'),
        ORDERING_PAUSED: Joi.string().valid('true', 'false').default('false'),
        SENTRY_DSN: Joi.string().uri().optional().allow(''),
        CAPTCHA_SECRET: Joi.string().optional().allow(''),
        CORS_ORIGINS: Joi.string().default(
          'http://localhost:5173,http://localhost:5174,http://localhost:5175',
        ),
        REDIS_URL: Joi.string().uri().optional(),
        CLOUDINARY_CLOUD_NAME: Joi.string().optional().default(''),
        CLOUDINARY_API_KEY: Joi.string().optional().default(''),
        CLOUDINARY_API_SECRET: Joi.string().optional().default(''),
        FCM_SERVICE_ACCOUNT_JSON: Joi.string().optional(),
        TWILIO_ACCOUNT_SID: Joi.string().optional().allow(''),
        TWILIO_AUTH_TOKEN: Joi.string().optional().allow(''),
        TWILIO_FROM_NUMBER: Joi.string().optional().allow(''),
        TWILIO_WHATSAPP_FROM: Joi.string().optional().allow(''),
        SMS_WEBHOOK_URL: Joi.string().optional().allow(''),
        SMS_WEBHOOK_SECRET: Joi.string().optional().allow(''),
        REQUIRE_CUSTOMER_OTP: Joi.string().valid('true', 'false').optional(),
        SMART_DISPATCH_ENABLED: Joi.string().valid('true', 'false').optional(),
        ONLINE_PAYMENTS_ENABLED: Joi.string().valid('true', 'false').default('false'),
        EASYPAISA_ENABLED: Joi.string().valid('true', 'false').optional(),
        JAZZCASH_ENABLED: Joi.string().valid('true', 'false').optional(),
        PAYMENT_WEBHOOK_SECRET: Joi.string().optional().allow(''),
        PAYMENT_CHECKOUT_URL: Joi.string().optional().allow(''),
        REFERRAL_BONUS_POINTS: Joi.number().integer().min(0).default(50),
      }),
      validationOptions: { abortEarly: true },
    }),

    // ── MongoDB ────────────────────────────────
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => ({
        uri: cfg.get<string>('MONGO_URI'),
        ...(process.env.OPENAPI_GENERATE === '1'
          ? { lazyConnection: true, serverSelectionTimeoutMS: 250 }
          : {}),
      }),
      inject: [ConfigService],
    }),

    // ── BullMQ (Redis-backed job queues) ───────
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => {
        const redisUrl = cfg.get<string>('REDIS_URL');
        if (!redisUrl) {
          return {
            connection: {
              host: 'localhost',
              port: 6379,
              lazyConnect: true,
              enableOfflineQueue: false,
              maxRetriesPerRequest: 0,
              retryStrategy: () => null,
            },
          };
        }
        return {
          connection: {
            url: redisUrl,
            enableOfflineQueue: false,
            maxRetriesPerRequest: null,
            retryStrategy: (times) => Math.min(times * 3000, 30000),
          },
        };
      },
      inject: [ConfigService],
    }),

    // ── Rate limiting (Redis-backed when configured — PF-09) ──
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => {
        const url = cfg.get<string>('REDIS_URL');
        const redis = url ? new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 2 }) : null;
        if (redis) {
          redis.on('error', () => {});
          redis.connect().catch(() => {});
        }
        return {
          throttlers: [
            { name: 'short', ttl: 1000, limit: 20 },
            { name: 'medium', ttl: 60000, limit: 200 },
          ],
          storage: new RedisThrottlerStorage(redis),
        };
      },
    }),

    // ── Cron jobs ──────────────────────────────
    ScheduleModule.forRoot(),

    // ── Infrastructure ─────────────────────────
    RedisModule,
    AuditModule,
    AbuseModule,
    MetricsModule,
    JobsModule,

    // ── Feature modules ────────────────────────
    AuthModule,
    UsersModule,
    MenuModule,
    OrdersModule,
    RidersModule,
    PromosModule,
    NotificationsModule,
    RealtimeModule,
    HealthModule,
    AppConfigModule,
    UploadsModule,
    PaymentsModule,
  ],
  providers: [
    // Guard order matters: throttle -> JWT auth (populates req.user) -> limited session scope
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: SessionScopeGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(mongoSanitize()).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
