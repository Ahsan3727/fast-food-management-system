import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Category, CategoryDocument, MenuItem, MenuItemDocument } from './menu.schema';
import {
  CreateCategoryDto,
  UpdateCategoryDto,
  ReorderCategoriesDto,
  CreateMenuItemDto,
  UpdateMenuItemDto,
} from './menu.dto';

@Injectable()
export class MenuService {
  constructor(
    @InjectModel(Category.name) private categoryModel: Model<CategoryDocument>,
    @InjectModel(MenuItem.name) private menuItemModel: Model<MenuItemDocument>,
  ) {}

  // ── Categories ─────────────────────────────
  async getCategories(includeInactive = false) {
    const filter = includeInactive ? {} : { isActive: true };
    return this.categoryModel.find(filter).sort({ sortOrder: 1, createdAt: 1 }).lean();
  }

  async createCategory(dto: CreateCategoryDto) {
    return new this.categoryModel(dto).save();
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category ID');
    const updated = await this.categoryModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .lean();
    if (!updated) throw new NotFoundException('Category not found');
    return updated;
  }

  async reorderCategories(dto: ReorderCategoriesDto) {
    const ops = dto.orderedIds.map((id, idx) => ({
      updateOne: {
        filter: { _id: id },
        update: { $set: { sortOrder: idx + 1 } },
      },
    }));
    await this.categoryModel.bulkWrite(ops);
    return this.getCategories(true);
  }

  async deleteCategory(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category ID');
    const linkedCount = await this.menuItemModel.countDocuments({ categoryId: id });
    if (linkedCount > 0) {
      throw new ConflictException('Cannot delete category while menu items still belong to it');
    }
    const deleted = await this.categoryModel.findByIdAndDelete(id).lean();
    if (!deleted) throw new NotFoundException('Category not found');
    return { deleted: true, _id: id };
  }

  // ── Menu Items ─────────────────────────────
  async getMenu(categoryId?: string, includeUnavailable = false) {
    const filter: Record<string, unknown> = {};
    if (!includeUnavailable) {
      filter['isAvailable'] = true;
    }
    if (categoryId) filter['categoryId'] = categoryId;
    return this.menuItemModel.find(filter).sort({ createdAt: 1, _id: 1 }).lean();
  }

  async getItemById(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    const item = await this.menuItemModel.findById(id).lean();
    if (!item) throw new NotFoundException('Menu item not found');
    return item;
  }

  async searchMenu(q: string) {
    const term = q.trim();
    if (!term) return [];
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');

    const matchingCats = await this.categoryModel
      .find({ isActive: true, name: regex })
      .select('_id')
      .lean();
    const catIds = matchingCats.map((c) => c._id.toString());

    const orClauses: Record<string, unknown>[] = [{ name: regex }, { description: regex }];
    if (catIds.length > 0) {
      orClauses.push({ categoryId: { $in: catIds } });
    }

    return this.menuItemModel
      .find({ isAvailable: true, $or: orClauses })
      .sort({ name: 1 })
      .limit(25)
      .lean();
  }

  async createMenuItem(dto: CreateMenuItemDto) {
    if (typeof this.categoryModel.findById === 'function') {
      const cat = await this.categoryModel.findById(dto.categoryId).lean();
      if (!cat) {
        throw new BadRequestException('Selected category does not exist');
      }
    }
    const payload: Record<string, unknown> = { ...dto };
    if (typeof dto.image === 'string') {
      payload.image = dto.image.trim() || undefined;
    }
    return new this.menuItemModel(payload).save();
  }

  async updateMenuItem(id: string, dto: UpdateMenuItemDto) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    if (dto.categoryId && typeof this.categoryModel.findById === 'function') {
      const cat = await this.categoryModel.findById(dto.categoryId).lean();
      if (!cat) {
        throw new BadRequestException('Selected category does not exist');
      }
    }
    const { image, ...rest } = dto;
    const set: Record<string, unknown> = { ...rest };
    const unset: Record<string, 1> = {};

