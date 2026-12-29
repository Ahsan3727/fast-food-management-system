import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { compareSemver } from '@fastfood/utils';
import { useAuthStore } from '@/store/auth.store';
import api, { refreshAccessToken } from '@/lib/api';
import { initPush } from '@/lib/push';
import { isNative } from '@/lib/platform';
import { registerCustomerServiceWorker } from '@/lib/web-push';
import { QK } from '@/api/queryKeys';
import { useAppConfig } from '@/hooks/useAppConfig';
import { SocketProvider } from '@/contexts/SocketContext';
import { RouteStage } from '@/components/motion/RouteStage';
import { CartFlyController } from '@/components/motion/CartFlyController';
import { Icon } from '@/components/Icon';
import { FoodLoader } from '@/components/FoodLoader';
import { CustomerPullToRefresh } from '@/hooks/useAppRefresh';

// Keep primary entry routes eager for instant launch; lazy-load secondary screens (`PF-02`)
import HomeScreen from '@/screens/HomeScreen';
import MenuScreen from '@/screens/MenuScreen';

const ProductDetailScreen = lazy(() => import('@/screens/ProductDetailScreen'));
const CartScreen = lazy(() => import('@/screens/CartScreen'));
const CheckoutScreen = lazy(() => import('@/screens/CheckoutScreen'));
const OrdersScreen = lazy(() => import('@/screens/OrdersScreen'));
const OrderDetailScreen = lazy(() => import('@/screens/OrderDetailScreen'));
const TrackOrderScreen = lazy(() => import('@/screens/TrackOrderScreen'));
const ProfileScreen = lazy(() => import('@/screens/ProfileScreen'));
const SearchScreen = lazy(() => import('@/screens/SearchScreen'));

const CURRENT_VERSION = '1.0.0';

function RouteFallback() {
  return <FoodLoader full brandMark />;
}

export default function App() {
  const { refreshToken, setUser, setBootStatus, logout } = useAuthStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const isTrackingRoute = /^\/orders\/[^/]+\/track$/.test(location.pathname);

  const { data: config } = useAppConfig();

  // Register PWA service worker cleanly (`IN-12`)
  useEffect(() => {
    void registerCustomerServiceWorker();
  }, []);

  // Push notification tap navigation listener
  useEffect(() => {
    const onNavigate = (e: Event) => {
      const to = (e as CustomEvent<{ to?: string }>).detail?.to;
      if (to) navigate(to);
    };
    const onPushReceived = () => {
      void queryClient.invalidateQueries({ queryKey: QK.myOrders });
      void queryClient.invalidateQueries({ queryKey: QK.activeOrders });
    };
    window.addEventListener('ff:navigate', onNavigate);
    window.addEventListener('ff:push-received', onPushReceived);
    return () => {
      window.removeEventListener('ff:navigate', onNavigate);
      window.removeEventListener('ff:push-received', onPushReceived);
    };
  }, [navigate, queryClient]);

  // Restore session & smoothly hand off Capacitor native splash once shell renders (`PF-12`)
  useEffect(() => {
    let active = true;
    const hideSplash = () => {
      if (!isNative()) return;
      void import('@capacitor/splash-screen')
        .then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 250 }))
        .catch(() => { });
    };
    hideSplash();

    if (!refreshToken) {
      setBootStatus('ready');
      return;
    }

    refreshAccessToken()
      .then(() => api.get('/users/me'))
      .then(({ data }) => {
        if (!active) return;
        setUser(data.user);
        void initPush();
      })
      .catch(() => {
        if (!active) return;
        logout();
      })
      .finally(() => {
        if (active) setBootStatus('ready');
      });
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Maintenance screen (keep live order tracking accessible mid-delivery)
  if (config?.maintenanceMode && !isTrackingRoute) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          padding: 24,
          background: 'var(--bg)',
          color: 'var(--text)',
          textAlign: 'center',
        }}
      >
        <span
          style={{
            width: 64,
            height: 64,
            borderRadius: 18,
            background: 'var(--bg-sunken)',
            border: '1px solid var(--border)',
            color: 'var(--text-muted)',
            display: 'grid',
            placeItems: 'center',
            marginBottom: 16,
          }}
          aria-hidden="true"
        >
          <Icon name="settings" size={30} />
        </span>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>Under Maintenance</h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 320, margin: 0 }}>
          We are currently performing scheduled maintenance to serve you better. Please check back shortly!
        </p>
      </div>
    );
  }

  const updateRequired = Boolean(
    config?.minVersion && compareSemver(CURRENT_VERSION, config.minVersion) < 0,
  );

  // Force-update screen (keep live order tracking accessible mid-delivery)
    if (updateRequired && !isTrackingRoute) {
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '100vh',
            padding: 24,
            background: 'var(--bg)',
            color: 'var(--text)',
            textAlign: 'center',
          }}
        >
          <span
            style={{
              width: 64,
              height: 64,
              borderRadius: 18,
              background: 'var(--tint-bg)',
              color: 'var(--action-bg)',
              display: 'grid',
              placeItems: 'center',
              marginBottom: 16,
            }}
            aria-hidden="true"
          >
            <Icon name="arrow-up-right" size={30} />
          </span>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>Update Required</h1>
          <p style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 320, margin: 0 }}>
            A new version of the app is available with important updates. Please update to continue.
          </p>
        </div>
      );
    }

    const trackingBannerMsg = config?.maintenanceMode
      ? 'Scheduled maintenance is underway — your active order tracking stays live.'
      : updateRequired
        ? 'An app update is available — your active order tracking stays live.'
        : null;

    return (
      <SocketProvider>
        {isTrackingRoute && trackingBannerMsg && (
          <div
            role="status"
            style={{
              background: 'var(--warn-bg)',
              color: 'var(--warn)',
              padding: '8px 16px',
              fontSize: 12,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              borderBottom: '1px solid var(--border)',
            }}
          >
            <span>{trackingBannerMsg}</span>
            {config?.restaurantPhone && (
              <a
                href={`tel:${config.restaurantPhone}`}
                style={{ color: 'inherit', fontWeight: 800, textDecoration: 'underline', flexShrink: 0 }}
              >
                Call Restaurant
              </a>
            )}
          </div>
        )}
        <CartFlyController />
        <Suspense fallback={<RouteFallback />}>
          <CustomerPullToRefresh>
            <RouteStage>
              <Routes>
                <Route path="/" element={<HomeScreen />} />
                <Route path="/menu" element={<MenuScreen />} />
                <Route path="/menu/:id" element={<ProductDetailScreen />} />
                <Route path="/search" element={<SearchScreen />} />
                <Route path="/cart" element={<CartScreen />} />
                <Route path="/checkout" element={<CheckoutScreen />} />
                <Route path="/orders" element={<OrdersScreen />} />
                <Route path="/orders/:id" element={<OrderDetailScreen />} />
                <Route path="/orders/:id/track" element={<TrackOrderScreen />} />
                <Route path="/profile" element={<ProfileScreen />} />

                <Route path="/auth/*" element={<Navigate to="/" replace />} />
                <Route path="/login" element={<Navigate to="/" replace />} />
                <Route path="/signup" element={<Navigate to="/" replace />} />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </RouteStage>
          </CustomerPullToRefresh>
        </Suspense>
      </SocketProvider>
    );
  }
