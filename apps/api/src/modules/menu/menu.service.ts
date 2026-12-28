import { Injectable, NotFoundException, BadRequestException, ConflictException, Optional } from '@nestjs/common';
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
import { RedisService } from '../../redis/redis.service';
import { MenuInventoryService } from './menu-inventory.service';

@Injectable()
export class MenuService {
  constructor(
    @InjectModel(Category.name) private categoryModel: Model<CategoryDocument>,
    @InjectModel(MenuItem.name) private menuItemModel: Model<MenuItemDocument>,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly inventory?: MenuInventoryService,
  ) {}

  private getInventory(): MenuInventoryService {
    return this.inventory ?? new MenuInventoryService(this.categoryModel, this.menuItemModel, this.redis);
  }

  private async getCacheVersion(): Promise<string> {
    if (!this.redis?.isReady) return '0';
    try {
      return (await this.redis.get('ff:menu:ver')) || '1';
    } catch {
      return '0';
    }
  }

  // ── Categories ─────────────────────────────
  async getCategories(includeInactive = false) {
    const ver = await this.getCacheVersion();
    const cacheKey = `ff:cats:${ver}:${includeInactive ? '1' : '0'}`;
    if (this.redis?.isReady && ver !== '0') {
      const cached = await this.redis.get(cacheKey).catch(() => null);
      if (cached) return JSON.parse(cached);
    }

    const filter = includeInactive ? {} : { isActive: true };
    const rows = await this.categoryModel.find(filter).sort({ sortOrder: 1, createdAt: 1 }).lean();
    if (this.redis?.isReady) {
      await this.redis.setex(cacheKey, 120, JSON.stringify(rows)).catch(() => {});
    }
    return rows;
  }

  async createCategory(dto: CreateCategoryDto) {
    const saved = await new this.categoryModel(dto).save();
    await this.getInventory().invalidateCache();
    return saved;
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category ID');
    const updated = await this.categoryModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .lean();
    if (!updated) throw new NotFoundException('Category not found');
    await this.getInventory().invalidateCache();
    return updated;
  }

  async reorderCategories(dto: ReorderCategoriesDto) {
    const ops = dto.orderedIds.map((id, idx) => ({
      updateOne: { filter: { _id: id }, update: { $set: { sortOrder: idx + 1 } } },
    }));
    await this.categoryModel.bulkWrite(ops);
    await this.getInventory().invalidateCache();
    return this.getCategories(true);
  }

  async deleteCategory(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category ID');
    const linkedCount = await this.menuItemModel.countDocuments({ categoryId: id });
    if (linkedCount > 0) throw new ConflictException('Cannot delete category while menu items still belong to it');
    const deleted = await this.categoryModel.findByIdAndDelete(id).lean();
    if (!deleted) throw new NotFoundException('Category not found');
    await this.getInventory().invalidateCache();
    return { deleted: true, _id: id };
  }

  // ── Menu Items ─────────────────────────────
  async getMenu(categoryId?: string, includeUnavailable = false) {
    const ver = await this.getCacheVersion();
    const cacheKey = `ff:menu:${ver}:${categoryId || 'all'}:${includeUnavailable ? '1' : '0'}`;
    if (this.redis?.isReady && ver !== '0') {
      const cached = await this.redis.get(cacheKey).catch(() => null);
      if (cached) return JSON.parse(cached);
    }

    const filter: Record<string, unknown> = {};
    if (!includeUnavailable) filter['isAvailable'] = true;
    if (categoryId) filter['categoryId'] = categoryId;
    const rows = await this.menuItemModel.find(filter).sort({ createdAt: 1, _id: 1 }).lean();
    if (this.redis?.isReady) {
      await this.redis.setex(cacheKey, 120, JSON.stringify(rows)).catch(() => {});
    }
    return rows;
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

    const matchingCats = await this.categoryModel.find({ isActive: true, name: regex }).select('_id').lean();
    const catIds = matchingCats.map((c) => c._id.toString());

    const orClauses: Record<string, unknown>[] = [{ name: regex }, { description: regex }];
    if (catIds.length > 0) orClauses.push({ categoryId: { $in: catIds } });

    return this.menuItemModel.find({ isAvailable: true, $or: orClauses }).sort({ name: 1 }).limit(25).lean();
  }

