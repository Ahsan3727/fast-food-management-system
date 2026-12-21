import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { useAuthStore } from '@/store/auth.store';
import { useAppConfig } from '@/hooks/useAppConfig';
import { QK } from '@/api/queryKeys';
import { SocketEvents, STATUS_META, OrderStatus } from '@fastfood/shared-types';
import { RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import api, { SOCKET_URL, refreshAccessToken } from '@/lib/api';
import { Icon, IconName } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import toast from 'react-hot-toast';
import L from 'leaflet';

function MapFitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|');
  useEffect(() => {
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 });
    } else if (points.length === 1) {
      map.setView(points[0], 14);
    }
  }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const storeIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--store" aria-hidden="true">🏪</div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  className: '',
});

const riderIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--rider" aria-hidden="true">🏍️</div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  className: '',
});

const homeIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--home" aria-hidden="true"><span>🏠</span></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 34],
  className: '',
});

const TRACKER_STEPS: { label: string; icon: IconName; stepNumber: number }[] = [
  { label: 'Placed', icon: 'clipboard', stepNumber: 1 },
  { label: 'Accepted', icon: 'check', stepNumber: 2 },
  { label: 'Preparing', icon: 'chef', stepNumber: 3 },
  { label: 'On the way', icon: 'bike', stepNumber: 4 },
  { label: 'Delivered', icon: 'home', stepNumber: 5 },
];

