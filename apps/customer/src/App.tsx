import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import toast from 'react-hot-toast';
import { compareSemver } from '@fastfood/utils';
import { OrderStatus, SocketEvents } from '@fastfood/shared-types';
import { useAuthStore } from '@/store/auth.store';
import api, { SOCKET_URL, refreshAccessToken } from '@/lib/api';
import { initPush } from '@/lib/push';
import { registerAppLifecycle } from '@/lib/lifecycle';
import { QK } from '@/api/queryKeys';
import { useAppConfig } from '@/hooks/useAppConfig';

// App screens
import HomeScreen from '@/screens/HomeScreen';
import MenuScreen from '@/screens/MenuScreen';
import ProductDetailScreen from '@/screens/ProductDetailScreen';
import CartScreen from '@/screens/CartScreen';
import CheckoutScreen from '@/screens/CheckoutScreen';
import OrdersScreen from '@/screens/OrdersScreen';
import OrderDetailScreen from '@/screens/OrderDetailScreen';
import TrackOrderScreen from '@/screens/TrackOrderScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import SearchScreen from '@/screens/SearchScreen';

const CURRENT_VERSION = '1.0.0';

export default function App() {
  const { refreshToken, accessToken, user, setUser, setBootStatus, logout } = useAuthStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const socketRef = useRef<Socket | null>(null);

  const { data: config } = useAppConfig();

  // Push notification tap navigation listener
  useEffect(() => {
    const onNavigate = (e: Event) => {
      const to = (e as CustomEvent<{ to?: string }>).detail?.to;
      if (to) navigate(to);
    };
    const onPushReceived = () => {
      void queryClient.invalidateQueries({ queryKey: QK.myOrders });
    };
    window.addEventListener('ff:navigate', onNavigate);
    window.addEventListener('ff:push-received', onPushReceived);
    return () => {
      window.removeEventListener('ff:navigate', onNavigate);
      window.removeEventListener('ff:push-received', onPushReceived);
    };
  }, [navigate, queryClient]);

  // App lifecycle registration (native pause/resume, network online/offline)
  useEffect(() => {
    return registerAppLifecycle(
      () => {
        const s = socketRef.current;
        if (s && !s.connected) s.connect();
        window.dispatchEvent(new Event('ff:socket-reconnect'));
      },
      () => {
        void queryClient.invalidateQueries({ queryKey: QK.myOrders });
        void queryClient.invalidateQueries({ queryKey: QK.appConfig });
      },
    );
  }, [queryClient]);

  // On app start: try to restore session from persisted refresh token (single-flight)
  useEffect(() => {
    let active = true;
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

  // Global customer socket for order notifications & store config updates
  useEffect(() => {
    if (!accessToken) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
    });
    socketRef.current = socket;

    let refreshingJwt = false;
    socket.on('connect_error', async (err) => {
      const msg = String(err?.message || '').toLowerCase();
      if (
        !refreshingJwt &&
        (msg.includes('unauthorized') || msg.includes('jwt') || msg.includes('token') || msg.includes('auth'))
      ) {
        refreshingJwt = true;
        try {
          const newToken = await refreshAccessToken();
          socket.auth = { token: newToken };
          socket.connect();
        } catch {
          // refreshAccessToken handles logout on failure
        } finally {
          refreshingJwt = false;
        }
      }
    });

    const statusMessages: Partial<Record<OrderStatus, string>> = {
      [OrderStatus.ACCEPTED]: 'Your order has been accepted!',
      [OrderStatus.PREPARING]: 'Kitchen has started preparing your food.',
      [OrderStatus.READY]: 'Your order is ready for rider pickup.',
      [OrderStatus.RIDER_ASSIGNED]: 'A rider has been assigned to your order.',
      [OrderStatus.PICKED_UP]: 'Your rider is on the way!',
      [OrderStatus.DELIVERED]: 'Order delivered — enjoy your meal!',
      [OrderStatus.DELIVERY_FAILED]: 'Delivery attempt failed. Please check order details.',
      [OrderStatus.CANCELLED]: 'Your order was cancelled.',
      [OrderStatus.REJECTED]: 'Your order could not be accepted.',
    };

    socket.on(
      SocketEvents.ORDER_STATUS,
      (payload: { orderId?: string; orderNumber?: string; status?: OrderStatus }) => {
        void queryClient.invalidateQueries({ queryKey: QK.myOrders });
        if (payload?.orderId) {
          void queryClient.invalidateQueries({ queryKey: QK.order(payload.orderId) });
          void queryClient.invalidateQueries({ queryKey: QK.orderTracking(payload.orderId) });
        }
        const msg = payload?.status ? statusMessages[payload.status] : undefined;
        if (msg) {
          toast.success(
            payload.orderNumber ? `${payload.orderNumber}: ${msg}` : msg,
            { id: `order-${payload.orderId ?? 'status'}-${payload.status}` },
          );
        }
      },
    );

    socket.on(SocketEvents.STORE_CONFIG_UPDATED, () => {
      void queryClient.invalidateQueries({ queryKey: QK.appConfig });
    });

    return () => {
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [accessToken, user?._id, queryClient]);

  // Maintenance screen
  if (config?.maintenanceMode) {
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
        <span style={{ fontSize: 56, marginBottom: 16 }}>🛠️</span>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>Under Maintenance</h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 320, margin: 0 }}>
          We are currently performing scheduled maintenance to serve you better. Please check back shortly!
        </p>
      </div>
    );
  }

  // Force-update screen
  if (config?.minVersion && compareSemver(CURRENT_VERSION, config.minVersion) < 0) {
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
        <span style={{ fontSize: 56, marginBottom: 16 }}>🚀</span>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>Update Required</h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 320, margin: 0 }}>
          A new version of the app is available with important updates. Please update to continue.
        </p>
      </div>
    );
  }

  return (
    <Routes>
      {/* Browsing & App screens — completely open with no login gate */}
      <Route path="/"                  element={<HomeScreen />} />
      <Route path="/menu"              element={<MenuScreen />} />
      <Route path="/menu/:id"          element={<ProductDetailScreen />} />
      <Route path="/search"            element={<SearchScreen />} />
      <Route path="/cart"              element={<CartScreen />} />
      <Route path="/checkout"          element={<CheckoutScreen />} />
      <Route path="/orders"            element={<OrdersScreen />} />
      <Route path="/orders/:id"        element={<OrderDetailScreen />} />
      <Route path="/orders/:id/track"  element={<TrackOrderScreen />} />
      <Route path="/profile"           element={<ProfileScreen />} />

      {/* Redirect old auth routes to home */}
      <Route path="/auth/*" element={<Navigate to="/" replace />} />
      <Route path="/login"  element={<Navigate to="/" replace />} />
      <Route path="/signup" element={<Navigate to="/" replace />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
