import { Controller, Get, Header, Injectable, UseGuards } from '@nestjs/common';
import { Role } from '@fastfood/shared-types';
import { Roles } from '../../modules/auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../modules/auth/guards/roles.guard';

export interface SloTargetSummary {
  name: string;
  target: number;
  actual: number;
  totalEvents: number;
  failedEvents: number;
  errorBudgetRemainingRatio: number;
  burnRate: number;
  breached: boolean;
}

export interface SloSnapshot {
  generatedAt: string;
  windowMinutes: number;
  freezeRecommended: boolean;
  slos: SloTargetSummary[];
  httpLatencyMs: { p50: number; p95: number; sampleCount: number };
}

interface CounterState {
  httpTotal: number;
  http5xx: number;
  orderCreateSuccess: number;
  orderCreateFailure: number;
  deliveryCompleted: number;
  deliveryFailed: number;
  gpsUpdatesFresh: number;
  gpsUpdatesTotal: number;
  latenciesMs: number[];
}

const MAX_LATENCY_SAMPLES = 500;

export function computeSloSummary(
  name: string,
  target: number,
  successes: number,
  failures: number,
): SloTargetSummary {
  const totalEvents = successes + failures;
  const actual = totalEvents === 0 ? 1 : successes / totalEvents;
  const allowedErrorRate = Math.max(1e-6, 1 - target);
  const actualErrorRate = totalEvents === 0 ? 0 : failures / totalEvents;
  const burnRate = actualErrorRate / allowedErrorRate;
  const errorBudgetRemainingRatio = Math.max(0, Math.min(1, 1 - burnRate));
  return {
    name,
    target,
    actual: Number(actual.toFixed(6)),
    totalEvents,
    failedEvents: failures,
    errorBudgetRemainingRatio: Number(errorBudgetRemainingRatio.toFixed(4)),
    burnRate: Number(burnRate.toFixed(2)),
    breached: totalEvents > 0 && actual < target,
  };
}

@Injectable()
export class SloMetricsService {
  private readonly startedAt = Date.now();
  private state: CounterState = {
    httpTotal: 0,
    http5xx: 0,
    orderCreateSuccess: 0,
    orderCreateFailure: 0,
    deliveryCompleted: 0,
    deliveryFailed: 0,
    gpsUpdatesFresh: 0,
    gpsUpdatesTotal: 0,
    latenciesMs: [],
  };

  recordHttpRequest(statusCode: number, durationMs: number): void {
    this.state.httpTotal += 1;
    if (statusCode >= 500) this.state.http5xx += 1;
    if (Number.isFinite(durationMs) && durationMs >= 0) {
      this.state.latenciesMs.push(durationMs);
      if (this.state.latenciesMs.length > MAX_LATENCY_SAMPLES) {
        this.state.latenciesMs.shift();
      }
    }
  }

  recordOrderCreate(ok: boolean): void {
    if (ok) this.state.orderCreateSuccess += 1;
    else this.state.orderCreateFailure += 1;
  }

  recordDeliveryOutcome(delivered: boolean): void {
    if (delivered) this.state.deliveryCompleted += 1;
    else this.state.deliveryFailed += 1;
  }

  recordTrackingFreshness(ageMs: number): void {
    this.state.gpsUpdatesTotal += 1;
    if (Number.isFinite(ageMs) && ageMs <= 15_000) {
      this.state.gpsUpdatesFresh += 1;
    }
  }

  private percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
    return Number(sorted[idx].toFixed(1));
  }

  getSloSnapshot(): SloSnapshot {
    const httpSuccess = Math.max(0, this.state.httpTotal - this.state.http5xx);
    const slos = [
      computeSloSummary('api_availability', 0.999, httpSuccess, this.state.http5xx),
      computeSloSummary(
        'order_create_success',
        0.999,
        this.state.orderCreateSuccess,
        this.state.orderCreateFailure,
      ),
      computeSloSummary(
        'delivery_completion',
        0.999,
        this.state.deliveryCompleted,
        this.state.deliveryFailed,
      ),
      computeSloSummary(
        'tracking_freshness',
        0.995,
        this.state.gpsUpdatesFresh,
        Math.max(0, this.state.gpsUpdatesTotal - this.state.gpsUpdatesFresh),
      ),
    ];

    const sortedLatencies = [...this.state.latenciesMs].sort((a, b) => a - b);
    return {
      generatedAt: new Date().toISOString(),
      windowMinutes: Math.max(1, Math.round((Date.now() - this.startedAt) / 60_000)),
      freezeRecommended: slos.some((s) => s.burnRate >= 1 && s.totalEvents >= 10),
      slos,
      httpLatencyMs: {
        p50: this.percentile(sortedLatencies, 0.5),
        p95: this.percentile(sortedLatencies, 0.95),
        sampleCount: sortedLatencies.length,
      },
    };
  }

  renderPrometheusText(): string {
    const snap = this.getSloSnapshot();
    const lines = [
      '# HELP fastfood_http_requests_total Total HTTP requests recorded',
      '# TYPE fastfood_http_requests_total counter',
      `fastfood_http_requests_total ${this.state.httpTotal}`,
      '# HELP fastfood_http_5xx_total Total HTTP 5xx responses',
      '# TYPE fastfood_http_5xx_total counter',
      `fastfood_http_5xx_total ${this.state.http5xx}`,
      '# HELP fastfood_slo_burn_rate Current SLO error budget burn rate',
      '# TYPE fastfood_slo_burn_rate gauge',
      ...snap.slos.map((s) => `fastfood_slo_burn_rate{slo="${s.name}"} ${s.burnRate}`),
      '# HELP fastfood_http_latency_p95_ms Recent HTTP p95 latency in milliseconds',
      '# TYPE fastfood_http_latency_p95_ms gauge',
      `fastfood_http_latency_p95_ms ${snap.httpLatencyMs.p95}`,
    ];
    return `${lines.join('\n')}\n`;
  }

  reset(): void {
    this.state = {
      httpTotal: 0,
      http5xx: 0,
      orderCreateSuccess: 0,
      orderCreateFailure: 0,
      deliveryCompleted: 0,
      deliveryFailed: 0,
      gpsUpdatesFresh: 0,
      gpsUpdatesTotal: 0,
      latenciesMs: [],
    };
  }
}

@Controller('metrics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class MetricsController {
  constructor(private readonly sloMetrics: SloMetricsService) {}

  @Get('slo')
  getSlo() {
    return this.sloMetrics.getSloSnapshot();
  }

  @Get('prometheus')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  getPrometheus() {
    return this.sloMetrics.renderPrometheusText();
  }
}
