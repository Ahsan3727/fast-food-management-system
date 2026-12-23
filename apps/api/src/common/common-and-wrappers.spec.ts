jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({
  Queue: class {},
}));

import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { OrderStatus, Role } from '@fastfood/shared-types';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { redactLogObject, StructuredLogger } from './structured-logger';
import { reportExceptionToSentry } from './sentry-report';
import { UsersController } from '../modules/users/users.controller';
import { UsersService } from '../modules/users/users.service';
import { OrdersService } from '../modules/orders/orders.service';

describe('Common Filters, Logger, Sentry, UsersController & OrdersService Wrappers', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevDsn = process.env.SENTRY_DSN;
  const prevFetch = global.fetch;

  afterEach(() => {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevDsn === undefined) delete process.env.SENTRY_DSN;
    else process.env.SENTRY_DSN = prevDsn;
    global.fetch = prevFetch;
    jest.restoreAllMocks();
  });

  it('AllExceptionsFilter formats HttpException, CastError, 11000, non-HTTP, and 500 cleanly', () => {
    const filter = new AllExceptionsFilter();
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const httpHost = (req = { requestId: 'req-1', method: 'POST', url: '/v1/orders' }) =>
      ({
        getType: () => 'http',
        switchToHttp: () => ({ getResponse: () => ({ status }), getRequest: () => req }),
      }) as any;

    filter.catch(new Error('ws boom'), { getType: () => 'ws' } as any);

    filter.catch(new HttpException('Denied', 403), httpHost());
    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith({ statusCode: 403, message: 'Denied', requestId: 'req-1' });

    filter.catch(new HttpException({ statusCode: 400, message: 'Bad field' }, 400), httpHost());
    expect(json).toHaveBeenLastCalledWith({ statusCode: 400, message: 'Bad field', requestId: 'req-1' });

    filter.catch({ name: 'CastError' }, httpHost());
    expect(status).toHaveBeenLastCalledWith(400);

    filter.catch({ code: 11000 }, httpHost());
    expect(status).toHaveBeenLastCalledWith(409);

    filter.catch(new Error('unexpected failure'), httpHost());
    expect(status).toHaveBeenLastCalledWith(500);
  });

  it('StructuredLogger redacts secrets and reportExceptionToSentry posts valid DSN envelopes', () => {
    const redacted = redactLogObject({
      phone: '+923001112233',
      password: 'secret',
      nested: [{ otp: '123456', token: 'jwt', ok: 1 }],
    }) as any;
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.nested[0].otp).toBe('[REDACTED]');
    expect(redacted.nested[0].ok).toBe(1);

    process.env.NODE_ENV = 'production';
    const writeSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const prodLogger = new StructuredLogger('Prod');
    prodLogger.log({ otp: '999999', step: 'boot' }, 'Boot');
    prodLogger.warn('slow query', 'Mongo');
    prodLogger.error('crash', 'stacktrace', 'HTTP');
    expect(writeSpy).toHaveBeenCalledTimes(3);

    process.env.SENTRY_DSN = 'invalid-url';
    expect(() => reportExceptionToSentry(new Error('x'))).not.toThrow();

    process.env.SENTRY_DSN = 'https://pub123@o1.ingest.sentry.io/456';
    global.fetch = jest.fn().mockResolvedValue({ ok: true }) as any;
    reportExceptionToSentry(new Error('boom'), { requestId: 'r1', method: 'GET', url: '/v1/menu' });
    expect(global.fetch).toHaveBeenCalledWith(
      'https://o1.ingest.sentry.io/api/456/envelope/',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('UsersController masks limited customer phone and routes admin/address/fcm endpoints', async () => {
    const usersService: any = {
      findById: jest.fn().mockResolvedValue({
        _id: 'u1',
        name: 'Sara',
        phone: '+923001234567',
        password: 'hash',
        role: Role.CUSTOMER,
      }),
      updateProfile: jest.fn().mockResolvedValue({ _id: 'u1', name: 'Sara K' }),
      updateAddress: jest.fn().mockResolvedValue({ _id: 'u1' }),
      editAddress: jest.fn().mockResolvedValue({ _id: 'u1' }),
      deleteAddress: jest.fn().mockResolvedValue({ _id: 'u1' }),
      saveFcmToken: jest.fn().mockResolvedValue(undefined),
      clearFcmToken: jest.fn().mockResolvedValue(undefined),
      listBlockedPhones: jest.fn().mockResolvedValue([]),
      blockPhone: jest.fn().mockResolvedValue({ ok: true }),
      unblockPhone: jest.fn().mockResolvedValue({ removed: true }),
      createStaff: jest.fn().mockResolvedValue({ _id: 'r1', role: Role.RIDER }),
      listAllPaginated: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 }),
      suspendUser: jest.fn().mockResolvedValue(undefined),
      activateUser: jest.fn().mockResolvedValue(undefined),
    };
    const ctrl = new UsersController(usersService);
    const limitedReq: any = { user: { sub: 'u1', userId: 'u1', role: Role.CUSTOMER, sessionLevel: 'limited', sessionId: 's1' } };
    const adminReq: any = { user: { sub: 'adm1', userId: 'adm1', role: Role.ADMIN, sessionLevel: 'verified', sessionId: 's2' } };

    const meLimited = await ctrl.getMe(limitedReq);
    expect(meLimited.user.phone).toContain('****');

    await ctrl.getMe({ user: { sub: 'u1', userId: 'u1', role: Role.CUSTOMER, sessionLevel: 'verified', sessionId: 's1' } });
    await ctrl.updateMe(limitedReq, { name: 'Sara K' });
    await ctrl.updateAddress(limitedReq, { lat: 31.72, lng: 72.98, addressLine: 'Street 1' });
    await ctrl.editAddress(limitedReq, 'a1', { label: 'Home' });
    await ctrl.deleteAddress(limitedReq, 'a1');
    await ctrl.updateFcmToken(limitedReq, { fcmToken: 'fcm-tok' });
    await ctrl.clearFcmToken(limitedReq);
    expect(usersService.clearFcmToken).toHaveBeenCalledWith('u1', 's1');

    await ctrl.listBlockedPhones();
    await ctrl.blockPhone(adminReq, { phone: '03001112233', reason: 'spam' });
    await ctrl.unblockPhone(adminReq, '03001112233');
    await ctrl.createStaff(adminReq, { name: 'Rider', phone: '03009998877', password: 'Password123', role: Role.RIDER });
    await ctrl.listUsers({ role: Role.RIDER });
    await ctrl.updateStatus(adminReq, 'r1', { isSuspended: true, reason: 'inactive' });
    await ctrl.updateStatus(adminReq, 'r1', { isSuspended: false });
    expect(usersService.suspendUser).toHaveBeenCalled();
    expect(usersService.activateUser).toHaveBeenCalled();
  });

  it('OrdersService handles init sequence, cancel, rateOrder duplicate lock, and getOtpForCustomer', async () => {
    const orderModel: any = {
      aggregate: jest.fn().mockResolvedValue([{ seq: 1500 }]),
      findById: jest
        .fn()
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ _id: 'o1', status: OrderStatus.DELIVERED, customerId: 'c1', riderId: 'r1', items: [{ menuItemId: 'm1' }] }) })
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ _id: 'o1', status: OrderStatus.DELIVERED, customerId: 'c1', rating: { foodRating: 5 } }) })
        .mockResolvedValueOnce({ _id: 'o1', status: OrderStatus.PLACED, customerId: 'c1', placedBySessionId: 's1' })
        .mockResolvedValueOnce({ _id: 'o1', status: OrderStatus.PREPARING, customerId: 'c1', placedBySessionId: 's1' })
        .mockReturnValueOnce({ select: jest.fn().mockResolvedValue({ _id: 'o1', customerId: 'c1', deliveryOtp: '654321' }) }),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce({ _id: 'o1', rating: { foodRating: 5 } })
        .mockResolvedValueOnce({ _id: 'o1', status: OrderStatus.CANCELLED, customerId: 'c1', riderId: 'r1' }),
    };
    const counterModel: any = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
      findOneAndUpdate: jest.fn().mockResolvedValue({ seq: 1500 }),
    };
    const menuSvc: any = { applyFoodRating: jest.fn().mockResolvedValue(undefined), releaseStock: jest.fn().mockResolvedValue(undefined) };
    const ridersSvc: any = { applyRiderRating: jest.fn().mockResolvedValue(undefined) };
    const gateway: any = { emitToOrder: jest.fn(), emitToRestaurant: jest.fn(), emitToCustomer: jest.fn() };
    const notifications: any = { notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined) };
    const dispatchSvc: any = { releaseResourcesOnCancel: jest.fn().mockResolvedValue(undefined) };
    const svc = new OrdersService(
      orderModel,
      counterModel,
      menuSvc,
      notifications,
      gateway,
      { findById: jest.fn().mockResolvedValue(null) } as any,
      ridersSvc,
      null,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      dispatchSvc,
    );

    await svc.onModuleInit();
    expect(counterModel.findOneAndUpdate).toHaveBeenCalled();

    await svc.rateOrder('o1', 'c1', 5, 5, 'Great');
    expect(menuSvc.applyFoodRating).toHaveBeenCalled();
    expect(ridersSvc.applyRiderRating).toHaveBeenCalled();
    await expect(svc.rateOrder('o1', 'c1', 5)).rejects.toBeInstanceOf(ConflictException);

    const cancelled = await svc.cancel('o1', 'c1', 'Changed mind');
    expect(cancelled.status).toBe(OrderStatus.CANCELLED);
    await expect(svc.cancel('o1', 'c1', 'Late')).rejects.toBeInstanceOf(BadRequestException);

    expect(await svc.getOtpForCustomer('o1', 'c1')).toBe('654321');
  });

  it('UsersService enforces staff duplicate, loyalty debit balance, self-suspend, last-admin guard, and rider merge', async () => {
    const validId = '507f1f77bcf86cd799439011';
    const userModel: any = jest.fn().mockImplementation((d: any) => ({
      ...d,
      _id: validId,
      save: jest.fn().mockResolvedValue({
        ...d,
        _id: validId,
        toObject: () => ({ _id: validId, ...d, password: 'hidden' }),
      }),
    }));
    userModel.findById = jest
      .fn()
      .mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: validId, role: Role.ADMIN, loyaltyPointsBalance: 10, isSuspended: false }),
      });
    userModel.find = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: validId, name: 'Rider A', phone: '+923001112233' }]),
      }),
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([{ _id: validId, name: 'Rider A', isOnline: false }]),
            }),
          }),
        }),
      }),
    });
    userModel.findOne = jest
      .fn()
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ _id: 'dup' }) })
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(null) })
      .mockReturnValue({ select: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }) });
    userModel.findOneAndUpdate = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    userModel.findByIdAndUpdate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: validId, loyaltyPointsBalance: 25 }),
    });
    userModel.countDocuments = jest.fn().mockResolvedValueOnce(0).mockResolvedValue(1);
    userModel.updateOne = jest.fn().mockResolvedValue({});
    userModel.db = {
      collection: jest.fn((name: string) => {
        if (name === 'riders') {
          return {
            updateOne: jest.fn().mockResolvedValue({}),
            find: jest.fn().mockReturnValue({
              toArray: jest.fn().mockResolvedValue([{ userId: validId, isOnline: true, unsettledCashPaisa: 5000, totalDeliveries: 3, fixedSalaryPaisa: 20000 }]),
            }),
          };
        }
        return { deleteMany: jest.fn().mockResolvedValue({}) };
      }),
    };

    const gateway: any = { disconnectUser: jest.fn() };
    const audit: any = { record: jest.fn().mockResolvedValue(undefined) };
    const svc = new UsersService(userModel, undefined, gateway, audit);

    expect(await svc.findManyByIds([validId, 'bad-id'])).toHaveLength(1);
    await expect(
      svc.createStaff({ name: 'Dup', phone: '03001112233', password: 'Password123', role: Role.RIDER }),
    ).rejects.toBeInstanceOf(ConflictException);

    const created = await svc.createStaff(
      { name: 'Rider B', phone: '03009998877', password: 'Password123', role: Role.RIDER, fixedSalaryPaisa: 3000000 },
      'adm1',
    );
    expect(created.name).toBe('Rider B');

    await expect(svc.adjustLoyaltyPoints(validId, -50)).rejects.toBeInstanceOf(BadRequestException);
    expect(await svc.adjustLoyaltyPoints(validId, 15)).toBe(25);

    await expect(svc.suspendUser(validId, 'self', validId)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.suspendUser(validId, 'last-admin', 'adm2')).rejects.toBeInstanceOf(BadRequestException);
    await svc.suspendUser(validId, 'ok', 'adm2');
    expect(gateway.disconnectUser).toHaveBeenCalledWith(validId);
    await svc.activateUser(validId, 'adm2');
    await svc.touchLastSeen(validId);

    const list = await svc.listAllPaginated('rider', 1, 20, 'Rider');
    expect(list.items[0].unsettledCashPaisa).toBe(5000);
    expect(list.items[0].isOnline).toBe(true);
    expect(await svc.listAll('team', 1, 10)).toHaveLength(1);
  });
});
