"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const common_1 = require("@nestjs/common");
const helmet_1 = __importDefault(require("helmet"));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const compression = require('compression');
const app_module_1 = require("./app.module");
const cors_1 = require("./common/cors");
const all_exceptions_filter_1 = require("./common/all-exceptions.filter");
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule, {
        logger: ['error', 'warn', 'log'],
    });
    const isProduction = process.env.NODE_ENV === 'production';
    // Behind Render's proxy, req.ip is the proxy's address unless we trust its
    // X-Forwarded-For. Without this the per-IP auth limit would count every
    // customer as one client. Set TRUST_PROXY_HOPS to the real number of proxies.
    const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? (isProduction ? 1 : 0));
    if (Number.isInteger(proxyHops) && proxyHops > 0)
        app.set('trust proxy', proxyHops);
    // ── Security headers + input sanitization ────
    app.use((0, helmet_1.default)({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
    app.use(compression());
    // NOTE: Mongo operator sanitization is registered as module middleware in
    // AppModule, because app.use() here runs *before* Nest registers the body
    // parser, so req.body would still be undefined at this point.
    // ── CORS ─────────────────────────────────────
    // Only origins listed in CORS_ORIGINS (plus the Capacitor app origins) are allowed.
    // Requests without an Origin header (mobile native, curl, server-to-server) pass.
    const rawCors = process.env.CORS_ORIGINS ??
        'http://localhost:5173,http://localhost:5174,http://localhost:5175';
    const cors = (0, cors_1.parseCorsOrigins)(rawCors, isProduction);
    if (cors.wildcardIgnored) {
        console.warn('⚠️  CORS_ORIGINS contains "*", which is ignored in production. List exact origins instead.');
    }
    console.log(`CORS allowed origins: ${cors.allowAll ? '* (non-production)' : [...cors.origins].join(', ')}`);
    app.enableCors({
        origin: (origin, callback) => callback(null, (0, cors_1.isOriginAllowed)(origin, cors)),
        credentials: true,
        methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
        exposedHeaders: ['Authorization', 'idempotency-key', 'Idempotency-Key'],
    });
    // ── Global validation pipe ────────────────────
    // whitelist: strips unknown fields (prevents role/price injection)
    // forbidNonWhitelisted: throws on unknown fields
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
    }));
    app.useGlobalFilters(new all_exceptions_filter_1.AllExceptionsFilter());
    // Drain Mongo/Redis/BullMQ connections on SIGTERM instead of dropping them.
    app.enableShutdownHooks();
    // ── API versioning prefix ─────────────────────
    app.setGlobalPrefix('v1');
    const port = Number(process.env.PORT ?? 8080);
    await app.listen(port, '0.0.0.0');
    console.log(`🚀 FastFood API running on http://0.0.0.0:${port}/v1`);
    const secondaryPort = port === 8080 ? 5000 : 8080;
    try {
        const http = await Promise.resolve().then(() => __importStar(require('http')));
        const proxyServer = http.createServer((req, res) => {
            app.getHttpAdapter().getInstance()(req, res);
        });
        proxyServer.listen(secondaryPort, '0.0.0.0', () => {
            console.log(`🚀 Also listening on secondary port ${secondaryPort}`);
        });
        // enableShutdownHooks() closes the primary server. Close this extra listener
        // too, otherwise it keeps the event loop alive and Render has to SIGKILL us.
        for (const signal of ['SIGTERM', 'SIGINT']) {
            process.once(signal, () => proxyServer.close());
        }
    }
    catch {
        // Ignore if secondary port is already in use
    }
}
bootstrap().catch((err) => {
    console.error('❌ Failed to start FastFood API:', err);
    process.exit(1);
});
//# sourceMappingURL=main.js.map