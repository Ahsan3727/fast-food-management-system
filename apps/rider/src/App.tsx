import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { OrderStatus, SocketEvents } from '@fastfood/shared-types';
import { useRiderAuthStore } from '@/store/auth.store';
import { useDispatchStore } from '@/store/dispatch.store';
import api, { SOCKET_URL, refreshAccessToken } from '@/lib/api';
import { initPush } from '@/lib/push';
import { setRiderSocket } from '@/lib/socket';
import { RiderPullToRefresh } from '@/hooks/useRiderRefresh';

import LoginScreen from '@/screens/LoginScreen';
import DashboardScreen from '@/screens/DashboardScreen';

const OrderAssignedScreen = lazy(() => import('@/screens/OrderAssignedScreen'));
const EarningsScreen = lazy(() => import('@/screens/EarningsScreen'));
const ProfileScreen = lazy(() => import('@/screens/ProfileScreen'));

function BootLoader() {
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: 'var(--bg)', color: 'var(--text-muted)', fontSize: 14, fontWeight: 600 }}>
      Restoring rider session…
    </div>
  );
}

function Private({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, bootStatus } = useRiderAuthStore();
  if (bootStatus === 'booting') return <BootLoader />;
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

function Public({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, bootStatus } = useRiderAuthStore();
  if (bootStatus === 'booting') return <BootLoader />;
  return isAuthenticated ? <Navigate to="/" replace /> : <>{children}</>;
}

function RiderRouteStage({ children }: { children: ReactNode }) {
  const location = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const prevPath = useRef(location.pathname);

  useEffect(() => {
    const el = ref.current;
    const changed = prevPath.current !== location.pathname;
    prevPath.current = location.pathname;
    if (!el || !changed || typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate(
      [{ opacity: 0.72, transform: 'translateX(20px)' }, { opacity: 1, transform: 'translateX(0)' }],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [location.pathname]);

  return (
    <div ref={ref} style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {children}
    </div>
  );
}

export default function App() {
  const { refreshToken, accessToken, setRider, setBootStatus, logout } = useRiderAuthStore();
  const { setPendingOffer, clearIfOrder } = useDispatchStore();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // Push deep link navigation
  useEffect(() => {
    const onNavigate = (e: Event) => {
      const to = (e as CustomEvent<{ to?: string }>).detail?.to;
      if (to) navigate(to);
    };
    const onPushReceived = () => {
      void qc.invalidateQueries({ queryKey: ['rider-active-order'] });
      void qc.invalidateQueries({ queryKey: ['rider-available-orders'] });
    };
    window.addEventListener('ff:navigate', onNavigate);
    window.addEventListener('ff:push-received', onPushReceived);
    return () => {
      window.removeEventListener('ff:navigate', onNavigate);
      window.removeEventListener('ff:push-received', onPushReceived);
    };
  }, [navigate, qc]);

  // Single-flight boot token restore
  useEffect(() => {
    let active = true;
    const hideSplash = () => {
      if (!(window as any).Capacitor?.isNativePlatform?.()) return;
      void import('@capacitor/splash-screen')
        .then(({ SplashScreen }) => SplashScreen.hide())
        .catch(() => { });
    };

    if (!refreshToken) {
      setBootStatus('ready');
      hideSplash();
      return;
    }
    refreshAccessToken()
      .then(() => api.get('/users/me'))
      .then(({ data }) => {
        if (!active) return;
        if (data?.user?.role !== 'rider') {
          logout();
          return;
        }
        setRider(data.user);
        void initPush();
      })
      .catch(() => {
        if (active) logout();
      })
      .finally(() => {
        if (active) setBootStatus('ready');
        hideSplash();
      });
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Single app-level persistent Rider Socket.IO connection
  useEffect(() => {
    if (!accessToken) {
      setRiderSocket(null);
      return;
    }

    void initPush();

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
    });
    setRiderSocket(socket);

    let refreshingJwt = false;
    socket.on('connect', () => {
      window.dispatchEvent(new Event('ff:socket-reconnect'));
    });

    socket.on('connect_error', async (err) => {
      const msg = String(err?.message || '').toLowerCase();
      if (
        !refreshingJwt &&
        (msg.includes('unauthorized') || msg.includes('jwt') || msg.includes('token') || msg.includes('auth'))
      ) {
        refreshingJwt = true;
        try {
          const freshToken = await refreshAccessToken();
          socket.auth = { token: freshToken };
          socket.connect();
        } catch {
          // refreshAccessToken handles logout
        } finally {
          refreshingJwt = false;
        }
      }
    });

    socket.on(SocketEvents.DELIVERY_REQUEST, (data: any) => {
      setPendingOffer(data);
    });

    socket.on(SocketEvents.DELIVERY_REQUEST_CANCELLED, (payload: { orderId?: string } | undefined) => {
      const before = useDispatchStore.getState().pendingOffer;
      clearIfOrder(payload?.orderId);
      if (before && (!payload?.orderId || before.orderId === payload.orderId)) {
        toast('Delivery offer was claimed or cancelled');
      }
      void qc.invalidateQueries({ queryKey: ['rider-available-orders'] });
    });

    socket.on(SocketEvents.DELIVERY_UNASSIGNED, (payload: { orderId?: string; reason?: string }) => {
      clearIfOrder(payload?.orderId);
      toast(payload?.reason || 'Order was reassigned by dispatch');
      void qc.invalidateQueries({ queryKey: ['rider-active-order'] });
      void qc.invalidateQueries({ queryKey: ['rider-dashboard'] });
      void qc.invalidateQueries({ queryKey: ['rider-available-orders'] });
      navigate('/', { replace: true });
    });

    socket.on(SocketEvents.ORDER_STATUS, (payload: { orderId?: string; status?: string }) => {
      void qc.invalidateQueries({ queryKey: ['rider-active-order'] });
      void qc.invalidateQueries({ queryKey: ['rider-dashboard'] });
      void qc.invalidateQueries({ queryKey: ['rider-available-orders'] });
      if (payload?.orderId) {
        void qc.invalidateQueries({ queryKey: ['order', payload.orderId] });
      }
      // Handle Admin manual rider assignment immediately
      if (payload?.status === OrderStatus.RIDER_ASSIGNED && payload?.orderId) {
        setPendingOffer(null);
        navigate(`/order/${payload.orderId}`);
      }
    });

    return () => {
      socket.disconnect();
      setRiderSocket(null);
    };
  }, [accessToken, qc, navigate, setPendingOffer, clearIfOrder]);

  return (
    <Suspense fallback={<BootLoader />}>
      <RiderPullToRefresh>
        <RiderRouteStage>
          <Routes>
            <Route path="/login" element={<Public><LoginScreen /></Public>} />
            <Route path="/" element={<Private><DashboardScreen /></Private>} />
            <Route path="/order/:id" element={<Private><OrderAssignedScreen /></Private>} />
            <Route path="/earnings" element={<Private><EarningsScreen /></Private>} />
            <Route path="/profile" element={<Private><ProfileScreen /></Private>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </RiderRouteStage>
      </RiderPullToRefresh>
    </Suspense>
  );
}
