import { OrdersService } from './orders.service';
import { OrderStatus } from '@fastfood/shared-types';
export declare class OrderItemDto {
    menuItemId: string;
    quantity: number;
    sizeLabel?: string;
    addOns?: string[];
}
export declare class DeliveryAddressDto {
    lat: number;
    lng: number;
    addressLine: string;
    landmark?: string;
}
export declare class PaymentDto {
    method: string;
}
export declare class CreateOrderDto {
    items: OrderItemDto[];
    deliveryAddress: DeliveryAddressDto;
    payment: PaymentDto;
    notes?: string;
    promoCode?: string;
    redeemPoints?: number;
}
declare class TransitionDto {
    status: OrderStatus;
    note?: string;
    reason?: string;
}
declare class DeliverDto {
    otp: string;
    cashCollectedPaisa: number;
}
declare class AdminDeliverOverrideDto {
    cashCollectedPaisa: number;
    note?: string;
}
declare class AssignRiderDto {
    riderId: string;
}
declare class UnassignRiderDto {
    reason?: string;
}
declare class CancelDto {
    reason: string;
}
declare class RateOrderDto {
    foodRating: number;
    riderRating?: number;
    comment?: string;
}
declare class PaginationQueryDto {
    page?: number;
    limit?: number;
}
declare class ListOrdersQueryDto extends PaginationQueryDto {
    status?: OrderStatus;
    search?: string;
}
declare class AnalyticsQueryDto {
    days?: number;
}
export declare class OrdersController {
    private readonly ordersService;
    constructor(ordersService: OrdersService);
    createOrder(req: any, dto: CreateOrderDto, idempotencyKey?: string): Promise<any>;
    listMyOrders(req: any, query: PaginationQueryDto): Promise<(import("mongoose").FlattenMaps<import("./order.schema").OrderDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    getOtp(req: any, id: string): Promise<{
        otp: string;
    }>;
    getTracking(req: any, id: string): Promise<{
        orderId: string;
        status: OrderStatus;
        estimatedPrepMinutes: number | null;
        estimatedDeliveryMinutes: number | null;
        estimatedDeliveryAt: Date | null;
        riderLocation: import("../../redis/redis.service").CachedRiderLocation | null;
    }>;
    cancelOrder(req: any, id: string, dto: CancelDto): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    rateOrder(req: any, id: string, dto: RateOrderDto): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    getAvailable(): Promise<(import("mongoose").FlattenMaps<import("./order.schema").OrderDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    acceptOrder(req: any, id: string): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    getActiveOrder(req: any): Promise<(import("mongoose").FlattenMaps<import("./order.schema").OrderDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    } & {
        customer?: {
            _id: string;
            name: string;
            phone?: string;
        };
        customerName?: string;
        customerPhone?: string;
        rider?: {
            _id: string;
            name: string;
            phone?: string;
        };
        riderName?: string;
        riderPhone?: string;
    }) | null>;
    deliver(req: any, id: string, dto: DeliverDto): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    assignRider(req: any, id: string, dto: AssignRiderDto): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    unassignRider(req: any, id: string, dto: UnassignRiderDto): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    adminDeliverOverride(req: any, id: string, dto: AdminDeliverOverrideDto): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    listAll(query: ListOrdersQueryDto): Promise<{
        items: (import("mongoose").FlattenMaps<import("./order.schema").OrderDocument> & Required<{
            _id: import("mongoose").Types.ObjectId;
        }> & {
            __v: number;
        } & {
            customer?: {
                _id: string;
                name: string;
                phone?: string;
            };
            customerName?: string;
            customerPhone?: string;
            rider?: {
                _id: string;
                name: string;
                phone?: string;
            };
            riderName?: string;
            riderPhone?: string;
        })[];
        total: number;
        page: number;
        limit: number;
    }>;
    getTodaySummary(): Promise<{
        todayOrdersCount: number;
        todayDeliveredCount: number;
        todayRevenuePaisa: number;
        activeOrdersCount: number;
    }>;
    transition(req: any, id: string, dto: TransitionDto): Promise<import("mongoose").Document<unknown, {}, import("./order.schema").OrderDocument, {}, {}> & import("./order.schema").Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    getAnalytics(query: AnalyticsQueryDto): Promise<{
        rangeDays: number;
        timezone: string;
        summary: {
            avgFoodRating?: number | undefined;
            avgRiderRating?: number | undefined;
            ratedOrdersCount?: number | undefined;
            totalRevenuePaisa: any;
            deliveredCount: any;
            totalOrdersCount: any;
            avgOrderValuePaisa: number;
        };
        revenueTrend: {
            isoDate: string;
            date: string;
            revenuePaisa: number;
            orders: number;
        }[];
        statusBreakdown: {
            status: string;
            count: number;
        }[];
        hourlyBreakdown: {
            hour: string;
            orders: number;
        }[];
        topItems: {
            menuItemId: string;
            name: string;
            qty: number;
            revenuePaisa: number;
        }[];
    }>;
    getById(req: any, id: string): Promise<import("mongoose").FlattenMaps<import("./order.schema").OrderDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    } & {
        customer?: {
            _id: string;
            name: string;
            phone?: string;
        };
        customerName?: string;
        customerPhone?: string;
        rider?: {
            _id: string;
            name: string;
            phone?: string;
        };
        riderName?: string;
        riderPhone?: string;
    }>;
}
export {};
//# sourceMappingURL=orders.controller.d.ts.map