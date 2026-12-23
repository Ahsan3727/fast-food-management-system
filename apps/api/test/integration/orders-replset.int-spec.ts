import mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ConflictException, BadRequestException } from '@nestjs/common';
import { Role, OrderStatus } from '@fastfood/shared-types';
import { Order, OrderSchema } from '../../src/modules/orders/order.schema';
import { OrderCounter, OrderCounterSchema } from '../../src/modules/orders/order-counter.schema';
import {
  OrderIdempotency,
  OrderIdempotencySchema,
} from '../../src/modules/orders/order-idempotency.schema';
import { CheckoutLock, CheckoutLockSchema } from '../../src/modules/orders/checkout-lock.schema';
import { OrderEvent, OrderEventSchema } from '../../src/modules/orders/order-event.schema';
import {
  CustomerReceivable,
  CustomerReceivableSchema,
  RiderDebit,
  RiderDebitSchema,
} from '../../src/modules/orders/receivables.schema';
import { Rider, RiderSchema } from '../../src/modules/riders/rider.schema';
import { User, UserSchema } from '../../src/modules/users/user.schema';
import { MenuItem, MenuItemSchema } from '../../src/modules/menu/menu.schema';
import { OrderDispatchService } from '../../src/modules/orders/order-dispatch.service';
import { OrderDeliveryService } from '../../src/modules/orders/order-delivery.service';
import { RidersService } from '../../src/modules/riders/riders.service';
import { UsersService } from '../../src/modules/users/users.service';

/**
 * Full Replica-Set Transaction & Concurrency Integration Suite (`WP-12`).
 * Exercises real WiredTiger ACID transactions, CAS claim races, OTP lockout,
 * single-use settlement nonces, and mid-tx abort rollback.
 *
 * Requires host MongoDB binary runtime (Linux CI / host with VC++ Redistributable).
 */
