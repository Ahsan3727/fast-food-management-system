import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import request from 'supertest';
import { DiscountType, Role } from '@fastfood/shared-types';

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({
  Queue: class {},
}));

import { AppConfigController, AppConfigService } from './app-config.module';
import { StoreSettings } from './store-settings.schema';
import { PromosController, PromosService } from '../promos/promos.module';
import { OrdersController } from '../orders/orders.controller';
import { OrdersService } from '../orders/orders.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { UsersService } from '../users/users.service';

const SECRET = 'wp04-contract-test-secret-minimum-32-chars!!';

describe('WP-04 contracts: StoreSettings, Promos, Loyalty & Pinned 15 km Chiniot', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let appConfigService: AppConfigService;

  const mockSettingsDoc: any = {
    key: 'default',
    restaurantName: 'FastFood',
    restaurantPhone: '+923001234567',
    restaurantAddress: 'Lahore (legacy bad doc)',
    restaurantLat: 31.5204,
    restaurantLng: 74.3587,
    maxDeliveryRadiusKm: 100,
    deliveryFeePaisa: 10000,
    freeDeliveryOverPaisa: 100000,
    minOrderPaisa: 0,
    isOpen: true,
    busyMode: false,
    busyExtraMinutes: 15,
    openingTime: '00:00',
    closingTime: '23:59',
    basePrepMinutes: 15,
    maxActiveCodOrders: 2,
    otpVerificationRequired: false,
    loyaltyEnabled: true,
    loyaltyEarnRatePercent: 5,
    loyaltyPointValuePaisa: 100,
    maintenanceMode: false,
    minVersion: '1.0.0',
  };

  const settingsModel: any = {
    findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockImplementation(async () => ({ ...mockSettingsDoc })) }),
    findOneAndUpdate: jest.fn().mockImplementation((_f: any, upd: any) => {
      if (upd?.$set) Object.assign(mockSettingsDoc, upd.$set);
      return { lean: jest.fn().mockResolvedValue({ ...mockSettingsDoc }) };
    }),
  };

  const mockPromosService = {
    listAll: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockImplementation(async (dto) => ({ _id: 'p1', ...dto })),
    update: jest.fn(),
    remove: jest.fn(),
    validateAndCompute: jest.fn(),
  };

  const mockOrdersService = {
    create: jest.fn().mockImplementation(async (_id, dto) => ({ _id: 'o1', ...dto })),
  };

  const mockUsersService = {
    findById: jest.fn().mockImplementation(async (id: string) => ({
      _id: id,
      role: id.startsWith('admin') ? Role.ADMIN : Role.CUSTOMER,
      isSuspended: false,
      isActive: true,
    })),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: SECRET })],
      controllers: [AppConfigController, PromosController, OrdersController],
      providers: [
        AppConfigService,
        JwtStrategy,
        { provide: ConfigService, useValue: { get: (k: string) => (k === 'JWT_SECRET' ? SECRET : undefined) } },
        { provide: getModelToken(StoreSettings.name), useValue: settingsModel },
        { provide: PromosService, useValue: mockPromosService },
        { provide: OrdersService, useValue: mockOrdersService },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwtService = moduleRef.get(JwtService);
    appConfigService = moduleRef.get(AppConfigService);
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = (sub: string, role: Role) =>
    `Bearer ${jwtService.sign({ sub, role, sl: 'verified', sid: `sid-${sub}` })}`;

  it('CQ-01: accepts otpVerificationRequired on PATCH /v1/app-config without HTTP 400', async () => {
    const res = await request(app.getHttpServer())
      .patch('/v1/app-config')
      .set('Authorization', auth('admin-1', Role.ADMIN))
      .send({
        isOpen: true,
        closedReason: '',
        busyMode: false,
        busyExtraMinutes: 15,
        restaurantName: 'FastFood Chiniot',
        maxDeliveryRadiusKm: 15,
        otpVerificationRequired: true,
      })
      .expect(200);

    expect(res.body.otpVerificationRequired).toBe(true);
  });

  it('ST-11: rejects >15 km radius and rejects admin-supplied restaurantLat/restaurantLng', async () => {
    await request(app.getHttpServer())
      .patch('/v1/app-config')
      .set('Authorization', auth('admin-1', Role.ADMIN))
      .send({ maxDeliveryRadiusKm: 16 })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/v1/app-config')
      .set('Authorization', auth('admin-1', Role.ADMIN))
      .send({ restaurantLat: 31.55, restaurantLng: 74.35 })
      .expect(400);
  });

  it('ST-11: clamps a legacy 100 km Lahore StoreSettings DB document to Chiniot 15 km on read', async () => {
    mockSettingsDoc.restaurantLat = 31.5204;
    mockSettingsDoc.restaurantLng = 74.3587;
    mockSettingsDoc.maxDeliveryRadiusKm = 100;
    (appConfigService as any).cachedSettings = null;

    const cfg = await appConfigService.getPublicConfig();
    expect(cfg.restaurantLat).toBe(31.72);
    expect(cfg.restaurantLng).toBe(72.9789);
    expect(cfg.maxDeliveryRadiusKm).toBe(15);
  });

  it('CQ-02: creates promo with usageLimit and rejects legacy maxUses field', async () => {
    await request(app.getHttpServer())
      .post('/v1/promos')
      .set('Authorization', auth('admin-1', Role.ADMIN))
      .send({
        code: 'EID15',
        discountType: DiscountType.PERCENT,
        discountValue: 15,
        maxUses: 100,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/v1/promos')
      .set('Authorization', auth('admin-1', Role.ADMIN))
      .send({
        code: 'EID15',
        discountType: DiscountType.PERCENT,
        discountValue: 15,
        usageLimit: 100,
      })
      .expect(201);
  });

  it('CQ-03 & SEC-08: rejects boolean redeemPoints: true and accepts integer redeemPoints: 50', async () => {
    const baseOrder = {
      items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
      deliveryAddress: { lat: 31.72, lng: 72.9789, addressLine: 'Railway Road, Chiniot' },
      payment: { method: 'cod' },
    };

    await request(app.getHttpServer())
      .post('/v1/orders')
      .set('Authorization', auth('cust-1', Role.CUSTOMER))
      .send({ ...baseOrder, redeemPoints: true })
      .expect(400);

    await request(app.getHttpServer())
      .post('/v1/orders')
      .set('Authorization', auth('cust-1', Role.CUSTOMER))
      .send({ ...baseOrder, redeemPoints: 50 })
      .expect(201);
    expect(mockOrdersService.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'cust-1', sessionLevel: 'verified' }),
      expect.objectContaining({ redeemPoints: 50 }),
      expect.any(String),
    );
  });
});
