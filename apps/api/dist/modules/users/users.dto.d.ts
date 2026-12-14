import { Role } from '@fastfood/shared-types';
export declare class UpdateProfileDto {
    name?: string;
    email?: string;
    fcmToken?: string;
}
export declare class UpdateAddressDto {
    addressLine: string;
    landmark?: string;
    lat: number;
    lng: number;
}
export declare class UpdateFcmTokenDto {
    fcmToken: string;
    platform?: string;
}
export declare class UpdateUserStatusDto {
    isSuspended: boolean;
    reason?: string;
}
export declare class CreateStaffDto {
    name: string;
    phone: string;
    email?: string;
    password: string;
    role: Role;
    fixedSalaryPaisa?: number;
}
//# sourceMappingURL=users.dto.d.ts.map