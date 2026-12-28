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

import { BadRequestException } from '@nestjs/common';
import { OrderStatus, PaymentMethod, Role, SocketEvents } from '@fastfood/shared-types';
import { OrderDeliveryService } from './order-delivery.service';
import { OrderDispatchService } from './order-dispatch.service';
import { OrderQuoteService } from './order-quote.service';
import { OrderQueriesService } from './order-queries.service';
import { OrderCheckoutService } from './order-checkout.service';
import { emitOrderEvent } from './order-owner';
import { JOB_DISPATCH_OFFER, RiderDispatchProcessor } from '../../jobs/rider-dispatch.processor';
import { DispatchSweeperService } from '../../jobs/dispatch-sweeper.service';

describe('Order Lifecycle Audit Fixes (Findings 1–6)', () => {
  it('Finding 1: adminDeliverOverride credits actual collected cash (0 on waived, partial on discount, capped at expectedPaisa on tip)', async () => {
    const existing = {
      _id: { toString: () => 'ord-override-1' },
      orderNumber: 'FD-2001',
      customerId: 'cust-1',
      riderId: 'rider-1',
      status: OrderStatus.PICKED_UP,
      totalPaisa: 85000,
      payment: { method: PaymentMethod.COD, status: 'pending' },
    };
    const orderModel: any = {
      findById: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(existing) }),
      findOneAndUpdate: jest.fn().mockImplementation(async (_f: any, update: any) => ({
        ...existing,
        ...update.$set,
      })),
    };
    const ridersService: any = { addUnsettledCash: jest.fn().mockResolvedValue(undefined) };
    const usersService: any = { findById: jest.fn().mockResolvedValue(null), adjustLoyaltyPoints: jest.fn() };
    const gateway: any = { emitToOrder: jest.fn(), emitToRestaurant: jest.fn(), emitToCustomer: jest.fn() };
    const notifications: any = { notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined) };

    const delivery = new OrderDeliveryService(orderModel, ridersService, usersService, gateway, notifications);

    // 1. Waived complimentary override (0 paisa collected) -> 0 rider liability
    await delivery.adminDeliverOverride('ord-override-1', 'admin-1', 0, 'Complimentary replacement');
    expect(ridersService.addUnsettledCash).not.toHaveBeenCalled();

    // 2. Partial cash override (40,000 paisa collected on 85,000 order) -> 40,000 rider liability
    await delivery.adminDeliverOverride('ord-override-1', 'admin-1', 40000, 'Approved Rs 450 goodwill discount');
    expect(ridersService.addUnsettledCash).toHaveBeenLastCalledWith('rider-1', 40000);

    // 3. Overpayment / customer tip (100,000 collected on 85,000 order) -> capped at 85,000
    await delivery.adminDeliverOverride('ord-override-1', 'admin-1', 100000, 'Full COD + tip');
    expect(ridersService.addUnsettledCash).toHaveBeenLastCalledWith('rider-1', 85000);
  });

  it('Finding 2: releaseResourcesOnCancel restocks pre-cook cancels only, while always refunding loyalty & promo', async () => {
    const orderModel: any = { updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };
    const menuService: any = { releaseStock: jest.fn().mockResolvedValue(undefined) };
    const usersService: any = { adjustLoyaltyPoints: jest.fn().mockResolvedValue(undefined) };
    const promosService: any = { refund: jest.fn().mockResolvedValue(undefined) };
    const dispatch = new OrderDispatchService(
      orderModel,
      menuService,
      {} as any,
      {} as any,
      usersService,
      null,
      promosService,
    );

    const makeOrder = (status: OrderStatus) => ({
      _id: `ord-${status}`,
      status,
      customerId: 'cust-9',
      stockReserved: true,
      items: [{ menuItemId: 'm1', quantity: 2 }],
      loyaltyPointsUsed: 40,
      promoCode: 'CHINIOT10',
      promoConsumed: true,
    });

    await dispatch.releaseResourcesOnCancel(makeOrder(OrderStatus.PLACED), OrderStatus.CANCELLED);
    await dispatch.releaseResourcesOnCancel(makeOrder(OrderStatus.ACCEPTED), OrderStatus.CANCELLED);
    expect(menuService.releaseStock).toHaveBeenCalledTimes(2);

    await dispatch.releaseResourcesOnCancel(makeOrder(OrderStatus.PREPARING), OrderStatus.CANCELLED);
    await dispatch.releaseResourcesOnCancel(makeOrder(OrderStatus.READY), OrderStatus.CANCELLED);
    await dispatch.releaseResourcesOnCancel(makeOrder(OrderStatus.RIDER_ASSIGNED), OrderStatus.CANCELLED);
    // Still 2: cooked food is never auto-returned to raw sellable stockCount
    expect(menuService.releaseStock).toHaveBeenCalledTimes(2);
    // All 5 cancellations refunded loyalty points and promo usage
    expect(usersService.adjustLoyaltyPoints).toHaveBeenCalledTimes(5);
    expect(promosService.refund).toHaveBeenCalledTimes(5);
  });

  it('Finding 3 & 6: emitOrderEvent notifies assigned rider user room and pushes to guest deviceFcmToken', async () => {
    const gateway: any = {
      emitToCustomer: jest.fn(),
      emitToSession: jest.fn(),
      emitToOrder: jest.fn(),
      emitToRestaurant: jest.fn(),
    };
    const notifications: any = {
      notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined),
    };

    await emitOrderEvent(
      gateway,
      notifications,
      undefined,
      {
        _id: 'ord-guest-1',
        orderNumber: 'FD-3001',
        customerId: null,
        placedBySessionId: 'sess-guest-1',
        riderId: 'rider-42',
        deviceFcmToken: 'guest-device-fcm-tok',
      },
      SocketEvents.ORDER_STATUS,
      { orderId: 'ord-guest-1', status: OrderStatus.DELIVERED },
      OrderStatus.DELIVERED,
    );

    expect(gateway.emitToSession).toHaveBeenCalledWith('sess-guest-1', SocketEvents.ORDER_STATUS, {
      orderId: 'ord-guest-1',
      status: OrderStatus.DELIVERED,
    });
    expect(gateway.emitToCustomer).toHaveBeenCalledWith('rider-42', SocketEvents.ORDER_STATUS, {
      orderId: 'ord-guest-1',
      status: OrderStatus.DELIVERED,
    });
    expect(notifications.notifyCustomerOrderStatus).toHaveBeenCalledWith(
      'guest-device-fcm-tok',
      'FD-3001',
      OrderStatus.DELIVERED,
      'ord-guest-1',
    );
  });

  it('Finding 4: OrderQuoteService and OrderQueriesService honor configured storeCfg restaurant coordinates', async () => {
    // Store moved slightly north-east inside Chiniot (31.745, 73.005) with tight 2 km radius
    const customOrigin = { restaurantLat: 31.745, restaurantLng: 73.005, maxDeliveryRadiusKm: 2 };
    const appConfig: any = {
      assertStoreAcceptingOrders: jest.fn().mockResolvedValue(customOrigin),
      getPublicConfig: jest.fn().mockResolvedValue(customOrigin),
    };
    const menuService: any = {
      validateCartAndPrice: jest.fn().mockResolvedValue({
        itemSnapshots: [{ menuItemId: 'm1', name: 'Zinger', unitPricePaisa: 50000, quantity: 1, lineTotalPaisa: 50000 }],
        totalPaisa: 50000,
      }),
    };
    const orderModel: any = {
      countDocuments: jest.fn().mockResolvedValue(0),
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'ord-loc-1',
          customerId: 'cust-1',
          status: OrderStatus.PREPARING,
        }),
      }),
    };
    const usersService: any = { findById: jest.fn().mockResolvedValue(null), findManyByIds: jest.fn().mockResolvedValue([]) };

    const quoteSvc = new OrderQuoteService(orderModel, menuService, usersService, undefined, appConfig);
    // Point near customOrigin (0.3 km away) succeeds, while default Chiniot center (31.72, 72.9789 -> ~3.7 km away) rejects
    const nearQuote = await quoteSvc.computeQuote({
      items: [{ menuItemId: 'm1', quantity: 1 }],
      deliveryAddress: { lat: 31.746, lng: 73.006 },
    });
    expect(nearQuote.distanceKm).toBeLessThan(1);

    await expect(
      quoteSvc.computeQuote({
        items: [{ menuItemId: 'm1', quantity: 1 }],
        deliveryAddress: { lat: 31.72, lng: 72.9789 },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const queriesSvc = new OrderQueriesService(orderModel, usersService, undefined, appConfig);
    const snap = await queriesSvc.getTrackingSnapshot('ord-loc-1', {
      sub: 'cust-1',
      userId: 'cust-1',
      role: Role.CUSTOMER,
      sessionId: 's1',
      sessionLevel: 'verified',
    });
    expect(snap.restaurantLocation).toEqual({ lat: 31.745, lng: 73.005 });
  });

  it('Finding 5: 45s timeout escalation re-emits SocketEvents.DELIVERY_REQUEST in both processor and sweeper', async () => {
    const readyOrder = {
      _id: 'ord-ready-9',
      orderNumber: 'FD-4009',
      status: OrderStatus.READY,
      totalPaisa: 75000,
      items: [{ menuItemId: 'm1', quantity: 1 }, { menuItemId: 'm2', quantity: 1 }],
      deliveryAddress: { lat: 31.725, lng: 72.982 },
    };
    const procOrderModel: any = {
      findById: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(readyOrder) }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    const gateway: any = {
      server: { to: jest.fn().mockReturnValue({ emit: jest.fn() }) },
      emitToAvailableRiders: jest.fn(),
      emitToRestaurant: jest.fn(),
    };
    const notifications: any = { sendToTokens: jest.fn().mockResolvedValue(undefined) };
    const usersService: any = { findOnlineRiders: jest.fn().mockResolvedValue([]) };

    const processor = new RiderDispatchProcessor(procOrderModel, gateway, notifications, usersService);
    await processor.process({
      name: JOB_DISPATCH_OFFER,
      data: { orderId: 'ord-ready-9', orderNumber: 'FD-4009', riderFcmTokens: {} },
    } as any);

    expect(gateway.emitToAvailableRiders).toHaveBeenCalledWith(
      SocketEvents.DELIVERY_REQUEST,
      expect.objectContaining({
        orderId: 'ord-ready-9',
        orderNumber: 'FD-4009',
        totalPaisa: 75000,
        itemCount: 2,
        expiresAt: expect.any(String),
      }),
    );

    gateway.emitToAvailableRiders.mockClear();
    const sweepOrderModel: any = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([readyOrder]),
          }),
        }),
      }),
      findOneAndUpdate: jest.fn().mockResolvedValue(readyOrder),
    };
    const sweeper = new DispatchSweeperService(sweepOrderModel, gateway, notifications, usersService);
    await sweeper.sweep();

    expect(gateway.emitToAvailableRiders).toHaveBeenCalledWith(
      SocketEvents.DELIVERY_REQUEST,
      expect.objectContaining({
        orderId: 'ord-ready-9',
        orderNumber: 'FD-4009',
        totalPaisa: 75000,
        itemCount: 2,
      }),
    );
  });

  it('Finding 6: OrderCheckoutService persists trimmed deviceFcmToken on saved orders', async () => {
    const savedDocs: any[] = [];
    const orderModel: any = jest.fn().mockImplementation((data: any) => ({
      ...data,
      _id: { toString: () => 'ord-fcm-1' },
      save: jest.fn().mockImplementation(async function (this: any) {
        savedDocs.push(this);
        return this;
      }),
    }));
    orderModel.countDocuments = jest.fn().mockResolvedValue(0);

    const counterModel: any = { findOneAndUpdate: jest.fn().mockResolvedValue({ seq: 5001 }) };
    const quoteService: any = {
      computeQuote: jest.fn().mockResolvedValue({
        itemSnapshots: [{ menuItemId: 'm1', name: 'Burger', unitPricePaisa: 50000, quantity: 1, lineTotalPaisa: 50000 }],
        subtotalPaisa: 50000,
        deliveryFeePaisa: 10000,
        discountPaisa: 0,
        loyaltyPointsUsed: 0,
        loyaltyDiscountPaisa: 0,
        loyaltyPointsEarned: 0,
        totalPaisa: 60000,
        estimatedPrepMinutes: 15,
        etaMinutes: 30,
        estimatedDeliveryAt: new Date(),
      }),
    };
    const checkout = new OrderCheckoutService(
      orderModel,
      counterModel,
      {} as any,
      { findById: jest.fn().mockResolvedValue(null) } as any,
      { emitToRestaurant: jest.fn() } as any,
      quoteService,
    );

    await checkout.create(
      {
        sub: 'guest-1',
        userId: 'guest-1',
        role: Role.CUSTOMER,
        sessionId: 'sess-limited-1',
        sessionLevel: 'limited',
      },
      {
        items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
        deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Street 3, Chiniot' },
        payment: { method: 'cod' },
        contactName: 'Guest Ali',
        contactPhone: '03001234567',
        deviceFcmToken: '  fcm-native-device-token-123  ',
      },
    );

    expect(savedDocs).toHaveLength(1);
    expect(savedDocs[0].deviceFcmToken).toBe('fcm-native-device-token-123');
    expect(savedDocs[0].customerId).toBeNull();
    expect(savedDocs[0].placedBySessionId).toBe('sess-limited-1');
  });
});
