"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var RedisService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RedisService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const ioredis_1 = __importDefault(require("ioredis"));
const LOCATION_TTL_MS = 60_000;
let RedisService = RedisService_1 = class RedisService {
    config;
    logger = new common_1.Logger(RedisService_1.name);
    client;
    /** In-memory fallback when Redis is absent so live tracking & fleet map still work locally. */
    memoryLocations = new Map();
    constructor(config) {
        this.config = config;
    }
    onModuleInit() {
        const url = this.config.get('REDIS_URL');
        if (!url) {
            this.logger.warn('REDIS_URL not set — using in-memory fallback for ephemeral GPS');
            return;
        }
        this.client = new ioredis_1.default(url, { lazyConnect: true, maxRetriesPerRequest: 3 });
        this.client.on('connect', () => this.logger.log('Redis connected'));
        this.client.on('error', (e) => this.logger.error(`Redis error: ${e.message}`));
        this.client.connect().catch(() => { });
    }
    async onModuleDestroy() {
        if (this.client)
            await this.client.quit();
    }
    get isReady() {
        return !!this.client && this.client.status === 'ready';
    }
    getClient() {
        return this.client ?? null;
    }
    // ── Rider location (live GPS, ephemeral) ───────────────
    async setRiderLocation(riderId, lat, lng) {
        const entry = { lat, lng, ts: Date.now() };
        this.memoryLocations.set(riderId, entry);
        if (!this.isReady)
            return;
        await this.client.setex(`rider:loc:${riderId}`, 60, JSON.stringify(entry));
    }
    async getRiderLocation(riderId) {
        if (this.isReady) {
            const raw = await this.client.get(`rider:loc:${riderId}`);
            return raw ? JSON.parse(raw) : null;
        }
        const local = this.memoryLocations.get(riderId);
        if (!local)
            return null;
        if (Date.now() - local.ts > LOCATION_TTL_MS) {
            this.memoryLocations.delete(riderId);
            return null;
        }
        return local;
    }
    async getRiderLocations(riderIds) {
        const result = new Map();
        if (riderIds.length === 0)
            return result;
        if (this.isReady) {
            const keys = riderIds.map((id) => `rider:loc:${id}`);
            const values = await this.client.mget(...keys);
            riderIds.forEach((id, idx) => {
                const raw = values[idx];
                if (!raw)
                    return;
                try {
                    result.set(id, JSON.parse(raw));
                }
                catch {
                    // ignore malformed cache entry
                }
            });
            return result;
        }
        const now = Date.now();
        for (const id of riderIds) {
            const local = this.memoryLocations.get(id);
            if (!local)
                continue;
            if (now - local.ts > LOCATION_TTL_MS) {
                this.memoryLocations.delete(id);
            }
            else {
                result.set(id, local);
            }
        }
        return result;
    }
    async deleteRiderLocation(riderId) {
        this.memoryLocations.delete(riderId);
        if (!this.isReady)
            return;
        await this.client.del(`rider:loc:${riderId}`);
    }
    // ── Generic helpers ──────────────────────────────────────
    async get(key) {
        if (!this.isReady)
            return null;
        return this.client.get(key);
    }
    async setex(key, ttlSeconds, value) {
        if (!this.isReady)
            return;
        await this.client.setex(key, ttlSeconds, value);
    }
    async del(key) {
        if (!this.isReady)
            return;
        await this.client.del(key);
    }
    async incr(key) {
        if (!this.isReady)
            return 0;
        return this.client.incr(key);
    }
};
exports.RedisService = RedisService;
exports.RedisService = RedisService = RedisService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], RedisService);
//# sourceMappingURL=redis.service.js.map