import { Role } from '@fastfood/shared-types';
export declare class UpdateProfileDto {
    name?: string;
    email?: string;
    fcmToken?: string;
}
export declare class UpdateAddressDto {
    id?: string;
    label?: string;
    addressLine: string;
    landmark?: string;
    lat: number;
    lng: number;
    isDefault?: boolean;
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
export declare class BlockPhoneDto {
    phone: string;
    reason?: string;
}
//# sourceMappingURL=users.dto.d.ts.map