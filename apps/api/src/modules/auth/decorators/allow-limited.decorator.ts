import { SetMetadata } from '@nestjs/common';

export const ALLOW_LIMITED_KEY = 'ff_allow_limited_session';

export interface AllowLimitedOptions {
  ownOrderOnly?: boolean;
}

/**
 * Opts a route or controller into being reachable by pre-verification (`limited`)
 * customer sessions. Everything else behind JwtAuthGuard fails closed with 403 VERIFY_REQUIRED.
 */
export const AllowLimited = (options: AllowLimitedOptions = {}) =>
  SetMetadata(ALLOW_LIMITED_KEY, options);
