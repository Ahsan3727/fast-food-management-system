import { Role, SessionLevel } from '@fastfood/shared-types';

export interface JwtClaims {
  sub: string;
  role: Role | string;
  sid?: string;
  deviceId?: string;
  sl?: string;
}

export interface AuthenticatedUser {
  sub: string;
  userId: string;
  role: Role;
  sessionId: string;
  deviceId?: string;
  sessionLevel: SessionLevel;
}
