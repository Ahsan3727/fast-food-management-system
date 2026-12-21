import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
export interface CachedRiderLocation {
    lat: number;
    lng: number;
    ts: number;
}
export declare class RedisService implements OnModuleInit, OnModuleDestroy {
    private readonly config;
    private readonly logger;
    private client;
    /** In-memory fallback when Redis is absent so live tracking & fleet map still work locally. */
    private memoryLocations;
    constructor(config: ConfigService);
    onModuleInit(): void;
    onModuleDestroy(): Promise<void>;
    get isReady(): boolean;
    getClient(): Redis | null;
    setRiderLocation(riderId: string, lat: number, lng: number): Promise<void>;
    getRiderLocation(riderId: string): Promise<CachedRiderLocation | null>;
    getRiderLocations(riderIds: string[]): Promise<Map<string, CachedRiderLocation>>;
    deleteRiderLocation(riderId: string): Promise<void>;
    get(key: string): Promise<string | null>;
    setex(key: string, ttlSeconds: number, value: string): Promise<void>;
    del(key: string): Promise<void>;
    incr(key: string): Promise<number>;
}
//# sourceMappingURL=redis.service.d.ts.map