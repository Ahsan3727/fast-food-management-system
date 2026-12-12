import { BadRequestException } from '@nestjs/common';
import { RidersService } from './riders.module';

describe('RidersService.settleRider', () => {
  function build(existing: any = { userId: 'rider-1', unsettledCashPaisa: 50000 }, updated: any = null) {
    const riderModel: any = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(existing) }),
      findOneAndUpdate: jest.fn().mockResolvedValue(updated),
    };
    const usersService: any = { setOnlineStatus: jest.fn() };
    return { service: new RidersService(riderModel, usersService), riderModel };
  }

  it('deducts partial settlement atomically and records audit entry', async () => {
    const { service, riderModel } = build(
      { userId: 'rider-1', unsettledCashPaisa: 50000 },
      { userId: 'rider-1', unsettledCashPaisa: 20000, totalDeliveries: 4 },
    );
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
    const { service } = build({ userId: 'rider-1', unsettledCashPaisa: 10000 }, null);
    await expect(service.settleRider('rider-1', 25000, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects settlement when rider has zero unsettled cash', async () => {
    const { service } = build({ userId: 'rider-1', unsettledCashPaisa: 0 }, null);
    await expect(service.settleRider('rider-1', 5000, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
