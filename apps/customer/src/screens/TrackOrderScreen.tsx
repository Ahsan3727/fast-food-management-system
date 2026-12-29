import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useCustomerSocket } from '@/contexts/SocketContext';
import { QK } from '@/api/queryKeys';
import { SocketEvents, STATUS_META, OrderStatus } from '@fastfood/shared-types';
import { RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import api from '@/lib/api';
import { Icon } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { FoodLoader } from '@/components/FoodLoader';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';
import { TrackOrderMapCard } from '@/components/track/TrackOrderMapCard';
import { TrackStatusDetails } from '@/components/track/TrackStatusDetails';
import { TrackCancelModal } from '@/components/track/TrackCancelModal';
import { OrderPlacedCelebration } from '@/components/motion/OrderPlacedCelebration';
import toast from 'react-hot-toast';

export default function TrackOrderScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const justPlaced = Boolean((location.state as { justPlaced?: boolean } | null)?.justPlaced);
  const qc = useQueryClient();
  const { socket, connected: isSocketConnected } = useCustomerSocket();
  const { data: appConfig } = useAppConfig();
  const [riderPos, setRiderPos] = useState<{ lat: number; lng: number } | null>(null);
  const [firstRiderPos, setFirstRiderPos] = useState<{ lat: number; lng: number } | null>(null);
  const [riderUpdatedAt, setRiderUpdatedAt] = useState<number | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('Changed my mind');
  const [nowMs, setNowMs] = useState(() => Date.now());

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
    setRiderPos(null);
    setFirstRiderPos(null);
    setRiderUpdatedAt(null);
  }, [id]);

  useEffect(() => {
    if (tracking?.riderLocation) {
      const nextPos = { lat: tracking.riderLocation.lat, lng: tracking.riderLocation.lng };
      setRiderPos(nextPos);
      setRiderUpdatedAt(Date.now());
      setFirstRiderPos((prev) => prev ?? nextPos);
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

  // Subscribe to order room over the single shared SocketContext (`IN-09`)
  useEffect(() => {
    if (!socket || !id) return;

    const join = () => socket.emit('join:order', { orderId: id });
    if (socket.connected) join();

    const onRiderLocation = (data: { lat: number; lng: number }) => {
      const nextPos = { lat: data.lat, lng: data.lng };
      setRiderPos(nextPos);
      setRiderUpdatedAt(Date.now());
      setFirstRiderPos((prev) => prev ?? nextPos);
    };

    const onUnassigned = (data: { reason?: string }) => {
      setRiderPos(null);
      setFirstRiderPos(null);
      setRiderUpdatedAt(null);
      toast(data?.reason || 'Reassigning another rider for your order...', {
        id: `unassign-${id}`,
      });
      void qc.invalidateQueries({ queryKey: QK.order(id) });
      void qc.invalidateQueries({ queryKey: QK.orderOtp(id) });
      void qc.invalidateQueries({ queryKey: QK.orderTracking(id) });
    };

    const onReconnectEvent = () => {
      if (socket.connected) join();
      void qc.invalidateQueries({ queryKey: QK.order(id) });
      void qc.invalidateQueries({ queryKey: QK.orderTracking(id) });
    };

    socket.on('connect', join);
    socket.on(SocketEvents.RIDER_LOCATION_UPDATE, onRiderLocation);
    socket.on(SocketEvents.DELIVERY_UNASSIGNED, onUnassigned);
    window.addEventListener('ff:socket-reconnect', onReconnectEvent);

    return () => {
      window.removeEventListener('ff:socket-reconnect', onReconnectEvent);
      socket.off('connect', join);
      socket.off(SocketEvents.RIDER_LOCATION_UPDATE, onRiderLocation);
      socket.off(SocketEvents.DELIVERY_UNASSIGNED, onUnassigned);
      socket.emit('leave:order', { orderId: id });
    };
  }, [socket, id, qc]);

  const restLat = appConfig?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? RESTAURANT_LNG;
  const deliveryLat = order?.deliveryAddress?.lat ?? restLat;
  const deliveryLng = order?.deliveryAddress?.lng ?? restLng;
  const currentStep = order?.status ? STATUS_META[order.status as OrderStatus]?.step || 1 : 1;
  const statusMeta = order?.status ? STATUS_META[order.status as OrderStatus] : null;
  const isTerminal =
    order?.status === OrderStatus.DELIVERED ||
    order?.status === OrderStatus.CANCELLED ||
    order?.status === OrderStatus.REJECTED;
  const isDeliveryFailed = order?.status === OrderStatus.DELIVERY_FAILED;
  const restaurantPhone = appConfig?.restaurantPhone || '+923001234567';

  const etaAt = tracking?.estimatedDeliveryAt || order?.estimatedDeliveryAt;
  const etaMinsRemaining = etaAt
    ? Math.max(1, Math.ceil((new Date(etaAt).getTime() - nowMs) / 60_000))
    : order?.estimatedDeliveryMinutes ?? null;

  const otpCode = typeof otpData === 'string' ? otpData : otpData?.otp ?? order?.deliveryOtp;

  const effectiveRiderStart =
    tracking?.riderStartLocation ?? firstRiderPos ?? { lat: restLat, lng: restLng };

  const mapPoints: [number, number][] = [
    [effectiveRiderStart.lat, effectiveRiderStart.lng],
    [restLat, restLng],
    [deliveryLat, deliveryLng],
    ...(riderPos ? [[riderPos.lat, riderPos.lng] as [number, number]] : []),
  ];

  if (isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)' }}>
        <ConnectionBanner />
        <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 20px', borderBottom: '1px solid var(--border)', background: 'var(--bg-surface)' }}>
          <button
            onClick={() => navigate('/orders')}
            style={{ width: 40, height: 40, borderRadius: '50%', background: 'none', border: 'none', display: 'grid', placeItems: 'center', color: 'var(--text)', cursor: 'pointer' }}
            aria-label="Back"
          >
            <Icon name="left" size={20} />
          </button>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0, flex: 1 }}>Live Tracking</h1>
          <CustomerPageRefreshButton />
        </header>
        <FoodLoader fill label="Loading live tracking…" hints={['Checking with the kitchen', 'Locating your rider', 'Syncing live updates']} />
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
      {justPlaced && <OrderPlacedCelebration />}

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

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CustomerPageRefreshButton />
          {order?.status && <StatusBadge status={order.status} />}
        </div>
      </header>

      {/* Main Content */}
      <div className="app-container" style={{ flex: 1, overflowY: 'auto' }}>
        <TrackOrderMapCard
          restLat={restLat}
          restLng={restLng}
          deliveryLat={deliveryLat}
          deliveryLng={deliveryLng}
          restaurantName={appConfig?.restaurantName || 'FastFood Kitchen'}
          riderPos={riderPos}
          riderStartLocation={effectiveRiderStart}
          mapPoints={mapPoints}
          orderStatus={order?.status}
          etaMinsRemaining={etaMinsRemaining}
          riderUpdatedAt={riderUpdatedAt}
        />

        <TrackStatusDetails
          orderId={id}
          order={order}
          statusMeta={statusMeta}
          currentStep={currentStep}
          isDeliveryFailed={isDeliveryFailed}
          isTerminal={isTerminal}
          etaMinsRemaining={etaMinsRemaining}
          otpCode={otpCode}
          restaurantPhone={restaurantPhone}
        />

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

      <TrackCancelModal
        isOpen={showCancelModal}
        cancelReason={cancelReason}
        onSelectReason={setCancelReason}
        onClose={() => setShowCancelModal(false)}
        onConfirm={() => cancelOrderMutation.mutate()}
        isPending={cancelOrderMutation.isPending}
      />
    </div>
  );
}