export default function TrackOrderScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const { data: appConfig } = useAppConfig();
  const [riderPos, setRiderPos] = useState<{ lat: number; lng: number } | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('Changed my mind');
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const socketRef = useRef<Socket | null>(null);

  const {
    data: order,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: QK.order(id ?? ''),
    queryFn: () => api.get(`/orders/${id}`).then((r) => r.data),
    enabled: Boolean(id),
    refetchInterval: isSocketConnected ? 30_000 : 10_000,
  });

  const { data: tracking } = useQuery({
    queryKey: QK.orderTracking(id ?? ''),
    queryFn: () => api.get(`/orders/${id}/tracking`).then((r) => r.data),
    enabled: Boolean(id && order && STATUS_META[order.status as OrderStatus]?.isActive),
    refetchInterval: isSocketConnected ? 30_000 : 12_000,
  });

  useEffect(() => {
    if (tracking?.riderLocation) {
      setRiderPos({ lat: tracking.riderLocation.lat, lng: tracking.riderLocation.lng });
    }
  }, [tracking?.riderLocation?.lat, tracking?.riderLocation?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const { data: otpData } = useQuery({
    queryKey: QK.orderOtp(id ?? ''),
    queryFn: () => api.get(`/orders/${id}/otp`).then((r) => r.data),
    enabled:
      Boolean(id) &&
      (order?.status === OrderStatus.PICKED_UP ||
        order?.status === OrderStatus.RIDER_ASSIGNED ||
        order?.status === OrderStatus.READY ||
        order?.status === OrderStatus.PREPARING),
  });

  const cancelOrderMutation = useMutation({
    mutationFn: () =>
      api.post(`/orders/${id}/cancel`, {
        reason: cancelReason,
      }),
    onSuccess: () => {
      toast.success('Order cancelled');
      void qc.invalidateQueries({ queryKey: QK.order(id ?? '') });
      void qc.invalidateQueries({ queryKey: QK.myOrders });
      setShowCancelModal(false);
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || 'Could not cancel order'),
  });

  // Socket.IO for live order tracking & rider location
  useEffect(() => {
    if (!accessToken || !id) return;

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
    });
    socketRef.current = socket;

    let refreshingJwt = false;
    socket.on('connect', () => {
      setIsSocketConnected(true);
      socket.emit('join:order', { orderId: id });
    });

    socket.on('disconnect', () => {
      setIsSocketConnected(false);
    });

    socket.on('connect_error', async (err) => {
      const msg = String(err?.message || '').toLowerCase();
      if (!refreshingJwt && (msg.includes('unauthorized') || msg.includes('jwt') || msg.includes('token') || msg.includes('auth'))) {
        refreshingJwt = true;
        try {
          const freshToken = await refreshAccessToken();
          socket.auth = { token: freshToken };
          socket.connect();
        } catch {
          // refreshAccessToken logs out on failure
        } finally {
          refreshingJwt = false;
        }
      }
    });

    socket.on(SocketEvents.ORDER_STATUS, () => {
      void qc.invalidateQueries({ queryKey: QK.order(id) });
      void qc.invalidateQueries({ queryKey: QK.orderOtp(id) });
      void qc.invalidateQueries({ queryKey: QK.orderTracking(id) });
      void qc.invalidateQueries({ queryKey: QK.myOrders });
    });

    socket.on(SocketEvents.RIDER_LOCATION_UPDATE, (data: { lat: number; lng: number }) => {
      setRiderPos({ lat: data.lat, lng: data.lng });
    });

    const onReconnectEvent = () => {
      if (!socket.connected) socket.connect();
      void qc.invalidateQueries({ queryKey: QK.order(id) });
      void qc.invalidateQueries({ queryKey: QK.orderTracking(id) });
    };
    window.addEventListener('ff:socket-reconnect', onReconnectEvent);

    return () => {
      window.removeEventListener('ff:socket-reconnect', onReconnectEvent);
      setIsSocketConnected(false);
      socket.disconnect();
    };
  }, [accessToken, id, qc]);

  const restLat = appConfig?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? RESTAURANT_LNG;
  const deliveryLat = order?.deliveryAddress?.lat ?? restLat;
  const deliveryLng = order?.deliveryAddress?.lng ?? restLng;
  const currentStep = order?.status ? STATUS_META[order.status as OrderStatus]?.step || 1 : 1;
  const statusMeta = order?.status ? STATUS_META[order.status as OrderStatus] : null;
  const isTerminal =
    order?.status === OrderStatus.DELIVERED ||
    order?.status === OrderStatus.CANCELLED ||
    order?.status === OrderStatus.DELIVERY_FAILED;

  const etaAt = tracking?.estimatedDeliveryAt || order?.estimatedDeliveryAt;
  const etaMinsRemaining = etaAt
    ? Math.max(1, Math.ceil((new Date(etaAt).getTime() - nowMs) / 60_000))
    : order?.estimatedDeliveryMinutes ?? null;

  const otpCode = typeof otpData === 'string' ? otpData : otpData?.otp ?? order?.deliveryOtp;

  const mapPoints: [number, number][] = [
    [restLat, restLng],
    [deliveryLat, deliveryLng],
    ...(riderPos ? [[riderPos.lat, riderPos.lng] as [number, number]] : []),
  ];

  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', padding: 24 }}>
        <p style={{ textAlign: 'center', marginTop: 48, color: 'var(--text-muted)' }}>Loading live tracking…</p>
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', padding: 24, textAlign: 'center' }}>
        <h2 style={{ fontSize: 18, marginTop: 48 }}>Could not load order</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Check your connection and try again.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 16 }}>
          <button onClick={() => void refetch()} style={{ padding: '10px 18px', borderRadius: 10, background: 'var(--action-bg)', color: 'var(--action-fg)', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
            Retry
          </button>
          <button onClick={() => navigate('/orders')} style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, cursor: 'pointer' }}>
            My Orders
          </button>
        </div>
      </div>
    );
  }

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

      {/* Top Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => navigate('/orders')}
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: 'none',
              border: 'none',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--text)',
              cursor: 'pointer',
            }}
            aria-label="Back"
          >
            <Icon name="left" size={20} />
          </button>
          <div>
            <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
              Order #{order?.orderNumber || '...'}
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: 'var(--ok)',
                  boxShadow: '0 0 6px var(--ok)',
                }}
              />
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-subtle)' }}>
                {statusMeta?.label || 'Live Tracking'}
              </span>
            </div>
          </div>
        </div>

        {order?.status && <StatusBadge status={order.status} />}
      </header>

      {/* Main Content */}
      <div className="app-container" style={{ flex: 1, overflowY: 'auto' }}>
        {/* Map View */}
        <div
          style={{
            position: 'relative',
            height: 220,
            borderRadius: 16,
            overflow: 'hidden',
            border: '1px solid var(--border)',
            marginBottom: 16,
          }}
        >
          <MapContainer
            center={[deliveryLat, deliveryLng]}
            zoom={14}
            style={{ height: '100%', width: '100%' }}
            zoomControl={false}
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution="&copy; OpenStreetMap"
            />
            <MapFitBounds points={mapPoints} />
            <Marker position={[restLat, restLng]} icon={storeIcon}>
              <Popup>{appConfig?.restaurantName || 'FastFood Kitchen'}</Popup>
            </Marker>
            <Marker position={[deliveryLat, deliveryLng]} icon={homeIcon}>
              <Popup>Your delivery address</Popup>
            </Marker>
            {riderPos && (
              <Marker position={[riderPos.lat, riderPos.lng]} icon={riderIcon}>
                <Popup>Rider is here</Popup>
              </Marker>
            )}
          </MapContainer>

          <div
            style={{
              position: 'absolute',
              top: 10,
              left: 10,
              zIndex: 450,
              background: 'var(--toast-bg)',
              color: 'var(--toast-fg)',
              padding: '4px 10px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: riderPos ? 'var(--ok)' : 'var(--warning)',
              }}
            />
            {riderPos ? 'Live Rider GPS Connected' : 'Waiting for live rider GPS'}
          </div>
        </div>

        {/* ETA or Terminal Status Banner */}
        {isTerminal ? (
          <div
            style={{
              padding: 16,
              borderRadius: 16,
              marginBottom: 16,
              border: `1px solid ${order.status === OrderStatus.DELIVERED ? 'var(--ok)' : 'var(--bad)'}`,
              background: order.status === OrderStatus.DELIVERED ? 'var(--ok-bg)' : 'var(--bad-bg)',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 15, color: order.status === OrderStatus.DELIVERED ? 'var(--ok)' : 'var(--bad)', marginBottom: 4 }}>
              {statusMeta?.label}
            </div>
            {(order.rejectionReason || order.failureReason) && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 10px' }}>
                {order.rejectionReason || order.failureReason}
              </p>
            )}
            <Link
              to={`/orders/${id}`}
              style={{
                display: 'inline-block',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--link)',
                textDecoration: 'none',
              }}
            >
              {order.status === OrderStatus.DELIVERED ? 'View receipt & rate order →' : 'View order details →'}
            </Link>
          </div>
        ) : etaMinsRemaining ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              borderRadius: 14,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              marginBottom: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
              <Icon name="clock" size={16} />
              <span>Estimated Delivery</span>
            </div>
            <span style={{ fontWeight: 800, fontSize: 15, color: 'var(--action-bg)' }}>
              {etaMinsRemaining <= 5 ? 'Arriving soon' : `~${etaMinsRemaining} min`}
            </span>
          </div>
        ) : null}

        {/* Delivery OTP Card (Shown when preparing, ready, rider assigned, or picked up) */}
        {otpCode &&
          (order?.status === OrderStatus.PICKED_UP ||
            order?.status === OrderStatus.RIDER_ASSIGNED ||
            order?.status === OrderStatus.READY ||
            order?.status === OrderStatus.PREPARING) && (
            <div
              style={{
                textAlign: 'center',
                border: '2px dashed var(--action-bg)',
                borderRadius: 16,
                padding: 20,
                marginBottom: 16,
                background: 'var(--bg-surface)',
              }}
            >
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--action-bg)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                Doorstep Delivery Code
              </div>
              <div
                style={{
                  fontSize: 40,
                  fontWeight: 800,
                  letterSpacing: '0.4em',
                  paddingLeft: '0.4em',
                  fontFamily: 'monospace',
                  color: 'var(--text)',
                  margin: '8px 0',
                }}
              >
                {otpCode}
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: 0 }}>
                Show this code to the rider at delivery. Don't share it with anyone else.
              </p>
            </div>
          )}

        {/* 5-Step Progress Tracker */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative', marginBottom: 20 }}>
            {/* Background connecting line */}
            <div
              style={{
                position: 'absolute',
                top: 17,
                left: '10%',
                right: '10%',
                height: 3,
                background: 'var(--border)',
                zIndex: 1,
              }}
            />

            {TRACKER_STEPS.map(step => {
              const isCompleted = step.stepNumber <= currentStep;
              const isCurrent = step.stepNumber === currentStep;

              return (
                <div
                  key={step.label}
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    flex: 1,
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: isCompleted ? 'var(--action-bg)' : 'var(--bg-surface)',
                      border: `2px solid ${isCompleted ? 'var(--action-bg)' : 'var(--border)'}`,
                      color: isCompleted ? 'var(--action-fg)' : 'var(--text-subtle)',
                      display: 'grid',
                      placeItems: 'center',
                      boxShadow: isCurrent ? '0 0 0 5px var(--ring-brand)' : 'none',
                      transition: 'background var(--dur-fast), border-color var(--dur-fast), box-shadow var(--dur-fast)',
                    }}
                  >
                    <Icon name={step.icon} size={16} />
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: isCurrent ? 700 : 500,
                      color: isCurrent ? 'var(--text)' : 'var(--text-subtle)',
                      textAlign: 'center',
                    }}
                  >
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'var(--bg-sunken)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)', marginBottom: 2 }}>
              {statusMeta?.label}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-subtle)', lineHeight: 1.4 }}>
              {statusMeta?.customerDescription}
            </div>
          </div>
        </div>

        {/* Rider Info Card (If rider assigned) */}
        {order?.rider && (
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              padding: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: 'var(--bg-sunken)',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 800,
                  fontSize: 16,
                  color: 'var(--action-bg)',
                }}
              >
                {order.rider.name?.[0] || 'R'}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>
                  {order.rider.name || 'Assigned Rider'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                  {order.rider.vehicleInfo || 'FastFood Delivery Partner'}
                </div>
              </div>
            </div>

            {order.rider.phone && (
              <a
                href={`tel:${order.rider.phone}`}
                style={{
                  padding: '8px 14px',
                  borderRadius: 10,
                  background: 'var(--bg-sunken)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  textDecoration: 'none',
                }}
              >
                <Icon name="phone" size={14} /> Call
              </a>
            )}
          </div>
        )}

        {/* Cancellation Option (When PLACED) */}
        {order?.status === OrderStatus.PLACED && (
          <div style={{ textAlign: 'center', marginTop: 12 }}>
            <button
              onClick={() => setShowCancelModal(true)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--bad)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel order...
            </button>
          </div>
        )}
      </div>

      {/* Cancel Order Modal */}
      {showCancelModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--bg-overlay)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            zIndex: 'var(--z-scrim)',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 480,
              background: 'var(--raised)',
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: 24,
              boxShadow: 'var(--shadow-3)',
            }}
          >
            <h3 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 12px', color: 'var(--text)' }}>
              Why do you want to cancel?
            </h3>
            <div style={{ display: 'grid', gap: 8, marginBottom: 20 }}>
              {['Changed my mind', 'Ordered by mistake', 'Taking too long', 'Other'].map(r => (
                <button
                  key={r}
                  onClick={() => setCancelReason(r)}
                  style={{
                    padding: '12px 16px',
                    borderRadius: 10,
                    border: `1px solid ${cancelReason === r ? 'var(--action-bg)' : 'var(--border)'}`,
                    background: cancelReason === r ? 'var(--bg-sunken)' : 'transparent',
                    color: 'var(--text)',
                    fontSize: 14,
                    fontWeight: cancelReason === r ? 700 : 500,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {r}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => setShowCancelModal(false)}
                style={{
                  flex: 1,
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Keep Order
              </button>
              <button
                onClick={() => cancelOrderMutation.mutate()}
                disabled={cancelOrderMutation.isPending}
                style={{
                  flex: 1,
                  padding: 12,
                  borderRadius: 10,
                  border: 'none',
                  background: 'var(--bad)',
                  color: 'var(--on-danger)',
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                {cancelOrderMutation.isPending ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
