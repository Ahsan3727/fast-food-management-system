"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MenuService = void 0;
const common_1 = require("@nestjs/common");
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("mongoose");
const menu_schema_1 = require("./menu.schema");
let MenuService = class MenuService {
    categoryModel;
    menuItemModel;
    constructor(categoryModel, menuItemModel) {
        this.categoryModel = categoryModel;
        this.menuItemModel = menuItemModel;
    }
    // ── Categories ─────────────────────────────
    async getCategories(includeInactive = false) {
        const filter = includeInactive ? {} : { isActive: true };
        return this.categoryModel.find(filter).sort({ sortOrder: 1, createdAt: 1 }).lean();
    }
    async createCategory(dto) {
        return new this.categoryModel(dto).save();
    }
    async updateCategory(id, dto) {
        if (!mongoose_2.Types.ObjectId.isValid(id))
            throw new common_1.BadRequestException('Invalid category ID');
        const updated = await this.categoryModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .lean();
        if (!updated)
            throw new common_1.NotFoundException('Category not found');
        return updated;
    }
    async reorderCategories(dto) {
        const ops = dto.orderedIds.map((id, idx) => ({
            updateOne: {
                filter: { _id: id },
                update: { $set: { sortOrder: idx + 1 } },
            },
        }));
        await this.categoryModel.bulkWrite(ops);
        return this.getCategories(true);
    }
    async deleteCategory(id) {
        if (!mongoose_2.Types.ObjectId.isValid(id))
            throw new common_1.BadRequestException('Invalid category ID');
        const linkedCount = await this.menuItemModel.countDocuments({ categoryId: id });
        if (linkedCount > 0) {
            throw new common_1.ConflictException('Cannot delete category while menu items still belong to it');
        }
        const deleted = await this.categoryModel.findByIdAndDelete(id).lean();
        if (!deleted)
            throw new common_1.NotFoundException('Category not found');
        return { deleted: true, _id: id };
    }
    // ── Menu Items ─────────────────────────────
    async getMenu(categoryId, includeUnavailable = false) {
        const filter = {};
        if (!includeUnavailable) {
            filter['isAvailable'] = true;
        }
        if (categoryId)
            filter['categoryId'] = categoryId;
        // Mongo returns documents in no guaranteed order, so rows could shuffle
        // between loads. Oldest first, _id as the tie-breaker, is stable.
        return this.menuItemModel.find(filter).sort({ createdAt: 1, _id: 1 }).lean();
    }
    async getItemById(id) {
        if (!mongoose_2.Types.ObjectId.isValid(id))
            throw new common_1.BadRequestException('Invalid menu item ID');
        const item = await this.menuItemModel.findById(id).lean();
        if (!item)
            throw new common_1.NotFoundException('Menu item not found');
        return item;
    }
    async searchMenu(q) {
        return this.menuItemModel
            .find({ $text: { $search: q }, isAvailable: true })
            .limit(20)
            .lean();
    }
    async createMenuItem(dto) {
        const payload = { ...dto };
        if (typeof dto.image === 'string') {
            payload.image = dto.image.trim() || undefined;
        }
        return new this.menuItemModel(payload).save();
    }
    async updateMenuItem(id, dto) {
        if (!mongoose_2.Types.ObjectId.isValid(id))
            throw new common_1.BadRequestException('Invalid menu item ID');
        const updates = { ...dto };
        if (dto.image !== undefined) {
            updates.image = dto.image.trim() || null;
        }
        const updated = await this.menuItemModel
            .findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true })
            .lean();
        if (!updated)
            throw new common_1.NotFoundException('Menu item not found');
        return updated;
    }
    async deleteMenuItem(id) {
        if (!mongoose_2.Types.ObjectId.isValid(id))
            throw new common_1.BadRequestException('Invalid menu item ID');
        const deleted = await this.menuItemModel.findByIdAndDelete(id).lean();
        if (!deleted)
            throw new common_1.NotFoundException('Menu item not found');
        return { deleted: true, _id: id };
    }
    async toggleAvailability(id) {
        if (!mongoose_2.Types.ObjectId.isValid(id))
            throw new common_1.BadRequestException('Invalid menu item ID');
        const item = await this.menuItemModel.findById(id);
        if (!item)
            throw new common_1.NotFoundException('Menu item not found');
        item.isAvailable = !item.isAvailable;
        return item.save();
    }
    /** Validate cart items and return calculated total in paisa */
    async validateCartAndPrice(items) {
        if (!items || items.length === 0) {
            throw new common_1.BadRequestException('Order items cannot be empty');
        }
        const itemIds = [...new Set(items.map((i) => i.menuItemId))];
        const menuItems = await this.menuItemModel.find({ _id: { $in: itemIds } }).lean();
        const menuItemMap = new Map(menuItems.map((m) => [m._id.toString(), m]));
        let totalPaisa = 0;
        const snapshots = [];
        for (const item of items) {
            const menuItem = menuItemMap.get(item.menuItemId);
            if (!menuItem) {
                throw new common_1.BadRequestException(`Item with ID "${item.menuItemId}" not found`);
            }
            if (!menuItem.isAvailable) {
                throw new common_1.BadRequestException(`"${menuItem.name}" is currently unavailable`);
            }
            let unitPrice = menuItem.basePrice;
            // Validate and apply size
            if (item.sizeLabel) {
                const size = menuItem.sizes?.find((s) => s.label === item.sizeLabel);
                if (!size) {
                    throw new common_1.BadRequestException(`Invalid size "${item.sizeLabel}" for "${menuItem.name}"`);
                }
                unitPrice = size.price;
            }
            // Validate and apply add-ons
            for (const addOnLabel of item.addOns ?? []) {
                const addOn = menuItem.addOns?.find((a) => a.label === addOnLabel);
                if (!addOn) {
                    throw new common_1.BadRequestException(`Invalid add-on "${addOnLabel}" for "${menuItem.name}"`);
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
};
exports.MenuService = MenuService;
exports.MenuService = MenuService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, mongoose_1.InjectModel)(menu_schema_1.Category.name)),
    __param(1, (0, mongoose_1.InjectModel)(menu_schema_1.MenuItem.name)),
    __metadata("design:paramtypes", [mongoose_2.Model,
        mongoose_2.Model])
], MenuService);
//# sourceMappingURL=menu.service.js.map