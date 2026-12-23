import { MetricsController, SloMetricsService, computeSloSummary } from './slo-metrics.service';
import { MetricsModule } from './metrics.module';

describe('WP-21 Observability SLOs & Error Budgets', () => {
  it('computes SLO summaries accurately for healthy and breached windows', () => {
    const empty = computeSloSummary('api_availability', 0.999, 0, 0);
    expect(empty.actual).toBe(1);
    expect(empty.breached).toBe(false);
    expect(empty.errorBudgetRemainingRatio).toBe(1);

    const healthy = computeSloSummary('api_availability', 0.999, 1999, 1);
    expect(healthy.breached).toBe(false);
    expect(healthy.burnRate).toBeLessThan(1);
    expect(healthy.errorBudgetRemainingRatio).toBeGreaterThan(0);

    const breached = computeSloSummary('order_create_success', 0.999, 80, 20);
    expect(breached.breached).toBe(true);
    expect(breached.burnRate).toBeGreaterThan(1);
    expect(breached.errorBudgetRemainingRatio).toBe(0);
  });

  it('records HTTP/order/delivery/GPS metrics, exposes Prometheus text, and triggers freeze when budget burns', () => {
    const svc = new SloMetricsService();
    const ctrl = new MetricsController(svc);

    for (let i = 0; i < 10; i += 1) {
      svc.recordHttpRequest(200, 15 + i * 2);
      svc.recordOrderCreate(true);
      svc.recordDeliveryOutcome(true);
      svc.recordTrackingFreshness(5_000);
    }
    expect(ctrl.getSlo().freezeRecommended).toBe(false);
    expect(svc.getSloSnapshot().httpLatencyMs.p95).toBeGreaterThanOrEqual(25);

    svc.recordHttpRequest(503, 250);
    svc.recordOrderCreate(false);
    svc.recordDeliveryOutcome(false);
    svc.recordTrackingFreshness(40_000);

    const degraded = ctrl.getSlo();
    expect(degraded.freezeRecommended).toBe(true);
    const prom = ctrl.getPrometheus();
    expect(prom).toContain('fastfood_http_requests_total 11');
    expect(prom).toContain('fastfood_http_5xx_total 1');
    expect(prom).toContain('fastfood_slo_burn_rate{slo="order_create_success"}');

    svc.reset();
    expect(svc.getSloSnapshot().httpLatencyMs.sampleCount).toBe(0);

    let capturedMw: any;
    const mod = new MetricsModule(svc);
    mod.configure({
      apply: (mw: any) => {
        capturedMw = mw;
        return { forRoutes: jest.fn() };
      },
    } as any);
    const listeners: Record<string, () => void> = {};
    const next = jest.fn();
    capturedMw({}, { statusCode: 502, on: (ev: string, fn: () => void) => (listeners[ev] = fn) }, next);
    expect(next).toHaveBeenCalled();
    listeners.finish?.();
    expect(svc.getSloSnapshot().slos[0].failedEvents).toBe(1);
    expect(svc.getSloSnapshot().httpLatencyMs.sampleCount).toBe(1);
  });
});