  async createMenuItem(dto: CreateMenuItemDto) {
    if (typeof this.categoryModel.findById === 'function') {
      const cat = await this.categoryModel.findById(dto.categoryId).lean();
      if (!cat) throw new BadRequestException('Selected category does not exist');
    }
    const payload: Record<string, unknown> = { ...dto };
    if (typeof dto.image === 'string') payload.image = dto.image.trim() || undefined;
    if (typeof dto.dealBadge === 'string') {
      const badge = dto.dealBadge.trim();
      if (badge) payload.dealBadge = badge;
      else delete payload.dealBadge;
    } else if (dto.dealBadge === null) {
      delete payload.dealBadge;
    }
    if (dto.originalPrice !== undefined && dto.originalPrice !== null) {
      if (dto.originalPrice <= dto.basePrice) {
        throw new BadRequestException('Original price must be greater than deal price');
      }
    }
    const saved = await new this.menuItemModel(payload).save();
    await this.getInventory().invalidateCache();
    return saved;
  }

  async updateMenuItem(id: string, dto: UpdateMenuItemDto) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    if (dto.categoryId && typeof this.categoryModel.findById === 'function') {
      const cat = await this.categoryModel.findById(dto.categoryId).lean();
      if (!cat) throw new BadRequestException('Selected category does not exist');
    }

    const { image, dealBadge, originalPrice, ...rest } = dto;
    const set: Record<string, unknown> = { ...rest };
    const unset: Record<string, 1> = {};

    if ((originalPrice !== undefined || dto.basePrice !== undefined) && typeof this.menuItemModel.findById === 'function') {
      const existing = await this.menuItemModel.findById(id).lean();
      if (!existing) throw new NotFoundException('Menu item not found');
      const nextBase = dto.basePrice !== undefined ? dto.basePrice : existing.basePrice;
      const nextOrig = originalPrice !== undefined ? originalPrice : existing.originalPrice;
      if (nextOrig !== undefined && nextOrig !== null && nextOrig <= nextBase) {
        throw new BadRequestException('Original price must be greater than deal price');
      }
    } else if (originalPrice !== undefined && originalPrice !== null && dto.basePrice !== undefined && originalPrice <= dto.basePrice) {
      throw new BadRequestException('Original price must be greater than deal price');
    }

    if (image !== undefined) {
      const trimmed = typeof image === 'string' ? image.trim() : '';
      if (trimmed) set.image = trimmed;
      else unset.image = 1;
    }

    if (dealBadge !== undefined) {
      const trimmedBadge = typeof dealBadge === 'string' ? dealBadge.trim() : '';
      if (trimmedBadge) set.dealBadge = trimmedBadge;
      else unset.dealBadge = 1;
    }

    if (originalPrice !== undefined) {
      if (originalPrice === null) unset.originalPrice = 1;
      else set.originalPrice = originalPrice;
    }

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys(set).length > 0) updateDoc.$set = set;
    if (Object.keys(unset).length > 0) updateDoc.$unset = unset;

    const updated = await this.menuItemModel
      .findByIdAndUpdate(id, updateDoc, { new: true, runValidators: true })
      .lean();
    if (!updated) throw new NotFoundException('Menu item not found');
    await this.getInventory().invalidateCache();
    return updated;
  }

  async deleteMenuItem(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    const deleted = await this.menuItemModel.findByIdAndDelete(id).lean();
    if (!deleted) throw new NotFoundException('Menu item not found');
    await this.getInventory().invalidateCache();
    return { deleted: true, _id: id };
  }

  async toggleAvailability(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu item ID');
    const item = await this.menuItemModel.findById(id);
    if (!item) throw new NotFoundException('Menu item not found');
    item.isAvailable = !item.isAvailable;
    if (item.isAvailable) (item as any).autoSoldOut = false;
    const saved = await item.save();
    await this.getInventory().invalidateCache();
    return saved;
  }

  validateCartAndPrice(items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[]) {
    return this.getInventory().validateCartAndPrice(items);
  }

  reserveStock(items: { menuItemId: string; quantity: number }[], session?: any) {
    return this.getInventory().reserveStock(items, session);
  }

  releaseStock(items: { menuItemId: string; quantity: number }[], session?: any) {
    return this.getInventory().releaseStock(items, session);
  }

  applyFoodRating(menuItemIds: string[], rating: number) {
    return this.getInventory().applyFoodRating(menuItemIds, rating);
  }
}
