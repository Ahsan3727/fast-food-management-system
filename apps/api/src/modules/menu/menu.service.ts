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
    // Mongo returns documents in no guaranteed order, so rows could shuffle
    // between loads. Oldest first, _id as the tie-breaker, is stable.
    return this.menuItemModel.find(filter).sort({ createdAt: 1, _id: 1 }).lean();
  }

  async getItemById(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    const item = await this.menuItemModel.findById(id).lean();
    if (!item) throw new NotFoundException('Menu item not found');
    return item;
  }

  async searchMenu(q: string) {
    return this.menuItemModel
      .find({ $text: { $search: q }, isAvailable: true })
      .limit(20)
      .lean();
  }

  async createMenuItem(dto: CreateMenuItemDto) {
    const payload: Record<string, unknown> = { ...dto };
    if (typeof dto.image === 'string') {
      payload.image = dto.image.trim() || undefined;
    }
    return new this.menuItemModel(payload).save();
  }

  async updateMenuItem(id: string, dto: UpdateMenuItemDto) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    const updates: Record<string, unknown> = { ...dto };
    if (dto.image !== undefined) {
      updates.image = dto.image.trim() || null;
    }
    const updated = await this.menuItemModel
      .findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true })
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

  /** Validate cart items and return calculated total in paisa */
  async validateCartAndPrice(
    items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[],
  ): Promise<{ itemSnapshots: object[]; totalPaisa: number }> {
    if (!items || items.length === 0) {
      throw new BadRequestException('Order items cannot be empty');
    }

    const itemIds = [...new Set(items.map((i) => i.menuItemId))];
    const menuItems = await this.menuItemModel.find({ _id: { $in: itemIds } }).lean();
    const menuItemMap = new Map(menuItems.map((m) => [m._id.toString(), m]));

    let totalPaisa = 0;
    const snapshots = [];

    for (const item of items) {
      const menuItem = menuItemMap.get(item.menuItemId);
      if (!menuItem) {
        throw new BadRequestException(`Item with ID "${item.menuItemId}" not found`);
      }
      if (!menuItem.isAvailable) {
        throw new BadRequestException(`"${menuItem.name}" is currently unavailable`);
      }

      let unitPrice = menuItem.basePrice;

      // Validate and apply size
      if (item.sizeLabel) {
        const size = menuItem.sizes?.find((s) => s.label === item.sizeLabel);
        if (!size) {
          throw new BadRequestException(`Invalid size "${item.sizeLabel}" for "${menuItem.name}"`);
        }
        unitPrice = size.price;
      }

      // Validate and apply add-ons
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

    return { itemSnapshots: snapshots, totalPaisa };
  }
}
