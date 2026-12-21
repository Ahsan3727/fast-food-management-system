import { Injectable, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface CachedRiderLocation {
  lat: number;
  lng: number;
  ts: number;
}

const LOCATION_TTL_MS = 60_000;

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis;
  /** In-memory fallback when Redis is absent so live tracking & fleet map still work locally. */
  private memoryLocations = new Map<string, CachedRiderLocation>();

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const url = this.config.get<string>('REDIS_URL');
    if (!url) {
      this.logger.warn('REDIS_URL not set — using in-memory fallback for ephemeral GPS');
      return;
    }
    this.client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 3 });
    this.client.on('connect', () => this.logger.log('Redis connected'));
    this.client.on('error', (e) => this.logger.error(`Redis error: ${e.message}`));
    this.client.connect().catch(() => { /* handled by error event */ });
  }

  async onModuleDestroy() {
    if (this.client) await this.client.quit();
  }

  get isReady(): boolean {
    return !!this.client && this.client.status === 'ready';
  }

  getClient(): Redis | null {
    return this.client ?? null;
  }

  // ── Rider location (live GPS, ephemeral) ───────────────
  async setRiderLocation(riderId: string, lat: number, lng: number): Promise<void> {
    const entry: CachedRiderLocation = { lat, lng, ts: Date.now() };
    this.memoryLocations.set(riderId, entry);
    if (!this.isReady) return;
    await this.client.setex(`rider:loc:${riderId}`, 60, JSON.stringify(entry));
  }

  async getRiderLocation(riderId: string): Promise<CachedRiderLocation | null> {
    if (this.isReady) {
      const raw = await this.client.get(`rider:loc:${riderId}`);
      return raw ? JSON.parse(raw) : null;
    }
    const local = this.memoryLocations.get(riderId);
    if (!local) return null;
    if (Date.now() - local.ts > LOCATION_TTL_MS) {
      this.memoryLocations.delete(riderId);
      return null;
    }
    return local;
  }

  async getRiderLocations(riderIds: string[]): Promise<Map<string, CachedRiderLocation>> {
    const result = new Map<string, CachedRiderLocation>();
    if (riderIds.length === 0) return result;

    if (this.isReady) {
      const keys = riderIds.map((id) => `rider:loc:${id}`);
      const values = await this.client.mget(...keys);
      riderIds.forEach((id, idx) => {
        const raw = values[idx];
        if (!raw) return;
        try {
          result.set(id, JSON.parse(raw));
        } catch {
          // ignore malformed cache entry
        }
      });
      return result;
    }

    const now = Date.now();
    for (const id of riderIds) {
      const local = this.memoryLocations.get(id);
      if (!local) continue;
      if (now - local.ts > LOCATION_TTL_MS) {
        this.memoryLocations.delete(id);
      } else {
        result.set(id, local);
      }
    }
    return result;
  }

  async deleteRiderLocation(riderId: string): Promise<void> {
    this.memoryLocations.delete(riderId);
    if (!this.isReady) return;
    await this.client.del(`rider:loc:${riderId}`);
  }

  // ── Generic helpers ──────────────────────────────────────
  async get(key: string): Promise<string | null> {
    if (!this.isReady) return null;
    return this.client.get(key);
  }

  async setex(key: string, ttlSeconds: number, value: string): Promise<void> {
    if (!this.isReady) return;
    await this.client.setex(key, ttlSeconds, value);
  }

  async del(key: string): Promise<void> {
    if (!this.isReady) return;
    await this.client.del(key);
  }

  async incr(key: string): Promise<number> {
    if (!this.isReady) return 0;
    return this.client.incr(key);
  }
}
