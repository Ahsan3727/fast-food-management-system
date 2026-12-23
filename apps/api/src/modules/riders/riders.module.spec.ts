import { BadRequestException } from '@nestjs/common';
import { Role } from '@fastfood/shared-types';
import { RidersService } from './riders.module';

describe('RidersService', () => {
  function build(
    existing: any = { userId: 'rider-1', unsettledCashPaisa: 50000, fixedSalaryPaisa: 2500000 },
    updated: any = null,
  ) {
    const findOneResult: any = {
      select: jest.fn(),
      lean: jest.fn().mockResolvedValue(existing),
    };
    findOneResult.select.mockReturnValue(findOneResult);
    const riderModel: any = {
      findOne: jest.fn().mockReturnValue(findOneResult),
      findOneAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(updated),
      }),
    };
    const usersService: any = {
      setOnlineStatus: jest.fn(),
      findManyByIds: jest.fn().mockResolvedValue([{ _id: 'admin-1', name: 'Boss' }]),
      findById: jest.fn().mockResolvedValue({
        _id: 'rider-1',
        name: 'Rider One',
        phone: '+923001234567',
        role: Role.RIDER,
      }),
    };
    const config: any = { get: jest.fn().mockReturnValue('test-secret') };
    return {
      service: new RidersService(riderModel, usersService, config),
      riderModel,
      usersService,
      config,
    };
  }

  describe('settleRider', () => {
    it('deducts partial settlement atomically and records audit entry', async () => {
      const { service, riderModel } = build(
        { userId: 'rider-1', unsettledCashPaisa: 50000 },
        { userId: 'rider-1', unsettledCashPaisa: 20000, totalDeliveries: 4 },
      );
      // settleRider resolves the update result directly (not .lean())
      riderModel.findOneAndUpdate.mockResolvedValue({ userId: 'rider-1', unsettledCashPaisa: 20000, totalDeliveries: 4 });
      const res = await service.settleRider('rider-1', 30000, 'admin-1', 'Shift deposit');
      expect(res.unsettledCashPaisa).toBe(20000);
      expect(res.settledAmountPaisa).toBe(30000);
      expect(riderModel.findOneAndUpdate).toHaveBeenCalledWith(
        { userId: 'rider-1', unsettledCashPaisa: { $gte: 30000 } },
        expect.objectContaining({
          $inc: { unsettledCashPaisa: -30000 },
        }),
        { new: true },
      );
    });

    it('rejects settlement when amount exceeds unsettled cash', async () => {
      const { service, riderModel } = build({ userId: 'rider-1', unsettledCashPaisa: 10000 }, null);
      riderModel.findOneAndUpdate.mockResolvedValue(null);
      await expect(service.settleRider('rider-1', 25000, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects settlement when rider has zero unsettled cash', async () => {
      const { service } = build({ userId: 'rider-1', unsettledCashPaisa: 0 }, null);
      await expect(service.settleRider('rider-1', 5000, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('setFixedSalary', () => {
    it('stores admin-managed fixed salary (paisa) and returns it', async () => {
      const { service, riderModel } = build(
        { userId: 'rider-1', unsettledCashPaisa: 0, fixedSalaryPaisa: 0 },
        { userId: 'rider-1', fixedSalaryPaisa: 3500000, unsettledCashPaisa: 0, totalDeliveries: 0 },
      );
      riderModel.findOneAndUpdate.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ userId: 'rider-1', fixedSalaryPaisa: 3500000, unsettledCashPaisa: 0, totalDeliveries: 0 }),
      });

      const res = await service.setFixedSalary('rider-1', 3500000);

      expect(res).toEqual({ userId: 'rider-1', fixedSalaryPaisa: 3500000 });
      expect(riderModel.findOneAndUpdate).toHaveBeenCalledWith(
        { userId: 'rider-1' },
        expect.objectContaining({ $set: { fixedSalaryPaisa: 3500000 } }),
        { upsert: true, new: true },
      );
    });
  });

  describe('getDashboard', () => {
    it('includes fixedSalaryPaisa for the rider app', async () => {
      const { service } = build({ userId: 'rider-1', isOnline: true, unsettledCashPaisa: 12000, totalDeliveries: 3, fixedSalaryPaisa: 4000000 }, null);
      const dash = await service.getDashboard('rider-1');
      expect(dash).toMatchObject({ isOnline: true, unsettledCashPaisa: 12000, totalDeliveries: 3, fixedSalaryPaisa: 4000000 });
    });
  });

  describe('getSettlements', () => {
    it('returns settlements newest-first with the settling admin name', async () => {
      const { service, usersService } = build(
        {
          userId: 'rider-1',
          unsettledCashPaisa: 15000,
          fixedSalaryPaisa: 2500000,
          totalDeliveries: 7,
          settlements: [
            { amountPaisa: 10000, settledBy: 'admin-1', note: 'Morning', settledAt: new Date('2026-01-01T08:00:00.000Z') },
            { amountPaisa: 25000, settledBy: 'admin-1', settledAt: new Date('2026-01-02T18:30:00.000Z') },
          ],
        },
        null,
      );

      const res = await service.getSettlements('rider-1');

      expect(res.unsettledCashPaisa).toBe(15000);
      expect(res.fixedSalaryPaisa).toBe(2500000);
      expect(res.totalDeliveries).toBe(7);
      expect(res.settlements).toHaveLength(2);
      expect(res.settlements[0]).toEqual({
        amountPaisa: 25000,
        settledBy: 'admin-1',
        settledByName: 'Boss',
        note: '',
        settledAt: '2026-01-02T18:30:00.000Z',
      });
      expect(res.settlements[1].note).toBe('Morning');
      expect(usersService.findManyByIds).toHaveBeenCalledWith(['admin-1']);
    });

    it('returns empty history for a rider with no ledger row', async () => {
      const { service } = build(null, null);
      const res = await service.getSettlements('rider-missing');
      expect(res).toEqual({
        userId: 'rider-missing',
        unsettledCashPaisa: 0,
        fixedSalaryPaisa: 0,
        totalDeliveries: 0,
        settlements: [],
      });
    });
  });

  describe('settlement QR', () => {
    it('signs a rider QR that previews the exact ledger balance', async () => {
      const { service } = build(
        { userId: 'rider-1', unsettledCashPaisa: 45000, fixedSalaryPaisa: 2500000, totalDeliveries: 9 },
        null,
      );

      const { token, expiresAt } = service.createSettlementQr('rider-1');
      expect(token.split('.')).toHaveLength(2);
      expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());

      await expect(service.previewSettlementQr(token)).resolves.toEqual({
        userId: 'rider-1',
        name: 'Rider One',
        phone: '+923001234567',
        unsettledCashPaisa: 45000,
        fixedSalaryPaisa: 2500000,
        totalDeliveries: 9,
      });
    });

    it('rejects a tampered token', async () => {
      const { service } = build();
      const [payload] = service.createSettlementQr('rider-1').token.split('.');
      await expect(service.previewSettlementQr(`${payload}.forged`)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects an expired token', async () => {
      const { service } = build();
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const { token } = service.createSettlementQr('rider-1');
      jest.setSystemTime(new Date('2026-01-01T00:31:00.000Z'));
      await expect(service.previewSettlementQr(token)).rejects.toBeInstanceOf(BadRequestException);
      jest.useRealTimers();
    });

    it('settles the full outstanding balance and records a QR audit entry', async () => {
      const { service, riderModel } = build(
        { userId: 'rider-1', unsettledCashPaisa: 45000 },
        null,
      );
      riderModel.findOneAndUpdate.mockResolvedValue({
        userId: 'rider-1',
        unsettledCashPaisa: 0,
        totalDeliveries: 9,
      });
      const { token } = service.createSettlementQr('rider-1');

      const res = await service.settleBySettlementQr(token, 'admin-1');

      expect(res).toEqual({
        userId: 'rider-1',
        settledAmountPaisa: 45000,
        unsettledCashPaisa: 0,
        alreadySettled: false,
      });
      expect(riderModel.findOneAndUpdate).toHaveBeenCalledWith(
        { userId: 'rider-1', unsettledCashPaisa: { $gte: 45000 } },
        expect.objectContaining({
          $push: {
            settlements: expect.objectContaining({
              amountPaisa: 45000,
              settledBy: 'admin-1',
              note: 'Settlement QR',
            }),
          },
        }),
        { new: true },
      );
    });

    it('does not settle twice when the rider has nothing outstanding', async () => {
      const { service, riderModel } = build({ userId: 'rider-1', unsettledCashPaisa: 0 }, null);
      const { token } = service.createSettlementQr('rider-1');
      const res = await service.settleBySettlementQr(token, 'admin-1');
      expect(res).toEqual({
        userId: 'rider-1',
        settledAmountPaisa: 0,
        unsettledCashPaisa: 0,
        alreadySettled: true,
      });
      expect(riderModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('uses dedicated SETTLEMENT_QR_SECRET and verifies SETTLEMENT_QR_SECRET_PREVIOUS during rotation (SEC-07)', async () => {
      const usedNonces = new Set<string>();
      const nonceModel: any = {
        create: jest.fn(async ({ jti }: { jti: string }) => {
          if (usedNonces.has(jti)) {
            const err: any = new Error('dup');
            err.code = 11000;
            throw err;
          }
          usedNonces.add(jti);
        }),
      };
      const oldRiderModel: any = {
        findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ unsettledCashPaisa: 10000 }) }),
        findOneAndUpdate: jest.fn().mockResolvedValue({ userId: 'rider-1', unsettledCashPaisa: 0, totalDeliveries: 1 }),
      };
      const usersSvc: any = {
        findById: jest.fn().mockResolvedValue({ _id: 'rider-1', name: 'R1', phone: '+923001234567', role: Role.RIDER }),
      };
      const oldConfig: any = {
        get: (k: string) => (k === 'SETTLEMENT_QR_SECRET' ? 'old-qr-secret-32-chars-minimum-ok' : 'jwt'),
      };
      const rotatedConfig: any = {
        get: (k: string) =>
          k === 'SETTLEMENT_QR_SECRET'
            ? 'new-qr-secret-32-chars-minimum-ok'
            : k === 'SETTLEMENT_QR_SECRET_PREVIOUS'
              ? 'old-qr-secret-32-chars-minimum-ok'
              : 'jwt',
      };

      const oldSvc = new RidersService(oldRiderModel, usersSvc, oldConfig, undefined, undefined, nonceModel);
      const newSvc = new RidersService(oldRiderModel, usersSvc, rotatedConfig, undefined, undefined, nonceModel);

      const { token } = oldSvc.createSettlementQr('rider-1');
      await expect(newSvc.previewSettlementQr(token)).resolves.toMatchObject({ userId: 'rider-1' });
      await expect(newSvc.settleBySettlementQr(token, 'admin-1')).resolves.toMatchObject({
        settledAmountPaisa: 10000,
      });
      // Replay of same QR must be rejected cleanly by unique nonce jti (SEC-14)
      await expect(newSvc.settleBySettlementQr(token, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
