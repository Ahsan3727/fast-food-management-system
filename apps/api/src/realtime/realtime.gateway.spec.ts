import { OrderStatus, Role, SocketEvents } from '@fastfood/shared-types';
import { RealtimeGateway } from './realtime.gateway';

describe('RealtimeGateway authorization & session scope', () => {
  function build(orderDoc: any = null) {
    const orderModel: any = {
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(orderDoc),
        }),
      }),
    };
    const redis: any = { setRiderLocation: jest.fn().mockResolvedValue(undefined) };
    const config: any = { get: jest.fn().mockReturnValue('test-jwt-secret') };
    const gw = new RealtimeGateway({} as any, config, redis, orderModel);
    const emitMock = jest.fn();
    gw.server = { to: jest.fn().mockReturnValue({ emit: emitMock }) } as any;
    return { gw, orderModel, redis, emitMock };
  }

  const orderId = '507f1f77bcf86cd799439011';

  it('denies join:order when verified customer does not own the order', async () => {
    const { gw } = build({ customerId: 'cust-1', riderId: 'rider-1' });
    const client: any = {
      id: 'sock-1',
      userId: 'cust-other',
      role: Role.CUSTOMER,
      sessionId: 'sess-other',
      sessionLevel: 'verified',
      join: jest.fn(),
    };
    await gw.handleJoinOrder(client, { orderId });
    expect(client.join).not.toHaveBeenCalled();
  });

  it('denies limited session join:order even when customerId matches unless placedBySessionId matches (WP-02)', async () => {
    const { gw } = build({
      customerId: 'cust-1',
      placedBySessionId: 'sess-legit',
      riderId: 'rider-1',
    });
    const attackerLimited: any = {
      id: 'sock-att',
      userId: 'cust-1',
      role: Role.CUSTOMER,
      sessionId: 'sess-attacker',
      sessionLevel: 'limited',
      join: jest.fn(),
    };
    await gw.handleJoinOrder(attackerLimited, { orderId });
    expect(attackerLimited.join).not.toHaveBeenCalled();

    const legitLimited: any = {
      id: 'sock-legit',
      userId: 'cust-1',
      role: Role.CUSTOMER,
      sessionId: 'sess-legit',
      sessionLevel: 'limited',
      join: jest.fn(),
    };
    await gw.handleJoinOrder(legitLimited, { orderId });
    expect(legitLimited.join).toHaveBeenCalledWith(`order:${orderId}`);
  });

  it('allows join:order for the verified order customer, assigned rider, or admin, and supports leave:order', async () => {
    const { gw } = build({ customerId: 'cust-1', riderId: 'rider-1' });
    const custClient: any = {
      id: 'sock-c',
      userId: 'cust-1',
      role: Role.CUSTOMER,
      sessionId: 'sess-1',
      sessionLevel: 'verified',
      join: jest.fn(),
      leave: jest.fn(),
    };
    await gw.handleJoinOrder(custClient, { orderId });
    expect(custClient.join).toHaveBeenCalledWith(`order:${orderId}`);

    await gw.handleLeaveOrder(custClient, { orderId });
    expect(custClient.leave).toHaveBeenCalledWith(`order:${orderId}`);

    const adminClient: any = { id: 'sock-a', userId: 'admin-1', role: Role.ADMIN, join: jest.fn() };
    await gw.handleJoinOrder(adminClient, { orderId });
    expect(adminClient.join).toHaveBeenCalledWith(`order:${orderId}`);
  });

  it('connects limited customer to session:<sid> + customers only, never user:<id>', async () => {
    const { gw } = build();
    (gw as any).jwtService = {
      verify: jest.fn().mockReturnValue({ sub: 'cust-1', role: Role.CUSTOMER, sid: 'sess-99' }), // missing sl => limited
    };
    const client: any = {
      id: 'sock-lim',
      handshake: { auth: { token: 'jwt' } },
      join: jest.fn(),
      disconnect: jest.fn(),
    };
    await gw.handleConnection(client);
    expect(client.join).toHaveBeenCalledWith('session:sess-99');
    expect(client.join).toHaveBeenCalledWith('customers');
    expect(client.join).not.toHaveBeenCalledWith('user:cust-1');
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
