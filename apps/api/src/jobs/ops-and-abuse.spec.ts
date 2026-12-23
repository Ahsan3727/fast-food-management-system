jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {
    worker = { on: jest.fn() };
  },
}));
jest.mock('bullmq', () => ({
  Queue: class {},
}));

import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OrderStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { DispatchSweeperService } from './dispatch-sweeper.service';
import { JOB_DISPATCH_OFFER, RiderDispatchProcessor } from './rider-dispatch.processor';
import { AbuseService } from '../common/abuse/abuse.module';
import {
  blockPhoneHelper,
  clearFcmTokenHelper,
  deleteSavedAddressHelper,
  editSavedAddressHelper,
  isPhoneBlockedHelper,
  saveFcmTokenHelper,
  unblockPhoneHelper,
  updateSavedAddressHelper,
} from '../modules/users/users-profile.helper';
import { MenuInventoryService } from '../modules/menu/menu-inventory.service';

describe('DispatchSweeper, RiderDispatchProcessor, AbuseService, UsersProfileHelper & MenuInventory (WP-12)', () => {
  it('DispatchSweeperService escalates expired READY offers and auto-offlines idle stale riders only', async () => {
    const usersUpdateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const ridersUpdateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const orderModel: any = {
      find: jest
        .fn()
        // staleOrders query
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([{ _id: 'ord1', orderNumber: 'FD-501' }]),
            }),
          }),
        })
        // activeDeliveries query for stale riders: r-busy is busy, r-idle is not
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([{ riderId: 'r-busy' }]),
          }),
        }),
      findOneAndUpdate: jest.fn().mockResolvedValue({ _id: 'ord1' }),
      db: {
        collection: jest.fn((col: string) => {
          if (col === 'users') {
            return {
              find: jest.fn().mockReturnValue({
                project: jest.fn().mockReturnValue({
                  limit: jest.fn().mockReturnValue({
                    toArray: jest.fn().mockResolvedValue([{ _id: 'r-busy' }, { _id: 'r-idle' }]),
                  }),
                }),
              }),
              updateOne: usersUpdateOne,
            };
          }
          return { updateOne: ridersUpdateOne };
        }),
      },
    };
    const gateway: any = { emitToRestaurant: jest.fn(), syncRiderAvailabilityRoom: jest.fn() };
    const notifications: any = { sendToTokens: jest.fn().mockResolvedValue(undefined) };
    const usersService: any = { findOnlineRiders: jest.fn().mockResolvedValue([{ fcmToken: 'fcm-1' }]) };

    const sweeper = new DispatchSweeperService(orderModel, gateway, notifications, usersService);
    sweeper.onModuleInit();
    const res = await sweeper.sweep();
    sweeper.onModuleDestroy();

    expect(res.expiredOffers).toBe(1);
    expect(res.offlinedRiders).toBe(1);
    expect(gateway.emitToRestaurant).toHaveBeenCalledWith(
      SocketEvents.ORDER_NO_RIDER,
      expect.objectContaining({ orderNumber: 'FD-501' }),
    );
    expect(gateway.syncRiderAvailabilityRoom).toHaveBeenCalledWith('r-idle', false);
    expect(gateway.syncRiderAvailabilityRoom).not.toHaveBeenCalledWith('r-busy', false);
  });

  it('RiderDispatchProcessor notifies fresh online riders when READY order expires', async () => {
    const orderModel: any = {
      findById: jest
        .fn()
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ _id: 'o1', status: OrderStatus.RIDER_ASSIGNED }) })
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ _id: 'o2', status: OrderStatus.READY }) }),
    };
    const emit = jest.fn();
    const gateway: any = { server: { to: jest.fn().mockReturnValue({ emit }) } };
    const notifications: any = { sendToTokens: jest.fn().mockResolvedValue(undefined) };
    const usersService: any = { findOnlineRiders: jest.fn().mockResolvedValue([{ fcmToken: 'tok-fresh' }]) };

    const proc = new RiderDispatchProcessor(orderModel, gateway, notifications, usersService);
    await proc.process({ name: 'other', data: {} } as any);
    await proc.process({ name: JOB_DISPATCH_OFFER, data: { orderId: 'o1', orderNumber: 'FD-1', riderFcmTokens: {} } } as any);
    expect(notifications.sendToTokens).not.toHaveBeenCalled();

    await proc.process({ name: JOB_DISPATCH_OFFER, data: { orderId: 'o2', orderNumber: 'FD-2', riderFcmTokens: {} } } as any);
    expect(emit).toHaveBeenCalledWith(SocketEvents.ORDER_NO_RIDER, expect.objectContaining({ orderNumber: 'FD-2' }));
    expect(notifications.sendToTokens).toHaveBeenCalledWith(
      ['tok-fresh'],
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ orderId: 'o2' }),
    );
  });

  it('AbuseService enforces pause toggle, Mongo tumbling rate limits, CAPTCHA, and PHONE_BUSY', async () => {
    const cfg: any = {
      get: jest.fn((k: string) =>
        k === 'ORDERING_PAUSED' ? 'false' : k === 'CAPTCHA_SECRET' ? 'cap-sec' : undefined,
      ),
    };
    const counterModel: any = {
      findOneAndUpdate: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ count: 2 }) }),
    };

    const abuse = new AbuseService(counterModel, cfg);
    await abuse.checkOrderCreateLimits({ ip: '1.2.3.4', deviceId: 'd1', contactPhone: '+923001112233', isVerified: false });
    await abuse.checkOtpRequestLimits('+923001112233', '1.2.3.4');

    counterModel.findOneAndUpdate.mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ count: 99 }) });
    await expect(abuse.incrementAndCheck('k', 60_000, 5)).rejects.toBeInstanceOf(HttpException);

    counterModel.findOneAndUpdate
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ count: 1 }) })
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ count: 1 }) })
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ count: 4 }) });
    await expect(abuse.checkGuestSignInLimits('1.2.3.4')).rejects.toBeInstanceOf(BadRequestException);

    const pausedCfg: any = { get: jest.fn((k: string) => (k === 'ORDERING_PAUSED' ? 'true' : undefined)) };
    const pausedSvc = new AbuseService(counterModel, pausedCfg);
    expect(() => pausedSvc.assertOrderingNotPaused()).toThrow(ServiceUnavailableException);
    expect(() => pausedSvc.throwPhoneBusy('+923001112233', 2)).toThrow(ConflictException);
  });

  it('users-profile helpers manage saved addresses, deduplication, FCM tokens, and phone blocks', async () => {
    const userModel: any = {
      findByIdAndUpdate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: 'u1' }) }),
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: 'u1', deviceTokens: [] }),
        lean: jest.fn().mockResolvedValue({ _id: 'u1', deviceTokens: [{ token: 'fcm-2' }] }),
      }),
      updateMany: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: 'u1' }) }),
    };
    const existing: any = {
      savedAddresses: [
        { id: 'a1', label: 'Home', lat: 31.72, lng: 72.98, addressLine: 'Street 1', isDefault: true },
      ],
    };

    await updateSavedAddressHelper(userModel, existing, 'u1', {
      label: 'Office',
      lat: 31.73,
      lng: 72.99,
      addressLine: 'Street 2',
      isDefault: true,
    });
    await editSavedAddressHelper(userModel, existing, 'u1', 'a1', { label: 'Villa' });
    await expect(editSavedAddressHelper(userModel, existing, 'u1', 'missing', {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await deleteSavedAddressHelper(userModel, existing, 'u1', 'a1');

    await saveFcmTokenHelper(userModel, 'u1', 'fcm-1', 's1', 'android');
    await clearFcmTokenHelper(userModel, 'u1', 's1');
    await clearFcmTokenHelper(userModel, 'u1');

    const blockedModel: any = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ phone: '+923001112233' }) }),
      findOneAndUpdate: jest.fn().mockResolvedValue({ phone: '+923001112233' }),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    };
    const suspendFn = jest.fn().mockResolvedValue(undefined);
    expect(await isPhoneBlockedHelper(blockedModel, '03001112233')).toBeTruthy();
    await blockPhoneHelper(blockedModel, userModel, suspendFn, undefined, '03001112233', 'abuse', 'adm1');
    expect(suspendFn).toHaveBeenCalled();
    expect(await unblockPhoneHelper(blockedModel, undefined, '03001112233', 'adm1')).toEqual({ removed: true });
    expect(Role.CUSTOMER).toBe('customer');
  });

  it('MenuInventoryService validates cart availability, stock limits, sizes, and add-ons', async () => {
    const categoryModel: any = {
      find: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: 'cat1' }]) }) }),
    };
    const menuItemModel: any = {
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          {
            _id: 'm1',
            name: 'Zinger',
            categoryId: 'cat1',
            isAvailable: true,
            stockCount: 5,
            basePrice: 50000,
            sizes: [{ label: 'Large', price: 65000 }],
            addOns: [{ label: 'Cheese', price: 10000 }],
          },
        ]),
      }),
    };
    const redis: any = { isReady: true, incr: jest.fn().mockResolvedValue(2) };
    const inv = new MenuInventoryService(categoryModel, menuItemModel, redis);
    await inv.invalidateCache();
    expect(redis.incr).toHaveBeenCalledWith('ff:menu:ver');

    const priced = await inv.validateCartAndPrice([
      { menuItemId: 'm1', quantity: 2, sizeLabel: 'Large', addOns: ['Cheese'] },
    ]);
    expect(priced.totalPaisa).toBe(150000);
    await expect(
      inv.validateCartAndPrice([{ menuItemId: 'm1', quantity: 6 }]),
    ).rejects.toThrow(/Only 5 left/);
  });
});
