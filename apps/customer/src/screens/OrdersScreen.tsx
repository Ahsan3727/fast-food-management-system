import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import api from '@/lib/api';
import { STATUS_META, OrderStatus } from '@fastfood/shared-types';
import AppNav from '@/components/AppNav';
import { Icon } from '@/components/Icon';
import { SkeletonRow } from '@/components/Skeleton';
import { QK } from '@/api/queryKeys';
import { useAuthStore } from '@/store/auth.store';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { GuestSignInModal } from '@/components/GuestSignInModal';
import { RecoverOrderModal } from '@/components/RecoverOrderModal';
import { OrderListCard } from '@/components/OrderListCard';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';

const PAGE_SIZE = 50;

export default function OrdersScreen() {
  const navigate = useNavigate();
  const [segment, setSegment] = useState<'active' | 'past'>('active');
  const [page, setPage] = useState(1);
  const [extraOrders, setExtraOrders] = useState<any[]>([]);
  const [hasMorePages, setHasMorePages] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [showRecoverModal, setShowRecoverModal] = useState(false);
  const { isAuthenticated, customerName, customerPhone } = useAuthStore();

  const { data: firstPage = [], isLoading, isError, refetch } = useQuery<any[]>({
    queryKey: QK.myOrders,
    queryFn: () => api.get(`/orders/my?page=1&limit=${PAGE_SIZE}`).then((r) => r.data),
    enabled: isAuthenticated,
    refetchInterval: 10_000,
  });

  useEffect(() => {
    setHasMorePages(firstPage.length >= PAGE_SIZE || extraOrders.length > 0);
  }, [firstPage.length, extraOrders.length]);

  useEffect(() => {
    const onRefresh = () => {
      setExtraOrders([]);
      setPage(1);
    };
    window.addEventListener('ff:page-refresh', onRefresh);
    return () => window.removeEventListener('ff:page-refresh', onRefresh);
  }, []);

  const loadNextPage = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const { data: rows } = await api.get<any[]>(`/orders/my?page=${nextPage}&limit=${PAGE_SIZE}`);
      if (Array.isArray(rows) && rows.length > 0) {
        setExtraOrders((prev) => {
          const seen = new Set([...firstPage, ...prev].map((o) => o._id));
          return [...prev, ...rows.filter((r) => !seen.has(r._id))];
        });
        setPage(nextPage);
      }
      setHasMorePages(Array.isArray(rows) && rows.length >= PAGE_SIZE);
    } finally {
      setLoadingMore(false);
    }
  };

  const orders = [...firstPage, ...extraOrders];

  const q = searchQ.trim().toLowerCase();
  const filteredOrders = q
    ? orders.filter(
        o =>
          String(o.orderNumber || '').toLowerCase().includes(q) ||
          (o.items || []).some((i: any) => String(i.name || '').toLowerCase().includes(q)),
      )
    : orders;

  const activeOrders = filteredOrders.filter(
    o => STATUS_META[o.status as OrderStatus]?.isActive
  );
  const pastOrders = filteredOrders.filter(
    o => !STATUS_META[o.status as OrderStatus]?.isActive
  );

  const displayedOrders = segment === 'active' ? activeOrders : pastOrders;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        background: 'var(--bg)',
        color: 'var(--text)',
      }}
    >
      {/* Network Connectivity Banner */}
      <ConnectionBanner />

      <div className="app-container" style={{ flex: 1, overflowY: 'auto', paddingBottom: 100 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 0 12px', gap: 10 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: 'var(--text)' }}>
            My Orders
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CustomerPageRefreshButton />
            <button
              type="button"
              onClick={() => setShowRecoverModal(true)}
              style={{
                padding: '6px 12px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Find my order
            </button>
          </div>
        </div>

        {isAuthenticated && orders.length > 0 && (
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search order # or item..."
              style={{
                width: '100%',
                height: 42,
                padding: '0 14px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text)',
                fontSize: 14,
              }}
            />
          </div>
        )}

        {/* Segmented Control */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            padding: 4,
            borderRadius: 'var(--pill-radius, 999px)',
            background: 'var(--bg-sunken)',
            marginBottom: 16,
            border: '1px solid var(--border)',
          }}
        >
          <button
            onClick={() => setSegment('active')}
            style={{
              padding: '10px 12px',
              minHeight: 40,
              borderRadius: 'var(--pill-radius, 999px)',
              border: 'none',
              background: segment === 'active' ? 'var(--cta-dark-bg)' : 'transparent',
              color: segment === 'active' ? 'var(--cta-dark-fg)' : 'var(--text-muted)',
              fontWeight: segment === 'active' ? 700 : 500,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: segment === 'active' ? 'var(--shadow-1)' : 'none',
              transition: 'background var(--dur-fast), color var(--dur-fast)',
            }}
          >
            Active ({activeOrders.length})
          </button>
          <button
            onClick={() => setSegment('past')}
            style={{
              padding: '10px 12px',
              minHeight: 40,
              borderRadius: 'var(--pill-radius, 999px)',
              border: 'none',
              background: segment === 'past' ? 'var(--cta-dark-bg)' : 'transparent',
              color: segment === 'past' ? 'var(--cta-dark-fg)' : 'var(--text-muted)',
              fontWeight: segment === 'past' ? 700 : 500,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: segment === 'past' ? 'var(--shadow-1)' : 'none',
              transition: 'background var(--dur-fast), color var(--dur-fast)',
            }}
          >
            Past ({pastOrders.length})
          </button>
        </div>

        {/* Orders list */}
        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {[1, 2, 3].map(n => <SkeletonRow key={n} />)}
          </div>
        ) : isError ? (
          <div style={{ padding: 24, textAlign: 'center', background: 'var(--bg-surface)', borderRadius: 14, border: '1px solid var(--border)' }}>
            <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: 14 }}>Could not load your orders.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontWeight: 700, cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        ) : displayedOrders.length > 0 ? (
          <div style={{ display: 'grid', gap: 12 }}>
            {displayedOrders.map((order) => (
              <OrderListCard
                key={order._id}
                order={order}
                onOpenDetail={() => navigate(`/orders/${order._id}`)}
                onTrack={() => navigate(`/orders/${order._id}/track`)}
              />
            ))}
            {hasMorePages && (firstPage.length >= PAGE_SIZE) && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadNextPage()}
                style={{
                  padding: '10px 16px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {loadingMore ? 'Loading…' : 'Load more orders'}
              </button>
            )}
          </div>
        ) : !isAuthenticated ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '60px 16px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: 'var(--bg-sunken)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--action-bg)',
                marginBottom: 14,
              }}
            >
              <Icon name="search" size={32} />
            </div>
            <h3 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 6px', color: 'var(--text)' }}>
              Find Your Orders
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 20px', maxWidth: 260 }}>
              Enter your name and phone number to view all your past and live orders.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                onClick={() => setShowRecoverModal(true)}
                style={{
                  padding: '10px 20px',
                  borderRadius: 10,
                  background: 'var(--action-bg)',
                  color: 'var(--action-fg)',
                  fontSize: 13,
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Recover by Order #
              </button>
              <button
                onClick={() => setShowGuestModal(true)}
                style={{
                  padding: '10px 18px',
                  borderRadius: 10,
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  border: '1px solid var(--border)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sign In with Phone
              </button>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '60px 16px',
              textAlign: 'center',
            }}
          >
            <div
              className="ff-float"
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: 'var(--tone-0-bg)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--action-bg)',
                marginBottom: 14,
                boxShadow: 'var(--shadow-1)',
              }}
            >
              <Icon name="receipt" size={32} />
            </div>
            <h3 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 6px', color: 'var(--text)' }}>
              {segment === 'active' ? 'No active orders' : 'No past orders yet'}
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 20px', maxWidth: 240 }}>
              Hungry? Browse the menu and place your next order.
            </p>
            <button
              onClick={() => navigate('/menu')}
              style={{
                padding: '10px 22px',
                borderRadius: 10,
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                fontSize: 13,
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Order Now
            </button>
          </div>
        )}
      </div>

      <AppNav active="orders" />

      <GuestSignInModal
        isOpen={showGuestModal}
        phone={customerPhone || ''}
        name={customerName || ''}
        requireVerified
        title="Verify Phone to View Orders"
        subtitle="Verify your phone number with OTP or PIN to access your full order history."
        onClose={() => setShowGuestModal(false)}
        onSuccess={() => {
          void refetch();
        }}
      />
      <RecoverOrderModal
        isOpen={showRecoverModal}
        onClose={() => setShowRecoverModal(false)}
      />
    </div>
  );
}
