import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { Icon } from '@/components/Icon';
import { useAuthStore } from '@/store/auth.store';

interface OrderDetailFavoriteBtnProps {
  orderId?: string;
  orderStatus?: string;
  className?: string;
}

export function OrderDetailFavoriteBtn({
  orderId,
  orderStatus,
  className,
}: OrderDetailFavoriteBtnProps) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { isAuthenticated, sessionLevel } = useAuthStore();
  const isVerified = isAuthenticated && sessionLevel === 'verified';

  const { data: loyalty } = useQuery({
    queryKey: QK.loyaltySummary,
    queryFn: () => api.get('/users/me/loyalty').then((r) => r.data).catch(() => null),
    enabled: Boolean(isVerified && orderId && orderStatus === 'DELIVERED'),
    retry: false,
  });

  if (!isVerified || !orderId || orderStatus !== 'DELIVERED') return null;

  const favIds: string[] = Array.isArray(loyalty?.favoriteOrderIds)
    ? loyalty.favoriteOrderIds
    : [];
  const isFavorite = favIds.includes(orderId);

  const handleToggle = async () => {
    setBusy(true);
    try {
      if (isFavorite) {
        await api.delete(`/users/me/favorites/${orderId}`);
        toast.success('Removed from favourites');
      } else {
        await api.post(`/users/me/favorites/${orderId}`);
        toast.success('Saved to favourites');
      }
      void qc.invalidateQueries({ queryKey: QK.loyaltySummary });
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not update favourite');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      aria-pressed={isFavorite}
      onClick={() => void handleToggle()}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
    >
      <Icon name="star" size={16} style={{ fill: isFavorite ? 'currentColor' : 'none' }} />
      <span>{isFavorite ? 'Saved Favourite' : 'Save Favourite'}</span>
    </button>
  );
}
