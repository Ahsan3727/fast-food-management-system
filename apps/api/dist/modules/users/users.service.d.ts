import { Model } from 'mongoose';
import { User, UserDocument } from './user.schema';
import { UpdateProfileDto, UpdateAddressDto, CreateStaffDto } from './users.dto';
export declare class UsersService {
    private userModel;
    constructor(userModel: Model<UserDocument>);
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
    saveFcmToken(userId: string, fcmToken: string): Promise<void>;
    clearFcmToken(userId: string): Promise<void>;
    suspendUser(id: string, reason?: string): Promise<void>;
    activateUser(id: string): Promise<void>;
    setOnlineStatus(id: string, isOnline: boolean): Promise<void>;
    findOnlineRiders(): Promise<UserDocument[]>;
    listAllPaginated(role?: string, page?: number, limit?: number): Promise<{
        items: Record<string, any>[];
        total: number;
        page: number;
        limit: number;
    }>;
    listAll(role?: string, page?: number, limit?: number): Promise<Record<string, any>[]>;
}
//# sourceMappingURL=users.service.d.ts.map