import { OnModuleInit } from '@nestjs/common';
import { Model } from 'mongoose';
import { Queue } from 'bullmq';
import { Order, OrderDocument } from './order.schema';
import { OrderCounterDocument } from './order-counter.schema';
import { OrderStatus, Role } from '@fastfood/shared-types';
import { MenuService } from '../menu/menu.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { UsersService } from '../users/users.service';
import { RidersService } from '../riders/riders.module';
import { PromosService } from '../promos/promos.module';
import { AppConfigService } from '../app-config/app-config.module';
import { RedisService } from '../../redis/redis.service';
export declare class OrdersService implements OnModuleInit {
    private orderModel;
    private counterModel;
    private menuService;
    private notifications;
    private gateway;
    private usersService;
    private ridersService;
    private dispatchQueue;
    private promosService?;
    private appConfig?;
    private redisService?;
    private readonly logger;
    constructor(orderModel: Model<OrderDocument>, counterModel: Model<OrderCounterDocument>, menuService: MenuService, notifications: NotificationsService, gateway: RealtimeGateway, usersService: UsersService, ridersService: RidersService, dispatchQueue: Queue | null, promosService?: PromosService | undefined, appConfig?: AppConfigService | undefined, redisService?: RedisService | undefined);
    onModuleInit(): Promise<void>;
    private seedOrderCounter;
    private getNextOrderNumber;
    create(customerId: string, body: {
        items: {
            menuItemId: string;
            quantity: number;
            sizeLabel?: string;
            addOns?: string[];
        }[];
        deliveryAddress: {
            lat: number;
            lng: number;
            addressLine: string;
            landmark?: string;
        };
        payment: {
            method: string;
        };
        notes?: string;
        promoCode?: string;
        redeemPoints?: number;
        idempotencyKey?: string;
    }): Promise<any>;
    private enrichOrders;
    listForCustomer(customerId: string, page?: number, limit?: number): Promise<(import("mongoose").FlattenMaps<OrderDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    getById(orderId: string, userId: string, role: Role): Promise<import("mongoose").FlattenMaps<OrderDocument> & Required<{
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
    getTrackingSnapshot(orderId: string, userId: string, role: Role): Promise<{
        orderId: string;
        status: OrderStatus;
        estimatedPrepMinutes: number | null;
        estimatedDeliveryMinutes: number | null;
        estimatedDeliveryAt: Date | null;
        riderLocation: import("../../redis/redis.service").CachedRiderLocation | null;
    }>;
    listAll(status?: OrderStatus, page?: number, limit?: number, search?: string): Promise<{
        items: (import("mongoose").FlattenMaps<OrderDocument> & Required<{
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
    transition(orderId: string, toStatus: OrderStatus, actorId: string, role: Role, note?: string): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    assignRider(orderId: string, riderId: string, actorId: string): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    unassignRider(orderId: string, actorId: string, reason?: string): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    riderAccept(orderId: string, riderId: string): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    verifyOtpAndDeliver(orderId: string, riderId: string, otp: string, cashCollectedPaisa: number): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    adminDeliverOverride(orderId: string, adminId: string, cashCollectedPaisa: number, note?: string): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    private finalizeDeliverySideEffects;
    rateOrder(orderId: string, customerId: string, foodRating: number, riderRating?: number, comment?: string): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    cancel(orderId: string, customerId: string, reason: string): Promise<import("mongoose").Document<unknown, {}, OrderDocument, {}, {}> & Order & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    getOtpForCustomer(orderId: string, customerId: string): Promise<string>;
    getAvailableOrders(): Promise<(import("mongoose").FlattenMaps<OrderDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    getRiderActiveOrder(riderId: string): Promise<(import("mongoose").FlattenMaps<OrderDocument> & Required<{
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
    getAnalytics(days?: number): Promise<{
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
    private handlePostTransition;
}
//# sourceMappingURL=orders.service.d.ts.map