import { ServiceUnavailableException } from '@nestjs/common';
import { HealthModule } from './health.module';

describe('HealthController', () => {
  const HealthController = Reflect.getMetadata('controllers', HealthModule)[0];

  it('returns ok when MongoDB readyState is 1', () => {
    const ctrl = new HealthController({ readyState: 1 } as any, { isReady: true } as any);
    const res = ctrl.check();
    expect(res.status).toBe('ok');
    expect(res.db).toBe('connected');
    expect(res.redis).toBe('connected');
  });

  it('throws 503 ServiceUnavailableException when MongoDB is disconnected', () => {
    const ctrl = new HealthController({ readyState: 0 } as any, { isReady: false } as any);
    expect(() => ctrl.check()).toThrow(ServiceUnavailableException);
  });
});
