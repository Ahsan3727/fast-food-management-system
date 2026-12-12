import { OrderStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { RealtimeGateway } from './realtime.gateway';

describe('RealtimeGateway authorization', () => {
  function build(orderDoc: any = null) {
    const orderModel: any = {
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(orderDoc),
        }),
      }),
    };
    const redis: any = { setRiderLocation: jest.fn().mockResolvedValue(undefined) };
    const gw = new RealtimeGateway({} as any, {} as any, redis, orderModel);
    const emitMock = jest.fn();
    gw.server = { to: jest.fn().mockReturnValue({ emit: emitMock }) } as any;
    return { gw, orderModel, redis, emitMock };
  }

  const orderId = '507f1f77bcf86cd799439011';

  it('denies join:order when customer does not own the order', async () => {
    const { gw } = build({ customerId: 'cust-1', riderId: 'rider-1' });
    const client: any = { userId: 'cust-other', role: Role.CUSTOMER, join: jest.fn() };
    await gw.handleJoinOrder(client, { orderId });
    expect(client.join).not.toHaveBeenCalled();
  });

  it('allows join:order for the order customer or assigned rider or admin', async () => {
    const { gw } = build({ customerId: 'cust-1', riderId: 'rider-1' });
    const custClient: any = { userId: 'cust-1', role: Role.CUSTOMER, join: jest.fn() };
    await gw.handleJoinOrder(custClient, { orderId });
    expect(custClient.join).toHaveBeenCalledWith(`order:${orderId}`);

    const adminClient: any = { userId: 'admin-1', role: Role.ADMIN, join: jest.fn() };
    await gw.handleJoinOrder(adminClient, { orderId });
    expect(adminClient.join).toHaveBeenCalledWith(`order:${orderId}`);
  });

  it('rejects rider:location from an unassigned rider (prevents GPS spoofing)', async () => {
    const { gw, redis, emitMock } = build({ riderId: 'rider-1', status: OrderStatus.PICKED_UP });
    const rogueRider: any = { userId: 'rider-rogue', role: Role.RIDER };
    await gw.handleRiderLocation(rogueRider, { orderId, lat: 31.5, lng: 74.3 });
    expect(redis.setRiderLocation).not.toHaveBeenCalled();
    expect(emitMock).not.toHaveBeenCalled();
  });

  it('accepts and forwards rider:location from the assigned active rider', async () => {
    const { gw, redis, emitMock } = build({ riderId: 'rider-1', status: OrderStatus.PICKED_UP });
    const assignedRider: any = { userId: 'rider-1', role: Role.RIDER };
    await gw.handleRiderLocation(assignedRider, { orderId, lat: 31.52, lng: 74.35 });
    expect(redis.setRiderLocation).toHaveBeenCalledWith('rider-1', 31.52, 74.35);
    expect(emitMock).toHaveBeenCalledWith(SocketEvents.RIDER_LOCATION_UPDATE, {
      lat: 31.52,
      lng: 74.35,
      orderId,
    });
  });
});
