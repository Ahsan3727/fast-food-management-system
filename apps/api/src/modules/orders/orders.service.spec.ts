import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { OrderStatus } from '@fastfood/shared-types';

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({
  Queue: class {},
}));

import { OrdersService } from './orders.service';

function buildService(overrides: {
  existingOrder?: any;
  counterSeq?: number;
  itemSnapshots?: any[];
  subtotalPaisa?: number;
} = {}) {
  const savedOrders: any[] = [];

  const orderInstance = (data: any) => ({
    ...data,
    _id: { toString: () => 'order-id-123' },
    save: jest.fn().mockImplementation(async function (this: any) {
      savedOrders.push(this);
      return this;
    }),
  });

  const orderModel: any = jest.fn().mockImplementation(orderInstance);
  orderModel.findOne = jest.fn().mockReturnValue({
    lean: jest.fn().mockResolvedValue(null),
    sort: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue({ orderNumber: 'FD-1050' }),
    }),
  });
  orderModel.findById = jest.fn().mockImplementation(async (_id: string) => {
    if (overrides.existingOrder) {
      return {
        ...overrides.existingOrder,
        save: jest.fn().mockImplementation(async function (this: any) { return this; }),
      };
    }
    return null;
  });
  // Default compare-and-swap behaviour: apply $set/$push to the existing order.
  // Individual tests override this when they need a conflict (null) response.
  orderModel.findOneAndUpdate = jest.fn().mockImplementation(async (_filter: any, update: any) => {
    if (!overrides.existingOrder) return null;
    const doc: any = { ...overrides.existingOrder };
    if (update?.$set) Object.assign(doc, update.$set);
    if (update?.$push?.statusHistory) {
      doc.statusHistory = [...(doc.statusHistory ?? []), update.$push.statusHistory];
    }
    return doc;
  });

  const counterModel: any = {
    findOneAndUpdate: jest.fn().mockResolvedValue({ seq: overrides.counterSeq ?? 1051 }),
  };

  const menuService: any = {
    validateCartAndPrice: jest.fn().mockResolvedValue({
      itemSnapshots: overrides.itemSnapshots ?? [
        { menuItemId: 'item-1', name: 'Burger', unitPricePaisa: 50000, quantity: 1, lineTotalPaisa: 50000 },
      ],
      totalPaisa: overrides.subtotalPaisa ?? 50000,
    }),
  };

  const notifications: any = {
    notifyCustomerOrderStatus: jest.fn(),
    notifyRiderDeliveryRequest: jest.fn(),
    sendToTokens: jest.fn(),
  };

  const gateway: any = {
    emitToRestaurant: jest.fn(),
    emitToOrder: jest.fn(),
    emitToCustomer: jest.fn(),
    emitToAvailableRiders: jest.fn(),
  };

  const usersService: any = {
    findById: jest.fn().mockResolvedValue({ _id: 'cust-1', name: 'Test User', phone: '03001112222', role: 'rider', isSuspended: false }),
    findManyByIds: jest.fn().mockResolvedValue([
      { _id: 'cust-1', name: 'Customer A', phone: '03001111111' },
      { _id: 'rider-1', name: 'Rider B', phone: '03002222222' },
    ]),
    findOnlineRiders: jest.fn().mockResolvedValue([]),
  };

  const ridersService: any = {
    addUnsettledCash: jest.fn(),
  };

  const service = new OrdersService(
    orderModel,
    counterModel,
    menuService,
    notifications,
    gateway,
    usersService,
    ridersService,
    null,
  );

  return { service, orderModel, counterModel, menuService, gateway, savedOrders, usersService, ridersService };
}

