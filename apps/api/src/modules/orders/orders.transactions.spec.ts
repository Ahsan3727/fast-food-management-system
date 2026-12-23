import { ConflictException, BadRequestException } from '@nestjs/common';
import { OrderStatus, Role } from '@fastfood/shared-types';

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({ Queue: class {} }));

import { withTransaction } from '../../common/mongo-transaction';
import {
  acquireCheckoutLock,
  claimOrderIdempotencyLease,
  completeOrderIdempotencyLease,
  releaseCheckoutLock,
} from './order-idempotency.helper';
import { OrderDispatchService } from './order-dispatch.service';
import { OrderAnalyticsService, escapeCsvCell } from './order-analytics.service';

describe('Transactions, Idempotency Leases, Dispatch CAS & Analytics (WP-12)', () => {
  describe('withTransaction rollback semantics', () => {
    it('executes inside clientSession.withTransaction and aborts cleanly when error is thrown', async () => {
      const endSession = jest.fn().mockResolvedValue(undefined);
      const mockSession = {
        endSession,
        withTransaction: jest.fn().mockImplementation(async (fn: () => Promise<void>) => {
          await fn();
        }),
      };
      const conn: any = { startSession: jest.fn().mockResolvedValue(mockSession) };

      await expect(
        withTransaction(conn, async () => {
          throw new ConflictException('Mid-tx failure');
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(mockSession.withTransaction).toHaveBeenCalledTimes(1);
      expect(endSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('Two-phase idempotency & checkout lock', () => {
    it('rejects different payload hash for same Idempotency-Key with 409', async () => {
      const dupErr = Object.assign(new Error('dup'), { code: 11000 });
      const idempotencyModel: any = {
        create: jest.fn().mockRejectedValue(dupErr),
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            ownerScope: 'user:u1',
            idempotencyKey: 'k1',
            requestHash: 'hash-a',
            status: 'completed',
          }),
        }),
      };

      await expect(
        claimOrderIdempotencyLease({
          idempotencyModel,
          orderModel: {} as any,
          ownerScope: 'user:u1',
          idempotencyKey: 'k1',
          requestHash: 'hash-b',
          leaseId: 'lease-2',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('replays completed responseSnapshot and recovers expired in_flight/failed leases', async () => {
      const dupErr = Object.assign(new Error('dup'), { code: 11000 });
      const completedModel: any = {
        create: jest.fn().mockRejectedValue(dupErr),
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            requestHash: 'h1',
            status: 'completed',
            responseSnapshot: { _id: 'ord-1', orderNumber: 'FD-1001' },
          }),
        }),
      };
      const replayed = await claimOrderIdempotencyLease({
        idempotencyModel: completedModel,
        orderModel: {} as any,
        ownerScope: 'user:u1',
        idempotencyKey: 'k1',
        requestHash: 'h1',
        leaseId: 'lease-2',
      });
      expect(replayed.existingOrder?._id).toBe('ord-1');

      const expiredModel: any = {
        create: jest.fn().mockRejectedValue(dupErr),
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            requestHash: 'h1',
            status: 'failed',
            leaseExpiresAt: new Date(Date.now() - 10_000),
          }),
        }),
        findOneAndUpdate: jest.fn().mockResolvedValue({ leaseId: 'lease-2', status: 'in_flight' }),
      };
      const recovered = await claimOrderIdempotencyLease({
        idempotencyModel: expiredModel,
        orderModel: {} as any,
        ownerScope: 'user:u1',
        idempotencyKey: 'k1',
        requestHash: 'h1',
        leaseId: 'lease-2',
      });
      expect(recovered.existingOrder).toBeUndefined();
    });

    it('fences completeOrderIdempotencyLease if leaseId was superseded', async () => {
      const idempotencyModel: any = {
        findOneAndUpdate: jest.fn().mockResolvedValue(null),
      };
      await expect(
        completeOrderIdempotencyLease({
          idempotencyModel,
          ownerScope: 'user:u1',
          idempotencyKey: 'k1',
          leaseId: 'stale-lease',
          orderId: 'ord-1',
          responseSnapshot: { _id: 'ord-1' },
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('acquires and releases Mongo CheckoutLock when Redis is offline', async () => {
      const dupErr = Object.assign(new Error('dup'), { code: 11000 });
      const lockModel: any = {
        findOneAndUpdate: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockRejectedValueOnce(dupErr).mockResolvedValueOnce({ lockKey: 'user:u1' }),
        deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
      };

      await expect(
        acquireCheckoutLock({ lockModel, lockKey: 'user:u1', ownerToken: 'tok-2' }),
      ).rejects.toBeInstanceOf(ConflictException);

      await acquireCheckoutLock({ lockModel, lockKey: 'user:u1', ownerToken: 'tok-3' });
      await releaseCheckoutLock({ lockModel, lockKey: 'user:u1', ownerToken: 'tok-3' });
      expect(lockModel.deleteOne).toHaveBeenCalledWith({ lockKey: 'user:u1', ownerToken: 'tok-3' });
    });
  });

  describe('OrderDispatchService CAS & OTP rotation on re-dispatch', () => {
    it('throws ConflictException for losing rider in concurrent claim race', async () => {
      const orderModel: any = {
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(null),
        }),
        findOneAndUpdate: jest.fn().mockResolvedValue(null),
      };
      const users: any = {
        findById: jest.fn().mockResolvedValue({
          _id: 'r1',
          role: Role.RIDER,
          isSuspended: false,
          isActive: true,
          isOnline: true,
        }),
      };
      const svc = new OrderDispatchService(
        orderModel,
        {} as any,
        {} as any,
        {} as any,
        users,
      );

      await expect(svc.riderAccept('ord-1', 'r1')).rejects.toBeInstanceOf(ConflictException);
    });

    it('rotates deliveryOtp and clears attempts when re-dispatching from DELIVERY_FAILED to READY', async () => {
      let capturedSet: Record<string, any> = {};
      const existing = {
        _id: 'ord-1',
        orderNumber: 'FD-1100',
        status: OrderStatus.DELIVERY_FAILED,
        riderId: 'r1',
        customerId: 'cust-1',
        items: [{ menuItemId: 'm1', name: 'Burger', unitPricePaisa: 50000, quantity: 1, lineTotalPaisa: 50000 }],
        totalPaisa: 50000,
        deliveryAddress: { lat: 31.72, lng: 72.98 },
        statusHistory: [],
      };
      const orderModel: any = {
        findById: jest.fn().mockResolvedValue(existing),
        findOneAndUpdate: jest.fn().mockImplementation(async (_f: any, update: any) => {
          capturedSet = update.$set;
          return { ...existing, ...update.$set };
        }),
      };
      const svc = new OrderDispatchService(
        orderModel,
        {} as any,
        { notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined) } as any,
        {
          emitToOrder: jest.fn(),
          emitToRestaurant: jest.fn(),
          emitToCustomer: jest.fn(),
          emitToAllRiders: jest.fn(),
          emitToAvailableRiders: jest.fn(),
        } as any,
        { findById: jest.fn().mockResolvedValue(null), findOnlineRiders: jest.fn().mockResolvedValue([]) } as any,
      );

      await svc.transition('ord-1', OrderStatus.READY, 'admin-1', Role.ADMIN);
      expect(capturedSet.status).toBe(OrderStatus.READY);
      expect(capturedSet.riderId).toBeNull();
      expect(capturedSet.deliveryOtpAttempts).toBe(0);
      expect(String(capturedSet.deliveryOtp)).toMatch(/^\d{6}$/);
    });

    it('rejects invalid state transition cleanly', async () => {
      const orderModel: any = {
        findById: jest.fn().mockResolvedValue({
          _id: 'ord-1',
          status: OrderStatus.DELIVERED,
          riderId: 'r1',
        }),
      };
      const svc = new OrderDispatchService(orderModel, {} as any, {} as any, {} as any, {} as any);
      await expect(
        svc.transition('ord-1', OrderStatus.READY, 'admin-1', Role.ADMIN),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('OrderAnalyticsService Asia/Karachi & CSV escaping', () => {
    it('escapes spreadsheet formula triggers cleanly', () => {
      expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
      expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
      expect(escapeCsvCell('+123')).toBe("'+123");
      expect(escapeCsvCell('-100')).toBe("'-100");
      expect(escapeCsvCell('@evil')).toBe("'@evil");
      expect(escapeCsvCell('2026-12-23')).toBe('2026-12-23');
    });

    it('aggregates daily revenue in Asia/Karachi timezone across day boundary and exports CSV', async () => {
      const orderModel: any = {
        aggregate: jest
          .fn()
          .mockResolvedValueOnce([{ _id: '2026-12-23', revenuePaisa: 125000, count: 2 }]) // revenueDaily
          .mockResolvedValueOnce([{ _id: OrderStatus.DELIVERED, count: 2 }]) // statusData
          .mockResolvedValueOnce([{ _id: 23, orders: 2 }]) // hourlyRaw
          .mockResolvedValueOnce([{ _id: 'm1', name: 'Zinger', qty: 2, revenuePaisa: 125000 }]) // topItems
          .mockResolvedValueOnce([{ avgFood: 4.8, avgRider: 5, count: 2 }]), // ratingAgg
      };
      const svc = new OrderAnalyticsService(orderModel);
      const csv = await svc.exportCsv(2);
      expect(csv).toContain('Date (Asia/Karachi),Delivered Orders,Revenue (PKR),Revenue (Paisa)');
      expect(csv.split('\n').length).toBe(3);

      const pipelineJson = JSON.stringify(orderModel.aggregate.mock.calls[0][0]);
      expect(pipelineJson).toContain('Asia/Karachi');
    });
  });
});
