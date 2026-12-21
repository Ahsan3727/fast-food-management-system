import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import api from '@/lib/api';
import { formatMoneyCompact, timeAgo } from '@fastfood/utils';
import { STATUS_META, OrderStatus } from '@fastfood/shared-types';
import AppNav from '@/components/AppNav';
import { StatusBadge } from '@/components/StatusBadge';
import { Icon } from '@/components/Icon';
import { SkeletonRow } from '@/components/Skeleton';
import { QK } from '@/api/queryKeys';
import { useAuthStore } from '@/store/auth.store';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { GuestSignInModal } from '@/components/GuestSignInModal';

export default function OrdersScreen() {
  const navigate = useNavigate();
  const [segment, setSegment] = useState<'active' | 'past'>('active');
  const [limit, setLimit] = useState(20);
  const [searchQ, setSearchQ] = useState('');
  const [showGuestModal, setShowGuestModal] = useState(false);
  const { isAuthenticated, customerName, customerPhone } = useAuthStore();

  const { data: orders = [], isLoading, isError, refetch } = useQuery<any[]>({
    queryKey: [...QK.myOrders, limit],
    queryFn: () => api.get(`/orders/my?page=1&limit=${limit}`).then(r => r.data),
    enabled: isAuthenticated,
    refetchInterval: 10_000,
  });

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
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 12px', color: 'var(--text)' }}>
          My Orders
        </h1>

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
            borderRadius: 12,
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
              borderRadius: 8,
              border: 'none',
              background: segment === 'active' ? 'var(--bg-surface)' : 'transparent',
              color: segment === 'active' ? 'var(--text)' : 'var(--text-muted)',
              fontWeight: segment === 'active' ? 700 : 500,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: segment === 'active' ? 'var(--shadow-1)' : 'none',
            }}
          >
            Active ({activeOrders.length})
          </button>
          <button
            onClick={() => setSegment('past')}
            style={{
              padding: '10px 12px',
              minHeight: 40,
              borderRadius: 8,
              border: 'none',
              background: segment === 'past' ? 'var(--bg-surface)' : 'transparent',
              color: segment === 'past' ? 'var(--text)' : 'var(--text-muted)',
              fontWeight: segment === 'past' ? 700 : 500,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: segment === 'past' ? 'var(--shadow-1)' : 'none',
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
            {displayedOrders.map(order => {
              const isActive = STATUS_META[order.status as OrderStatus]?.isActive;
              return (
                <div
                  key={order._id}
                  onClick={() => navigate(`/orders/${order._id}`)}
                  className="pressable"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderLeft: isActive ? '4px solid var(--action-bg)' : '1px solid var(--border)',
                    borderRadius: 14,
                    padding: 16,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div>
                      <span style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
                        #{order.orderNumber}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-subtle)', marginLeft: 8 }}>
                        {timeAgo(order.createdAt)}
                      </span>
                    </div>
                    <StatusBadge status={order.status} size="sm" />
                  </div>

                  <p
                    style={{
                      fontSize: 13,
                      color: 'var(--text-muted)',
                      margin: '0 0 10px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {order.items?.map((i: any) => `${i.quantity}x ${i.name}`).join(', ') || 'No item details'}
                  </p>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
                      {formatMoneyCompact(order.totalPaisa)}
                    </span>

                    {isActive && (
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          navigate(`/orders/${order._id}/track`);
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '6px 14px',
                          borderRadius: 10,
                          border: '1px solid var(--border)',
                          background: 'var(--bg-sunken)',
                          color: 'var(--action-bg)',
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        <Icon name="nav" size={14} />
                        Track
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {orders.length >= limit && (
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + 20)}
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
                Load more orders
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
            <button
              onClick={() => setShowGuestModal(true)}
              style={{
                padding: '10px 24px',
                borderRadius: 10,
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                fontSize: 13,
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Find My Orders
            </button>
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
        title="Find My Orders"
        subtitle="Enter your name and phone number to find your active and past orders."
        onClose={() => setShowGuestModal(false)}
        onSuccess={() => {
          void refetch();
        }}
      />
    </div>
  );
}
