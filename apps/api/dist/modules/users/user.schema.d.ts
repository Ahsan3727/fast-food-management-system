import { Document } from 'mongoose';
import { Role } from '@fastfood/shared-types';
export type UserDocument = User & Document;
export interface SavedAddressEntry {
    id: string;
    label: string;
    lat: number;
    lng: number;
    addressLine: string;
    landmark?: string;
    isDefault?: boolean;
}
export declare class User {
    name: string;
    email?: string;
    phone?: string;
    password?: string;
    role: Role;
    isActive: boolean;
    isSuspended: boolean;
    suspensionReason?: string;
    isOnline: boolean;
    fcmToken?: string;
    loyaltyPointsBalance: number;
    savedAddress?: {
        lat: number;
        lng: number;
        addressLine: string;
        landmark?: string;
    };
    savedAddresses: SavedAddressEntry[];
}
export declare const UserSchema: import("mongoose").Schema<User, import("mongoose").Model<User, any, any, any, Document<unknown, any, User, any, {}> & User & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>, {}, {}, {}, {}, import("mongoose").DefaultSchemaOptions, User, Document<unknown, {}, import("mongoose").FlatRecord<User>, {}, import("mongoose").DefaultSchemaOptions> & import("mongoose").FlatRecord<User> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
//# sourceMappingURL=user.schema.d.ts.map