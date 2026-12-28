import { OrderStatus, Role } from '@fastfood/shared-types';
import { RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({ Queue: class {} }));

import { OrderDispatchService } from './order-dispatch.service';
import { OrderQueriesService } from './order-queries.service';

describe('Rider Start Location & Tracking Snapshot', () => {
  const baseOrder = {
    _id: 'ord-track-1',
    orderNumber: 'FD-1099',
    customerId: 'cust-1',
    status: OrderStatus.READY,
    riderId: null,
    items: [{ menuItemId: 'm1', name: 'Burger', unitPricePaisa: 50000, quantity: 1, lineTotalPaisa: 50000 }],
    totalPaisa: 50000,
    deliveryAddress: { lat: 31.74, lng: 72.9989, addressLine: 'Street 5' },
    statusHistory: [],
  };

  function makeHarness(overrides: {
    existingOrder?: any;
    redisRiderLoc?: { lat: number; lng: number } | null;
    storeLat?: number;
    storeLng?: number;
  } = {}) {
    let capturedSet: Record<string, any> = {};
    const existing = overrides.existingOrder ?? baseOrder;

    const orderModel: any = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
      findById: jest.fn().mockImplementation(() => {
        const doc = { ...existing };
        return Object.assign(Promise.resolve(doc), { lean: jest.fn().mockResolvedValue(doc) });
      }),
      findOneAndUpdate: jest.fn().mockImplementation(async (_f: any, update: any) => {
        capturedSet = update.$set;
        return { ...existing, ...update.$set };
      }),
    };

    const riderDoc = {
      _id: 'rider-7',
      name: 'Rider Seven',
      role: Role.RIDER,
      isSuspended: false,
      isActive: true,
      isOnline: true,
    };
    const usersService: any = {
      findById: jest.fn().mockResolvedValue(riderDoc),
      findManyByIds: jest.fn().mockResolvedValue([riderDoc]),
      findOnlineRiders: jest.fn().mockResolvedValue([]),
    };
    const gateway: any = {
      emitToAvailableRiders: jest.fn(),
      emitToCustomer: jest.fn(),
      emitToOrder: jest.fn(),
      emitToRestaurant: jest.fn(),
    };
    const notifications: any = {
      notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined),
      notifyRiderDeliveryRequest: jest.fn().mockResolvedValue(undefined),
    };
    const redisService: any = {
      getRiderLocation: jest.fn().mockResolvedValue(overrides.redisRiderLoc ?? null),
    };
    const appConfig: any = {
      getPublicConfig: jest.fn().mockResolvedValue({
        restaurantLat: overrides.storeLat ?? RESTAURANT_LAT,
        restaurantLng: overrides.storeLng ?? RESTAURANT_LNG,
      }),
    };

    const dispatch = new OrderDispatchService(
      orderModel,
      {} as any,
      notifications,
      gateway,
      usersService,
      null,
      undefined,
      appConfig,
      redisService,
    );

    const queries = new OrderQueriesService(orderModel, usersService, redisService);

    return { dispatch, queries, getCapturedSet: () => capturedSet, redisService };
  }

  it('captures live Redis rider GPS as riderStartLocation on riderAccept', async () => {
    const liveOrigin = { lat: 31.712, lng: 72.968 };
    const { dispatch, getCapturedSet } = makeHarness({ redisRiderLoc: liveOrigin });

    const saved = await dispatch.riderAccept('ord-track-1', 'rider-7');

    expect(getCapturedSet().riderStartLocation).toMatchObject({
      lat: 31.712,
      lng: 72.968,
      capturedAt: expect.any(Date),
    });
    expect(saved.riderStartLocation?.lat).toBe(31.712);
  });

  it('falls back to configured store origin on assignRider when rider Redis GPS is missing', async () => {
    const { dispatch, getCapturedSet } = makeHarness({
      redisRiderLoc: null,
      storeLat: 31.7215,
      storeLng: 72.9801,
    });

    await dispatch.assignRider('ord-track-1', 'rider-7', 'admin-1');

    expect(getCapturedSet().riderStartLocation).toMatchObject({
      lat: 31.7215,
      lng: 72.9801,
      capturedAt: expect.any(Date),
    });
  });

  it('clears riderStartLocation on unassignRider and returns start/live locations in getTrackingSnapshot', async () => {
    const startOrigin = { lat: 31.715, lng: 72.971 };
    const currentPos = { lat: 31.729, lng: 72.985 };
    const assignedOrder = {
      ...baseOrder,
      status: OrderStatus.RIDER_ASSIGNED,
      riderId: 'rider-7',
      riderStartLocation: startOrigin,
    };

    const { dispatch, queries, getCapturedSet } = makeHarness({
      existingOrder: assignedOrder,
      redisRiderLoc: currentPos,
    });

    const snapshot = await queries.getTrackingSnapshot('ord-track-1', {
      sub: 'cust-1',
      userId: 'cust-1',
      role: Role.CUSTOMER,
      sessionId: 'sess-1',
      sessionLevel: 'verified',
    });

    expect(snapshot.riderStartLocation).toEqual(startOrigin);
    expect(snapshot.riderLocation).toEqual(currentPos);
    expect(snapshot.restaurantLocation).toEqual({ lat: RESTAURANT_LAT, lng: RESTAURANT_LNG });

    await dispatch.unassignRider('ord-track-1', 'admin-1', 'Reassigning');
    expect(getCapturedSet().riderStartLocation).toBeNull();
  });
});
