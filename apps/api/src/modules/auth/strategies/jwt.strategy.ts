import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';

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

  async validate(payload: { sub: string; role: string }) {
    if (!payload.sub) {
      throw new UnauthorizedException();
    }

    // Role and suspension come from the database, not the token: a suspended
    // user or a demoted staff member loses access on the next request instead
    // of keeping privileges until the access token expires.
    let user;
    try {
      user = await this.usersService.findById(payload.sub);
    } catch (err) {
      // Only "user no longer exists" should log the client out. A transient
      // Mongo outage must surface as 500, otherwise every client treats it as
      // an invalid session and discards its refresh token.
      if (err instanceof NotFoundException) {
        throw new UnauthorizedException();
      }
      throw err;
    }
    if (user.isSuspended || user.isActive === false) {
      throw new UnauthorizedException('Account is not active');
    }

    return { sub: user._id.toString(), role: user.role };
  }
}