describe('OrdersService (Phase 1)', () => {
  describe('create()', () => {
    it('calculates subtotal, delivery fee, total, and uses atomic counter', async () => {
      const { service } = buildService({ subtotalPaisa: 50000 }); // Rs. 500 (< Rs. 1000 free threshold)

      const order = await service.create('cust-1', {
        items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
        deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Railway Road, Chiniot' },
        payment: { method: 'cod' },
      });

      expect(order.orderNumber).toBe('FD-1051');
      expect(order.subtotalPaisa).toBe(50000);
      expect(order.deliveryFeePaisa).toBe(10000); // Rs. 100 delivery fee
      expect(order.totalPaisa).toBe(60000); // 50000 + 10000
      expect(order.status).toBe(OrderStatus.PLACED);
    });

    it('accepts Chiniot addresses even when legacy Lahore env values are set', async () => {
      const saved = {
        RESTAURANT_LAT: process.env.RESTAURANT_LAT,
        RESTAURANT_LNG: process.env.RESTAURANT_LNG,
        MAX_DELIVERY_RADIUS_KM: process.env.MAX_DELIVERY_RADIUS_KM,
      };
      process.env.RESTAURANT_LAT = '31.5204';
      process.env.RESTAURANT_LNG = '74.3587';
      process.env.MAX_DELIVERY_RADIUS_KM = '25';

      try {
        const { service } = buildService({ subtotalPaisa: 50000 });
        const order = await service.create('cust-1', {
          items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
          deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Railway Road, Chiniot' },
          payment: { method: 'cod' },
        });
        expect(order.status).toBe(OrderStatus.PLACED);
      } finally {
        for (const [key, value] of Object.entries(saved)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    });

    it('waives delivery fee when subtotal is at or above free threshold', async () => {
      const { service } = buildService({ subtotalPaisa: 120000 }); // Rs. 1200 (>= Rs. 1000)

      const order = await service.create('cust-1', {
        items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 2 }],
        deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Katchery Bazaar, Chiniot' },
        payment: { method: 'cod' },
      });

      expect(order.subtotalPaisa).toBe(120000);
      expect(order.deliveryFeePaisa).toBe(0);
      expect(order.totalPaisa).toBe(120000);
    });

    it('rejects order when delivery address is outside the delivery radius', async () => {
      const { service } = buildService();

      // Jhang is outside the 15 km Chiniot service area
      await expect(
        service.create('cust-1', {
          items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
          deliveryAddress: { lat: 31.27, lng: 72.33, addressLine: 'Jhang, Punjab' },
          payment: { method: 'cod' },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('scopes the idempotency lookup to the requesting customer', async () => {
      const { service, orderModel } = buildService();

      await service.create('cust-1', {
        items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
        deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Railway Road, Chiniot' },
        payment: { method: 'cod' },
        idempotencyKey: 'idem-123',
      });

      // Without customerId, a key sent by customer B would return customer A's order.
      expect(orderModel.findOne).toHaveBeenCalledWith({
        idempotencyKey: 'idem-123',
        customerId: 'cust-1',
      });
    });

    it('rejects an unreasonably long idempotency key before it reaches MongoDB', async () => {
      const { service } = buildService();

      await expect(
        service.create('cust-1', {
          items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
          deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Railway Road, Chiniot' },
          payment: { method: 'cod' },
          idempotencyKey: 'x'.repeat(129),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns the winning order when two identical requests race on the unique key', async () => {
      const { service, orderModel } = buildService();
      const winner = { _id: 'order-winner', idempotencyKey: 'idem-race' };

      // First lookup misses, the insert loses the race (duplicate key 11000),
      // and the second lookup finds the order the other request created.
      orderModel.findOne = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(winner),
      });
      orderModel.mockImplementationOnce(() => ({
        save: jest.fn().mockRejectedValue({ code: 11000 }),
      }));

      const result = await service.create('cust-1', {
        items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
        deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Railway Road, Chiniot' },
        payment: { method: 'cod' },
        idempotencyKey: 'idem-race',
      });

      expect(result).toBe(winner);
    });

    it('normalises NaN pagination instead of calling skip(NaN)', async () => {
      const { service, orderModel } = buildService();
      const lean = jest.fn().mockResolvedValue([]);
      const limit = jest.fn().mockReturnValue({ lean });
      const skip = jest.fn().mockReturnValue({ limit });
      const sort = jest.fn().mockReturnValue({ skip });
      orderModel.find = jest.fn().mockReturnValue({ sort });

      await service.listForCustomer('cust-1', Number.NaN, Number.NaN);

      expect(skip).toHaveBeenCalledWith(0);
      expect(limit).toHaveBeenCalledWith(20);
    });
  });

  describe('cancel()', () => {
    it('allows customer to cancel when order is in PLACED status', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-1',
        status: OrderStatus.PLACED,
        statusHistory: [],
      };
      const { service, gateway } = buildService({ existingOrder });

      const cancelled = await service.cancel('order-123', 'cust-1', 'Changed my mind');

      expect(cancelled.status).toBe(OrderStatus.CANCELLED);
      expect(cancelled.cancellationReason).toBe('Changed my mind');
      expect(gateway.emitToOrder).toHaveBeenCalledWith('order-123', 'order:status', {
        orderId: 'order-123',
        status: OrderStatus.CANCELLED,
      });
      expect(gateway.emitToRestaurant).toHaveBeenCalledWith('order:status', {
        orderId: 'order-123',
        status: OrderStatus.CANCELLED,
      });
    });

    it('refuses customer cancellation when order has transitioned past PLACED', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-1',
        status: OrderStatus.ACCEPTED,
        statusHistory: [],
      };
      const { service } = buildService({ existingOrder });

      await expect(
        service.cancel('order-123', 'cust-1', 'Changed my mind'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses cancellation if customerId does not match order owner', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-original',
        status: OrderStatus.PLACED,
        statusHistory: [],
      };
      const { service } = buildService({ existingOrder });

      await expect(
        service.cancel('order-123', 'cust-other', 'Changed my mind'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns a conflict when the order changed between read and cancel', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-1',
        status: OrderStatus.PLACED,
        statusHistory: [],
      };
      const { service, orderModel } = buildService({ existingOrder });
      orderModel.findOneAndUpdate = jest.fn().mockResolvedValue(null);

      await expect(
        service.cancel('order-123', 'cust-1', 'Changed my mind'),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('Security, State Machine & Delivery OTP Hardening', () => {
    it('blocks riders from setting DELIVERED via transition() (forces /deliver OTP route)', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-1',
        riderId: 'rider-1',
        status: OrderStatus.PICKED_UP,
        statusHistory: [],
      };
      const { service } = buildService({ existingOrder });

      await expect(
        service.transition('order-123', OrderStatus.DELIVERED, 'rider-1', 'rider' as any),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('blocks ADMIN from setting RIDER_ASSIGNED via transition() without riderId', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-1',
        status: OrderStatus.READY,
        statusHistory: [],
      };
      const { service } = buildService({ existingOrder });

      await expect(
        service.transition('order-123', OrderStatus.RIDER_ASSIGNED, 'admin-1', 'admin' as any),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('does not let a rider claim READY -> RIDER_ASSIGNED through transition()', async () => {
      // Regression: this path changed status without setting riderId, orphaning
      // the order. Assignment must go through /accept or /assign-rider.
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-1',
        riderId: 'rider-1',
        status: OrderStatus.READY,
        statusHistory: [],
      };
      const { service } = buildService({ existingOrder });

      await expect(
        service.transition('order-123', OrderStatus.RIDER_ASSIGNED, 'rider-1', 'rider' as any),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns a conflict when two actors transition the same order concurrently', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        orderNumber: 'FD-1051',
        customerId: 'cust-1',
        status: OrderStatus.READY,
        statusHistory: [],
      };
      const { service, orderModel } = buildService({ existingOrder });
      orderModel.findOneAndUpdate = jest.fn().mockResolvedValue(null);

      await expect(
        service.transition('order-123', OrderStatus.CANCELLED, 'staff-1', 'staff' as any, 'Kitchen out'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('allows STAFF to cancel an order in READY status and cancels rider offers', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        orderNumber: 'FD-1051',
        customerId: 'cust-1',
        status: OrderStatus.READY,
        statusHistory: [],
      };
      const { service, gateway } = buildService({ existingOrder });

      const saved = await service.transition('order-123', OrderStatus.CANCELLED, 'staff-1', 'staff' as any, 'Kitchen out');
      expect(saved.status).toBe(OrderStatus.CANCELLED);
      expect(gateway.emitToAvailableRiders).toHaveBeenCalledWith('delivery:request:cancelled', {
        orderId: 'order-123',
        orderNumber: 'FD-1051',
        reason: 'cancelled',
      });
    });

    it('allows assigned RIDER to mark PICKED_UP -> DELIVERY_FAILED and records failureReason', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        customerId: 'cust-1',
        riderId: 'rider-1',
        status: OrderStatus.PICKED_UP,
        statusHistory: [],
      };
      const { service } = buildService({ existingOrder });

      const saved = await service.transition(
        'order-123',
        OrderStatus.DELIVERY_FAILED,
        'rider-1',
        'rider' as any,
        'Customer unreachable',
      );
      expect(saved.status).toBe(OrderStatus.DELIVERY_FAILED);
      expect((saved as any).failureReason).toBe('Customer unreachable');
    });

    it('rejects partial COD collection with 409 CASH_MISMATCH and credits authoritative totalPaisa on full payment (WP-03)', async () => {
      const { service, orderModel, ridersService } = buildService();
      orderModel.findById = jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue({
          _id: 'order-123',
          orderNumber: 'FD-1051',
          customerId: 'cust-1',
          riderId: 'rider-1',
          status: OrderStatus.PICKED_UP,
          totalPaisa: 85000,
          payment: { method: 'cod', status: 'pending' },
          deliveryOtpAttempts: 0,
        }),
      });

      await expect(
        service.verifyOtpAndDeliver('order-123', 'rider-1', '123456', 0),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(ridersService.addUnsettledCash).not.toHaveBeenCalled();

      orderModel.findOneAndUpdate = jest.fn().mockResolvedValue({
        _id: { toString: () => 'order-123' },
        orderNumber: 'FD-1051',
        customerId: 'cust-1',
        riderId: 'rider-1',
        totalPaisa: 85000,
        payment: { method: 'cod', status: 'collected', amountCollectedPaisa: 90000 },
      });

      await service.verifyOtpAndDeliver('order-123', 'rider-1', '123456', 90000);
      expect(ridersService.addUnsettledCash).toHaveBeenCalledWith('rider-1', 85000);
    });

    it('prevents double debt counting when concurrent deliver requests hit and rejects wrong OTP after 5 attempts', async () => {
      const { service, orderModel, ridersService } = buildService();
      const select = jest.fn().mockResolvedValue({
        _id: 'order-123',
        riderId: 'rider-1',
        status: OrderStatus.DELIVERED,
        deliveryOtpAttempts: 0,
      });
      orderModel.findOneAndUpdate = jest.fn().mockResolvedValue(null);
      orderModel.findById = jest.fn().mockReturnValue({ select });

      await expect(
        service.verifyOtpAndDeliver('order-123', 'rider-1', '123456', 85000),
      ).rejects.toThrow(/already been delivered/i);
      expect(ridersService.addUnsettledCash).not.toHaveBeenCalled();

      // Now simulate wrong OTP on 5th attempt
      select.mockResolvedValue({
        _id: 'order-123',
        riderId: 'rider-1',
        status: OrderStatus.PICKED_UP,
        deliveryOtp: '999999',
        deliveryOtpAttempts: 4,
      });
      orderModel.findOneAndUpdate = jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ deliveryOtpAttempts: 5 });

      await expect(
        service.verifyOtpAndDeliver('order-123', 'rider-1', '000000', 85000),
      ).rejects.toThrow(/Too many invalid OTP attempts/i);
    });

    it('hides customer PII and street address from getAvailableOrders()', async () => {
      const { service, orderModel } = buildService();
      const lean = jest.fn().mockResolvedValue([]);
      const select = jest.fn().mockReturnValue({ lean });
      const sort = jest.fn().mockReturnValue({ select });
      orderModel.find = jest.fn().mockReturnValue({ sort });

      await service.getAvailableOrders();
      expect(select).toHaveBeenCalledWith('-deliveryOtp -deliveryAddress.addressLine -deliveryAddress.landmark');
    });

    it('enriches assigned rider contact for customer and customer contact for assigned rider in getById()', async () => {
      const { service, orderModel } = buildService();
      orderModel.findById = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'order-123',
          customerId: 'cust-1',
          riderId: 'rider-1',
          status: OrderStatus.PICKED_UP,
        }),
      });

      const forCustomer: any = await service.getById('order-123', 'cust-1', 'customer' as any);
      expect(forCustomer.rider.name).toBe('Rider B');
      expect(forCustomer.customerName).toBeUndefined();

      const forRider: any = await service.getById('order-123', 'rider-1', 'rider' as any);
      expect(forRider.customer.name).toBe('Customer A');
      expect(forRider.riderName).toBeUndefined();
    });

    it('assigns an active rider via assignRider() and rejects non-rider users', async () => {
      const { service, orderModel, usersService, gateway } = buildService();
      orderModel.findOneAndUpdate = jest.fn().mockResolvedValue({
        _id: { toString: () => 'order-123' },
        orderNumber: 'FD-1051',
        customerId: 'cust-1',
        riderId: 'rider-1',
        status: OrderStatus.RIDER_ASSIGNED,
      });

      const assigned = await service.assignRider('order-123', 'rider-1', 'admin-1');
      expect(assigned.status).toBe(OrderStatus.RIDER_ASSIGNED);
      expect(gateway.emitToAvailableRiders).toHaveBeenCalledWith('delivery:request:cancelled', {
        orderId: 'order-123',
        orderNumber: 'FD-1051',
        reason: 'accepted',
      });

      usersService.findById.mockResolvedValueOnce({ _id: 'cust-1', role: 'customer', isSuspended: false });
      await expect(service.assignRider('order-123', 'cust-1', 'admin-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns paginated listAll() with { items, total, page, limit }', async () => {
      const { service, orderModel } = buildService();
      orderModel.find = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          skip: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([{ _id: 'o1', customerId: 'cust-1' }]),
            }),
          }),
        }),
      });
      orderModel.countDocuments = jest.fn().mockResolvedValue(42);

      const res = await service.listAll(undefined, 2, 10);
      expect(res.total).toBe(42);
      expect(res.page).toBe(2);
      expect(res.limit).toBe(10);
      expect(res.items[0].customerName).toBe('Customer A');
    });

    it('computes Asia/Karachi analytics with zero-filled revenueTrend', async () => {
      const { service, orderModel } = buildService();
      orderModel.aggregate = jest
        .fn()
        .mockResolvedValueOnce([{ _id: '2026-12-12', revenuePaisa: 120000, count: 2 }])
        .mockResolvedValueOnce([{ _id: OrderStatus.DELIVERED, count: 2 }, { _id: OrderStatus.CANCELLED, count: 1 }])
        .mockResolvedValueOnce([{ _id: 19, orders: 3 }])
        .mockResolvedValueOnce([{ _id: 'm1', name: 'Classic Burger', qty: 4, revenuePaisa: 120000 }]);

      const analytics = await service.getAnalytics(7);
      expect(analytics.timezone).toBe('Asia/Karachi');
      expect(analytics.rangeDays).toBe(7);
      expect(analytics.revenueTrend).toHaveLength(7);
      expect(analytics.hourlyBreakdown).toHaveLength(24);
      expect(analytics.hourlyBreakdown[19]).toEqual({ hour: '19:00', orders: 3 });
      expect(analytics.summary).toEqual({
        totalRevenuePaisa: 120000,
        deliveredCount: 2,
        totalOrdersCount: 3,
        avgOrderValuePaisa: 60000,
      });
      expect(orderModel.aggregate.mock.calls[0][0][1].$group._id.$dateToString.timezone).toBe('Asia/Karachi');
      expect(orderModel.aggregate.mock.calls[2][0][1].$group._id.$hour.timezone).toBe('Asia/Karachi');
    });

    it('gracefully survives Redis dispatchQueue failures when transitioning to READY', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        orderNumber: 'FD-1051',
        customerId: 'cust-1',
        status: OrderStatus.PREPARING,
        items: [{ menuItemId: 'm1', quantity: 1 }],
        totalPaisa: 50000,
        deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Chiniot' },
        statusHistory: [],
      };
      const { service } = buildService({ existingOrder });
      (service as any).dispatchQueue = { add: jest.fn().mockRejectedValue(new Error('Redis offline')) };

      const saved = await service.transition('order-123', OrderStatus.READY, 'admin-1', 'admin' as any);
      expect(saved.status).toBe(OrderStatus.READY);
    });

    it('allows ADMIN/STAFF to unassign a rider back to READY and notifies old rider', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        orderNumber: 'FD-1051',
        customerId: 'cust-1',
        riderId: 'rider-1',
        status: OrderStatus.RIDER_ASSIGNED,
        items: [{ menuItemId: 'm1', quantity: 1 }],
        totalPaisa: 50000,
        deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Chiniot' },
      };
      const { service, orderModel, gateway } = buildService({ existingOrder });
      orderModel.findById = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(existingOrder) });
      orderModel.findOneAndUpdate = jest.fn().mockResolvedValue({
        ...existingOrder,
        status: OrderStatus.READY,
        riderId: null,
      });

      const saved = await service.unassignRider('order-123', 'admin-1', 'Bike flat');
      expect(saved.status).toBe(OrderStatus.READY);
      expect(gateway.emitToCustomer).toHaveBeenCalledWith('rider-1', 'order:status', {
        orderId: 'order-123',
        status: OrderStatus.CANCELLED,
      });
    });

    it('allows ADMIN to complete delivery override when OTP is locked out', async () => {
      const existingOrder = {
        _id: { toString: () => 'order-123' },
        orderNumber: 'FD-1051',
        customerId: 'cust-1',
        riderId: 'rider-1',
        status: OrderStatus.PICKED_UP,
        totalPaisa: 65000,
        payment: { method: 'cod', status: 'pending' },
      };
      const { service, orderModel, ridersService } = buildService({ existingOrder });
      orderModel.findById = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(existingOrder) });
      orderModel.findOneAndUpdate = jest.fn().mockResolvedValue({
        ...existingOrder,
        status: OrderStatus.DELIVERED,
        adminOverrideBy: 'admin-1',
      });

      const delivered = await service.adminDeliverOverride('order-123', 'admin-1', 65000, 'Verified by phone');
      expect(delivered.status).toBe(OrderStatus.DELIVERED);
      expect(ridersService.addUnsettledCash).toHaveBeenCalledWith('rider-1', 65000);
    });
  });
});
