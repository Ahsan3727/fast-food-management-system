import { ConflictException } from '@nestjs/common';
import { ClientSession, Model } from 'mongoose';
import { OrderDocument } from './order.schema';
import { OrderIdempotencyDocument } from './order-idempotency.schema';
import { CheckoutLockDocument } from './checkout-lock.schema';
import { RedisService } from '../../redis/redis.service';

export async function claimOrderIdempotencyLease(opts: {
  idempotencyModel: Model<OrderIdempotencyDocument>;
  orderModel: Model<OrderDocument>;
  ownerScope: string;
  idempotencyKey: string;
  requestHash: string;
  leaseId: string;
}): Promise<{ existingOrder?: any }> {
  const { idempotencyModel, orderModel, ownerScope, idempotencyKey, requestHash, leaseId } = opts;
  const now = new Date();
  const leaseExpiresAt = new Date(now.getTime() + 20_000);
  const expiresAt = new Date(now.getTime() + 24 * 3_600_000);

  let acquired = false;
  try {
    await idempotencyModel.create({
      ownerScope,
      idempotencyKey,
      requestHash,
      status: 'in_flight',
      leaseId,
      leaseExpiresAt,
      expiresAt,
    });
    acquired = true;
  } catch (err: any) {
    if (err?.code !== 11000) throw err;
  }

  if (!acquired) {
    const existing = await idempotencyModel.findOne({ ownerScope, idempotencyKey }).lean();
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException('Idempotency-Key reused with different order parameters');
      }
      if (existing.status === 'completed') {
        if (existing.responseSnapshot) return { existingOrder: existing.responseSnapshot };
        if (existing.orderId) {
          const saved = await orderModel.findById(existing.orderId).lean();
          if (saved) return { existingOrder: saved };
        }
      }
      if (existing.status === 'in_flight' && existing.leaseExpiresAt && new Date(existing.leaseExpiresAt) > now) {
        throw new ConflictException('Order submission is already in progress');
      }

      const stolen = await idempotencyModel.findOneAndUpdate(
        {
          ownerScope,
          idempotencyKey,
          requestHash,
          $or: [{ status: 'failed' }, { status: 'in_flight', leaseExpiresAt: { $lte: now } }],
        },
        { $set: { status: 'in_flight', leaseId, leaseExpiresAt } },
        { new: true },
      );
      if (!stolen) {
        throw new ConflictException('Order submission is already in progress');
      }
    }
  }
  return {};
}

export async function completeOrderIdempotencyLease(opts: {
  idempotencyModel: Model<OrderIdempotencyDocument>;
  ownerScope: string;
  idempotencyKey: string;
  leaseId: string;
  orderId: string;
  responseSnapshot: Record<string, any>;
  session?: ClientSession;
}): Promise<void> {
  const fenced = await opts.idempotencyModel.findOneAndUpdate(
    { ownerScope: opts.ownerScope, idempotencyKey: opts.idempotencyKey, leaseId: opts.leaseId },
    {
      $set: {
        status: 'completed',
        orderId: opts.orderId,
        responseSnapshot: opts.responseSnapshot,
      },
    },
    { new: true, ...(opts.session ? { session: opts.session } : {}) },
  );
  if (!fenced) {
    throw new ConflictException('Order lease was superseded; please refresh your orders.');
  }
}

export async function acquireCheckoutLock(opts: {
  lockModel?: Model<CheckoutLockDocument>;
  redisService?: RedisService;
  lockKey: string;
  ownerToken: string;
}): Promise<void> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 20_000);

  if (opts.lockModel) {
    const stolen = await opts.lockModel.findOneAndUpdate(
      { lockKey: opts.lockKey, expiresAt: { $lte: now } },
      { $set: { ownerToken: opts.ownerToken, expiresAt } },
      { new: true },
    );
    if (stolen) return;

    try {
      await opts.lockModel.create({ lockKey: opts.lockKey, ownerToken: opts.ownerToken, expiresAt });
      return;
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new ConflictException('Another checkout is currently in progress. Please wait a moment.');
      }
      throw err;
    }
  }

  if (opts.redisService && typeof (opts.redisService as any).acquireLock === 'function') {
    const ok = await (opts.redisService as any).acquireLock(`lock:${opts.lockKey}`, opts.ownerToken, 20_000);
    if (!ok) {
      throw new ConflictException('Another checkout is currently in progress. Please wait a moment.');
    }
  }
}

export async function releaseCheckoutLock(opts: {
  lockModel?: Model<CheckoutLockDocument>;
  redisService?: RedisService;
  lockKey: string;
  ownerToken: string;
}): Promise<void> {
  if (opts.lockModel) {
    await opts.lockModel.deleteOne({ lockKey: opts.lockKey, ownerToken: opts.ownerToken }).catch(() => {});
  }
  if (opts.redisService && typeof (opts.redisService as any).releaseLock === 'function') {
    await (opts.redisService as any).releaseLock(`lock:${opts.lockKey}`, opts.ownerToken).catch(() => {});
  }
}
