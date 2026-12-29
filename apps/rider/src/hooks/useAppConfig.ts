import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';

export interface RiderAppConfig {
  minVersion?: string;
  riderMinVersion?: string;
  riderLatestVersion?: string;
  riderUpdateUrl?: string;
  riderOtaVersion?: string;
  riderOtaUrl?: string;
  riderOtaChecksum?: string;
  maintenanceMode?: boolean;
  restaurantPhone?: string;
  restaurantLat?: number;
  restaurantLng?: number;
}

export function useRiderAppConfig() {
  return useQuery<RiderAppConfig>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
    staleTime: 5 * 60_000,
  });
}
