import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useAuthStore } from '@/store/auth.store';
import { useCartStore } from '@/store/cart.store';
import { findDealsCategory, selectHomeDeals } from '@/lib/deals';
import AppNav from '@/components/AppNav';
import CartBar from '@/components/CartBar';
import { StatusBadge } from '@/components/StatusBadge';
import { Icon } from '@/components/Icon';
import { SkeletonCard } from '@/components/Skeleton';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { STATUS_META, OrderStatus } from '@fastfood/shared-types';
import { QK } from '@/api/queryKeys';
import { ItemDetailSheet } from './ItemDetailSheet';
import type { MenuItem } from './MenuScreen';
import { HomeHeroBanner } from '@/components/home/HomeHeroBanner';
import { HomeDealCard } from './home/HomeDealCard';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';
import styles from './HomeScreen.module.css';

export default function HomeScreen() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuthStore();
  const { addItem, items: cartItems, totalItems } = useCartStore();
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const { data: appConfig } = useAppConfig();

  const { data: categories = [] } = useQuery<any[]>({
    queryKey: QK.categories,
    queryFn: () => api.get('/menu/categories').then((r) => r.data),
  });

  const {
    data: menuItems = [],
    isLoading,
    isError: menuError,
    refetch: refetchMenu,
  } = useQuery<MenuItem[]>({
    queryKey: QK.menu(),
    queryFn: () => api.get('/menu').then((r) => r.data),
  });

  const { data: myOrders = [] } = useQuery<any[]>({
    queryKey: QK.myOrders,
    queryFn: () => api.get('/orders/my').then((r) => r.data),
    enabled: Boolean(isAuthenticated || user),
    staleTime: 10_000,
  });

  const activeOrder = myOrders.find(
    (o) => STATUS_META[o.status as OrderStatus]?.isActive,
  );

  const dealsCategory = useMemo(() => findDealsCategory(categories), [categories]);
  const dealItems = useMemo(
    () => selectHomeDeals(categories, menuItems),
    [categories, menuItems],
  );

  const cartCount = totalItems();
  const firstName = user?.name ? user.name.split(' ')[0] : 'there';

  return (
    <div className={styles.page}>
      <ConnectionBanner />

      <div className={`app-container ${styles.content}`}>
        {appConfig?.acceptingOrders === false && (
          <div className={styles.closedBanner}>
            {appConfig.closedReason || 'Store is currently closed for online orders.'}
          </div>
        )}
        {appConfig?.busyMode && appConfig?.acceptingOrders !== false && (
          <div className={styles.busyBanner}>
            <Icon name="clock" size={15} />
            <span>
              Kitchen is busy right now — delivery may take +{appConfig.busyExtraMinutes ?? 15} min.
            </span>
          </div>
        )}

        <div className={styles.headerRow}>
          <div>
            <h1 className={styles.greeting}>Hi, {firstName}</h1>
            <p className={styles.subGreeting}>What are you craving today?</p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CustomerPageRefreshButton />
            <button
              type="button"
              data-cart-target="true"
              data-cart-bag="true"
              className={styles.cartBtn}
              onClick={() => navigate('/cart')}
              aria-label="View Cart"
            >
              <Icon name="bag" size={20} />
              {cartCount > 0 && <span className={styles.cartBadge}>{cartCount}</span>}
            </button>
          </div>
        </div>

        <button
          type="button"
          className={styles.searchBar}
          onClick={() => navigate('/search')}
        >
          <Icon name="search" size={18} />
          <span>Search burgers, pizza, drinks...</span>
        </button>

        {activeOrder && (
          <button
            type="button"
            className={`ff-row ${styles.activeOrderCard}`}
            onClick={() => navigate(`/orders/${activeOrder._id}/track`)}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span className={`ff-pulse ${styles.liveDot}`} aria-hidden="true" />
                <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
                  Order #{activeOrder.orderNumber}
                </span>
                <StatusBadge status={activeOrder.status} size="sm" />
              </div>
              <p
                style={{
                  fontSize: 12,
                  color: 'var(--text-subtle)',
                  margin: 0,
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeOrder.items?.map((i: any) => `${i.quantity}x ${i.name}`).join(', ') || 'In progress'}
              </p>
            </div>
            <span className={styles.trackPill}>
              Track <Icon name="right" size={13} />
            </span>
          </button>
        )}

        <HomeHeroBanner
          restaurantName={appConfig?.restaurantName}
          onExplore={() => navigate(dealsCategory ? `/menu?cat=${dealsCategory._id}` : '/menu')}
        />

        <div className={styles.sectionBlock}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Categories</h2>
            <button
              type="button"
              className={styles.seeAllBtn}
              onClick={() => navigate('/menu')}
            >
              See all
            </button>
          </div>

          <div className={styles.catsRail}>
            {categories.map((cat: any) => (
              <button
                key={cat._id}
                type="button"
                className={`ff-row ff-stagger ${styles.catPill}`}
                onClick={() => navigate(`/menu?cat=${cat._id}`)}
              >
                <span>{cat.name}</span>
              </button>
            ))}
          </div>
        </div>

        <section id="home-deals-section" aria-label="Deals">
          <div className={styles.sectionHead} style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 className={styles.sectionTitle}>Deals</h2>
              {dealItems.length > 0 && (
                <span className={styles.dealsCountPill}>{dealItems.length}</span>
              )}
            </div>
            <button
              type="button"
              className={styles.seeAllBtn}
              onClick={() => navigate(dealsCategory ? `/menu?cat=${dealsCategory._id}` : '/menu')}
            >
              See all
            </button>
          </div>

          {isLoading ? (
            <div className="auto-grid">
              {[1, 2, 3, 4].map((n) => (
                <SkeletonCard key={n} />
              ))}
            </div>
          ) : menuError ? (
            <div
              style={{
                padding: 24,
                textAlign: 'center',
                background: 'var(--bg-surface)',
                borderRadius: 16,
                border: '1px solid var(--border)',
              }}
            >
              <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: 14 }}>
                Could not load deals.
              </p>
              <button
                type="button"
                onClick={() => void refetchMenu()}
                style={{
                  padding: '8px 18px',
                  borderRadius: 999,
                  border: 'none',
                  background: 'var(--action-bg)',
                  color: 'var(--action-fg)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Retry
              </button>
            </div>
          ) : dealItems.length === 0 ? (
            <div className={styles.dealsEmptyCard}>
              <div className={styles.dealsEmptyIcon} aria-hidden="true" style={{ color: 'var(--action-bg)', display: 'grid', placeItems: 'center' }}>
                <Icon name="tag" size={26} />
              </div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>
                No active deals right now
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', maxWidth: 260 }}>
                Check back soon for fresh combo savings, or explore our full menu.
              </p>
              <button
                type="button"
                className={styles.dealsEmptyBtn}
                onClick={() => navigate('/menu')}
              >
                Browse Full Menu
              </button>
            </div>
          ) : (
            <div className="auto-grid">
              {dealItems.map((item, idx) => (
                <HomeDealCard
                  key={item._id}
                  item={item}
                  toneIndex={idx}
                  dealsCategoryId={dealsCategory?._id}
                  cartItems={cartItems}
                  onSelect={setSelectedItem}
                  onAdd={addItem}
                />
              ))}
            </div>
          )}
        </section>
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
