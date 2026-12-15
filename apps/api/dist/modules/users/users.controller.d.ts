import { UsersService } from './users.service';
import { Role } from '@fastfood/shared-types';
import { UpdateProfileDto, UpdateAddressDto, UpdateFcmTokenDto, UpdateUserStatusDto, CreateStaffDto } from './users.dto';
declare class ListUsersQueryDto {
    role?: Role;
    page?: number;
    limit?: number;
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
    updateFcmToken(req: any, dto: UpdateFcmTokenDto): Promise<{
        ok: boolean;
    }>;
    clearFcmToken(req: any): Promise<void>;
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