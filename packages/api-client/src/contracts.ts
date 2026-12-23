import type { SessionLevel } from '@fastfood/shared-types';

export interface ApiUrlConfig {
  baseUrl: string;
  apiOrigin: string;
  socketUrl: string;
}

export function resolveApiEndpoints(
  viteApiUrl?: string,
  viteSocketUrl?: string,
  isProd = false,
): ApiUrlConfig {
  const isDeadHyperlift = Boolean(viteApiUrl && viteApiUrl.includes('hyperlift.io'));
  const rawUrl =
    !viteApiUrl || isDeadHyperlift
      ? isProd
        ? 'https://fast-food-management-system.onrender.com/v1'
        : 'http://localhost:5000/v1'
      : viteApiUrl;

  const apiOrigin = rawUrl.replace(/\/v1\/?$/, '');
  const baseUrl = rawUrl.endsWith('/v1') ? rawUrl : `${rawUrl.replace(/\/$/, '')}/v1`;
  const socketUrl =
    !viteSocketUrl || viteSocketUrl.includes('hyperlift.io')
      ? isProd
        ? 'https://fast-food-management-system.onrender.com'
        : apiOrigin
      : viteSocketUrl;

  return { baseUrl, apiOrigin, socketUrl };
}

export interface OrderQuoteRequest {
  items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[];
  deliveryAddress: { lat: number; lng: number; addressLine: string; landmark?: string };
  promoCode?: string;
  redeemPoints?: number;
}

export interface OrderQuoteResponse {
  subtotalPaisa: number;
  deliveryFeePaisa: number;
  promoCode?: string;
  discountPaisa: number;
  loyaltyPointsUsed: number;
  loyaltyDiscountPaisa: number;
  loyaltyPointsEarned: number;
  totalPaisa: number;
  distanceKm: number;
  etaMinutes: number;
  estimatedPrepMinutes: number;
  estimatedDeliveryAt: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  sessionLevel: SessionLevel;
  sessionId?: string;
  hasAccount?: boolean;
  verificationRecommended?: boolean;
  deviceToken?: string;
  user: {
    _id: string;
    name: string;
    phone?: string;
    email?: string;
    role: string;
    sessionLevel?: SessionLevel;
    loyaltyPointsBalance?: number;
  };
}