    if (image !== undefined) {
      const trimmed = typeof image === 'string' ? image.trim() : '';
      if (trimmed) {
        set.image = trimmed;
      } else {
        unset.image = 1;
      }
    }

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys(set).length > 0) updateDoc.$set = set;
    if (Object.keys(unset).length > 0) updateDoc.$unset = unset;

    const updated = await this.menuItemModel
      .findByIdAndUpdate(id, updateDoc, { new: true, runValidators: true })
      .lean();
    if (!updated) throw new NotFoundException('Menu item not found');
    return updated;
  }

  async deleteMenuItem(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    const deleted = await this.menuItemModel.findByIdAndDelete(id).lean();
    if (!deleted) throw new NotFoundException('Menu item not found');
    return { deleted: true, _id: id };
  }

  async toggleAvailability(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    const item = await this.menuItemModel.findById(id);
    if (!item) throw new NotFoundException('Menu item not found');
    item.isAvailable = !item.isAvailable;
    return item.save();
  }

  /** Validate cart items, active categories, stock, and return calculated total in paisa */
  async validateCartAndPrice(
    items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[],
  ): Promise<{ itemSnapshots: object[]; totalPaisa: number; maxPrepMinutes: number }> {
    if (!items || items.length === 0) {
      throw new BadRequestException('Order items cannot be empty');
    }

    const itemIds = [...new Set(items.map((i) => i.menuItemId))];
    const menuItems = await this.menuItemModel.find({ _id: { $in: itemIds } }).lean();
    const menuItemMap = new Map(menuItems.map((m) => [m._id.toString(), m]));

    // Check active category when category lookup is available
    const activeCats = await this.categoryModel.find({ isActive: { $ne: false } }).select('_id').lean();
    const inactiveCheckEnabled = activeCats.length > 0;
    const activeCatSet = new Set(activeCats.map((c) => c._id.toString()));

    // Aggregate per-item requested quantity so multiple lines of same item respect stockCount
    const qtyByItem = new Map<string, number>();
    for (const i of items) {
      qtyByItem.set(i.menuItemId, (qtyByItem.get(i.menuItemId) ?? 0) + i.quantity);
    }

    let totalPaisa = 0;
    let maxPrepMinutes = 15;
    const snapshots = [];

    for (const item of items) {
      const menuItem = menuItemMap.get(item.menuItemId);
      if (!menuItem) {
        throw new BadRequestException(`Item with ID "${item.menuItemId}" not found`);
      }
      if (!menuItem.isAvailable) {
        throw new BadRequestException(`"${menuItem.name}" is currently unavailable`);
      }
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
        if (!size) {
          throw new BadRequestException(`Invalid size "${item.sizeLabel}" for "${menuItem.name}"`);
        }
        unitPrice = size.price;
      }

      for (const addOnLabel of item.addOns ?? []) {
        const addOn = menuItem.addOns?.find((a) => a.label === addOnLabel);
        if (!addOn) {
          throw new BadRequestException(`Invalid add-on "${addOnLabel}" for "${menuItem.name}"`);
        }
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

  /** Atomically deduct stock for items with finite stockCount. Rolls back on partial failure. */
  async reserveStock(items: { menuItemId: string; quantity: number }[]): Promise<void> {
    const qtyByItem = new Map<string, number>();
    for (const i of items) {
      qtyByItem.set(i.menuItemId, (qtyByItem.get(i.menuItemId) ?? 0) + i.quantity);
    }

    const decremented: Array<{ id: string; qty: number }> = [];
    try {
      for (const [id, qty] of qtyByItem.entries()) {
        const doc = await this.menuItemModel.findById(id).select('name stockCount').lean();
        if (!doc || doc.stockCount == null) continue;
        const updated = await this.menuItemModel.findOneAndUpdate(
          { _id: id, stockCount: { $gte: qty } },
          { $inc: { stockCount: -qty } },
          { new: true },
        );
        if (!updated) {
          throw new BadRequestException(`"${doc.name}" does not have enough stock left`);
        }
        if (updated.stockCount === 0) {
          await this.menuItemModel.updateOne({ _id: id }, { $set: { isAvailable: false } });
        }
        decremented.push({ id, qty });
      }
    } catch (err) {
      if (decremented.length > 0) {
        await this.releaseStock(decremented.map((d) => ({ menuItemId: d.id, quantity: d.qty })));
      }
      throw err;
    }
  }

  async releaseStock(items: { menuItemId: string; quantity: number }[]): Promise<void> {
    const qtyByItem = new Map<string, number>();
    for (const i of items) {
      if (!i.menuItemId) continue;
      qtyByItem.set(i.menuItemId, (qtyByItem.get(i.menuItemId) ?? 0) + i.quantity);
    }
    for (const [id, qty] of qtyByItem.entries()) {
      const doc = await this.menuItemModel.findById(id).select('stockCount').lean();
      if (!doc || doc.stockCount == null) continue;
      await this.menuItemModel.updateOne(
        { _id: id, stockCount: { $ne: null } },
        { $inc: { stockCount: qty }, $set: { isAvailable: true } },
      );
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
