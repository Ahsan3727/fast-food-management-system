import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { Role } from '@fastfood/shared-types';
import { UsersService } from '../users/users.service';
import { RefreshTokenDocument } from './refresh-token.schema';
import { PhoneOtpDocument } from './phone-otp.schema';
import { AppConfigService } from '../app-config/app-config.module';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
export declare class AuthService {
    private usersService;
    private jwtService;
    private config;
    private refreshTokenModel;
    private phoneOtpModel?;
    private readonly appConfig?;
    private readonly gateway?;
    private readonly logger;
    constructor(usersService: UsersService, jwtService: JwtService, config: ConfigService, refreshTokenModel: Model<RefreshTokenDocument>, phoneOtpModel?: Model<PhoneOtpDocument> | undefined, appConfig?: AppConfigService | undefined, gateway?: RealtimeGateway | undefined);
    login(identifier: string, password: string): Promise<{
        user: {
            _id: string;
            name: string;
            phone: string | undefined;
            email: string | undefined;
            role: Role;
        };
        accessToken: string;
        refreshToken: string;
    }>;
    guestSignIn(phone: string, name?: string): Promise<{
        user: {
            _id: string;
            name: string;
            phone: string | undefined;
            role: Role;
            loyaltyPointsBalance: number;
        };
        accessToken: string;
        refreshToken: string;
    }>;
    requestOtp(phone: string): Promise<{
        ok: boolean;
        phone: string;
        expiresInSeconds: number;
    }>;
    private dispatchOtpMessage;
    verifyOtp(phone: string, code: string, name?: string): Promise<{
        user: {
            _id: string;
            name: string;
            phone: string | undefined;
            role: Role;
            loyaltyPointsBalance: number;
        };
        accessToken: string;
        refreshToken: string;
    }>;
    private findOrCreateCustomer;
    refresh(oldToken: string): Promise<{
        accessToken: string;
        refreshToken: string;
    }>;
    logout(userId: string): Promise<void>;
    issueTokens(userId: string, role: string): Promise<{
        accessToken: string;
        refreshToken: string;
    }>;
    private hashToken;
}
//# sourceMappingURL=auth.service.d.ts.map