import { BadRequestException } from '@nestjs/common';
import { Role } from '@fastfood/shared-types';
import { RidersService } from './riders.service';
import { RidersController } from './riders.controller';

describe('RidersService Ledger & Single-Use Settlement QR (WP-12)', () => {
  function buildService(extraRiderModel: Record<string, any> = {}, extraNonce: Record<string, any> = {}) {
    const riderModel: any = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
      findOneAndUpdate: jest.fn().mockResolvedValue({ userId: 'r1', isOnline: true }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      db: {
        collection: jest.fn().mockReturnValue({
          updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
          find: jest.fn().mockReturnValue({
            project: jest.fn().mockReturnValue({
              toArray: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      },
      ...extraRiderModel,
    };
    const usersService: any = {
      setOnlineStatus: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue({ _id: 'r1', name: 'Bilal', phone: '+923001112233', role: Role.RIDER }),
      findManyByIds: jest.fn().mockResolvedValue([{ _id: 'adm1', name: 'Manager' }]),
      listAllPaginated: jest.fn().mockResolvedValue({
        items: [{ _id: 'r1', name: 'Bilal', phone: '+923001112233', isOnline: true, isSuspended: false }],
      }),
    };
    const config: any = {
      get: jest.fn((k: string) =>
        k === 'SETTLEMENT_QR_SECRET'
          ? 'qr-primary-secret-at-least-32-chars!!'
          : k === 'SETTLEMENT_QR_SECRET_PREVIOUS'
            ? 'qr-previous-secret-at-least-32-chars!'
            : undefined,
      ),
    };
    const gateway: any = { syncRiderAvailabilityRoom: jest.fn(), emitToRestaurant: jest.fn() };
    const redis: any = {
      deleteRiderLocation: jest.fn().mockResolvedValue(undefined),
      getRiderLocations: jest.fn().mockResolvedValue(new Map([['r1', { lat: 31.72, lng: 72.98, ts: 1 }]])),
    };
    const nonceModel: any = {
      create: jest.fn().mockResolvedValue({ jti: 'nonce-1' }),
      ...extraNonce,
    };
    const audit: any = { record: jest.fn().mockResolvedValue(undefined) };

    return {
      svc: new RidersService(riderModel, usersService, config, gateway, redis, nonceModel, audit),
      riderModel,
      usersService,
      gateway,
      redis,
      nonceModel,
    };
  }

  it('toggles rider online status, cleans Redis location on offline, and updates ratings', async () => {
    const { svc, redis, gateway, riderModel } = buildService();
    await svc.setOnlineStatus('r1', false);
    expect(redis.deleteRiderLocation).toHaveBeenCalledWith('r1');
    expect(gateway.syncRiderAvailabilityRoom).toHaveBeenCalledWith('r1', false);

    riderModel.findOneAndUpdate.mockResolvedValueOnce({ ratingCount: 2, ratingSum: 9 });
    await svc.applyRiderRating('r1', 5);
    expect(riderModel.updateOne).toHaveBeenCalledWith({ userId: 'r1' }, { $set: { ratingAvg: 4.5 } });

    const fleet = await svc.getLiveFleetLocations();
    expect(fleet[0].location).toEqual({ lat: 31.72, lng: 72.98, ts: 1 });
  });

  it('enforces atomic $gte check on manual settlement and refuses over-settlement', async () => {
    const { svc, riderModel } = buildService({
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ userId: 'r1', unsettledCashPaisa: 50000 }),
      }),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ userId: 'r1', unsettledCashPaisa: 0, totalDeliveries: 5 }),
    });

    await expect(svc.settleRider('r1', 60000, 'adm1')).rejects.toThrow(/exceeds rider unsettled cash/);

    const ok = await svc.settleRider('r1', 50000, 'adm1', 'Cash shift close');
    expect(ok.unsettledCashPaisa).toBe(0);
    expect(riderModel.db.collection).toHaveBeenCalledWith('orders');
  });

  it('creates signed settlement QR, previews rider balance, and blocks replay via single-use nonce', async () => {
    const { svc, nonceModel } = buildService({
      findOne: jest.fn().mockImplementation(() => ({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            userId: 'r1',
            unsettledCashPaisa: 25000,
            fixedSalaryPaisa: 3000000,
            totalDeliveries: 10,
            settlements: [{ amountPaisa: 10000, settledBy: 'adm1', settledAt: new Date() }],
          }),
        }),
        lean: jest.fn().mockResolvedValue({
          userId: 'r1',
          unsettledCashPaisa: 25000,
          fixedSalaryPaisa: 3000000,
          totalDeliveries: 10,
        }),
      })),
      findOneAndUpdate: jest.fn().mockResolvedValue({ userId: 'r1', unsettledCashPaisa: 0, totalDeliveries: 10 }),
    });

    const history = await svc.getSettlements('r1');
    expect(history.settlements[0].settledByName).toBe('Manager');

    const qr = svc.createSettlementQr('r1');
    const preview = await svc.previewSettlementQr(qr.token);
    expect(preview.unsettledCashPaisa).toBe(25000);

    const settled = await svc.settleBySettlementQr(qr.token, 'adm1');
    expect(settled.settledAmountPaisa).toBe(25000);

    nonceModel.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }));
    await expect(svc.settleBySettlementQr(qr.token, 'adm1')).rejects.toThrow(/already been used/);
    await expect(svc.previewSettlementQr('tampered.sig')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('routes RidersController endpoints and enforces rider role on salary/settlement params', async () => {
    const ridersSvc: any = {
      getDashboard: jest.fn().mockResolvedValue({ isOnline: true }),
      setOnlineStatus: jest.fn().mockResolvedValue({ isOnline: false }),
      getLiveFleetLocations: jest.fn().mockResolvedValue([]),
      createSettlementQr: jest.fn().mockReturnValue({ token: 'q', expiresAt: 'iso' }),
      previewSettlementQr: jest.fn().mockResolvedValue({ userId: 'r1' }),
      settleBySettlementQr: jest.fn().mockResolvedValue({ settledAmountPaisa: 5000 }),
      getSettlements: jest.fn().mockResolvedValue({ settlements: [] }),
      settleRider: jest.fn().mockResolvedValue({ unsettledCashPaisa: 0 }),
      setFixedSalary: jest.fn().mockResolvedValue({ fixedSalaryPaisa: 3500000 }),
    };
    const usersSvc: any = {
      findById: jest
        .fn()
        .mockResolvedValue({ _id: 'r1', role: Role.RIDER }),
    };
    const ctrl = new RidersController(ridersSvc, usersSvc);

    await ctrl.getDashboard({ user: { sub: 'r1' } });
    await ctrl.setStatus({ user: { sub: 'r1' } }, { isOnline: false });
    await ctrl.getFleetLocations();
    ctrl.getSettlementQr({ user: { sub: 'r1' } });
    await ctrl.previewSettlementQr({ token: 'q' });
    await ctrl.settleBySettlementQr({ user: { sub: 'adm1' } }, { token: 'q' });
    await ctrl.getSettlements('r1');
    await ctrl.settleRider({ user: { sub: 'adm1' } }, 'r1', { amountPaisa: 5000 });
    await ctrl.setFixedSalary('r1', { fixedSalaryPaisa: 3500000 });

    usersSvc.findById.mockResolvedValueOnce({ _id: 'c1', role: Role.CUSTOMER });
    await expect(ctrl.setFixedSalary('c1', { fixedSalaryPaisa: 1000 })).rejects.toBeInstanceOf(BadRequestException);
    usersSvc.findById.mockResolvedValueOnce({ _id: 'c1', role: Role.CUSTOMER });
    await expect(ctrl.settleRider({ user: { sub: 'adm1' } }, 'c1', { amountPaisa: 100 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
