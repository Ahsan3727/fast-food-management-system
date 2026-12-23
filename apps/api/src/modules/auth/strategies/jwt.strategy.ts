import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { Role, SessionLevel } from '@fastfood/shared-types';
import { UsersService } from '../../users/users.service';
import type { AuthenticatedUser, JwtClaims } from '../types/authenticated-user';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtClaims): Promise<AuthenticatedUser> {
    if (!payload?.sub) {
      throw new UnauthorizedException();
    }

    // Fail closed if sl is unknown, and downgrade tokens missing sl to 'limited'.
    let sessionLevel: SessionLevel = 'limited';
    if (payload.sl !== undefined) {
      if (payload.sl !== 'limited' && payload.sl !== 'verified') {
        throw new UnauthorizedException('Invalid session level claim');
      }
      sessionLevel = payload.sl;
    }

    let user;
    try {
      user = await this.usersService.findById(payload.sub);
    } catch (err) {
      if (err instanceof NotFoundException) {
        throw new UnauthorizedException();
      }
      throw err;
    }
    if (user.isSuspended || user.isActive === false) {
      throw new UnauthorizedException('Account is not active');
    }

    const userId = user._id.toString();
    return {
      sub: userId,
      userId,
      role: user.role as Role,
      sessionId: payload.sid || `legacy:${userId}`,
      deviceId: payload.deviceId,
      sessionLevel,
    };
  }
}
