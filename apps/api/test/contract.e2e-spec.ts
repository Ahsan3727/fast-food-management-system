import {
  BadRequestException,
  ConflictException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerModule } from '@nestjs/throttler';
import { getConnectionToken } from '@nestjs/mongoose';
import request from 'supertest';

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({
  Queue: class {},
}));

import { OrderStatus, Role } from '@fastfood/shared-types';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { MenuController } from '../src/modules/menu/menu.controller';
import { MenuService } from '../src/modules/menu/menu.service';
import { OrdersController } from '../src/modules/orders/orders.controller';
import { OrdersService } from '../src/modules/orders/orders.service';
import { UsersController } from '../src/modules/users/users.controller';
import { UsersService } from '../src/modules/users/users.service';
import { RidersModule, RidersService } from '../src/modules/riders/riders.module';
import { UploadsModule } from '../src/modules/uploads/uploads.module';
import { HealthModule } from '../src/modules/health/health.module';
import { RedisService } from '../src/redis/redis.service';

const TEST_JWT_SECRET = 'contract-test-secret-key-minimum-32-chars!!';
const RidersController = Reflect.getMetadata('controllers', RidersModule)[0];
const UploadsController = Reflect.getMetadata('controllers', UploadsModule)[0];
const HealthController = Reflect.getMetadata('controllers', HealthModule)[0];

