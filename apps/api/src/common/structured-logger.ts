import { ConsoleLogger, LoggerService } from '@nestjs/common';

const REDACT_KEYS = /(password|token|secret|otp|pin|authorization|code|hash)/i;

export function redactLogObject(input: unknown, depth = 0): unknown {
  if (depth > 4 || input == null || typeof input !== 'object') return input;
  if (Array.isArray(input)) return input.map((v) => redactLogObject(v, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    out[k] = REDACT_KEYS.test(k) ? '[REDACTED]' : redactLogObject(v, depth + 1);
  }
  return out;
}

/**
 * Structured JSON logger for production (`SEC-04`) with automatic secret redaction.
 * Falls back to readable ConsoleLogger locally and stays concise in test mode.
 */
export class StructuredLogger extends ConsoleLogger implements LoggerService {
  private readonly jsonMode = process.env.NODE_ENV === 'production';

  private emitJson(level: string, message: unknown, context?: string, extra?: Record<string, unknown>) {
    const record = {
      ts: new Date().toISOString(),
      level,
      ...(context ? { context } : {}),
      msg: typeof message === 'string' ? message : redactLogObject(message),
      ...(extra ? (redactLogObject(extra) as Record<string, unknown>) : {}),
    };
    process.stdout.write(`${JSON.stringify(record)}\n`);
  }

  override log(message: unknown, context?: string) {
    if (this.jsonMode) return this.emitJson('info', message, context);
    super.log(message, context);
  }

  override warn(message: unknown, context?: string) {
    if (this.jsonMode) return this.emitJson('warn', message, context);
    super.warn(message, context);
  }

  override error(message: unknown, trace?: string, context?: string) {
    if (this.jsonMode) return this.emitJson('error', message, context, trace ? { trace } : undefined);
    super.error(message, trace, context);
  }
}
