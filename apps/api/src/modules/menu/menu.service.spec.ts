import { ConflictException, NotFoundException } from '@nestjs/common';
import { MenuService } from './menu.service';

function buildService(rows: any[] = []) {
  const lean = jest.fn().mockResolvedValue(rows);
  const sort = jest.fn().mockReturnValue({ lean });
  const find = jest.fn().mockReturnValue({ sort, lean });
  const menuItemModel: any = {
    find,
    findByIdAndUpdate: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(rows[0] ?? null) }),
    findByIdAndDelete: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(rows[0] ?? null) }),
    countDocuments: jest.fn().mockResolvedValue(0),
  };
  const categoryModel: any = {
    find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }),
    bulkWrite: jest.fn().mockResolvedValue({}),
    findByIdAndDelete: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: 'cat-1' }) }),
  };
  return { service: new MenuService(categoryModel, menuItemModel), find, sort, lean, menuItemModel, categoryModel };
}

describe('MenuService.getMenu', () => {
  it('returns items in a stable order: oldest first, _id as tie-breaker', async () => {
    const { service, sort } = buildService([{ name: 'A' }, { name: 'B' }]);
    const rows = await service.getMenu();
    expect(rows).toEqual([{ name: 'A' }, { name: 'B' }]);
    expect(sort).toHaveBeenCalledWith({ createdAt: 1, _id: 1 });
  });

  it('only returns available items unless asked for sold-out ones too', async () => {
    const { service, find } = buildService();
    await service.getMenu();
    expect(find).toHaveBeenLastCalledWith({ isAvailable: true });
    await service.getMenu(undefined, true);
    expect(find).toHaveBeenLastCalledWith({});
  });

  it('filters by category and still sorts', async () => {
    const { service, find, sort } = buildService();
    await service.getMenu('cat-1', true);
    expect(find).toHaveBeenLastCalledWith({ categoryId: 'cat-1' });
    expect(sort).toHaveBeenCalledWith({ createdAt: 1, _id: 1 });
  });

  it('updates and deletes menu items by valid ObjectId', async () => {
    const id = '507f1f77bcf86cd799439011';
    const { service, menuItemModel } = buildService([{ _id: id, name: 'Updated Burger' }]);
    const updated = await service.updateMenuItem(id, { name: 'Updated Burger', image: '  ' });
    expect(updated.name).toBe('Updated Burger');
    expect(menuItemModel.findByIdAndUpdate).toHaveBeenCalled();

    const deleted = await service.deleteMenuItem(id);
    expect(deleted).toEqual({ deleted: true, _id: id });
  });

  it('reorders categories via bulkWrite and refuses deleting category with items', async () => {
    const id1 = '507f1f77bcf86cd799439011';
    const id2 = '507f1f77bcf86cd799439012';
    const { service, categoryModel, menuItemModel } = buildService();

    await service.reorderCategories({ orderedIds: [id2, id1] });
    expect(categoryModel.bulkWrite).toHaveBeenCalledWith([
      { updateOne: { filter: { _id: id2 }, update: { $set: { sortOrder: 1 } } } },
      { updateOne: { filter: { _id: id1 }, update: { $set: { sortOrder: 2 } } } },
    ]);

    menuItemModel.countDocuments.mockResolvedValueOnce(3);
    await expect(service.deleteCategory(id1)).rejects.toBeInstanceOf(ConflictException);
  });

  it('throws NotFoundException when updating non-existent item', async () => {
    const id = '507f1f77bcf86cd799439011';
    const { service } = buildService([]);
    await expect(service.updateMenuItem(id, { name: 'Missing' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('autoSoldOut marks finite stock items unavailable and releaseStock restores only autoSoldOut items', async () => {
    const id = '507f1f77bcf86cd799439011';
    const { service, menuItemModel } = buildService();
    menuItemModel.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: id, name: 'Burger', stockCount: 2, autoSoldOut: true }),
      }),
    });
    menuItemModel.findOneAndUpdate = jest.fn().mockResolvedValue({ _id: id, stockCount: 0 });
    menuItemModel.bulkWrite = jest.fn().mockResolvedValue({});

    await service.reserveStock([{ menuItemId: id, quantity: 2 }]);
    expect(menuItemModel.bulkWrite).toHaveBeenCalledWith(
      [{ updateOne: { filter: { _id: id }, update: { $set: { isAvailable: false, autoSoldOut: true } } } }],
      undefined,
    );

    menuItemModel.bulkWrite.mockClear();
    await service.releaseStock([{ menuItemId: id, quantity: 2 }]);
    expect(menuItemModel.bulkWrite).toHaveBeenCalledWith(
      [{ updateOne: { filter: { _id: id, stockCount: { $ne: null } }, update: { $inc: { stockCount: 2 }, $set: { isAvailable: true, autoSoldOut: false } } } }],
      undefined,
    );
  });
});
