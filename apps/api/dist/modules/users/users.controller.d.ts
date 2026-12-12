import { UsersService } from './users.service';
import { UpdateProfileDto, UpdateAddressDto, UpdateFcmTokenDto, UpdateUserStatusDto, CreateStaffDto } from './users.dto';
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
    listUsers(role?: string, page?: number, limit?: number): Promise<{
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
//# sourceMappingURL=users.controller.d.ts.map