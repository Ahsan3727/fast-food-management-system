import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { FoodLoader } from '@/components/FoodLoader';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';
import { ItemDetailContent } from './ItemDetailContent';
import type { MenuItem } from './menu/menu.types';

export default function ProductDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: item, isLoading, isError, refetch } = useQuery<MenuItem>({
    queryKey: ['menu-item', id],
    queryFn: () => api.get(`/menu/${id}`).then((r) => r.data),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)' }}>
        <ConnectionBanner />
        <div style={{ padding: 'calc(var(--safe-top) + 12px) 16px 0', maxWidth: 520, width: '100%', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button
            onClick={() => navigate(-1)}
            style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--bg-surface)', border: '1px solid var(--border)', display: 'grid', placeItems: 'center', color: 'var(--text)', cursor: 'pointer', boxShadow: 'var(--shadow-1)' }}
            aria-label="Back"
          >
            <Icon name="left" size={20} />
          </button>
          <CustomerPageRefreshButton />
        </div>
        <FoodLoader fill label="Loading details…" hints={['Plating your item', 'Fetching sizes & add-ons']} />
      </div>
    );
  }

  if (isError || !item) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)' }}>
        <ConnectionBanner />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
          <p>{isError ? 'Could not load item details. Check your connection.' : 'Item not found'}</p>
          <div style={{ display: 'flex', gap: 10 }}>
            {isError && (
              <button onClick={() => void refetch()} style={{ padding: '8px 16px', borderRadius: 10, background: 'var(--action-bg)', color: 'var(--action-fg)', border: 'none', fontWeight: 600, cursor: 'pointer' }}>
                Retry
              </button>
            )}
            <button onClick={() => navigate(-1)} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, cursor: 'pointer' }}>
              Go Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)' }}>
      <ConnectionBanner />
      <div style={{ padding: 'calc(var(--safe-top) + 12px) 16px 0', maxWidth: 520, width: '100%', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button
          onClick={() => navigate(-1)}
          style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--bg-surface)', border: '1px solid var(--border)', display: 'grid', placeItems: 'center', color: 'var(--text)', cursor: 'pointer', boxShadow: 'var(--shadow-1)' }}
          aria-label="Back"
        >
          <Icon name="left" size={20} />
        </button>
        <CustomerPageRefreshButton />
      </div>
      <div style={{ flex: 1, padding: '12px 16px calc(16px + env(safe-area-inset-bottom, 0px))', maxWidth: 520, width: '100%', margin: '0 auto' }}>
        <div style={{ border: '1px solid var(--border)', borderRadius: 24, overflow: 'hidden', background: 'var(--bg-surface)', boxShadow: 'var(--shadow-1)' }}>
          <ItemDetailContent key={item._id} item={item} titleId={`item-${item._id}`} onClose={() => navigate(-1)} variant="page" />
        </div>
      </div>
    </div>
  );
}