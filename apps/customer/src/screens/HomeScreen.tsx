import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useAuthStore } from '@/store/auth.store';
import { useCartStore } from '@/store/cart.store';
import AppNav from '@/components/AppNav';
import CartBar from '@/components/CartBar';
import { StatusBadge } from '@/components/StatusBadge';
import { Icon } from '@/components/Icon';
import { SkeletonCard } from '@/components/Skeleton';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { formatMoneyCompact } from '@fastfood/utils';
import { MAX_LINE_QTY, STATUS_META, OrderStatus } from '@fastfood/shared-types';
import { QK } from '@/api/queryKeys';
import { ItemDetailSheet } from './ItemDetailSheet';
import type { MenuItem } from './MenuScreen';

export default function HomeScreen() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuthStore();
  const { addItem, items: cartItems, totalItems } = useCartStore();
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const { data: appConfig } = useAppConfig();

  const { data: categories = [] } = useQuery<any[]>({
    queryKey: QK.categories,
    queryFn: () => api.get('/menu/categories').then(r => r.data),
  });

  const {
    data: menuItems = [],
    isLoading,
    isError: menuError,
    refetch: refetchMenu,
  } = useQuery<any[]>({
    queryKey: QK.menu(),
    queryFn: () => api.get('/menu').then(r => r.data),
  });

  const { data: myOrders = [] } = useQuery<any[]>({
    queryKey: QK.myOrders,
    queryFn: () => api.get('/orders/my').then(r => r.data),
    enabled: Boolean(isAuthenticated || user),
    staleTime: 10_000,
  });

  const activeOrder = myOrders.find(
    o => STATUS_META[o.status as OrderStatus]?.isActive
  );

  const cartCount = totalItems();
  const firstName = user?.name ? user.name.split(' ')[0] : 'there';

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

      <div className="app-container" style={{ flex: 1, overflowY: 'auto', paddingBottom: 140 }}>
        {appConfig?.acceptingOrders === false && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--bad-bg)',
              color: 'var(--bad)',
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 14,
            }}
          >
            {appConfig.closedReason || 'Store is currently closed for online orders.'}
          </div>
        )}
        {appConfig?.busyMode && appConfig?.acceptingOrders !== false && (
          <div
            style={{
              padding: '8px 14px',
              borderRadius: 12,
              background: 'var(--warn-bg)',
              color: 'var(--warn)',
              fontSize: 12,
              fontWeight: 600,
              marginBottom: 14,
            }}
          >
            Kitchen is busy right now — delivery may take +{appConfig.busyExtraMinutes ?? 15} min.
          </div>
        )}
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: 'var(--text)', letterSpacing: '-0.02em' }}>
              Hi, {firstName}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '2px 0 0' }}>
              What are you craving today?
            </p>
          </div>

          <button
            onClick={() => navigate('/cart')}
            style={{
              position: 'relative',
              width: 44,
              height: 44,
              borderRadius: '50%',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--text)',
              cursor: 'pointer',
            }}
            aria-label="View Cart"
          >
            <Icon name="bag" size={20} />
            {cartCount > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  minWidth: 18,
                  height: 18,
                  borderRadius: 9,
                  background: 'var(--action-bg)',
                  color: 'var(--action-fg)',
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'grid',
                  placeItems: 'center',
                  padding: '0 4px',
                }}
              >
                {cartCount}
              </span>
            )}
          </button>
        </div>

        {/* Search bar button */}
        <button
          onClick={() => navigate('/search')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            width: '100%',
            height: 46,
            padding: '0 14px',
            border: '1px solid var(--border)',
            borderRadius: 12,
            background: 'var(--bg-surface)',
            color: 'var(--text-subtle)',
            fontSize: 14,
            cursor: 'pointer',
            marginBottom: 16,
            textAlign: 'left',
          }}
        >
          <Icon name="search" size={18} />
          <span>Search burgers, pizza, drinks...</span>
        </button>

        {/* Live Active Order Strip */}
        {activeOrder && (
          <button
            onClick={() => navigate(`/orders/${activeOrder._id}/track`)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              width: '100%',
              padding: '12px 16px',
              borderRadius: 14,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderLeft: '4px solid var(--action-bg)',
              marginBottom: 16,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
                  Order #{activeOrder.orderNumber}
                </span>
                <StatusBadge status={activeOrder.status} size="sm" />
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: 0, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                {activeOrder.items?.map((i: any) => `${i.quantity}x ${i.name}`).join(', ') || 'In progress'}
              </p>
            </div>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                color: 'var(--action-bg)',
                fontWeight: 700,
                fontSize: 13,
                flexShrink: 0,
              }}
            >
              Track <Icon name="right" size={14} />
            </span>
          </button>
        )}

        {/* Categories Section */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: 'var(--text)' }}>Categories</h2>
            <button
              onClick={() => navigate('/menu')}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--action-bg)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              See all
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              gap: 8,
              overflowX: 'auto',
              paddingBottom: 4,
              scrollbarWidth: 'none',
            }}
          >
            {categories.map((cat: any) => (
              <button
                key={cat._id}
                onClick={() => navigate(`/menu?cat=${cat._id}`)}
                style={{
                  flexShrink: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 38,
                  padding: '0 14px',
                  borderRadius: 999,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span>{cat.icon || '🍽️'}</span>
                <span>{cat.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Menu Favourites Section */}
        <div>
          <div style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Menu Favourites
            </h2>
          </div>

          {isLoading ? (
            <div className="auto-grid">
              {[1, 2, 3, 4].map(n => <SkeletonCard key={n} />)}
            </div>
          ) : menuError ? (
            <div style={{ padding: 24, textAlign: 'center', background: 'var(--bg-surface)', borderRadius: 14, border: '1px solid var(--border)' }}>
              <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: 14 }}>Could not load menu items.</p>
              <button
                type="button"
                onClick={() => void refetchMenu()}
                style={{ padding: '8px 18px', borderRadius: 10, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontWeight: 700, cursor: 'pointer' }}
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="auto-grid">
              {menuItems.slice(0, 10).map((item: any) => {
                const isOutOfStock = !item.isAvailable || item.stockCount === 0;
                const needsOptions = (item.sizes?.length ?? 0) > 0 || (item.addOns?.length ?? 0) > 0;
                const inCart = cartItems
                  .filter(c => c.menuItemId === item._id)
                  .reduce((sum, c) => sum + c.quantity, 0);
                const maxAllowed = item.stockCount != null ? Math.min(MAX_LINE_QTY, item.stockCount) : MAX_LINE_QTY;

                return (
                <article
                  key={item._id}
                  className="pressable"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 14,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <button
                    onClick={() => setSelectedItem(item as unknown as MenuItem)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      cursor: 'pointer',
                      width: '100%',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        aspectRatio: '4/3',
                        borderRadius: 10,
                        background: 'var(--bg-sunken)',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 40,
                        overflow: 'hidden',
                        marginBottom: 8,
                      }}
                    >
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        item.emoji || '🍔'
                      )}
                      {isOutOfStock && (
                        <span
                          style={{
                            position: 'absolute',
                            top: 6,
                            left: 6,
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: 999,
                            background: 'var(--stone-900)',
                            color: 'var(--stone-0)',
                          }}
                        >
                          Sold out
                        </span>
                      )}
                      {(item.ratingCount ?? 0) > 0 && item.ratingAvg && (
                        <span
                          style={{
                            position: 'absolute',
                            bottom: 6,
                            right: 6,
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: 999,
                            background: 'var(--bg-surface)',
                            color: 'var(--text)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          ★ {Number(item.ratingAvg).toFixed(1)}
                        </span>
                      )}
                    </div>

                    <h3
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: 'var(--text)',
                        margin: '0 0 4px',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.name}
                    </h3>
                  </button>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginTop: 6,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--action-bg)' }}>
                      {needsOptions ? 'from ' : ''}
                      {formatMoneyCompact(
                        item.sizes?.length > 0
                          ? Math.min(item.basePrice, ...item.sizes.map((s: any) => s.price))
                          : item.basePrice,
                      )}
                    </span>

                    <button
                      disabled={isOutOfStock}
                      onClick={e => {
                        e.stopPropagation();
                        if (isOutOfStock) return;
                        if (needsOptions) {
                          setSelectedItem(item as unknown as MenuItem);
                          return;
                        }
                        if (inCart >= maxAllowed) {
                          toast.error(`Maximum ${maxAllowed} available`);
                          return;
                        }
                        addItem({
                          menuItemId: item._id,
                          name: item.name,
                          image: item.image,
                          emoji: item.emoji,
                          addOns: [],
                          unitPricePaisa: item.basePrice,
                          quantity: 1,
                        });
                        toast.success(`${item.name} added`);
                      }}
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: '50%',
                        background: !isOutOfStock ? 'var(--action-bg)' : 'var(--bg-sunken)',
                        color: !isOutOfStock ? 'var(--action-fg)' : 'var(--text-subtle)',
                        border: 'none',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: !isOutOfStock ? 'pointer' : 'not-allowed',
                        transition: 'transform var(--dur-press), background var(--dur-fast)',
                      }}
                      title={!isOutOfStock ? 'Add to cart' : 'Sold out'}
                      aria-label={`Add ${item.name}`}
                    >
                      <Icon name="plus" size={16} />
                    </button>
                  </div>
                </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <CartBar />
      <AppNav active="home" />

      <ItemDetailSheet
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onAdded={() => {}}
      />
    </div>
  );
}