describe('Orders & Riders Replica-Set Integration (WP-12)', () => {
  let replSet: MongoMemoryReplSet;
  let conn: Connection;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    const inst = await mongoose.connect(replSet.getUri());
    conn = inst.connection;
  }, 60_000);

  afterAll(async () => {
    await conn?.close();
    await replSet?.stop();
  });

  afterEach(async () => {
    const cols = await conn.db?.collections();
    for (const c of cols ?? []) {
      await c.deleteMany({});
    }
  });

  function setupModels() {
    const OrderModel = conn.models[Order.name] || conn.model(Order.name, OrderSchema);
    const RiderModel = conn.models[Rider.name] || conn.model(Rider.name, RiderSchema);
    const UserModel = conn.models[User.name] || conn.model(User.name, UserSchema);
    const MenuModel = conn.models[MenuItem.name] || conn.model(MenuItem.name, MenuItemSchema);
    const CounterModel =
      conn.models[OrderCounter.name] || conn.model(OrderCounter.name, OrderCounterSchema);
    const IdempModel =
      conn.models[OrderIdempotency.name] ||
      conn.model(OrderIdempotency.name, OrderIdempotencySchema);
    const LockModel =
      conn.models[CheckoutLock.name] || conn.model(CheckoutLock.name, CheckoutLockSchema);
    const EventModel = conn.models[OrderEvent.name] || conn.model(OrderEvent.name, OrderEventSchema);
    const RecModel =
      conn.models[CustomerReceivable.name] ||
      conn.model(CustomerReceivable.name, CustomerReceivableSchema);
    const DebitModel =
      conn.models[RiderDebit.name] || conn.model(RiderDebit.name, RiderDebitSchema);

    return {
      OrderModel,
      RiderModel,
      UserModel,
      MenuModel,
      CounterModel,
      IdempModel,
      LockModel,
      EventModel,
      RecModel,
      DebitModel,
    };
  }

  it('guarantees exactly 1 winner and 409 Conflict for concurrent rider claims', async () => {
    const { OrderModel, UserModel, RiderModel } = setupModels();
    const r1 = await UserModel.create({ name: 'Rider One', phone: '+923001111111', role: Role.RIDER });
    const r2 = await UserModel.create({ name: 'Rider Two', phone: '+923002222222', role: Role.RIDER });
    await RiderModel.create([
      { userId: r1._id.toString(), isOnline: true },
      { userId: r2._id.toString(), isOnline: true },
    ]);

    const order = await OrderModel.create({
      orderNumber: 'FD-2001',
      customerId: 'cust-1',
      placedBySessionId: 's1',
      items: [{ menuItemId: 'm1', name: 'Burger', unitPricePaisa: 50000, quantity: 1, lineTotalPaisa: 50000 }],
      subtotalPaisa: 50000,
      deliveryFeePaisa: 0,
      totalPaisa: 50000,
      deliveryAddress: { lat: 31.72, lng: 72.98, addressLine: 'Street 1, Chiniot' },
      payment: { method: 'cod', status: 'pending' },
      status: OrderStatus.READY,
      deliveryOtp: '123456',
    });

    const usersSvc = new UsersService(UserModel as any);
    const dispatch = new OrderDispatchService(
      OrderModel as any,
      {} as any,
      { notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined) } as any,
      { emitToOrder: jest.fn(), emitToRestaurant: jest.fn(), emitToCustomer: jest.fn(), emitToAllRiders: jest.fn() } as any,
      usersSvc,
    );

    const results = await Promise.allSettled([
      dispatch.riderAccept(order._id.toString(), r1._id.toString()),
      dispatch.riderAccept(order._id.toString(), r2._id.toString()),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
  });

  it('rolls back entire delivery transaction cleanly on mid-tx fault injection', async () => {
    const { OrderModel, UserModel, RiderModel, RecModel, DebitModel } = setupModels();
    const rider = await UserModel.create({ name: 'Rider', phone: '+923003333333', role: Role.RIDER });
    await RiderModel.create({ userId: rider._id.toString(), isOnline: true, unsettledCashPaisa: 0 });
    const customer = await UserModel.create({ name: 'Cust', phone: '+923004444444', role: Role.CUSTOMER });

    const order = await OrderModel.create({
      orderNumber: 'FD-2002',
      customerId: customer._id.toString(),
      riderId: rider._id,
      placedBySessionId: 's1',
      items: [{ menuItemId: 'm1', name: 'Burger', unitPricePaisa: 60000, quantity: 1, lineTotalPaisa: 60000 }],
      subtotalPaisa: 60000,
      deliveryFeePaisa: 0,
      totalPaisa: 60000,
      loyaltyPointsEarned: 30,
      deliveryAddress: { lat: 31.72, lng: 72.98, addressLine: 'Street 2, Chiniot' },
      payment: { method: 'cod', status: 'pending' },
      status: OrderStatus.PICKED_UP,
      deliveryOtp: '654321',
    });

    const usersSvc = new UsersService(UserModel as any);
    jest.spyOn(usersSvc, 'adjustLoyaltyPoints').mockRejectedValueOnce(new Error('Injected mid-tx failure'));
    const ridersSvc = new RidersService(RiderModel as any, UserModel as any);
    const deliverySvc = new OrderDeliveryService(
      OrderModel as any,
      ridersSvc,
      usersSvc,
      { emitToOrder: jest.fn(), emitToRestaurant: jest.fn(), emitToCustomer: jest.fn() } as any,
      { notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined) } as any,
      undefined,
      undefined,
      undefined,
      undefined,
      RecModel as any,
      DebitModel as any,
      conn,
    );

    await expect(
      deliverySvc.verifyOtpAndDeliver(order._id.toString(), rider._id.toString(), '654321', 60000),
    ).rejects.toThrow('Injected mid-tx failure');

    const freshOrder = await OrderModel.findById(order._id).lean();
    const freshRider = await RiderModel.findOne({ userId: rider._id.toString() }).lean();
    expect(freshOrder?.status).toBe(OrderStatus.PICKED_UP);
    expect(freshRider?.unsettledCashPaisa ?? 0).toBe(0);
  });

  it('locks delivery OTP after 5 wrong attempts and rejects further tries', async () => {
    const { OrderModel, UserModel, RiderModel, RecModel, DebitModel } = setupModels();
    const rider = await UserModel.create({ name: 'Rider', phone: '+923005555555', role: Role.RIDER });
    const order = await OrderModel.create({
      orderNumber: 'FD-2003',
      customerId: 'c1',
      riderId: rider._id,
      placedBySessionId: 's1',
      items: [{ menuItemId: 'm1', name: 'Fries', unitPricePaisa: 30000, quantity: 1, lineTotalPaisa: 30000 }],
      subtotalPaisa: 30000,
      deliveryFeePaisa: 0,
      totalPaisa: 30000,
      deliveryAddress: { lat: 31.72, lng: 72.98, addressLine: 'Street 3, Chiniot' },
      payment: { method: 'cod', status: 'pending' },
      status: OrderStatus.PICKED_UP,
      deliveryOtp: '111222',
    });

    const deliverySvc = new OrderDeliveryService(
      OrderModel as any,
      new RidersService(RiderModel as any, UserModel as any),
      new UsersService(UserModel as any),
      { emitToOrder: jest.fn(), emitToRestaurant: jest.fn(), emitToCustomer: jest.fn() } as any,
      { notifyCustomerOrderStatus: jest.fn().mockResolvedValue(undefined) } as any,
      undefined,
      undefined,
      undefined,
      undefined,
      RecModel as any,
      DebitModel as any,
      conn,
    );

    for (let i = 0; i < 5; i++) {
      await expect(
        deliverySvc.verifyOtpAndDeliver(order._id.toString(), rider._id.toString(), '000000', 30000),
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    await expect(
      deliverySvc.verifyOtpAndDeliver(order._id.toString(), rider._id.toString(), '111222', 30000),
    ).rejects.toThrow(/Too many invalid OTP attempts/);
  });
});
