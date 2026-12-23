import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Role } from '@fastfood/shared-types';
import { RedisService } from './redis.service';
import { AppConfigService } from '../modules/app-config/app-config.module';
import { RealtimeGateway } from '../realtime/realtime.gateway';

describe('RedisService, AppConfigService & RealtimeGateway Branch Suite', () => {
  it('RedisService handles in-memory GPS fallback, TTL expiry, and ready Redis client operations', async () => {
    const noUrlCfg = { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService;
    const memSvc = new RedisService(noUrlCfg);
    memSvc.onModuleInit();
    expect(memSvc.isReady).toBe(false);
    expect(memSvc.getClient()).toBeNull();
    expect(await memSvc.get('k')).toBeNull();
    await memSvc.setex('k', 10, 'v');
    await memSvc.del('k');
    expect(await memSvc.incr('k')).toBe(0);

    expect(await memSvc.getRiderLocation('r1')).toBeNull();
    await memSvc.setRiderLocation('r1', 31.72, 72.98);
    expect((await memSvc.getRiderLocation('r1'))?.lat).toBe(31.72);
    const map1 = await memSvc.getRiderLocations(['r1', 'missing']);
    expect(map1.size).toBe(1);
    expect((await memSvc.getRiderLocations([])).size).toBe(0);

    const memMap = (memSvc as unknown as { memoryLocations: Map<string, { lat: number; lng: number; ts: number }> }).memoryLocations;
    memMap.set('expired', { lat: 1, lng: 2, ts: Date.now() - 120_000 });
    expect(await memSvc.getRiderLocation('expired')).toBeNull();
    memMap.set('expired2', { lat: 1, lng: 2, ts: Date.now() - 120_000 });
    expect((await memSvc.getRiderLocations(['expired2'])).size).toBe(0);
    await memSvc.deleteRiderLocation('r1');
    await memSvc.onModuleDestroy();

    const mockClient = {
      status: 'ready',
      setex: jest.fn().mockResolvedValue('OK'),
      get: jest.fn().mockResolvedValue(JSON.stringify({ lat: 31.7, lng: 72.9, ts: 1 })),
      mget: jest.fn().mockResolvedValue([JSON.stringify({ lat: 31.7, lng: 72.9, ts: 1 }), '{bad-json', null]),
      del: jest.fn().mockResolvedValue(1),
      incr: jest.fn().mockResolvedValue(2),
      quit: jest.fn().mockResolvedValue('OK'),
    };
    const readySvc = new RedisService(noUrlCfg);
    (readySvc as unknown as { client: typeof mockClient }).client = mockClient;
    expect(readySvc.isReady).toBe(true);
    await readySvc.setRiderLocation('r1', 31.7, 72.9);
    expect((await readySvc.getRiderLocation('r1'))?.lng).toBe(72.9);
    mockClient.get.mockResolvedValueOnce(null);
    expect(await readySvc.getRiderLocation('r1')).toBeNull();
    expect((await readySvc.getRiderLocations(['r1', 'r2', 'r3'])).size).toBe(1);
    await readySvc.deleteRiderLocation('r1');
    mockClient.get.mockResolvedValueOnce(null);
    expect(await readySvc.get('a')).toBeNull();
    await readySvc.setex('a', 5, '1');
    await readySvc.del('a');
    expect(await readySvc.incr('c')).toBe(2);
    await readySvc.onModuleDestroy();
    expect(mockClient.quit).toHaveBeenCalledTimes(1);
  });

  it('AppConfigService resolves SMS detection, OTP mode, and cached settings cleanly', async () => {
    const leanDoc = {
      key: 'default',
      restaurantLat: 31.72,
      restaurantLng: 72.9789,
      maxDeliveryRadiusKm: 15,
      isOpen: true,
    };
    const settingsModel = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
      findOneAndUpdate: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(leanDoc) }),
    };
    const cfg = {
      get: jest.fn((key: string) => {
        if (key === 'SMS_WEBHOOK_URL') return 'https://sms.example/hook';
        if (key === 'CUSTOMER_OTP_MODE') return 'always';
        return undefined;
      }),
    } as unknown as ConfigService;

    const svc = new AppConfigService(settingsModel as never, cfg);
    expect(svc.isSmsProviderConfigured()).toBe(true);
    expect(svc.getCustomerOtpMode()).toBe('always');
    expect(svc.isAccountOtpRequired(true)).toBe(true);
    expect(svc.isOtpRequired()).toBe(true);
    await svc.onModuleInit();

    const first = await svc.getSettings();
    const second = await svc.getSettings();
    expect(first).toBe(second);
    expect(settingsModel.findOneAndUpdate).toHaveBeenCalledTimes(1);

    const invalidCfg = {
      get: jest.fn((key: string) => {
        if (key === 'CUSTOMER_OTP_MODE') return 'bogus';
        if (key === 'REQUIRE_CUSTOMER_OTP') return 'false';
        return undefined;
      }),
    } as unknown as ConfigService;
    const svc2 = new AppConfigService(settingsModel as never, invalidCfg);
    expect(svc2.getCustomerOtpMode()).toBe('returning_only');
    expect(svc2.isAccountOtpRequired(undefined)).toBe(false);
  });

  it('RealtimeGateway handles CORS, fleet flush, rider/staff connect, disconnect, and join throttling', async () => {
    const jwtService = new JwtService({ secret: 'sec' });
    const cfg = {
      get: jest.fn((k: string) => (k === 'JWT_SECRET' ? 'sec' : k === 'NODE_ENV' ? 'development' : undefined)),
    } as unknown as ConfigService;
    const redis = { setRiderLocation: jest.fn() } as unknown as RedisService;
    const usersService = {
      findById: jest.fn().mockResolvedValue({ role: Role.RIDER, isOnline: true, isSuspended: false, isActive: true }),
      touchLastSeen: jest.fn().mockResolvedValue(undefined),
    };
    const gw = new RealtimeGateway(jwtService, cfg, redis, {} as never, usersService as never);

    let allowFn: ((req: { headers?: { origin?: string } }, cb: (err: null, ok: boolean) => void) => void) | undefined;
    const emit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit });
    const mockServer = {
      to,
      engine: {
        opts: {
          set allowRequest(fn: typeof allowFn) {
            allowFn = fn;
          },
        },
      },
    };
    gw.afterInit(mockServer as never);
    expect(allowFn).toBeDefined();
    allowFn?.({ headers: {} }, (_err, ok) => expect(ok).toBe(true));

    const riderTok = jwtService.sign({ sub: 'rid-1', role: Role.RIDER, sl: 'verified', sid: 's1' });
    const riderClient = { id: 'sock-r1', handshake: { auth: { token: riderTok } }, join: jest.fn(), disconnect: jest.fn() };
    await gw.handleConnection(riderClient as never);
    expect(riderClient.join).toHaveBeenCalledWith('riders:available');

    usersService.findById.mockResolvedValueOnce({ role: Role.ADMIN, isOnline: false, isSuspended: false, isActive: true });
    const admTok = jwtService.sign({ sub: 'adm-1', role: Role.ADMIN, sl: 'verified', sid: 's2' });
    const admClient = { id: 'sock-a1', handshake: { auth: { token: admTok } }, join: jest.fn(), disconnect: jest.fn() };
    await gw.handleConnection(admClient as never);
    expect(admClient.join).toHaveBeenCalledWith('restaurant:main');

    const badClient = { id: 'sock-bad', handshake: { auth: {} }, join: jest.fn(), disconnect: jest.fn() };
    await gw.handleConnection(badClient as never);
    expect(badClient.disconnect).toHaveBeenCalledWith(true);

    for (let i = 0; i < 21; i += 1) {
      await gw.handleJoinOrder({ id: 'sock-a1', userId: 'adm-1', role: Role.ADMIN, join: jest.fn() } as never, {
        orderId: '507f1f77bcf86cd799439011',
      });
    }
    gw.handleDisconnect({ id: 'sock-a1' } as never);
    gw.onModuleDestroy();
  });
});
