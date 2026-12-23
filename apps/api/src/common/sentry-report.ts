import { Logger } from '@nestjs/common';

const logger = new Logger('SentryHook');

/**
 * Lightweight optional Sentry error forwarder (`SEC-04`) when `SENTRY_DSN` is configured.
 * Uses Node built-in `fetch` against Sentry Envelope HTTP endpoint so no extra runtime SDK dependency is required.
 */
export function reportExceptionToSentry(err: unknown, context: { requestId?: string; method?: string; url?: string } = {}): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;

  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/^\//, '');
    const publicKey = parsed.username;
    if (!projectId || !publicKey) return;

    const endpoint = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`;
    const eventId = crypto.randomUUID().replace(/-/g, '');
    const e = err instanceof Error ? err : new Error(String(err));
    const header = JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() });
    const itemHeader = JSON.stringify({ type: 'event' });
    const payload = JSON.stringify({
      event_id: eventId,
      level: 'error',
      platform: 'node',
      environment: process.env.NODE_ENV || 'development',
      exception: { values: [{ type: e.name, value: e.message }] },
      tags: context.requestId ? { request_id: context.requestId } : undefined,
      request: context.url ? { method: context.method, url: context.url } : undefined,
    });

    void fetch(endpoint, {
      method: 'POST',
      headers: {
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=fastfood-api/1.0`,
        'Content-Type': 'application/x-sentry-envelope',
      },
      body: `${header}\n${itemHeader}\n${payload}\n`,
    }).catch(() => {});
  } catch (hookErr: any) {
    logger.debug?.(`Sentry DSN skipped: ${hookErr?.message ?? hookErr}`);
  }
}
