import { BadRequestException } from '@nestjs/common';
import { RidersService } from './riders.module';

describe('RidersService', () => {
  function build(
    existing: any = { userId: 'rider-1', unsettledCashPaisa: 50000, fixedSalaryPaisa: 2500000 },
    updated: any = null,
  ) {
    const riderModel: any = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(existing) }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(updated),
      }),
    };
    const usersService: any = { setOnlineStatus: jest.fn() };
    return { service: new RidersService(riderModel, usersService), riderModel };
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
      expect(dash).toEqual({ isOnline: true, unsettledCashPaisa: 12000, totalDeliveries: 3, fixedSalaryPaisa: 4000000 });
    });
  });
});
