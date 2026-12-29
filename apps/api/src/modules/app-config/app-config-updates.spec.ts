import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import request from 'supertest';
import { Role } from '@fastfood/shared-types';
import { AppConfigController, AppConfigService } from './app-config.module';
import { StoreSettings } from './store-settings.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

describe('AppConfig APK & OTA Release Settings', () => {
  let app: INestApplication;
  let mockRole: Role = Role.ADMIN;

  const storeDoc: Record<string, any> = {
    key: 'default',
    minVersion: '1.0.0',
    riderMinVersion: '1.0.0',
    customerLatestVersion: '1.0.0',
    customerUpdateUrl: '',
    riderLatestVersion: '1.0.0',
    riderUpdateUrl: '',
    customerOtaVersion: '',
    customerOtaUrl: '',
    customerOtaChecksum: '',
    riderOtaVersion: '',
    riderOtaUrl: '',
    riderOtaChecksum: '',
    maintenanceMode: false,
    isOpen: true,
    openingTime: '00:00',
    closingTime: '23:59',
    deliveryFeePaisa: 10000,
    freeDeliveryOverPaisa: 100000,
    maxDeliveryRadiusKm: 15,
  };

  beforeEach(async () => {
    mockRole = Role.ADMIN;
    const mockModel = {
      findOne: jest.fn(() => ({ lean: jest.fn().mockResolvedValue({ ...storeDoc }) })),
      findOneAndUpdate: jest.fn((_q: any, update: any) => {
        if (update?.$set) Object.assign(storeDoc, update.$set);
        return { lean: jest.fn().mockResolvedValue({ ...storeDoc }) };
      }),
    };

    const mod = await Test.createTestingModule({
      controllers: [AppConfigController],
      providers: [
        AppConfigService,
        { provide: getModelToken(StoreSettings.name), useValue: mockModel },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: any) => {
          const req = ctx.switchToHttp().getRequest();
          req.user = { userId: 'u-1', role: mockRole };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('persists valid HTTPS APK & OTA release metadata and returns it in GET /app-config', async () => {
    const patchRes = await request(app.getHttpServer())
      .patch('/app-config')
      .send({
        riderMinVersion: '1.2.0',
        customerLatestVersion: '1.3.0',
        customerUpdateUrl: 'https://github.com/Ahsan3727/fast-food-management-system/releases/download/v1.3.0/fastfood-customer-v1.3.0.apk',
        customerOtaVersion: '1.3.1',
        customerOtaUrl: 'https://github.com/Ahsan3727/fast-food-management-system/releases/download/v1.3.1/ota-customer-v1.3.1.zip',
        customerOtaChecksum: 'a'.repeat(64),
      })
      .expect(200);

    expect(patchRes.body.riderMinVersion).toBe('1.2.0');
    expect(patchRes.body.customerOtaVersion).toBe('1.3.1');

    const getRes = await request(app.getHttpServer()).get('/app-config').expect(200);
    expect(getRes.body.customerUpdateUrl).toContain('https://github.com/');
    expect(getRes.body.customerOtaChecksum).toBe('a'.repeat(64));
  });

  it('allows clearing update URLs with empty string while rejecting non-HTTPS URLs', async () => {
    await request(app.getHttpServer())
      .patch('/app-config')
      .send({ customerUpdateUrl: 'http://insecure.example.com/app.apk' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/app-config')
      .send({ riderOtaUrl: 'javascript:alert(1)' })
      .expect(400);

    const cleared = await request(app.getHttpServer())
      .patch('/app-config')
      .send({ customerUpdateUrl: '', riderOtaUrl: '' })
      .expect(200);

    expect(cleared.body.customerUpdateUrl).toBe('');
    expect(cleared.body.riderOtaUrl).toBe('');
  });

  it('forbids staff from editing APK or OTA release fields', async () => {
    mockRole = Role.STAFF;
    await request(app.getHttpServer())
      .patch('/app-config')
      .send({ riderOtaUrl: 'https://example.com/ota.zip' })
      .expect(403);
  });
});
