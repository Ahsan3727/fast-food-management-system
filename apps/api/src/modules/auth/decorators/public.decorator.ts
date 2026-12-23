import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'ff_is_public_route';

/** Marks a controller or route handler as publicly accessible without a JWT. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
