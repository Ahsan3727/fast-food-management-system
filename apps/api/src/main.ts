import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const compression = require('compression');
import { AppModule } from './app.module';
import { isOriginAllowed, parseCorsOrigins } from './common/cors';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { StructuredLogger } from './common/structured-logger';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

async function bootstrap() {
  const logger = new StructuredLogger();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
  });

  const isProduction = process.env.NODE_ENV === 'production';

  // Behind Render's proxy, req.ip is the proxy's address unless we trust its
  // X-Forwarded-For. Without this the per-IP auth limit would count every
  // customer as one client. Set TRUST_PROXY_HOPS to the real number of proxies.
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? (isProduction ? 1 : 0));
  if (Number.isInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);

  // ── Security headers + input sanitization ────
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  // NOTE: Mongo operator sanitization is registered as module middleware in
  // AppModule, because app.use() here runs *before* Nest registers the body
  // parser, so req.body would still be undefined at this point.

  // ── CORS ─────────────────────────────────────
  // Only origins listed in CORS_ORIGINS (plus the Capacitor app origins) are allowed.
  // Requests without an Origin header (mobile native, curl, server-to-server) pass.
  const rawCors =
    process.env.CORS_ORIGINS ??
    'http://localhost:5173,http://localhost:5174,http://localhost:5175';
  const cors = parseCorsOrigins(rawCors, isProduction);
  if (cors.wildcardIgnored) {
    console.warn('⚠️  CORS_ORIGINS contains "*", which is ignored in production. List exact origins instead.');
  }
  console.log(`CORS allowed origins: ${cors.allowAll ? '* (non-production)' : [...cors.origins].join(', ')}`);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    const reqId = typeof incoming === 'string' && incoming.trim() ? incoming.trim() : uuidv4();
    (req as any).requestId = reqId;
    res.setHeader('X-Request-Id', reqId);
    next();
  });

  app.enableCors({
    origin: (origin, callback) => callback(null, isOriginAllowed(origin, cors)),
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    exposedHeaders: ['Authorization', 'idempotency-key', 'Idempotency-Key', 'X-Request-Id'],
  });

  // ── Global validation pipe ────────────────────
  // whitelist: strips unknown fields (prevents role/price injection)
  // forbidNonWhitelisted: throws on unknown fields
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());

  // Drain Mongo/Redis/BullMQ connections on SIGTERM instead of dropping them.
  app.enableShutdownHooks();

  // ── API versioning prefix & OpenAPI docs ──────
  app.setGlobalPrefix('v1');

  if (!isProduction) {
    const swaggerCfg = new DocumentBuilder()
      .setTitle('FastFood Platform API')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const doc = SwaggerModule.createDocument(app, swaggerCfg);
    SwaggerModule.setup('api-docs', app, doc);
  }

  // Single HTTP port only (PF-14: remove secondary listener proxy)
  const port = Number(process.env.PORT ?? 8080);
  await app.listen(port, '0.0.0.0');
  console.log(`FastFood API running on http://0.0.0.0:${port}/v1`);
}

bootstrap().catch((err) => {
  console.error('Failed to start FastFood API:', err);
  process.exit(1);
});
