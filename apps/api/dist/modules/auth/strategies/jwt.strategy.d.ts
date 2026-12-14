import { Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';
declare const JwtStrategy_base: new (...args: any[]) => Strategy;
export declare class JwtStrategy extends JwtStrategy_base {
    private readonly usersService;
    constructor(config: ConfigService, usersService: UsersService);
    validate(payload: {
        sub: string;
        role: string;
    }): Promise<{
        sub: string;
        role: import("@fastfood/shared-types").Role;
    }>;
}
export {};
//# sourceMappingURL=jwt.strategy.d.ts.map