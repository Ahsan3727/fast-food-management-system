import { useQuery } from '@tanstack/react-query';
import { STATUS_META, OrderStatus } from '@fastfood/shared-types';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { useAuthStore } from '@/store/auth.store';

export function useActiveOrders() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accessToken = useAuthStore((s) => s.accessToken);

  return useQuery<any[]>({
    queryKey: QK.activeOrders,
    queryFn: () => api.get('/orders/my?status=active&limit=10').then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: Boolean(isAuthenticated && accessToken),
    staleTime: 10_000,
    refetchInterval: 20_000,
  });
}

export function useHasActiveOrders(): boolean {
  const { data = [] } = useActiveOrders();
  return data.some((o) => Boolean(STATUS_META[o.status as OrderStatus]?.isActive));
}
