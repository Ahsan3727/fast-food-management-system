import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';

export interface PaymentMethodsResponse {
  onlinePaymentsEnabled: boolean;
  methods: Array<'cod' | 'easypaisa' | 'jazzcash'>;
}

export function usePaymentMethods() {
  return useQuery<PaymentMethodsResponse>({
    queryKey: QK.paymentMethods,
    queryFn: () =>
      api
        .get('/payments/methods')
        .then((r) =>
          r.data && Array.isArray(r.data.methods)
            ? r.data
            : { onlinePaymentsEnabled: false, methods: ['cod'] },
        )
        .catch(() => ({ onlinePaymentsEnabled: false, methods: ['cod'] })),
    staleTime: 60_000,
    retry: false,
  });
}
