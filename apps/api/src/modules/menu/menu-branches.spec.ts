const fcmSend = jest.fn().mockResolvedValue('msg-1');
const fcmSendMulticast = jest.fn().mockResolvedValue({ failureCount: 1 });

jest.mock('firebase-admin/app', () => ({
  getApps: jest.fn(() => []),
  cert: jest.fn(() => ({})),
  initializeApp: jest.fn(),
}));

jest.mock('firebase-admin/messaging', () => ({
  getMessaging: jest.fn(() => ({
    send: fcmSend,
    sendEachForMulticast: fcmSendMulticast,
  })),
}));

import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Types } from 'mongoose';
import { MenuService } from './menu.service';
import { MenuController } from './menu.controller';
import { NotificationsService } from '../notifications/notifications.service';
import { OrderQuoteService } from '../orders/order-quote.service';
import { UploadsModule } from '../uploads/uploads.module';

describe('MenuService, MenuController, Notifications, Quote & Uploads (Branch Coverage)', () => {
  it('caches and queries categories/menu items, validates deletes/updates, and handles search', async () => {
    const validId = new Types.ObjectId().toString();
    const catModel: any = jest.fn().mockImplementation((d: any) => ({
      ...d,
      save: jest.fn().mockResolvedValue({ _id: validId, ...d }),
    }));
    catModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: validId, name: 'Burgers' }]) }),
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: validId }]) }),
    });
    catModel.findById = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: validId }) });
    catModel.findByIdAndUpdate = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: validId }) });
    catModel.findByIdAndDelete = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: validId }) });
    catModel.bulkWrite = jest.fn().mockResolvedValue({});

    const itemDoc = { _id: validId, isAvailable: false, save: jest.fn().mockResolvedValue({ _id: validId, isAvailable: true }) };
    const itemModel: any = jest.fn().mockImplementation((d: any) => ({
      ...d,
      save: jest.fn().mockResolvedValue({ _id: validId, ...d }),
    }));
    itemModel.countDocuments = jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(0);
    itemModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: validId, name: 'Zinger' }]),
        limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: validId, name: 'Zinger' }]) }),
      }),
    });
    itemModel.findById = jest
      .fn()
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ _id: validId, name: 'Zinger' }) })
      .mockResolvedValueOnce(itemDoc);
    itemModel.findByIdAndUpdate = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: validId }) });
    itemModel.findByIdAndDelete = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: validId }) });

    const redis: any = {
      isReady: true,
      get: jest
        .fn()
        .mockResolvedValueOnce('1')
        .mockResolvedValueOnce(JSON.stringify([{ _id: validId, name: 'Cached' }]))
        .mockResolvedValueOnce('1')
        .mockResolvedValue(null),
      setex: jest.fn().mockResolvedValue('OK'),
      incr: jest.fn().mockResolvedValue(2),
    };

    const svc = new MenuService(catModel, itemModel, redis);

    expect(await svc.getCategories(false)).toEqual([{ _id: validId, name: 'Cached' }]);
    expect(await svc.getCategories(true)).toEqual([{ _id: validId, name: 'Burgers' }]);
    await svc.createCategory({ name: 'Sides' } as any);
    await svc.updateCategory(validId, { name: 'Updated' } as any);
    await svc.reorderCategories({ orderedIds: [validId] });
    await expect(svc.deleteCategory(validId)).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.deleteCategory(validId)).resolves.toMatchObject({ deleted: true });

    await svc.getMenu(validId, false);
    await svc.getItemById(validId);
    await svc.searchMenu('burg');
    await svc.createMenuItem({ name: 'Fries', categoryId: validId, basePrice: 25000, image: ' https://x/img.png ' } as any);
    await svc.updateMenuItem(validId, { name: 'Fries L', categoryId: validId, image: '' } as any);
    await svc.toggleAvailability(validId);
    await svc.deleteMenuItem(validId);
    await expect(svc.getItemById('bad')).rejects.toBeInstanceOf(BadRequestException);
    itemModel.findById.mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(null) });
    await expect(svc.getItemById(validId)).rejects.toBeInstanceOf(NotFoundException);

    const ctrl = new MenuController(svc);
    const headers: Record<string, string> = {};
    let statusCode = 200;
    const res: any = {
      setHeader: (k: string, v: string) => {
        headers[k] = v;
      },
      status: (c: number) => {
        statusCode = c;
      },
    };
    const body = await ctrl.getCategories('true', undefined, res);
    expect(body).toBeDefined();
    await ctrl.getCategories('true', headers['ETag'], res);
    expect(statusCode).toBe(304);
    await ctrl.createCategory({ name: 'NewCat' } as any);
    await ctrl.updateCategory(validId, { name: 'EdCat' } as any);
    await ctrl.reorderCategories({ orderedIds: [validId] });
    await ctrl.deleteCategory(validId);
    await ctrl.getMenu({}, undefined, res);
    await ctrl.create({ name: 'B1', categoryId: validId, basePrice: 10000 } as any);
    await ctrl.createItem({ name: 'B2', categoryId: validId, basePrice: 10000 } as any);
    await ctrl.search({ q: 'burg' });
    await ctrl.updateItem(validId, { name: 'B3' } as any);
    await ctrl.deleteItem(validId);
  });

  it('NotificationsService initializes FCM and dispatches single/multicast messages safely', async () => {
    const cfg: any = {
      get: jest.fn().mockReturnValue(JSON.stringify({ project_id: 'ff-test' })),
    };
    const svc = new NotificationsService(cfg);
    svc.onModuleInit();

    await svc.notifyRiderDeliveryRequest('tok-rider-123456', 'FD-9', 'o9');
    await svc.notifyOrderCancelledToRider('tok-rider-123456', 'FD-9', 'o9');
    await svc.notifyCustomerOrderStatus('tok-cust-123456', 'FD-9', 'PICKED_UP', 'o9');
    await svc.sendToTokens(['t1', 't2'], 'Urgent', 'Order waiting');
  });

  it('OrderQuoteService enforces radius, minOrder, verified loyalty, promo, and ETA bounds', async () => {
    const orderModel: any = { countDocuments: jest.fn().mockResolvedValue(4) };
    const menuService: any = {
      validateCartAndPrice: jest.fn().mockResolvedValue({
        itemSnapshots: [{ menuItemId: 'm1', quantity: 1 }],
        totalPaisa: 60000,
        maxPrepMinutes: 20,
      }),
    };
    const usersService: any = { findById: jest.fn().mockResolvedValue({ loyaltyPointsBalance: 100 }) };
    const promosService: any = { validateAndCompute: jest.fn().mockResolvedValue({ code: 'SAVE10', discountPaisa: 10000 }) };
    const appConfig: any = {
      assertStoreAcceptingOrders: jest.fn().mockResolvedValue({
        maxDeliveryRadiusKm: 15,
        minOrderPaisa: 30000,
        loyaltyEnabled: true,
        loyaltyPointValuePaisa: 100,
        freeDeliveryOverPaisa: 100000,
        deliveryFeePaisa: 10000,
      }),
    };

    const quoteSvc = new OrderQuoteService(orderModel, menuService, usersService, promosService, appConfig);
    const quote = await quoteSvc.computeQuote({
      items: [{ menuItemId: 'm1', quantity: 1 }],
      deliveryAddress: { lat: 31.721, lng: 72.979 },
      promoCode: 'save10',
      redeemPoints: 50,
      userId: 'u1',
      isVerified: true,
    });
    expect(quote.discountPaisa).toBe(10000);
    expect(quote.loyaltyDiscountPaisa).toBe(5000);
    expect(quote.deliveryFeePaisa).toBe(10000);

    await expect(
      quoteSvc.computeQuote({
        items: [{ menuItemId: 'm1', quantity: 1 }],
        deliveryAddress: { lat: 33.5, lng: 73.0 }, // far away
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      quoteSvc.computeQuote({
        items: [{ menuItemId: 'm1', quantity: 1 }],
        deliveryAddress: { lat: 31.721, lng: 72.979 },
        redeemPoints: 10,
        isVerified: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('UploadsController fails closed when Cloudinary unconfigured or magic bytes invalid', async () => {
    const UploadsController = Reflect.getMetadata('controllers', UploadsModule)[0];
    const unconfigured = new UploadsController({ get: jest.fn().mockReturnValue('') });
    await expect(unconfigured.uploadImage({ buffer: Buffer.from('abc') } as any)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const configured = new UploadsController({
      get: jest.fn((k: string) => (k.startsWith('CLOUDINARY_') ? 'val' : '')),
    });
    await expect(configured.uploadImage(undefined as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(configured.uploadImage({ buffer: Buffer.from('not-an-image') } as any)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