describe('API HTTP Contract & RBAC (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const mockDbConnection: { readyState: number } = { readyState: 1 };
  const mockRedis: { isReady: boolean } = { isReady: true };

  const mockAuthService = {
    guestSignIn: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r', user: { _id: 'u1', role: Role.CUSTOMER } }),
    requestOtp: jest.fn().mockResolvedValue({ ok: true, phone: '+923001234567', expiresInSeconds: 300 }),
    verifyOtp: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r', user: { _id: 'u1', role: Role.CUSTOMER } }),
    login: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r', user: { _id: 'u1', role: Role.ADMIN } }),
    refresh: jest.fn().mockResolvedValue({ accessToken: 'a2', refreshToken: 'r2' }),
    logout: jest.fn().mockResolvedValue({ ok: true }),
  };

  const mockMenuService = {
    getCategories: jest.fn().mockResolvedValue([{ _id: '507f1f77bcf86cd799439011', name: 'Burgers' }]),
    createCategory: jest.fn().mockImplementation(async (dto) => ({ _id: '507f1f77bcf86cd799439011', ...dto })),
    reorderCategories: jest.fn().mockImplementation(async (ids) => ({ ok: true, orderedIds: ids })),
    updateCategory: jest.fn().mockImplementation(async (id, dto) => ({ _id: id, ...dto })),
    deleteCategory: jest.fn().mockResolvedValue({ deleted: true }),
    getMenu: jest.fn().mockResolvedValue([]),
    createMenuItem: jest.fn().mockImplementation(async (dto) => ({ _id: '507f1f77bcf86cd799439022', ...dto })),
    updateMenuItem: jest.fn().mockImplementation(async (id, dto) => ({ _id: id, ...dto })),
    deleteMenuItem: jest.fn().mockResolvedValue({ deleted: true }),
    toggleAvailability: jest.fn().mockImplementation(async (id) => ({ _id: id, isAvailable: false })),
    searchMenu: jest.fn().mockResolvedValue([]),
    getItemById: jest.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439022', name: 'Zinger' }),
  };

  const mockOrdersService = {
    create: jest.fn().mockResolvedValue({ _id: 'ord1', orderNumber: 'FD-1001', status: OrderStatus.PLACED }),
    listForCustomer: jest.fn().mockResolvedValue([]),
    getOtpForCustomer: jest.fn().mockResolvedValue('123456'),
    getTrackingSnapshot: jest.fn().mockResolvedValue({ orderId: 'ord1', status: OrderStatus.PLACED, riderLocation: null }),
    cancel: jest.fn().mockResolvedValue({ _id: 'ord1', status: OrderStatus.CANCELLED }),
    rateOrder: jest.fn().mockResolvedValue({ _id: 'ord1', rating: { foodRating: 5 } }),
    getAvailableOrders: jest.fn().mockResolvedValue([]),
    riderAccept: jest.fn().mockResolvedValue({ _id: 'ord1', status: OrderStatus.RIDER_ASSIGNED }),
    getRiderActiveOrder: jest.fn().mockResolvedValue(null),
    verifyOtpAndDeliver: jest.fn().mockResolvedValue({ _id: 'ord1', status: OrderStatus.DELIVERED }),
    assignRider: jest.fn().mockResolvedValue({ _id: 'ord1', status: OrderStatus.RIDER_ASSIGNED }),
    unassignRider: jest.fn().mockResolvedValue({ _id: 'ord1', status: OrderStatus.READY }),
    adminDeliverOverride: jest.fn().mockResolvedValue({ _id: 'ord1', status: OrderStatus.DELIVERED }),
    listAll: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 25 }),
    getTodaySummary: jest.fn().mockResolvedValue({ todayOrdersCount: 0, todayDeliveredCount: 0, todayRevenuePaisa: 0, activeOrdersCount: 0 }),
    transition: jest.fn().mockImplementation(async (id, dto) => ({ _id: id, status: dto })),
    getAnalytics: jest.fn().mockResolvedValue({ rangeDays: 30, timezone: 'Asia/Karachi', summary: { totalOrdersCount: 0 } }),
    getById: jest.fn().mockResolvedValue({ _id: 'ord1', status: OrderStatus.PLACED }),
  };

  const mockUsersService = {
    // JwtStrategy now hydrates the role/suspension state from the database on
    // every request, so the mock must return the role that matches the token
    // subject. Returning a fixed CUSTOMER role would make every admin/staff
    // route fail with 403.
    findById: jest.fn().mockImplementation(async (id: string) => {
      const roles: Record<string, Role> = {
        'admin-1': Role.ADMIN,
        'staff-1': Role.STAFF,
        'rider-1': Role.RIDER,
        'cust-1': Role.CUSTOMER,
        'u1': Role.CUSTOMER,
      };
      return {
        _id: id,
        name: 'Test User',
        phone: '+923001234567',
        role: roles[id] ?? Role.CUSTOMER,
        isSuspended: false,
        isActive: true,
      };
    }),
    updateProfile: jest.fn().mockResolvedValue({ _id: 'u1', name: 'Updated' }),
    updateAddress: jest.fn().mockResolvedValue({ _id: 'u1', savedAddresses: [] }),
    deleteAddress: jest.fn().mockResolvedValue({ _id: 'u1', savedAddresses: [] }),
    saveFcmToken: jest.fn().mockResolvedValue(undefined),
    clearFcmToken: jest.fn().mockResolvedValue(undefined),
    listBlockedPhones: jest.fn().mockResolvedValue([]),
    blockPhone: jest.fn().mockResolvedValue({ phone: '+923001112222' }),
    unblockPhone: jest.fn().mockResolvedValue({ removed: true }),
    createStaff: jest.fn().mockImplementation(async (dto) => ({ user: { _id: 's1', ...dto } })),
    listAllPaginated: jest.fn().mockResolvedValue({ items: [], users: [], total: 0, page: 1, limit: 25 }),
    suspendUser: jest.fn().mockResolvedValue(undefined),
    activateUser: jest.fn().mockResolvedValue(undefined),
  };

  const mockRidersService = {
    getDashboard: jest.fn().mockResolvedValue({ isOnline: true, unsettledCashPaisa: 0 }),
    setOnlineStatus: jest.fn().mockImplementation(async (_id, isOnline) => ({ isOnline })),
    getLiveFleetLocations: jest.fn().mockResolvedValue([]),
    settleRider: jest.fn().mockImplementation(async (id, amountPaisa) => ({
      userId: id,
      settledAmountPaisa: amountPaisa,
      unsettledCashPaisa: 0,
    })),
  };

  function authHeader(sub: string, role: Role, extra: Record<string, unknown> = {}): string {
    return `Bearer ${jwtService.sign({ sub, role, sl: 'verified', sid: `sid-${sub}`, ...extra })}`;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({ secret: TEST_JWT_SECRET }),
        ThrottlerModule.forRoot([
          { name: 'auth-minute', ttl: 60_000, limit: 100 },
          { name: 'auth-hour', ttl: 3_600_000, limit: 500 },
        ]),
      ],
      controllers: [
        AuthController,
        MenuController,
        OrdersController,
        UsersController,
        RidersController,
        UploadsController,
        HealthController,
      ],
      providers: [
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => {
              if (key === 'JWT_SECRET') return TEST_JWT_SECRET;
              if (key === 'CLOUDINARY_URL') return undefined;
              return undefined;
            },
          },
        },
        { provide: getConnectionToken(), useValue: mockDbConnection },
        { provide: RedisService, useValue: mockRedis },
        { provide: AuthService, useValue: mockAuthService },
        { provide: MenuService, useValue: mockMenuService },
        { provide: OrdersService, useValue: mockOrdersService },
        { provide: UsersService, useValue: mockUsersService },
        { provide: RidersService, useValue: mockRidersService },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockDbConnection.readyState = 1;
    mockRedis.isReady = true;
  });

  describe('Health endpoint', () => {
    it('returns 200 when MongoDB is connected', async () => {
      const res = await request(app.getHttpServer()).get('/v1/health').expect(200);
      expect(res.body).toEqual(expect.objectContaining({ status: 'ok', db: 'connected', redis: 'connected' }));
    });

    it('returns 503 when MongoDB is disconnected', async () => {
      mockDbConnection.readyState = 0;
      await request(app.getHttpServer()).get('/v1/health').expect(503);
    });
  });

  describe('Auth contracts', () => {
    it('returns 404 for removed /v1/auth/customer-session route', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/customer-session')
        .send({ phone: '+923001234567' })
        .expect(404);
    });

    it('validates phone OTP request and verify endpoints', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/otp/request')
        .send({ phone: '03001234567' })
        .expect(200);
      expect(mockAuthService.requestOtp).toHaveBeenCalledWith('03001234567', expect.any(String));

      await request(app.getHttpServer())
        .post('/v1/auth/otp/verify')
        .send({ phone: '03001234567', code: '123456', name: 'Ali' })
        .expect(200);
      expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('03001234567', '123456', 'Ali', {
        sessionId: undefined,
        deviceId: undefined,
        platform: undefined,
      });
    });

    it('signs in a guest with phone and name without a code', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/guest')
        .send({ phone: '03001234567', name: 'Ali' })
        .expect(200);
      expect(mockAuthService.guestSignIn).toHaveBeenCalledWith(
        '03001234567',
        'Ali',
        expect.objectContaining({ ip: expect.any(String) }),
      );
      expect(res.body.accessToken).toBe('a');
    });

    it('rejects unknown fields via forbidNonWhitelisted on login', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: 'admin@fastfood.pk', password: 'secret-password', unexpected: true })
        .expect(400);
    });

    it('accepts valid login credentials payload', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: 'admin@fastfood.pk', password: 'secret-password' })
        .expect(200);
      expect(mockAuthService.login).toHaveBeenCalledWith('admin@fastfood.pk', 'secret-password', expect.any(String));
      expect(res.body.accessToken).toBe('a');
    });

    it('downgrades tokens missing sl to limited and rejects unknown sl claims (WP-02 fail-closed)', async () => {
      const missingSlToken = jwtService.sign({ sub: 'cust-1', role: Role.CUSTOMER });
      const res = await request(app.getHttpServer())
        .patch('/v1/users/me')
        .set('Authorization', `Bearer ${missingSlToken}`)
        .send({ name: 'Hacker' })
        .expect(403);
      expect(res.body.code).toBe('VERIFY_REQUIRED');

      const limitedGet = await request(app.getHttpServer())
        .get('/v1/users/me')
        .set('Authorization', `Bearer ${missingSlToken}`)
        .expect(200);
      expect(limitedGet.body.user.phone).toBe('+92300****567');
      expect(limitedGet.body.user.sessionLevel).toBe('limited');

      const unknownSlToken = jwtService.sign({ sub: 'cust-1', role: Role.CUSTOMER, sl: 'superadmin' });
      await request(app.getHttpServer())
        .get('/v1/users/me')
        .set('Authorization', `Bearer ${unknownSlToken}`)
        .expect(401);
    });
  });

  describe('Menu RBAC & CRUD validation', () => {
    it('blocks unauthenticated and non-staff roles from creating menu items', async () => {
      const validItem = {
        name: 'Crispy Burger',
        categoryId: '507f1f77bcf86cd799439011',
        basePrice: 55000,
      };
      await request(app.getHttpServer()).post('/v1/menu').send(validItem).expect(401);
      await request(app.getHttpServer())
        .post('/v1/menu')
        .set('Authorization', authHeader('cust-1', Role.CUSTOMER))
        .send(validItem)
        .expect(403);
      await request(app.getHttpServer())
        .post('/v1/menu')
        .set('Authorization', authHeader('rider-1', Role.RIDER))
        .send(validItem)
        .expect(403);
    });

    it('validates DTOs and delegates full CRUD + category reorder for staff/admin', async () => {
      const adminAuth = authHeader('admin-1', Role.ADMIN);
      const staffAuth = authHeader('staff-1', Role.STAFF);

      await request(app.getHttpServer())
        .post('/v1/menu')
        .set('Authorization', adminAuth)
        .send({ name: 'Bad', categoryId: 'not-a-mongo-id', basePrice: -10 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/menu')
        .set('Authorization', adminAuth)
        .send({
          name: 'Zinger Deluxe',
          categoryId: '507f1f77bcf86cd799439011',
          basePrice: 65000,
          image: 'https://res.cloudinary.com/demo/image/upload/zinger.jpg',
        })
        .expect(201);
      expect(mockMenuService.createMenuItem).toHaveBeenCalled();

      await request(app.getHttpServer())
        .patch('/v1/menu/507f1f77bcf86cd799439022')
        .set('Authorization', staffAuth)
        .send({ basePrice: 70000 })
        .expect(200);
      expect(mockMenuService.updateMenuItem).toHaveBeenCalledWith(
        '507f1f77bcf86cd799439022',
        expect.objectContaining({ basePrice: 70000 }),
      );

      await request(app.getHttpServer())
        .delete('/v1/menu/507f1f77bcf86cd799439022')
        .set('Authorization', adminAuth)
        .expect(200);
      expect(mockMenuService.deleteMenuItem).toHaveBeenCalledWith('507f1f77bcf86cd799439022');

      await request(app.getHttpServer())
        .patch('/v1/menu/categories/reorder')
        .set('Authorization', adminAuth)
        .send({ orderedIds: ['bad-id'] })
        .expect(400);

      await request(app.getHttpServer())
        .patch('/v1/menu/categories/reorder')
        .set('Authorization', adminAuth)
        .send({ orderedIds: ['507f1f77bcf86cd799439011'] })
        .expect(200);

      mockMenuService.deleteCategory.mockRejectedValueOnce(new ConflictException('Category has menu items'));
      await request(app.getHttpServer())
        .delete('/v1/menu/categories/507f1f77bcf86cd799439011')
        .set('Authorization', adminAuth)
        .expect(409);
    });
  });

  describe('Orders RBAC & operational routes', () => {
    it('enforces role boundaries on analytics, listAll, assign-rider, and deliver', async () => {
      const custAuth = authHeader('cust-1', Role.CUSTOMER);
      const riderAuth = authHeader('rider-1', Role.RIDER);
      const staffAuth = authHeader('staff-1', Role.STAFF);
      const adminAuth = authHeader('admin-1', Role.ADMIN);

      await request(app.getHttpServer()).get('/v1/orders').set('Authorization', custAuth).expect(403);
      await request(app.getHttpServer()).get('/v1/orders/analytics?days=30').set('Authorization', riderAuth).expect(403);
      await request(app.getHttpServer()).get('/v1/orders/analytics?days=30').set('Authorization', staffAuth).expect(200);
      await request(app.getHttpServer()).get('/v1/orders/analytics?days=30').set('Authorization', adminAuth).expect(200);

      await request(app.getHttpServer())
        .post('/v1/orders/ord1/assign-rider')
        .set('Authorization', riderAuth)
        .send({ riderId: '507f1f77bcf86cd799439011' })
        .expect(403);

      await request(app.getHttpServer())
        .post('/v1/orders/ord1/assign-rider')
        .set('Authorization', staffAuth)
        .send({ riderId: '507f1f77bcf86cd799439011' })
        .expect(201);
      expect(mockOrdersService.assignRider).toHaveBeenCalledWith('ord1', '507f1f77bcf86cd799439011', 'staff-1');

      await request(app.getHttpServer())
        .post('/v1/orders/ord1/deliver')
        .set('Authorization', custAuth)
        .send({ otp: '123456', cashCollectedPaisa: 85000 })
        .expect(403);

      await request(app.getHttpServer())
        .post('/v1/orders/ord1/deliver')
        .set('Authorization', riderAuth)
        .send({ otp: '1234' })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/orders/ord1/deliver')
        .set('Authorization', riderAuth)
        .send({ otp: '123456', cashCollectedPaisa: 85000 })
        .expect(201);
      expect(mockOrdersService.verifyOtpAndDeliver).toHaveBeenCalledWith('ord1', 'rider-1', '123456', 85000);
    });

    it('accepts reason or failureReason when rider transitions to DELIVERY_FAILED', async () => {
      const riderAuth = authHeader('rider-1', Role.RIDER);
      await request(app.getHttpServer())
        .patch('/v1/orders/ord1/status')
        .set('Authorization', riderAuth)
        .send({ status: OrderStatus.DELIVERY_FAILED, reason: 'Customer unreachable' })
        .expect(200);
      expect(mockOrdersService.transition).toHaveBeenCalledWith(
        'ord1',
        OrderStatus.DELIVERY_FAILED,
        'rider-1',
        Role.RIDER,
        'Customer unreachable',
      );

      mockOrdersService.transition.mockRejectedValueOnce(new BadRequestException('OTP required'));
      await request(app.getHttpServer())
        .patch('/v1/orders/ord1/status')
        .set('Authorization', riderAuth)
        .send({ status: OrderStatus.DELIVERED })
        .expect(400);
    });
  });

  describe('Users, Riders, and Uploads RBAC & validation', () => {
    it('rejects NoSQL operator injection in query parameters', async () => {
      const adminAuth = authHeader('admin-1', Role.ADMIN);

      // Without DTO validation, qs parses this to { role: { $ne: null } } and it
      // would be passed straight into the Mongo filter.
      await request(app.getHttpServer())
        .get('/v1/users?role[$ne]=x')
        .set('Authorization', adminAuth)
        .expect(400);

      await request(app.getHttpServer()).get('/v1/menu?categoryId[$ne]=x').expect(400);
    });

    it('enforces admin-only staff creation, suspension, and FCM token cleanup', async () => {
      const staffAuth = authHeader('staff-1', Role.STAFF);
      const adminAuth = authHeader('admin-1', Role.ADMIN);
      const custAuth = authHeader('cust-1', Role.CUSTOMER);

      await request(app.getHttpServer())
        .post('/v1/users/staff')
        .set('Authorization', staffAuth)
        .send({ name: 'Ali Rider', phone: '+923001112233', password: 'Password123!', role: Role.RIDER })
        .expect(403);

      await request(app.getHttpServer())
        .post('/v1/users/staff')
        .set('Authorization', adminAuth)
        .send({ name: 'Ali', phone: '+923001112233', password: 'short', role: Role.RIDER })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/users/staff')
        .set('Authorization', adminAuth)
        .send({ name: 'Ali Rider', phone: '+923001112233', password: 'Password123!', role: Role.RIDER })
        .expect(201);
      expect(mockUsersService.createStaff).toHaveBeenCalled();

      await request(app.getHttpServer())
        .patch('/v1/users/cust-1')
        .set('Authorization', staffAuth)
        .send({ isSuspended: true })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/v1/users/cust-1')
        .set('Authorization', adminAuth)
        .send({ isSuspended: true, reason: 'Abuse' })
        .expect(200);
      expect(mockUsersService.suspendUser).toHaveBeenCalledWith('cust-1', 'Abuse', 'admin-1');

      await request(app.getHttpServer())
        .post('/v1/users/me/fcm-token')
        .set('Authorization', custAuth)
        .send({ fcmToken: 'short' })
        .expect(400);

      await request(app.getHttpServer())
        .delete('/v1/users/me/fcm-token')
        .set('Authorization', custAuth)
        .expect(204);
      expect(mockUsersService.clearFcmToken).toHaveBeenCalledWith('cust-1', undefined);
    });

    it('enforces rider settlement and online status RBAC and DTO validation', async () => {
      const adminAuth = authHeader('admin-1', Role.ADMIN);
      const staffAuth = authHeader('staff-1', Role.STAFF);
      const riderAuth = authHeader('rider-1', Role.RIDER);
      const custAuth = authHeader('cust-1', Role.CUSTOMER);

      await request(app.getHttpServer())
        .post('/v1/riders/rider-1/settle')
        .set('Authorization', staffAuth)
        .send({ amountPaisa: 10000 })
        .expect(403);

      await request(app.getHttpServer())
        .post('/v1/riders/rider-1/settle')
        .set('Authorization', adminAuth)
        .send({ amountPaisa: 0 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/riders/rider-1/settle')
        .set('Authorization', adminAuth)
        .send({ amountPaisa: 25000, note: 'Evening cash drop' })
        .expect(201);
      expect(mockRidersService.settleRider).toHaveBeenCalledWith(
        'rider-1',
        25000,
        'admin-1',
        'Evening cash drop',
      );

      await request(app.getHttpServer())
        .post('/v1/riders/status')
        .set('Authorization', custAuth)
        .send({ isOnline: true })
        .expect(403);

      await request(app.getHttpServer())
        .post('/v1/riders/status')
        .set('Authorization', riderAuth)
        .send({ isOnline: true })
        .expect(201);
    });

    it('restricts image upload endpoint to admin/staff and rejects non-image MIME types', async () => {
      await request(app.getHttpServer()).post('/v1/uploads/image').expect(401);
      await request(app.getHttpServer())
        .post('/v1/uploads/image')
        .set('Authorization', authHeader('cust-1', Role.CUSTOMER))
        .expect(403);
      await request(app.getHttpServer())
        .post('/v1/uploads/image')
        .set('Authorization', authHeader('rider-1', Role.RIDER))
        .expect(403);

      const res = await request(app.getHttpServer())
        .post('/v1/uploads/image')
        .set('Authorization', authHeader('admin-1', Role.ADMIN))
        .attach('file', Buffer.from('<html>bad</html>'), {
          filename: 'payload.html',
          contentType: 'text/html',
        });
      expect(res.status).toBe(400);
    });
  });
});
