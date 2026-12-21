"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeliveryRequestSchema = exports.RiderLocationSchema = exports.OrderSummarySchema = exports.CreateOrderSchema = exports.DeliveryAddressSchema = exports.CartItemSchema = exports.CategorySchema = exports.MenuItemSchema = exports.OtpVerifySchema = exports.OtpRequestSchema = exports.RegisterSchema = exports.LoginSchema = void 0;
const zod_1 = require("zod");
const constants_1 = require("./constants");
const enums_1 = require("./enums");
// ──────────────────────────────────────────
// Auth
// ──────────────────────────────────────────
exports.LoginSchema = zod_1.z.object({
    identifier: zod_1.z.string().min(3),
    password: zod_1.z.string().min(6),
});
exports.RegisterSchema = zod_1.z.object({
    name: zod_1.z.string().min(2).max(60),
    phone: zod_1.z.string().min(7).max(20),
    email: zod_1.z.string().email().optional(),
    password: zod_1.z.string().min(8),
});
exports.OtpRequestSchema = zod_1.z.object({
    phone: zod_1.z.string().min(7).max(20),
});
exports.OtpVerifySchema = zod_1.z.object({
    phone: zod_1.z.string().min(7).max(20),
    code: zod_1.z.string().length(6),
    name: zod_1.z.string().min(2).max(60).optional(),
});
// ──────────────────────────────────────────
// Menu
// ──────────────────────────────────────────
exports.MenuItemSchema = zod_1.z.object({
    _id: zod_1.z.string(),
    name: zod_1.z.string(),
    description: zod_1.z.string().optional(),
    categoryId: zod_1.z.string(),
    basePrice: zod_1.z.number().int(), // paisa
    image: zod_1.z.string().url().nullable().optional(),
    emoji: zod_1.z.string().optional(),
    isAvailable: zod_1.z.boolean(),
    stockCount: zod_1.z.number().int().min(0).nullable().optional(),
    prepTimeMinutes: zod_1.z.number().int().min(1).max(180).optional(),
    ratingAvg: zod_1.z.number().min(0).max(5).optional(),
    ratingCount: zod_1.z.number().int().min(0).optional(),
    sizes: zod_1.z
        .array(zod_1.z.object({
        label: zod_1.z.string(),
        price: zod_1.z.number().int(), // paisa
    }))
        .optional(),
    addOns: zod_1.z
        .array(zod_1.z.object({
        label: zod_1.z.string(),
        price: zod_1.z.number().int(), // paisa
    }))
        .optional(),
});
exports.CategorySchema = zod_1.z.object({
    _id: zod_1.z.string(),
    name: zod_1.z.string(),
    icon: zod_1.z.string().optional(),
    image: zod_1.z.string().url().optional(),
    sortOrder: zod_1.z.number().int().optional(),
});
// ──────────────────────────────────────────
// Orders
// ──────────────────────────────────────────
exports.CartItemSchema = zod_1.z.object({
    menuItemId: zod_1.z.string(),
    quantity: zod_1.z.number().int().min(1).max(constants_1.MAX_LINE_QTY),
    sizeLabel: zod_1.z.string().optional(),
    addOns: zod_1.z.array(zod_1.z.string()).optional(),
    notes: zod_1.z.string().max(200).optional(),
});
exports.DeliveryAddressSchema = zod_1.z.object({
    lat: zod_1.z.number(),
    lng: zod_1.z.number(),
    addressLine: zod_1.z.string().min(3).max(200),
    landmark: zod_1.z.string().max(100).optional(),
});
exports.CreateOrderSchema = zod_1.z.object({
    items: zod_1.z.array(exports.CartItemSchema).min(1).max(50),
    deliveryAddress: exports.DeliveryAddressSchema,
    payment: zod_1.z.object({ method: zod_1.z.nativeEnum(enums_1.PaymentMethod) }),
    notes: zod_1.z.string().max(500).optional(),
    promoCode: zod_1.z.string().max(40).optional(),
    redeemPoints: zod_1.z.number().int().min(0).optional(),
});
exports.OrderSummarySchema = zod_1.z.object({
    _id: zod_1.z.string(),
    orderNumber: zod_1.z.string(),
    status: zod_1.z.nativeEnum(enums_1.OrderStatus),
    totalPaisa: zod_1.z.number().int(),
    createdAt: zod_1.z.string(),
    itemCount: zod_1.z.number().int(),
});
// ──────────────────────────────────────────
// Rider
// ──────────────────────────────────────────
exports.RiderLocationSchema = zod_1.z.object({
    lat: zod_1.z.number(),
    lng: zod_1.z.number(),
    orderId: zod_1.z.string(),
});
exports.DeliveryRequestSchema = zod_1.z.object({
    orderId: zod_1.z.string(),
    orderNumber: zod_1.z.string(),
    totalPaisa: zod_1.z.number().int(),
    itemCount: zod_1.z.number().int(),
    pickupAddress: zod_1.z.string(),
    restaurantLat: zod_1.z.number(),
    restaurantLng: zod_1.z.number(),
    deliveryAddress: zod_1.z.object({
        lat: zod_1.z.number(),
        lng: zod_1.z.number(),
    }),
    expiresAt: zod_1.z.string(), // ISO timestamp
});
//# sourceMappingURL=schemas.js.map