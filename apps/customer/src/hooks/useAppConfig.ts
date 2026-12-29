import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';

/** Shape of GET /app-config returned by StoreSettings endpoint. */
export interface AppConfig {
  minVersion?: string;
  currentVersion?: string;
  riderMinVersion?: string;
  customerLatestVersion?: string;
  customerUpdateUrl?: string;
  riderLatestVersion?: string;
  riderUpdateUrl?: string;
  customerOtaVersion?: string;
  customerOtaUrl?: string;
  customerOtaChecksum?: string;
  riderOtaVersion?: string;
  riderOtaUrl?: string;
  riderOtaChecksum?: string;
  maintenanceMode?: boolean;
  restaurantName?: string;
  restaurantPhone?: string;
  restaurantAddress?: string;
  restaurantLat?: number;
  restaurantLng?: number;
  deliveryFeePaisa?: number | null;
  freeDeliveryOverPaisa?: number | null;
  maxDeliveryRadiusKm?: number;
  minOrderPaisa?: number;
  isOpen?: boolean;
  isWithinHours?: boolean;
  acceptingOrders?: boolean;
  closedReason?: string;
  busyMode?: boolean;
  busyExtraMinutes?: number;
  openingTime?: string;
  closingTime?: string;
  basePrepMinutes?: number;
  maxActiveCodOrders?: number;
  otpVerificationRequired?: boolean;
  loyaltyEnabled?: boolean;
  loyaltyEarnRatePercent?: number;
  loyaltyPointValuePaisa?: number;
}

/**
 * The one /app-config query. App.tsx, CartScreen and the menu all call this, so
 * they share a single cache entry and a single request. Before, the key was
 * typed inline in two files.
 */
export function useAppConfig() {
  return useQuery<AppConfig>({
    queryKey: QK.appConfig,
    queryFn:  () => api.get('/app-config').then(r => r.data),
    staleTime: 5 * 60_000,
  });
}
