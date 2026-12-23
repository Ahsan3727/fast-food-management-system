import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { reportExceptionToSentry } from './sentry-report';

/**
 * Keeps Nest's normal HttpException response shape, but maps the two Mongo
 * error types that otherwise leak as raw 500s into correct client errors.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    // WebSocket/RPC contexts have no HTTP response. Log and stop: writing an
    // HTTP response here would crash the socket connection.
    if (host.getType() !== 'http') {
      this.logger.error(
        `Non-HTTP exception: ${exception instanceof Error ? exception.message : String(exception)}`,
      );
      return;
    }

    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<{ requestId?: string; method?: string; url?: string }>();
    const requestId = req?.requestId;
    const err = exception as { name?: string; code?: number };

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const out: Record<string, unknown> =
        typeof body === 'string'
          ? { statusCode: status, message: body }
          : { ...(body as Record<string, unknown>) };
      if (requestId) out.requestId = requestId;
      res.status(status).json(out);
      return;
    }

    if (err?.name === 'CastError') {
      res.status(400).json({ statusCode: 400, message: 'Invalid identifier', ...(requestId ? { requestId } : {}) });
      return;
    }

    if (err?.code === 11000) {
      res.status(409).json({ statusCode: 409, message: 'Duplicate value', ...(requestId ? { requestId } : {}) });
      return;
    }

    this.logger.error(
      `Unhandled exception${requestId ? ` [${requestId}]` : ''}: ${exception instanceof Error ? exception.message : String(exception)}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    reportExceptionToSentry(exception, { requestId, method: req?.method, url: req?.url });
    res.status(500).json({ statusCode: 500, message: 'Internal server error', ...(requestId ? { requestId } : {}) });
  }
}
