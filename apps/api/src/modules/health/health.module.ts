import { Module, Controller, Get, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { RedisService } from '../../redis/redis.service';

@Controller('health')
class HealthController {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @Optional() private readonly redis?: RedisService,
  ) {}

  @Get()
  check() {
    const dbReady = this.connection?.readyState === 1;
    const payload = {
      status: dbReady ? 'ok' : 'error',
      db: dbReady ? 'connected' : 'disconnected',
      redis: this.redis?.isReady ? 'connected' : 'disabled',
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
