import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { OrderStatus, SocketEvents } from '@fastfood/shared-types';
import { evaluateAppUpdate } from '@fastfood/utils';
import { AppUpdateBanner, AppUpdateScreen } from '@fastfood/ui';
import { useRiderAuthStore } from '@/store/auth.store';
import { useDispatchStore } from '@/store/dispatch.store';
import api, { SOCKET_URL, refreshAccessToken } from '@/lib/api';
import { initPush } from '@/lib/push';
import { riderUpdater } from '@/lib/app-updater';
import { setRiderSocket } from '@/lib/socket';
import { useRiderAppConfig } from '@/hooks/useAppConfig';
import { RiderPullToRefresh } from '@/hooks/useRiderRefresh';

import LoginScreen from '@/screens/LoginScreen';
import DashboardScreen from '@/screens/DashboardScreen';

const OrderAssignedScreen = lazy(() => import('@/screens/OrderAssignedScreen'));
const EarningsScreen = lazy(() => import('@/screens/EarningsScreen'));
const ProfileScreen = lazy(() => import('@/screens/ProfileScreen'));

function BootLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        background: 'var(--bg)',
        color: 'var(--text)',
        textAlign: 'center',
        padding: 24,
      }}
    >
      <span
        style={{
          padding: '4px 10px',
          borderRadius: 999,
          background: 'var(--tint-bg)',
          color: 'var(--action-bg)',
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
        }}
      >
        FastFood Rider
      </span>
      <div
        className="ff-ride"
        style={{
          width: 72,
          height: 72,
          borderRadius: 20,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          display: 'grid',
          placeItems: 'center',
          boxShadow: 'var(--shadow-2)',
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 120 120" width="52" height="52" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 46h22M18 58h14" stroke="var(--flame)" strokeWidth="5" />
          <circle cx="38" cy="82" r="14" stroke="var(--text)" strokeWidth="6" />
          <circle cx="86" cy="82" r="14" stroke="var(--text)" strokeWidth="6" />
          <path d="M38 82l14-24h22l12 24" stroke="var(--text)" strokeWidth="6" />
          <path d="M68 42h13l7 16" stroke="var(--flame)" strokeWidth="6" />
          <rect x="33" y="42" width="22" height="15" rx="4" fill="var(--flame)" stroke="var(--text)" strokeWidth="3" />
          <circle cx="62" cy="34" r="5.5" fill="var(--text)" />
        </svg>
      </div>
      <span style={{ fontSize: 15, fontWeight: 700 }}>Restoring rider session…</span>
      <span style={{ fontSize: 13, color: 'var(--text-subtle)' }}>Live Dispatch &amp; Delivery</span>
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
  const location = useLocation();
  const qc = useQueryClient();
  const { data: config } = useRiderAppConfig();
  const [versions, setVersions] = useState(() => riderUpdater.getCachedVersions());
  const [updateDismissed, setUpdateDismissed] = useState(false);

  const isActiveOrderRoute = /^\/order\/[^/]+$/.test(location.pathname);
  const updateStatus = evaluateAppUpdate({
    currentVersion: versions.nativeVersion,
    activeOtaVersion: versions.activeOtaVersion,
    minVersion: config?.riderMinVersion,
    latestVersion: config?.riderLatestVersion,
    updateUrl: config?.riderUpdateUrl,
    otaVersion: config?.riderOtaVersion,
    otaUrl: config?.riderOtaUrl,
    otaChecksum: config?.riderOtaChecksum,
  });

  // Confirm Capacitor OTA bundle boot health and silently stage newer OTA web bundle
  useEffect(() => {
    void riderUpdater.initBootHealth().then(setVersions);
  }, []);

  const otaVersion = updateStatus.otaTarget?.version;
  const otaUrl = updateStatus.otaTarget?.url;
  const otaChecksum = updateStatus.otaTarget?.checksum;
  useEffect(() => {
    if (!otaVersion || !otaUrl) return;
    void riderUpdater.syncOtaUpdate({ version: otaVersion, url: otaUrl, checksum: otaChecksum });
  }, [otaVersion, otaUrl, otaChecksum]);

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

  // Single-flight boot token restore + smooth native splash handoff
  useEffect(() => {
    let active = true;
    const hideSplash = () => {
      if (!(window as any).Capacitor?.isNativePlatform?.()) return;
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

    socket.on(SocketEvents.STORE_CONFIG_UPDATED, () => {
      void qc.invalidateQueries({ queryKey: ['app-config'] });
    });

    return () => {
      socket.disconnect();
      setRiderSocket(null);
    };
  }, [accessToken, qc, navigate, setPendingOffer, clearIfOrder]);

  if (updateStatus.updateRequired && !isActiveOrderRoute) {
    return (
      <AppUpdateScreen
        currentVersion={updateStatus.effectiveVersion}
        targetVersion={config?.riderMinVersion}
        updateUrl={updateStatus.updateUrl}
        onUpdate={(u) => void riderUpdater.openSafeUpdateUrl(u)}
      />
    );
  }

  const updateBanner =
    updateStatus.updateRequired && isActiveOrderRoute
      ? {
          message: 'A required rider app update is available. Please update after completing delivery.',
          tone: 'warn' as const,
        }
      : !updateDismissed && updateStatus.updateAvailable && updateStatus.updateUrl
        ? {
            message: `New rider app v${updateStatus.latestVersion} is available.`,
            tone: 'info' as const,
          }
        : null;

  return (
    <Suspense fallback={<BootLoader />}>
      <RiderPullToRefresh>
        <RiderRouteStage>
          {updateBanner && (
            <AppUpdateBanner
              message={updateBanner.message}
              tone={updateBanner.tone}
              updateUrl={updateStatus.updateUrl}
              onUpdate={(u) => void riderUpdater.openSafeUpdateUrl(u)}
              onDismiss={
                updateBanner.tone === 'info' ? () => setUpdateDismissed(true) : undefined
              }
            />
          )}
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
