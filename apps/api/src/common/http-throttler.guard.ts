import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Only throttle HTTP requests. Applying Nest's ThrottlerGuard globally to
 * WebSocket handlers causes every client to share an undefined IP bucket and
 * throws when reading HTTP headers from socket responses.
 */
@Injectable()
export class HttpThrottlerGuard extends ThrottlerGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }
    return super.canActivate(context);
  }
}
