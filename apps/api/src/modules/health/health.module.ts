import { Module, Controller, Get, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { RedisService } from '../../redis/redis.service';
import { Public } from '../auth/decorators/public.decorator';

@Controller('health')
class HealthController {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @Optional() private readonly redis?: RedisService,
  ) {}

  @Get()
  @Public()
  check() {
    const dbReady = this.connection?.readyState === 1;
    const redisStatus = this.redis?.isReady
      ? 'connected'
      : process.env.REDIS_URL
        ? 'degraded'
        : 'disabled';
    const payload = {
      status: dbReady ? (redisStatus === 'degraded' ? 'degraded' : 'ok') : 'error',
      db: dbReady ? 'connected' : 'disconnected',
      redis: redisStatus,
      timestamp: new Date().toISOString(),
    };

    if (!dbReady) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
