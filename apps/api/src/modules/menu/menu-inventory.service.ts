import { Injectable, BadRequestException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Category, CategoryDocument, MenuItem, MenuItemDocument } from './menu.schema';
import { RedisService } from '../../redis/redis.service';

@Injectable()
export class MenuInventoryService {
  constructor(
    @InjectModel(Category.name) private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(MenuItem.name) private readonly menuItemModel: Model<MenuItemDocument>,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async invalidateCache(): Promise<void> {
    if (!this.redis?.isReady) return;
    try {
      await this.redis.incr('ff:menu:ver');
    } catch {
      // non-fatal cache invalidation
    }
  }

  async validateCartAndPrice(
    items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[],
  ): Promise<{ itemSnapshots: object[]; totalPaisa: number; maxPrepMinutes: number }> {
    if (!items || items.length === 0) {
      throw new BadRequestException('Order items cannot be empty');
    }

    const itemIds = [...new Set(items.map((i) => i.menuItemId))];
    const menuItems = await this.menuItemModel.find({ _id: { $in: itemIds } }).lean();
    const menuItemMap = new Map(menuItems.map((m) => [m._id.toString(), m]));

    const activeCats = await this.categoryModel.find({ isActive: { $ne: false } }).select('_id').lean();
    const inactiveCheckEnabled = activeCats.length > 0;
    const activeCatSet = new Set(activeCats.map((c) => c._id.toString()));

    const qtyByItem = new Map<string, number>();
    for (const i of items) {
      qtyByItem.set(i.menuItemId, (qtyByItem.get(i.menuItemId) ?? 0) + i.quantity);
    }

    let totalPaisa = 0;
    let maxPrepMinutes = 15;
    const snapshots = [];

    for (const item of items) {
      const menuItem = menuItemMap.get(item.menuItemId);
      if (!menuItem) throw new BadRequestException(`Item with ID "${item.menuItemId}" not found`);
      if (!menuItem.isAvailable) throw new BadRequestException(`"${menuItem.name}" is currently unavailable`);
      if (inactiveCheckEnabled && menuItem.categoryId && !activeCatSet.has(menuItem.categoryId.toString())) {
        throw new BadRequestException(`"${menuItem.name}" belongs to an inactive category`);
      }
      if (menuItem.stockCount != null) {
        const needed = qtyByItem.get(item.menuItemId) ?? item.quantity;
        if (menuItem.stockCount < needed) {
          throw new BadRequestException(
            menuItem.stockCount === 0
              ? `"${menuItem.name}" is sold out`
              : `Only ${menuItem.stockCount} left of "${menuItem.name}"`,
          );
        }
      }

      maxPrepMinutes = Math.max(maxPrepMinutes, menuItem.prepTimeMinutes ?? 15);
      let unitPrice = menuItem.basePrice;

      if (item.sizeLabel) {
        const size = menuItem.sizes?.find((s) => s.label === item.sizeLabel);
        if (!size) throw new BadRequestException(`Invalid size "${item.sizeLabel}" for "${menuItem.name}"`);
        unitPrice = size.price;
      }

      for (const addOnLabel of item.addOns ?? []) {
        const addOn = menuItem.addOns?.find((a) => a.label === addOnLabel);
        if (!addOn) throw new BadRequestException(`Invalid add-on "${addOnLabel}" for "${menuItem.name}"`);
        unitPrice += addOn.price;
      }

      const lineTotal = unitPrice * item.quantity;
      totalPaisa += lineTotal;
      snapshots.push({
        menuItemId: menuItem._id.toString(),
        name: menuItem.name,
        image: menuItem.image,
        sizeLabel: item.sizeLabel,
        addOns: item.addOns ?? [],
        unitPricePaisa: unitPrice,
        quantity: item.quantity,
        lineTotalPaisa: lineTotal,
      });
    }

    return { itemSnapshots: snapshots, totalPaisa, maxPrepMinutes };
  }

  async reserveStock(items: { menuItemId: string; quantity: number }[], session?: any): Promise<void> {
    const qtyByItem = new Map<string, number>();
    for (const i of items) qtyByItem.set(i.menuItemId, (qtyByItem.get(i.menuItemId) ?? 0) + i.quantity);

    const decremented: Array<{ id: string; qty: number }> = [];
    const soldOutIds: string[] = [];
    try {
      for (const [id, qty] of qtyByItem.entries()) {
        const docQuery = this.menuItemModel.findById(id).select('name stockCount');
        if (session && typeof docQuery.session === 'function') docQuery.session(session);
        const doc = await docQuery.lean();
        if (!doc || doc.stockCount == null) continue;
        const updated = await this.menuItemModel.findOneAndUpdate(
          { _id: id, stockCount: { $gte: qty } },
          { $inc: { stockCount: -qty } },
          { new: true, ...(session ? { session } : {}) },
        );
        if (!updated) throw new BadRequestException(`"${doc.name}" does not have enough stock left`);
        if (updated.stockCount === 0) soldOutIds.push(id);
        decremented.push({ id, qty });
      }
      if (soldOutIds.length > 0 && typeof this.menuItemModel.bulkWrite === 'function') {
        await this.menuItemModel.bulkWrite(
          soldOutIds.map((id) => ({
            updateOne: { filter: { _id: id }, update: { $set: { isAvailable: false, autoSoldOut: true } } },
          })),
          session ? { session } : undefined,
        );
      }
      if (decremented.length > 0) await this.invalidateCache();
    } catch (err) {
      if (!session && decremented.length > 0) {
        await this.releaseStock(decremented.map((d) => ({ menuItemId: d.id, quantity: d.qty })));
      }
      throw err;
    }
  }

  async releaseStock(items: { menuItemId: string; quantity: number }[], session?: any): Promise<void> {
    const qtyByItem = new Map<string, number>();
    for (const i of items) {
      if (!i.menuItemId) continue;
      qtyByItem.set(i.menuItemId, (qtyByItem.get(i.menuItemId) ?? 0) + i.quantity);
    }
    if (qtyByItem.size === 0) return;

    const ops: any[] = [];
    for (const [id, qty] of qtyByItem.entries()) {
      const docQuery = this.menuItemModel.findById(id).select('stockCount autoSoldOut');
      if (session && typeof docQuery.session === 'function') docQuery.session(session);
      const doc = await docQuery.lean();
      if (!doc || doc.stockCount == null) continue;
      const update: Record<string, unknown> = { $inc: { stockCount: qty } };
      if ((doc as any).autoSoldOut) update.$set = { isAvailable: true, autoSoldOut: false };
      ops.push({ updateOne: { filter: { _id: id, stockCount: { $ne: null } }, update } });
    }

    if (ops.length > 0) {
      if (typeof this.menuItemModel.bulkWrite === 'function') {
        await this.menuItemModel.bulkWrite(ops, session ? { session } : undefined);
      } else {
        for (const op of ops) {
          await this.menuItemModel.updateOne(op.updateOne.filter, op.updateOne.update, session ? { session } : undefined);
        }
      }
      await this.invalidateCache();
    }
  }

  async applyFoodRating(menuItemIds: string[], rating: number): Promise<void> {
    const unique = [...new Set(menuItemIds.filter((id) => Types.ObjectId.isValid(id)))];
    for (const id of unique) {
      const updated = await this.menuItemModel.findByIdAndUpdate(
        id,
        { $inc: { ratingCount: 1, ratingSum: rating } },
        { new: true },
      );
      if (updated && updated.ratingCount > 0) {
        const avg = Math.round((updated.ratingSum / updated.ratingCount) * 10) / 10;
        await this.menuItemModel.updateOne({ _id: id }, { $set: { ratingAvg: avg } });
      }
    }
  }
}
