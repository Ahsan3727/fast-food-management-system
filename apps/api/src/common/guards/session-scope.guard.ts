import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@fastfood/shared-types';
import { ALLOW_LIMITED_KEY } from '../../modules/auth/decorators/allow-limited.decorator';
import { IS_PUBLIC_KEY } from '../../modules/auth/decorators/public.decorator';
import type { AuthenticatedUser } from '../../modules/auth/types/authenticated-user';

/**
 * Enforces deny-by-default access for pre-verification (`limited`) customer
 * sessions. Any route without `@Public()` or `@AllowLimited()` rejects limited
 * sessions with 403 VERIFY_REQUIRED.
 */
@Injectable()
export class SessionScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const user = req?.user as AuthenticatedUser | undefined;
    if (!user) return true; // Public/unauthenticated route not guarded by JwtAuthGuard

    // Fail closed if a limited session attempts any route not annotated with @AllowLimited()
    if (user.sessionLevel === 'limited') {
      const allowLimited = this.reflector.getAllAndOverride<object | undefined>(
        ALLOW_LIMITED_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (!allowLimited) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'VERIFY_REQUIRED',
          message: 'Please verify your phone number to access account features.',
        });
      }
    } else if (user.role !== Role.CUSTOMER && user.sessionLevel !== 'verified') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'VERIFY_REQUIRED',
        message: 'Verified session required.',
      });
    }

    return true;
  }
}
