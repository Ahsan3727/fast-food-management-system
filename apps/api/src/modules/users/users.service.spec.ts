import { ConflictException } from '@nestjs/common';
import { Role } from '@fastfood/shared-types';
import { UsersService } from './users.service';

describe('UsersService', () => {
  function build(overrides: { existing?: any; users?: any[]; riderDocs?: any[] } = {}) {
    const deleteMany = jest.fn().mockResolvedValue({});
    const updateOne = jest.fn().mockResolvedValue({});
    const toArray = jest.fn().mockResolvedValue(overrides.riderDocs ?? []);
    const collection = jest.fn().mockReturnValue({
      deleteMany,
      updateOne,
      find: jest.fn().mockReturnValue({ toArray }),
    });

    const userModel: any = jest.fn().mockImplementation((data: any) => ({
      ...data,
      _id: { toString: () => 'new-user-1' },
      save: jest.fn().mockImplementation(async function (this: any) {
        return {
          ...this,
          toObject: () => ({ ...data, _id: 'new-user-1' }),
        };
      }),
    }));
    userModel.findOne = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(overrides.existing ?? null) });
    userModel.findById = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(overrides.existing ?? { _id: 'user-1', isSuspended: false }),
    });
    userModel.findByIdAndUpdate = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) });
    userModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue(overrides.users ?? []),
            }),
          }),
        }),
      }),
    });
    userModel.countDocuments = jest.fn().mockResolvedValue((overrides.users ?? []).length);
    userModel.db = { collection };

    return { service: new UsersService(userModel), userModel, deleteMany, updateOne };
  }

  it('creates a rider account with hashed password and initializes rider ledger', async () => {
    const { service, updateOne } = build();
    const res = await service.createStaff({
      name: 'Ali Rider',
      phone: '+923001234567',
      password: 'StrongPassword123',
      role: Role.RIDER,
    });
    expect(res.password).toBeUndefined();
    expect(res.role).toBe(Role.RIDER);
    expect(updateOne).toHaveBeenCalledWith(
      { userId: 'new-user-1' },
      expect.objectContaining({
        $setOnInsert: expect.not.objectContaining({ fixedSalaryPaisa: expect.anything() }),
        $set: { fixedSalaryPaisa: 0 },
      }),
      { upsert: true },
    );
  });

  it('rejects duplicate phone/email when creating staff', async () => {
    const { service } = build({ existing: { _id: 'u1' } });
    await expect(
      service.createStaff({
        name: 'Dup',
        phone: '+923001234567',
        password: 'StrongPassword123',
        role: Role.STAFF,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('revokes refresh tokens immediately when suspending a user', async () => {
    const { service, deleteMany } = build();
    await service.suspendUser('user-1', 'Violation');
    expect(deleteMany).toHaveBeenCalledWith({ userId: 'user-1' });
  });

  it('merges rider ledger fields in listAllPaginated when role is rider', async () => {
    const { service } = build({
      users: [{ _id: { toString: () => 'r1' }, name: 'Rider One', isOnline: false }],
      riderDocs: [{ userId: 'r1', isOnline: true, unsettledCashPaisa: 45000, totalDeliveries: 7 }],
    });

    const page = await service.listAllPaginated('rider', 1, 20);
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      isOnline: true,
      unsettledCashPaisa: 45000,
      totalDeliveries: 7,
    });
  });
});
