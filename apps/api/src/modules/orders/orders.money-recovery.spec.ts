jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({
  Queue: class {},
}));

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { DiscountType, OrderStatus, PaymentMethod, PaymentStatus, Role } from '@fastfood/shared-types';
import { OrderCashExceptionService } from './order-cash-exception.service';
import { OrderRecoveryService } from './order-recovery.service';
import { ReconciliationService } from './reconciliation.service';
import { OrderOutboxService } from './outbox.service';
import { OrderQueriesService } from './order-queries.service';
import { OrdersController } from './orders.controller';
import { PromosService, PromosController } from '../promos/promos.module';

describe('Cash Exceptions, Order Recovery, Reconciliation & Promos (WP-12)', () => {
  describe('OrderCashExceptionService', () => {
    function buildCashSvc(existingOrder: any) {
      const orderModel: any = {
        findById: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(existingOrder) }),
        findOneAndUpdate: jest.fn().mockImplementation(async (_q: any, update: any) => ({
          ...existingOrder,
          ...update.$set,
          _id: existingOrder?._id ?? 'ord1',
        })),
      };
      const ridersService: any = { addUnsettledCash: jest.fn().mockResolvedValue(undefined) };
      const usersService: any = {
        findById: jest.fn().mockResolvedValue(null),
        adjustLoyaltyPoints: jest.fn().mockResolvedValue(undefined),
      };
      const gateway: any = { emitToOrder: jest.fn(), emitToRestaurant: jest.fn(), emitToCustomer: jest.fn() };
      const notifications: any = { notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined) };
      const audit: any = { record: jest.fn().mockResolvedValue(undefined) };
      const menuService: any = { releaseStock: jest.fn().mockResolvedValue(undefined) };
      const promosService: any = { refund: jest.fn().mockResolvedValue(undefined) };
      const outbox: any = { enqueue: jest.fn().mockResolvedValue(undefined), flushPending: jest.fn().mockResolvedValue(undefined) };

      const makeDocModel = () =>
        jest.fn().mockImplementation((doc: any) => ({ ...doc, save: jest.fn().mockResolvedValue(doc) }));
      const receivableModel: any = makeDocModel();
      const debitModel: any = makeDocModel();

      return {
        svc: new OrderCashExceptionService(
          orderModel,
          ridersService,
          usersService,
          gateway,
          notifications,
          menuService,
          outbox,
          audit,
          receivableModel,
          debitModel,
          undefined,
          promosService,
        ),
        ridersService,
        usersService,
        receivableModel,
        debitModel,
        menuService,
        promosService,
      };
    }

    it('records a rider-reported cash shortage on PICKED_UP order', async () => {
      const { svc } = buildCashSvc({
        _id: 'ord1',
        orderNumber: 'FD-100',
        status: OrderStatus.PICKED_UP,
        riderId: 'r1',
        totalPaisa: 120000,
      });

      await expect(svc.reportCashException('ord1', 'r2', 80000, 'short')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(svc.reportCashException('ord1', 'r1', 120000, 'ok')).rejects.toBeInstanceOf(
        BadRequestException,
      );

      const res = await svc.reportCashException('ord1', 'r1', 80000, 'Customer short Rs 400');
      expect(res.cashException?.offeredPaisa).toBe(80000);
      expect(Math.abs(res.cashException?.discrepancyPaisa ?? 0)).toBe(40000);
      expect(res.cashException?.status).toBe('open');
    });

    it('resolves cash exceptions across reverse_cash, customer_receivable, and charge_rider', async () => {
      const openBase = {
        _id: 'ord1',
        orderNumber: 'FD-101',
        status: OrderStatus.PICKED_UP,
        riderId: 'r1',
        customerId: 'cust1',
        contactPhone: '+923001234567',
        totalPaisa: 100000,
        loyaltyPointsEarned: 50,
        loyaltyPointsUsed: 25,
        promoCode: 'SAVE20',
        promoConsumed: true,
        stockReserved: true,
        items: [],
        payment: { method: PaymentMethod.COD, status: PaymentStatus.PENDING },
        cashException: { status: 'open', expectedPaisa: 100000, offeredPaisa: 70000, shortfallPaisa: 30000 },
      };

      const { svc: revSvc, menuService, usersService: revUsers, promosService: revPromos } = buildCashSvc(openBase);
      const revRes = await revSvc.adminResolveCashException('ord1', 'adm1', 'reverse_cash', 'No cash');
      expect(revRes.status).toBe(OrderStatus.CANCELLED);
      expect(revRes.promoConsumed).toBe(false);
      expect(menuService.releaseStock).not.toHaveBeenCalled();
      expect(revUsers.adjustLoyaltyPoints).toHaveBeenCalledWith('cust1', 25);
      expect(revPromos.refund).toHaveBeenCalledWith('SAVE20', 'u:cust1');

      const { svc: recSvc, receivableModel, ridersService: r1, usersService: u1 } = buildCashSvc(openBase);
      const recRes = await recSvc.adminResolveCashException('ord1', 'adm1', 'customer_receivable', 'IOU');
      expect(recRes.status).toBe(OrderStatus.DELIVERED);
      expect(receivableModel).toHaveBeenCalledWith(expect.objectContaining({ amountPaisa: 30000 }));
      expect(r1.addUnsettledCash).toHaveBeenCalledWith('r1', 70000);
      expect(u1.adjustLoyaltyPoints).toHaveBeenCalledWith('cust1', 50);

      const { svc: chgSvc, debitModel, ridersService: r2 } = buildCashSvc(openBase);
      await chgSvc.adminResolveCashException('ord1', 'adm1', 'charge_rider', 'Rider short');
      expect(debitModel).toHaveBeenCalledWith(expect.objectContaining({ amountPaisa: 30000, riderId: 'r1' }));
      expect(r2.addUnsettledCash).toHaveBeenCalledWith('r1', 70000);
    });
  });

  describe('OrderRecoveryService & ReconciliationService', () => {
    it('supports enumeration-safe recovery OTP request, verify, verified-only claim, and phone fix', async () => {
      const orderModel: any = {
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue({ _id: 'o1', orderNumber: 'FD-1' }),
          }),
        }),
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            _id: 'o1',
            status: OrderStatus.PLACED,
            placedBySessionId: 's1',
            contactPhone: '+923001112233',
          }),
        }),
        findByIdAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ _id: 'o1', contactPhone: '+923009998877' }),
        }),
        findOneAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ _id: 'o1', customerId: 'u1', orderNumber: 'FD-1' }),
        }),
      };
      const authService: any = {
        requestOtp: jest.fn().mockResolvedValue({ ok: true }),
        verifyOtp: jest.fn().mockResolvedValue({ accessToken: 'a', user: { _id: 'u1' } }),
      };
      const audit: any = { record: jest.fn().mockResolvedValue(undefined) };
      const svc = new OrderRecoveryService(orderModel, authService, { checkOtpRequestLimits: jest.fn() } as any, audit);

      const reqRes = await svc.requestRecovery('03001112233', 'fd-1');
      expect(reqRes.ok).toBe(true);
      expect(authService.requestOtp).toHaveBeenCalled();

      const verRes = await svc.verifyRecovery('03001112233', 'fd-1', '123456', { sessionId: 's1' });
      expect(verRes.recoveredOrder._id).toBe('o1');

      await expect(
        svc.claimOrder('o1', {
          sub: 'u1',
          userId: 'u1',
          role: Role.CUSTOMER,
          sessionLevel: 'limited',
          sessionId: 's1',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const claimed = await svc.claimOrder('o1', {
        sub: 'u1',
        userId: 'u1',
        role: Role.CUSTOMER,
        sessionLevel: 'verified',
        sessionId: 's1',
      });
      expect(claimed.customerId).toBe('u1');

      const corrected = await svc.adminCorrectPhone('o1', '03009998877', 'adm1');
      expect(corrected?.contactPhone).toBe('+923009998877');
    });

    it('summarizes reconciliation totals and discrepancy flags', async () => {
      const orderModel: any = {
        find: jest
          .fn()
          .mockReturnValueOnce({
            select: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([
                { totalPaisa: 50000, cashCollectedPaisa: 40000 },
              ]),
            }),
          })
          .mockReturnValueOnce({
            select: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([{ _id: 'o2' }]),
            }),
          }),
        db: {
          collection: jest.fn().mockReturnValue({
            find: jest.fn().mockReturnValue({ toArray: jest.fn().mockResolvedValue([{ unsettledCashPaisa: 40000 }]) }),
          }),
        },
      };
      const mkOpenModel = (rows: any[]) => ({
        find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(rows) }) }),
      });

      const svc = new ReconciliationService(
        orderModel,
        mkOpenModel([{ amountPaisa: 10000 }]) as any,
        mkOpenModel([{ amountPaisa: 5000 }]) as any,
      );

      const summary = await svc.getSummary(7);
      expect(summary.totalExpectedPaisa).toBe(50000);
      expect(summary.totalCollectedPaisa).toBe(40000);
      expect(summary.cashCollectionDeltaPaisa).toBe(-10000);
      expect(summary.totalReceivablesPaisa).toBe(10000);
      expect(summary.totalRiderDebitsPaisa).toBe(5000);
      expect(summary.totalUnsettledRiderCashPaisa).toBe(40000);
      expect(summary.hasDiscrepancy).toBe(true);
    });
  });

  describe('PromosService & PromosController', () => {
    it('validates percent/flat discounts, caps, atomic consume, refund, and CRUD', async () => {
      const validId = new Types.ObjectId().toString();
      const promoModel: any = jest.fn().mockImplementation((doc: any) => ({
        ...doc,
        save: jest.fn().mockResolvedValue({ _id: validId, ...doc }),
      }));
      promoModel.find = jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) });
      promoModel.findOne = jest
        .fn()
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(null) }) // create check
        .mockReturnValueOnce({
          lean: jest.fn().mockResolvedValue({
            _id: validId,
            code: 'SAVE20',
            isActive: true,
            discountType: DiscountType.PERCENT,
            discountValue: 20,
            maxDiscountPaisa: 30000,
            minOrderPaisa: 50000,
            usedCount: 0,
            usedBy: {},
          }),
        })
        .mockReturnValueOnce({
          lean: jest.fn().mockResolvedValue({
            _id: validId,
            code: 'SAVE20',
            isActive: true,
            usageLimit: 5,
            perUserLimit: 1,
          }),
        });
      promoModel.findByIdAndUpdate = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: validId }) });
      promoModel.findByIdAndDelete = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: validId }) });
      promoModel.findOneAndUpdate = jest.fn().mockResolvedValue({ _id: validId, usedCount: 1 });
      promoModel.updateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });

      const svc = new PromosService(promoModel);
      const ctrl = new PromosController(svc);

      await expect(ctrl.listAll()).resolves.toEqual([]);
      await expect(
        svc.create({ code: 'BAD', discountType: DiscountType.PERCENT, discountValue: 150 }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        svc.create({ code: 'save20', discountType: DiscountType.PERCENT, discountValue: 20 }),
      ).resolves.toMatchObject({ code: 'SAVE20' });

      const discount = await svc.validateAndCompute('save20', 200000, 'u:cust1');
      expect(discount.discountPaisa).toBe(30000); // capped at maxDiscountPaisa

      await expect(svc.consume('save20', 'u:cust1')).resolves.toBeUndefined();
      await expect(svc.refund('save20', 'u:cust1')).resolves.toBeUndefined();
      expect(promoModel.updateOne).toHaveBeenCalled();

      await expect(ctrl.update(validId, { isActive: false })).resolves.toMatchObject({ _id: validId });
      await expect(ctrl.remove(validId)).resolves.toEqual({ deleted: true, _id: validId });
      await expect(svc.remove('bad-id')).rejects.toBeInstanceOf(BadRequestException);
      promoModel.findByIdAndUpdate.mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(null) });
      await expect(svc.update(validId, { isActive: true })).rejects.toBeInstanceOf(NotFoundException);

      // Additional PromosService error/fixed/expired branches
      promoModel.findOne
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(null) })
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ code: 'OLD', isActive: true, expiresAt: new Date(Date.now() - 1000) }) })
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ code: 'CAP', isActive: true, usageLimit: 2, usedCount: 2 }) })
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ code: 'ONE', isActive: true, perUserLimit: 1, usedBy: { 'u:u1': 1 } }) })
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ code: 'MIN', isActive: true, minOrderPaisa: 100000 }) })
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ code: 'FLAT', isActive: true, discountType: DiscountType.FIXED, discountValue: 5000 }) });

      await expect(svc.validateAndCompute('NONE', 50000, 'u:u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc.validateAndCompute('OLD', 50000, 'u:u1')).rejects.toThrow(/expired/);
      await expect(svc.validateAndCompute('CAP', 50000, 'u:u1')).rejects.toThrow(/redemption limit/);
      await expect(svc.validateAndCompute('ONE', 50000, 'u:u1')).rejects.toThrow(/already used/);
      await expect(svc.validateAndCompute('MIN', 50000, 'u:u1')).rejects.toThrow(/Minimum order/);
      const flatRes = await svc.validateAndCompute('FLAT', 50000, 'u:u1');
      expect(flatRes.discountPaisa).toBe(5000);
      expect(ConflictException).toBeDefined();
    });
  });

  describe('OrderOutboxService, OrderQueriesService & OrdersController', () => {
    it('enqueues outbox events, flushes dispatches, and records exponential backoff/dead on error', async () => {
      const EventModel: any = jest.fn().mockImplementation((doc: any) => ({
        ...doc,
        save: jest.fn().mockResolvedValue({ _id: 'ev1', ...doc }),
      }));
      EventModel.findOneAndUpdate = jest
        .fn()
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue({
            _id: 'ev1',
            orderId: 'o1',
            eventType: 'order:status',
            payload: { orderId: 'o1' },
            orderRef: { _id: 'o1', customerId: 'c1' },
            attempts: 0,
          }),
        })
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue({
            _id: 'ev2',
            orderId: 'o2',
            eventType: 'order:status',
            payload: { orderId: 'o2' },
            orderRef: { _id: 'o2', customerId: 'c1' },
            attempts: 9,
          }),
        })
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
      EventModel.updateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });

      const gateway: any = {
        emitToOrder: jest
          .fn()
          .mockImplementationOnce(() => {})
          .mockImplementationOnce(() => {
            throw new Error('socket fail');
          }),
        emitToRestaurant: jest.fn(),
        emitToCustomer: jest.fn(),
      };
      const users: any = { findById: jest.fn().mockResolvedValue(null) };
      const outbox = new OrderOutboxService(EventModel, gateway, undefined, users);
      outbox.onModuleInit();
      const queued = await outbox.enqueue({
        eventType: 'order:status',
        order: { _id: 'o1', orderNumber: 'FD-1', customerId: 'c1' },
        payload: { orderId: 'o1' },
      });
      expect(queued._id).toBe('ev1');

      const processed = await outbox.flushPending(5);
      expect(processed).toBe(1);
      expect(EventModel.updateOne).toHaveBeenCalledWith(
        { _id: 'ev2' },
        expect.objectContaining({ $set: expect.objectContaining({ status: 'dead', attempts: 10 }) }),
      );
      outbox.onModuleDestroy();
    });

    it('queries active/today summary and routes OrdersController methods cleanly', async () => {
      const orderModel: any = {
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            skip: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }),
            limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
            select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
          }),
        }),
        countDocuments: jest.fn().mockResolvedValue(4),
        aggregate: jest.fn().mockResolvedValue([{ revenuePaisa: 120000, count: 3 }]),
      };
      const queries = new OrderQueriesService(orderModel, { findManyByIds: jest.fn().mockResolvedValue([]) } as any);
      const summary = await queries.getTodaySummary();
      expect(summary.todayOrdersCount).toBe(4);
      expect(summary.todayRevenuePaisa).toBe(120000);
      expect(await queries.listAll(OrderStatus.PLACED, 1, 20, 'FD-1')).toMatchObject({ total: 4 });
      expect(await queries.getActiveOrders()).toEqual({ items: [], total: 0 });
      expect(await queries.getAvailableOrders()).toEqual([]);

      const ordersSvc: any = {
        quote: jest.fn().mockResolvedValue({ totalPaisa: 1000 }),
        create: jest.fn().mockResolvedValue({ _id: 'o1' }),
        listForCustomer: jest.fn().mockResolvedValue([]),
        getAvailableOrders: jest.fn().mockResolvedValue([]),
        getRiderActiveOrder: jest.fn().mockResolvedValue(null),
        getActiveOrders: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        getTodaySummary: jest.fn().mockResolvedValue(summary),
        getAnalytics: jest.fn().mockResolvedValue({}),
        exportAnalyticsCsv: jest.fn().mockResolvedValue('a,b'),
        listAll: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        getOtpForCustomer: jest.fn().mockResolvedValue('123456'),
        getTrackingSnapshot: jest.fn().mockResolvedValue({}),
        cancel: jest.fn().mockResolvedValue({}),
        rateOrder: jest.fn().mockResolvedValue({}),
        riderAccept: jest.fn().mockResolvedValue({}),
        verifyOtpAndDeliver: jest.fn().mockResolvedValue({}),
        reportCashException: jest.fn().mockResolvedValue({}),
        adminResolveCashException: jest.fn().mockResolvedValue({}),
        assignRider: jest.fn().mockResolvedValue({}),
        unassignRider: jest.fn().mockResolvedValue({}),
        adminDeliverOverride: jest.fn().mockResolvedValue({}),
        transition: jest.fn().mockResolvedValue({}),
        getById: jest.fn().mockResolvedValue({ _id: 'o1' }),
      };
      const recoverySvc: any = {
        requestRecovery: jest.fn().mockResolvedValue({ ok: true }),
        verifyRecovery: jest.fn().mockResolvedValue({ ok: true }),
        claimOrder: jest.fn().mockResolvedValue({ _id: 'o1' }),
        adminCorrectPhone: jest.fn().mockResolvedValue({ _id: 'o1' }),
      };
      const recSvc: any = { getSummary: jest.fn().mockResolvedValue({ hasDiscrepancy: false }) };
      const ctrl = new OrdersController(ordersSvc, recoverySvc, recSvc);
      const user: any = { sub: 'u1', userId: 'u1', role: Role.ADMIN, sessionLevel: 'verified', sessionId: 's1' };
      const resMock: any = { setHeader: jest.fn(), send: jest.fn() };

      await ctrl.requestRecovery({ phone: '03001112233', orderNumber: 'FD-1' }, '1.1.1.1');
      await ctrl.verifyRecovery({ phone: '03001112233', orderNumber: 'FD-1', code: '123456' });
      await ctrl.quoteOrder({ user }, {} as any);
      await ctrl.createOrder({ user }, {} as any, '1.1.1.1', 'idem-1');
      await ctrl.listMyOrders({ user }, {});
      await ctrl.getAvailable();
      await ctrl.getActiveOrder({ user });
      await ctrl.getActiveOrders();
      await ctrl.getTodaySummary();
      await ctrl.getAnalytics({});
      await ctrl.getAnalyticsCsv({}, resMock);
      await ctrl.getReconciliation({});
      await ctrl.listAll({});
      await ctrl.getOtp({ user }, 'o1');
      await ctrl.getTracking({ user }, 'o1');
      await ctrl.cancelOrder({ user }, 'o1', { reason: 'c' });
      await ctrl.rateOrder({ user }, 'o1', { foodRating: 5 });
      await ctrl.claimOrder({ user }, 'o1');
      await ctrl.adminCorrectPhone({ user }, 'o1', { phone: '03001112233' });
      await ctrl.acceptOrder({ user }, 'o1');
      await ctrl.deliver({ user }, 'o1', { otp: '123456', cashCollectedPaisa: 50000 });
      await ctrl.reportCashException({ user }, 'o1', { offeredPaisa: 100, reason: 'short' });
      await ctrl.resolveCashException({ user }, 'o1', { resolution: 'accept_shortage' });
      await ctrl.assignRider({ user }, 'o1', { riderId: 'r1' });
      await ctrl.unassignRider({ user }, 'o1', { reason: 'busy' });
      await ctrl.adminDeliverOverride({ user }, 'o1', { cashCollectedPaisa: 500 });
      await ctrl.transition({ user }, 'o1', { status: OrderStatus.ACCEPTED });
      await ctrl.getById({ user }, 'o1');
      expect(resMock.send).toHaveBeenCalledWith('a,b');
    });
  });
});
