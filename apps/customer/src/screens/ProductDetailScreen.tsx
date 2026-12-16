import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { ItemDetailContent } from './ItemDetailContent';
import styles from './ItemDetailSheet.module.css';
import type { MenuItem } from './menu/menu.types';

export default function ProductDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: item, isLoading } = useQuery<MenuItem>({
    queryKey: ['menu-item', id],
    queryFn: () => api.get(`/menu/${id}`).then((r) => r.data),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: 'var(--bg)', color: 'var(--text-muted)' }}>
        Loading details...
      </div>
    );
  }

  if (!item) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'var(--bg)', color: 'var(--text)', gap: 12 }}>
        <p>Item not found</p>
        <button onClick={() => navigate(-1)} style={{ padding: '8px 16px', borderRadius: 10, background: 'var(--action-bg)', color: 'var(--action-fg)', border: 'none', fontWeight: 600 }}>
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)' }}>
      <ConnectionBanner />
      <div style={{ padding: 'calc(var(--safe-top) + 12px) 16px 0', maxWidth: 520, width: '100%', margin: '0 auto' }}>
        <button
          onClick={() => navigate(-1)}
          style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--bg-surface)', border: '1px solid var(--border)', display: 'grid', placeItems: 'center', color: 'var(--text)', cursor: 'pointer', boxShadow: 'var(--shadow-1)' }}
          aria-label="Back"
        >
          <Icon name="left" size={20} />
        </button>
      </div>
      <div style={{ flex: 1, padding: '12px 16px calc(16px + env(safe-area-inset-bottom, 0px))', maxWidth: 520, width: '100%', margin: '0 auto' }}>
        <div style={{ border: '1px solid var(--border)', borderRadius: 24, overflow: 'hidden', background: 'var(--bg-surface)', boxShadow: 'var(--shadow-1)' }}>
          <ItemDetailContent key={item._id} item={item} titleId={`item-${item._id}`} onClose={() => navigate(-1)} onAdded={() => navigate(-1)} variant="page" />
        </div>
      </div>
    </div>
  );
}