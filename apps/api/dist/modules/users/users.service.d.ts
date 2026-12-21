import { Model, Types } from 'mongoose';
import { User, UserDocument } from './user.schema';
import { BlockedPhone, BlockedPhoneDocument } from './blocked-phone.schema';
import { UpdateProfileDto, UpdateAddressDto, CreateStaffDto } from './users.dto';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
export declare class UsersService {
    private userModel;
    private blockedPhoneModel?;
    private readonly gateway?;
    constructor(userModel: Model<UserDocument>, blockedPhoneModel?: Model<BlockedPhoneDocument> | undefined, gateway?: RealtimeGateway | undefined);
    findById(id: string): Promise<UserDocument>;
    findManyByIds(ids: string[]): Promise<Array<{
        _id: string;
        name: string;
        phone?: string;
    }>>;
    findByPhone(phone: string): Promise<UserDocument | null>;
    findByEmail(email: string): Promise<UserDocument | null>;
    create(data: Partial<User>): Promise<UserDocument>;
    createStaff(dto: CreateStaffDto): Promise<Record<string, any>>;
    updateProfile(id: string, dto: UpdateProfileDto): Promise<UserDocument>;
    updateAddress(id: string, dto: UpdateAddressDto): Promise<UserDocument>;
    deleteAddress(id: string, addressId: string): Promise<UserDocument>;
    saveFcmToken(userId: string, fcmToken: string): Promise<void>;
    clearFcmToken(userId: string): Promise<void>;
    adjustLoyaltyPoints(userId: string, deltaPoints: number): Promise<number>;
    suspendUser(id: string, reason?: string): Promise<void>;
    activateUser(id: string): Promise<void>;
    setOnlineStatus(id: string, isOnline: boolean): Promise<void>;
    findOnlineRiders(): Promise<UserDocument[]>;
    isPhoneBlocked(phone: string): Promise<BlockedPhone | null>;
    listBlockedPhones(): Promise<(import("mongoose").FlattenMaps<BlockedPhoneDocument> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    blockPhone(phone: string, reason: string | undefined, actorId: string): Promise<(import("mongoose").Document<unknown, {}, BlockedPhoneDocument, {}, {}> & BlockedPhone & import("mongoose").Document<Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    unblockPhone(phone: string): Promise<{
        removed: boolean;
    }>;
    listAllPaginated(role?: string, page?: number, limit?: number, search?: string): Promise<{
        items: Record<string, any>[];
        total: number;
        page: number;
        limit: number;
    }>;
    listAll(role?: string, page?: number, limit?: number): Promise<Record<string, any>[]>;
}
//# sourceMappingURL=users.service.d.ts.map