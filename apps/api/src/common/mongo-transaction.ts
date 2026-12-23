import { Logger } from '@nestjs/common';
import type { ClientSession, Connection } from 'mongoose';

const logger = new Logger('MongoTransaction');

/**
 * Executes `fn` inside a MongoDB ACID transaction when connected to a replica set.
 * Falls back to non-session execution ONLY when `connection` is omitted (unit mocks).
 */
export async function withTransaction<T>(
  connection: Connection | undefined,
  fn: (session?: ClientSession) => Promise<T>,
): Promise<T> {
  if (!connection || typeof connection.startSession !== 'function') {
    return fn(undefined);
  }

  const session = await connection.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err: any) {
    // Allow explicit non-replica test fallbacks only if transaction unsupported error thrown in dev/test
    const msg = String(err?.message ?? '');
    if (
      process.env.NODE_ENV !== 'production' &&
      (err?.code === 20 || msg.includes('Transaction numbers are only allowed on a replica set'))
    ) {
      logger.warn('MongoDB standalone instance detected outside replica set; running without session transaction');
      return fn(undefined);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
