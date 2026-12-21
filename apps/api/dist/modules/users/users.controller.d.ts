import { UsersService } from './users.service';
import { UpdateProfileDto, UpdateAddressDto, UpdateFcmTokenDto, UpdateUserStatusDto, CreateStaffDto, BlockPhoneDto } from './users.dto';
declare class ListUsersQueryDto {
    role?: string;
    page?: number;
    limit?: number;
    search?: string;
}
export declare class UsersController {
    private readonly usersService;
    constructor(usersService: UsersService);
    getMe(req: any): Promise<{
        user: any;
    }>;
    updateMe(req: any, dto: UpdateProfileDto): Promise<{
        user: import("./user.schema").UserDocument;
    }>;
    updateAddress(req: any, dto: UpdateAddressDto): Promise<{
        user: import("./user.schema").UserDocument;
    }>;
    deleteAddress(req: any, addressId: string): Promise<{
        user: import("./user.schema").UserDocument;
    }>;
    updateFcmToken(req: any, dto: UpdateFcmTokenDto): Promise<{
        ok: boolean;
    }>;
    clearFcmToken(req: any): Promise<void>;
    listBlockedPhones(): Promise<(import("mongoose").FlattenMaps<import("./blocked-phone.schema").BlockedPhoneDocument> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    })[]>;
    blockPhone(req: any, dto: BlockPhoneDto): Promise<(import("mongoose").Document<unknown, {}, import("./blocked-phone.schema").BlockedPhoneDocument, {}, {}> & import("./blocked-phone.schema").BlockedPhone & import("mongoose").Document<import("mongoose").Types.ObjectId, any, any, Record<string, any>, {}> & Required<{
        _id: import("mongoose").Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    unblockPhone(phone: string): Promise<{
        removed: boolean;
    }>;
    createStaff(dto: CreateStaffDto): Promise<{
        user: Record<string, any>;
    }>;
    listUsers(query: ListUsersQueryDto): Promise<{
        items: Record<string, any>[];
        users: Record<string, any>[];
        total: number;
        page: number;
        limit: number;
    }>;
    updateStatus(id: string, dto: UpdateUserStatusDto): Promise<{
        user: import("./user.schema").UserDocument;
    }>;
}
export {};
//# sourceMappingURL=users.controller.d.ts.map