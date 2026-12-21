import { z } from 'zod';
import { OrderStatus, PaymentMethod, Role } from './enums';
export declare const LoginSchema: z.ZodObject<{
    identifier: z.ZodString;
    password: z.ZodString;
}, "strip", z.ZodTypeAny, {
    identifier: string;
    password: string;
}, {
    identifier: string;
    password: string;
}>;
export declare const RegisterSchema: z.ZodObject<{
    name: z.ZodString;
    phone: z.ZodString;
    email: z.ZodOptional<z.ZodString>;
    password: z.ZodString;
}, "strip", z.ZodTypeAny, {
    password: string;
    name: string;
    phone: string;
    email?: string | undefined;
}, {
    password: string;
    name: string;
    phone: string;
    email?: string | undefined;
}>;
export declare const OtpRequestSchema: z.ZodObject<{
    phone: z.ZodString;
}, "strip", z.ZodTypeAny, {
    phone: string;
}, {
    phone: string;
}>;
export declare const OtpVerifySchema: z.ZodObject<{
    phone: z.ZodString;
    code: z.ZodString;
    name: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    code: string;
    phone: string;
    name?: string | undefined;
}, {
    code: string;
    phone: string;
    name?: string | undefined;
}>;
export declare const MenuItemSchema: z.ZodObject<{
    _id: z.ZodString;
    name: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    categoryId: z.ZodString;
    basePrice: z.ZodNumber;
    image: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    emoji: z.ZodOptional<z.ZodString>;
    isAvailable: z.ZodBoolean;
    stockCount: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    prepTimeMinutes: z.ZodOptional<z.ZodNumber>;
    ratingAvg: z.ZodOptional<z.ZodNumber>;
    ratingCount: z.ZodOptional<z.ZodNumber>;
    sizes: z.ZodOptional<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        price: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        label: string;
        price: number;
    }, {
        label: string;
        price: number;
    }>, "many">>;
    addOns: z.ZodOptional<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        price: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        label: string;
        price: number;
    }, {
        label: string;
        price: number;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    name: string;
    _id: string;
    categoryId: string;
    basePrice: number;
    isAvailable: boolean;
    description?: string | undefined;
    image?: string | null | undefined;
    emoji?: string | undefined;
    stockCount?: number | null | undefined;
    prepTimeMinutes?: number | undefined;
    ratingAvg?: number | undefined;
    ratingCount?: number | undefined;
    sizes?: {
        label: string;
        price: number;
    }[] | undefined;
    addOns?: {
        label: string;
        price: number;
    }[] | undefined;
}, {
    name: string;
    _id: string;
    categoryId: string;
    basePrice: number;
    isAvailable: boolean;
    description?: string | undefined;
    image?: string | null | undefined;
    emoji?: string | undefined;
    stockCount?: number | null | undefined;
    prepTimeMinutes?: number | undefined;
    ratingAvg?: number | undefined;
    ratingCount?: number | undefined;
    sizes?: {
        label: string;
        price: number;
    }[] | undefined;
    addOns?: {
        label: string;
        price: number;
    }[] | undefined;
}>;
export declare const CategorySchema: z.ZodObject<{
    _id: z.ZodString;
    name: z.ZodString;
    icon: z.ZodOptional<z.ZodString>;
    image: z.ZodOptional<z.ZodString>;
    sortOrder: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    name: string;
    _id: string;
    image?: string | undefined;
    icon?: string | undefined;
    sortOrder?: number | undefined;
}, {
    name: string;
    _id: string;
    image?: string | undefined;
    icon?: string | undefined;
    sortOrder?: number | undefined;
}>;
export declare const CartItemSchema: z.ZodObject<{
    menuItemId: z.ZodString;
    quantity: z.ZodNumber;
    sizeLabel: z.ZodOptional<z.ZodString>;
    addOns: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    notes: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    menuItemId: string;
    quantity: number;
    addOns?: string[] | undefined;
    sizeLabel?: string | undefined;
    notes?: string | undefined;
}, {
    menuItemId: string;
    quantity: number;
    addOns?: string[] | undefined;
    sizeLabel?: string | undefined;
    notes?: string | undefined;
}>;
export declare const DeliveryAddressSchema: z.ZodObject<{
    lat: z.ZodNumber;
    lng: z.ZodNumber;
    addressLine: z.ZodString;
    landmark: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    lat: number;
    lng: number;
    addressLine: string;
    landmark?: string | undefined;
}, {
    lat: number;
    lng: number;
    addressLine: string;
    landmark?: string | undefined;
}>;
export declare const CreateOrderSchema: z.ZodObject<{
    items: z.ZodArray<z.ZodObject<{
        menuItemId: z.ZodString;
        quantity: z.ZodNumber;
        sizeLabel: z.ZodOptional<z.ZodString>;
        addOns: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        notes: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        menuItemId: string;
        quantity: number;
        addOns?: string[] | undefined;
        sizeLabel?: string | undefined;
        notes?: string | undefined;
    }, {
        menuItemId: string;
        quantity: number;
        addOns?: string[] | undefined;
        sizeLabel?: string | undefined;
        notes?: string | undefined;
    }>, "many">;
    deliveryAddress: z.ZodObject<{
        lat: z.ZodNumber;
        lng: z.ZodNumber;
        addressLine: z.ZodString;
        landmark: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        lat: number;
        lng: number;
        addressLine: string;
        landmark?: string | undefined;
    }, {
        lat: number;
        lng: number;
        addressLine: string;
        landmark?: string | undefined;
    }>;
    payment: z.ZodObject<{
        method: z.ZodNativeEnum<typeof PaymentMethod>;
    }, "strip", z.ZodTypeAny, {
        method: PaymentMethod;
    }, {
        method: PaymentMethod;
    }>;
    notes: z.ZodOptional<z.ZodString>;
    promoCode: z.ZodOptional<z.ZodString>;
    redeemPoints: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    items: {
        menuItemId: string;
        quantity: number;
        addOns?: string[] | undefined;
        sizeLabel?: string | undefined;
        notes?: string | undefined;
    }[];
    deliveryAddress: {
        lat: number;
        lng: number;
        addressLine: string;
        landmark?: string | undefined;
    };
    payment: {
        method: PaymentMethod;
    };
    notes?: string | undefined;
    promoCode?: string | undefined;
    redeemPoints?: number | undefined;
}, {
    items: {
        menuItemId: string;
        quantity: number;
        addOns?: string[] | undefined;
        sizeLabel?: string | undefined;
        notes?: string | undefined;
    }[];
    deliveryAddress: {
        lat: number;
        lng: number;
        addressLine: string;
        landmark?: string | undefined;
    };
    payment: {
        method: PaymentMethod;
    };
    notes?: string | undefined;
    promoCode?: string | undefined;
    redeemPoints?: number | undefined;
}>;
export declare const OrderSummarySchema: z.ZodObject<{
    _id: z.ZodString;
    orderNumber: z.ZodString;
    status: z.ZodNativeEnum<typeof OrderStatus>;
    totalPaisa: z.ZodNumber;
    createdAt: z.ZodString;
    itemCount: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    status: OrderStatus;
    _id: string;
    orderNumber: string;
    totalPaisa: number;
    createdAt: string;
    itemCount: number;
}, {
    status: OrderStatus;
    _id: string;
    orderNumber: string;
    totalPaisa: number;
    createdAt: string;
    itemCount: number;
}>;
export declare const RiderLocationSchema: z.ZodObject<{
    lat: z.ZodNumber;
    lng: z.ZodNumber;
    orderId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    lat: number;
    lng: number;
    orderId: string;
}, {
    lat: number;
    lng: number;
    orderId: string;
}>;
export declare const DeliveryRequestSchema: z.ZodObject<{
    orderId: z.ZodString;
    orderNumber: z.ZodString;
    totalPaisa: z.ZodNumber;
    itemCount: z.ZodNumber;
    pickupAddress: z.ZodString;
    restaurantLat: z.ZodNumber;
    restaurantLng: z.ZodNumber;
    deliveryAddress: z.ZodObject<{
        lat: z.ZodNumber;
        lng: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        lat: number;
        lng: number;
    }, {
        lat: number;
        lng: number;
    }>;
    expiresAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    deliveryAddress: {
        lat: number;
        lng: number;
    };
    orderNumber: string;
    totalPaisa: number;
    itemCount: number;
    orderId: string;
    pickupAddress: string;
    restaurantLat: number;
    restaurantLng: number;
    expiresAt: string;
}, {
    deliveryAddress: {
        lat: number;
        lng: number;
    };
    orderNumber: string;
    totalPaisa: number;
    itemCount: number;
    orderId: string;
    pickupAddress: string;
    restaurantLat: number;
    restaurantLng: number;
    expiresAt: string;
}>;
export interface PaginatedResponse<T> {
    items: T[];
    total: number;
    page: number;
    limit: number;
}
export type LoginDto = z.infer<typeof LoginSchema>;
export type RegisterDto = z.infer<typeof RegisterSchema>;
export type OtpRequestDto = z.infer<typeof OtpRequestSchema>;
export type OtpVerifyDto = z.infer<typeof OtpVerifySchema>;
export type MenuItemDto = z.infer<typeof MenuItemSchema>;
export type CategoryDto = z.infer<typeof CategorySchema>;
export type CartItemDto = z.infer<typeof CartItemSchema>;
export type DeliveryAddressDto = z.infer<typeof DeliveryAddressSchema>;
export type CreateOrderDto = z.infer<typeof CreateOrderSchema>;
export type OrderSummaryDto = z.infer<typeof OrderSummarySchema>;
export type RiderLocationDto = z.infer<typeof RiderLocationSchema>;
export type DeliveryRequestDto = z.infer<typeof DeliveryRequestSchema>;
export type RoleType = `${Role}`;
//# sourceMappingURL=schemas.d.ts.map