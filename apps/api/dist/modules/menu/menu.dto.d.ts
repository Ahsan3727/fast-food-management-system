export declare class MenuOptionDto {
    label: string;
    price: number;
}
export declare class CreateCategoryDto {
    name: string;
    icon?: string;
    image?: string;
    sortOrder?: number;
    isActive?: boolean;
}
export declare class UpdateCategoryDto {
    name?: string;
    icon?: string;
    image?: string;
    sortOrder?: number;
    isActive?: boolean;
}
export declare class ReorderCategoriesDto {
    orderedIds: string[];
}
export declare class CreateMenuItemDto {
    name: string;
    description?: string;
    categoryId: string;
    basePrice: number;
    image?: string;
    emoji?: string;
    isAvailable?: boolean;
    stockCount?: number | null;
    prepTimeMinutes?: number;
    sizes?: MenuOptionDto[];
    addOns?: MenuOptionDto[];
}
export declare class UpdateMenuItemDto {
    name?: string;
    description?: string;
    categoryId?: string;
    basePrice?: number;
    image?: string | null;
    emoji?: string;
    isAvailable?: boolean;
    stockCount?: number | null;
    prepTimeMinutes?: number;
    sizes?: MenuOptionDto[];
    addOns?: MenuOptionDto[];
}
//# sourceMappingURL=menu.dto.d.ts.map