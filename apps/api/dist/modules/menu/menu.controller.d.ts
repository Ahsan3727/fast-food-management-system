import { MenuService } from './menu.service';
import { CreateCategoryDto, UpdateCategoryDto, ReorderCategoriesDto, CreateMenuItemDto, UpdateMenuItemDto } from './menu.dto';
declare class ListMenuQueryDto {
    categoryId?: string;
    includeUnavailable?: string;
}
declare class SearchMenuQueryDto {
    q?: string;
}
export declare class MenuController {
    private readonly menuService;
    constructor(menuService: MenuService);
    getCategories(includeInactive?: string): Promise<(import("mongoose").FlattenMaps<import("./menu.schema").CategoryDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    createCategory(dto: CreateCategoryDto): Promise<import("mongoose").Document<unknown, {}, import("./menu.schema").CategoryDocument, {}, {}> & import("./menu.schema").Category & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    reorderCategories(dto: ReorderCategoriesDto): Promise<(import("mongoose").FlattenMaps<import("./menu.schema").CategoryDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    updateCategory(id: string, dto: UpdateCategoryDto): Promise<import("mongoose").FlattenMaps<import("./menu.schema").CategoryDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    deleteCategory(id: string): Promise<{
        deleted: boolean;
        _id: string;
    }>;
    getMenu(query: ListMenuQueryDto): Promise<(import("mongoose").FlattenMaps<import("./menu.schema").MenuItemDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    create(dto: CreateMenuItemDto): Promise<import("mongoose").Document<unknown, {}, import("./menu.schema").MenuItemDocument, {}, {}> & import("./menu.schema").MenuItem & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    createItem(dto: CreateMenuItemDto): Promise<import("mongoose").Document<unknown, {}, import("./menu.schema").MenuItemDocument, {}, {}> & import("./menu.schema").MenuItem & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    toggleAvailability(id: string): Promise<import("mongoose").Document<unknown, {}, import("./menu.schema").MenuItemDocument, {}, {}> & import("./menu.schema").MenuItem & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    search(query: SearchMenuQueryDto): Promise<(import("mongoose").FlattenMaps<import("./menu.schema").MenuItemDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    getItem(id: string): Promise<import("mongoose").FlattenMaps<import("./menu.schema").MenuItemDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    updateItem(id: string, dto: UpdateMenuItemDto): Promise<import("mongoose").FlattenMaps<import("./menu.schema").MenuItemDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    deleteItem(id: string): Promise<{
        deleted: boolean;
        _id: string;
    }>;
}
export {};
//# sourceMappingURL=menu.controller.d.ts.map