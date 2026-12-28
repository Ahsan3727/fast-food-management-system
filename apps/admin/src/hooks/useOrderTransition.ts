import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { OrderStatus } from '@fastfood/shared-types';

interface TransitionParams {
  orderId: string;
  status: OrderStatus | string;
  note?: string;
}

export function useOrderTransition(options?: {
  onSuccess?: (data: any, variables: TransitionParams) => void;
  onError?: (error: any, variables: TransitionParams) => void;
}) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ orderId, status, note }: TransitionParams) => {
      const res = await api.patch(`/orders/${orderId}/status`, { status, note });
      return res.data;
    },
    onMutate: async ({ orderId, status }) => {
      await qc.cancelQueries({ queryKey: queryKeys.orders.all });

      const prevDetail = qc.getQueryData<any>(queryKeys.orders.detail(orderId));
      const prevPlacedCount = qc.getQueryData<number>(queryKeys.orders.placedCount);
      const prevLists = qc.getQueriesData<any>({ queryKey: ['orders', 'list'] });
      let leftPlacedState = false;

      if (prevDetail) {
        if (prevDetail.status === OrderStatus.PLACED && status !== OrderStatus.PLACED) {
          leftPlacedState = true;
        }
        qc.setQueryData(queryKeys.orders.detail(orderId), {
          ...prevDetail,
          status,
          updatedAt: new Date().toISOString(),
        });
      }

      const patchOrder = (o: any) => {
        if (!o || o._id !== orderId) return o;
        if (o.status === OrderStatus.PLACED && status !== OrderStatus.PLACED) {
          leftPlacedState = true;
        }
        return { ...o, status, updatedAt: new Date().toISOString() };
      };

      for (const [key, data] of prevLists) {
        if (Array.isArray(data)) {
          qc.setQueryData(key, data.map(patchOrder));
        } else if (data && Array.isArray(data.items)) {
          qc.setQueryData(key, { ...data, items: data.items.map(patchOrder) });
        }
      }

      if (leftPlacedState && typeof prevPlacedCount === 'number' && prevPlacedCount > 0) {
        qc.setQueryData(queryKeys.orders.placedCount, prevPlacedCount - 1);
      }

      return { prevDetail, prevLists, prevPlacedCount, orderId };
    },
    onError: (err: any, variables, context) => {
      if (context?.prevDetail && context?.orderId) {
        qc.setQueryData(queryKeys.orders.detail(context.orderId), context.prevDetail);
      }
      if (context?.prevLists) {
        for (const [key, data] of context.prevLists) {
          qc.setQueryData(key, data);
        }
      }
      if (typeof context?.prevPlacedCount === 'number') {
        qc.setQueryData(queryKeys.orders.placedCount, context.prevPlacedCount);
      }
      const message =
        err?.response?.data?.message || err?.message || 'Failed to update order status';
      toast.error(message);
      options?.onError?.(err, variables);
    },
    onSuccess: (data, variables) => {
      const statusLabel = String(variables.status).replace(/_/g, ' ');
      toast.success(`Order #${data?.orderNumber || ''} moved to ${statusLabel}`);
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.stats.overview() });
      qc.invalidateQueries({ queryKey: queryKeys.orders.placedCount });
      options?.onSuccess?.(data, variables);
    },
  });
}
