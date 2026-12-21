import { Model, Types } from 'mongoose';
import { Category, CategoryDocument, MenuItem, MenuItemDocument } from './menu.schema';
import { CreateCategoryDto, UpdateCategoryDto, ReorderCategoriesDto, CreateMenuItemDto, UpdateMenuItemDto } from './menu.dto';
export declare class MenuService {
    private categoryModel;
    private menuItemModel;
    constructor(categoryModel: Model<CategoryDocument>, menuItemModel: Model<MenuItemDocument>);
    getCategories(includeInactive?: boolean): Promise<(import("mongoose").FlattenMaps<CategoryDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    createCategory(dto: CreateCategoryDto): Promise<import("mongoose").Document<unknown, {}, CategoryDocument, {}, {}> & Category & import("mongoose").Document<Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    updateCategory(id: string, dto: UpdateCategoryDto): Promise<import("mongoose").FlattenMaps<CategoryDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    reorderCategories(dto: ReorderCategoriesDto): Promise<(import("mongoose").FlattenMaps<CategoryDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    deleteCategory(id: string): Promise<{
        deleted: boolean;
        _id: string;
    }>;
    getMenu(categoryId?: string, includeUnavailable?: boolean): Promise<(import("mongoose").FlattenMaps<MenuItemDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    getItemById(id: string): Promise<import("mongoose").FlattenMaps<MenuItemDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    searchMenu(q: string): Promise<(import("mongoose").FlattenMaps<MenuItemDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    createMenuItem(dto: CreateMenuItemDto): Promise<import("mongoose").Document<unknown, {}, MenuItemDocument, {}, {}> & MenuItem & import("mongoose").Document<Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    updateMenuItem(id: string, dto: UpdateMenuItemDto): Promise<import("mongoose").FlattenMaps<MenuItemDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    deleteMenuItem(id: string): Promise<{
        deleted: boolean;
        _id: string;
    }>;
    toggleAvailability(id: string): Promise<import("mongoose").Document<unknown, {}, MenuItemDocument, {}, {}> & MenuItem & import("mongoose").Document<Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    /** Validate cart items, active categories, stock, and return calculated total in paisa */
    validateCartAndPrice(items: {
        menuItemId: string;
        quantity: number;
        sizeLabel?: string;
        addOns?: string[];
    }[]): Promise<{
        itemSnapshots: object[];
        totalPaisa: number;
        maxPrepMinutes: number;
    }>;
    /** Atomically deduct stock for items with finite stockCount. Rolls back on partial failure. */
    reserveStock(items: {
        menuItemId: string;
        quantity: number;
    }[]): Promise<void>;
    releaseStock(items: {
        menuItemId: string;
        quantity: number;
    }[]): Promise<void>;
    applyFoodRating(menuItemIds: string[], rating: number): Promise<void>;
}
//# sourceMappingURL=menu.service.d.ts.map