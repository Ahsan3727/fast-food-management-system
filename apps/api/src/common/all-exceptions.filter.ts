import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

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

    const res = host.switchToHttp().getResponse<Response>();
    const err = exception as { name?: string; code?: number };

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      res.status(status).json(
        typeof body === 'string' ? { statusCode: status, message: body } : body,
      );
      return;
    }

    if (err?.name === 'CastError') {
      res.status(400).json({ statusCode: 400, message: 'Invalid identifier' });
      return;
    }

    if (err?.code === 11000) {
      res.status(409).json({ statusCode: 409, message: 'Duplicate value' });
      return;
    }

    this.logger.error(
      `Unhandled exception: ${exception instanceof Error ? exception.message : String(exception)}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    res.status(500).json({ statusCode: 500, message: 'Internal server error' });
  }
}
