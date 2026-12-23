import { Global, MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MetricsController, SloMetricsService } from './slo-metrics.service';

export { MetricsController, SloMetricsService, computeSloSummary } from './slo-metrics.service';

@Global()
@Module({
  providers: [SloMetricsService],
  controllers: [MetricsController],
  exports: [SloMetricsService],
})
export class MetricsModule implements NestModule {
  constructor(private readonly sloMetrics: SloMetricsService) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        const start = Date.now();
        res.on('finish', () => {
          this.sloMetrics.recordHttpRequest(res.statusCode || 200, Date.now() - start);
        });
        next();
      })
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
