import { Model, Document } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { RedisService } from '../../redis/redis.service';
export type RiderDocument = Rider & Document;
export declare class Rider {
    userId: string;
    isOnline: boolean;
    totalDeliveries: number;
    unsettledCashPaisa: number;
    fixedSalaryPaisa: number;
    ratingAvg: number;
    ratingCount: number;
    ratingSum: number;
    settlements: {
        amountPaisa: number;
        settledBy: string;
        note?: string;
        settledAt: Date;
    }[];
}
export declare const RiderSchema: import("mongoose").Schema<Rider, Model<Rider, any, any, any, Document<unknown, any, Rider, any, {}> & Rider & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>, {}, {}, {}, {}, import("mongoose").DefaultSchemaOptions, Rider, Document<unknown, {}, import("mongoose").FlatRecord<Rider>, {}, import("mongoose").DefaultSchemaOptions> & import("mongoose").FlatRecord<Rider> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export declare class RidersService {
    private riderModel;
    private usersService;
    private config;
    private readonly gateway?;
    private readonly redis?;
    constructor(riderModel: Model<RiderDocument>, usersService: UsersService, config: ConfigService, gateway?: RealtimeGateway | undefined, redis?: RedisService | undefined);
    setOnlineStatus(userId: string, isOnline: boolean): Promise<Document<unknown, {}, RiderDocument, {}, {}> & Rider & Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }>;
    getDashboard(userId: string): Promise<{
        isOnline: boolean;
        unsettledCashPaisa: number;
        totalDeliveries: number;
        fixedSalaryPaisa: number;
        ratingAvg: number;
        ratingCount: number;
    }>;
    setFixedSalary(userId: string, fixedSalaryPaisa: number): Promise<{
        userId: string;
        fixedSalaryPaisa: number;
    }>;
    addUnsettledCash(userId: string, amountPaisa: number): Promise<void>;
    applyRiderRating(userId: string, rating: number): Promise<void>;
    getSettlements(userId: string): Promise<{
        userId: string;
        unsettledCashPaisa: number;
        fixedSalaryPaisa: number;
        totalDeliveries: number;
        settlements: any[];
    }>;
    settleRider(userId: string, amountPaisa: number, adminId: string, note?: string): Promise<{
        userId: string;
        settledAmountPaisa: number;
        unsettledCashPaisa: number;
        totalDeliveries: number;
    }>;
    getLiveFleetLocations(): Promise<{
        riderId: string;
        name: any;
        phone: any;
        isOnline: boolean;
        location: import("../../redis/redis.service").CachedRiderLocation | null;
        activeOrder: {
            orderId: string;
            orderNumber: string;
            status: string;
        } | null;
    }[]>;
    private signSettlementQr;
    createSettlementQr(userId: string): {
        token: string;
        expiresAt: string;
    };
    private riderIdFromSettlementQr;
    previewSettlementQr(token: string): Promise<{
        userId: string;
        name: string;
        phone: string | null;
        unsettledCashPaisa: number;
        fixedSalaryPaisa: number;
        totalDeliveries: number;
    }>;
    settleBySettlementQr(token: string, adminId: string): Promise<{
        userId: string;
        settledAmountPaisa: number;
        unsettledCashPaisa: number;
        alreadySettled: boolean;
    }>;
}
export declare class RidersModule {
}
//# sourceMappingURL=riders.module.d.ts.map