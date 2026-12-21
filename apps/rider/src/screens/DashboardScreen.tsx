import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRiderAuthStore } from '@/store/auth.store';
import { useDispatchStore } from '@/store/dispatch.store';
import { calculateHaversineDistanceKm, formatMoneyCompact, RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import api from '@/lib/api';
import { Icon } from '@/components/Icon';
import RiderBottomNav from '@/components/RiderBottomNav';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { DeliveryRequestSheet } from '@/components/DeliveryRequestSheet';
import toast from 'react-hot-toast';

export default function DashboardScreen() {
  const navigate = useNavigate();
  const { rider } = useRiderAuthStore();
  const { pendingOffer, setPendingOffer } = useDispatchStore();
  const [isOnline, setIsOnline] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number } | null>(null);
  const queryClient = useQueryClient();

  const { data: appConfig } = useQuery<any>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
    staleTime: 5 * 60_000,
  });

  const { data: dashboard } = useQuery({
    queryKey: ['rider-dashboard'],
    queryFn: () => api.get('/riders/dashboard').then((r) => r.data),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (typeof dashboard?.isOnline === 'boolean') {
      setIsOnline(dashboard.isOnline);
    }
  }, [dashboard?.isOnline]);

  const { data: activeOrder } = useQuery({
    queryKey: ['rider-active-order'],
    queryFn: () => api.get('/orders/rider/active').then((r) => r.data),
    refetchInterval: 8000,
  });

  const { data: availableOrders = [] } = useQuery<any[]>({
    queryKey: ['rider-available-orders'],
    queryFn: () => api.get('/orders/available').then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: isOnline && !activeOrder?._id,
    refetchInterval: 10_000,
  });

  // Navigate to active job immediately if assigned
  useEffect(() => {
    if (activeOrder?._id) {
      navigate(`/order/${activeOrder._id}`);
    }
  }, [activeOrder?._id, navigate]);

  // Grab rider position once while online to display real pickup distances
  useEffect(() => {
    if (!isOnline || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setDriverPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => undefined,
      { timeout: 6000, maximumAge: 60_000 },
    );
  }, [isOnline]);

  // Toggle online status
  const toggleOnline = async () => {
    const newStatus = !isOnline;
    try {
      await api.post('/riders/status', { isOnline: newStatus });
      setIsOnline(newStatus);
      void queryClient.invalidateQueries({ queryKey: ['rider-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['rider-available-orders'] });
      if (newStatus) {
        toast.success('Online — ready for delivery jobs');
      } else {
        toast('Offline — paused receiving orders');
      }
    } catch {
      toast.error('Failed to update status');
    }
  };

  const acceptOrder = async (targetOrderId?: string) => {
    const orderIdToAccept = targetOrderId || pendingOffer?.orderId;
    if (!orderIdToAccept || isAccepting) return;
    setIsAccepting(true);
    try {
      await api.post(`/orders/${orderIdToAccept}/accept`);
      setPendingOffer(null);
      void queryClient.invalidateQueries({ queryKey: ['rider-active-order'] });
      void queryClient.invalidateQueries({ queryKey: ['rider-available-orders'] });
      navigate(`/order/${orderIdToAccept}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not accept order');
      if (!targetOrderId) setPendingOffer(null);
    } finally {
      setIsAccepting(false);
    }
  };

  const declineRequest = useCallback(
    (reason?: string) => {
      if (reason === 'expired') {
        toast('Delivery offer expired');
      }
      setPendingOffer(null);
    },
    [setPendingOffer],
  );

  const restLat = appConfig?.restaurantLat ?? pendingOffer?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? pendingOffer?.restaurantLng ?? RESTAURANT_LNG;
  const computedPickupDist =
    pendingOffer?.pickupDistance ||
    (driverPos
      ? `${calculateHaversineDistanceKm(driverPos.lat, driverPos.lng, restLat, restLng).toFixed(1)} km`
      : undefined);
  const dropLat = pendingOffer?.deliveryAddress?.lat;
  const dropLng = pendingOffer?.deliveryAddress?.lng;
  const computedDropDist =
    pendingOffer?.dropoffDistance ||
    (dropLat != null && dropLng != null
      ? `${calculateHaversineDistanceKm(restLat, restLng, dropLat, dropLng).toFixed(1)} km`
      : undefined);

  const unsettledCash = dashboard?.unsettledCashPaisa ?? 0;
  const totalDeliveries = dashboard?.totalDeliveries ?? 0;
  const firstName = rider?.name?.split(' ')[0] || 'Rider';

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
        <div>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
            Hi, {firstName}
          </h1>
          <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: '2px 0 0' }}>
            FastFood Dispatch Fleet
          </p>
        </div>

        {/* Presence indicator */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px',
            borderRadius: 999,
            background: isOnline ? 'var(--ok-bg)' : 'var(--bg-sunken)',
            color: isOnline ? 'var(--ok)' : 'var(--text-subtle)',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: isOnline ? 'var(--ok)' : 'var(--text-subtle)',
              boxShadow: isOnline ? '0 0 8px var(--ok)' : 'none',
            }}
          />
          <span>{isOnline ? 'ONLINE' : 'OFFLINE'}</span>
        </div>
      </header>

      {/* Main Content */}
      <div style={{ flex: 1, padding: 16, overflowY: 'auto' }}>
        {/* Large 68x40 Sunlight Online Switch Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '18px 20px',
            borderRadius: 16,
            background: 'var(--bg-surface)',
            border: `2px solid ${isOnline ? 'var(--ok)' : 'var(--border)'}`,
            marginBottom: 16,
            boxShadow: 'var(--shadow-1)',
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', marginBottom: 2 }}>
              {isOnline ? 'Ready for Deliveries' : 'You are Offline'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
              {isOnline
                ? 'System is routing incoming customer orders to you'
                : 'Toggle switch to go online and receive jobs'}
            </div>
          </div>

          {/* 68x40 High-contrast Outdoor Switch with Expanding Pulse */}
          <div style={{ position: 'relative' }}>
            {isOnline && (
              <span
                style={{
                  position: 'absolute',
                  inset: -4,
                  borderRadius: 24,
                  border: '2px solid var(--ok)',
                  opacity: 0.6,
                  animation: 'dutyPulse 2s cubic-bezier(0,0,0.2,1) infinite',
                  pointerEvents: 'none',
                }}
              />
            )}
            <button
              type="button"
              role="switch"
              aria-checked={isOnline}
              onClick={toggleOnline}
              style={{
                width: 68,
                height: 40,
                borderRadius: 20,
                background: isOnline ? 'var(--action-bg)' : 'var(--bg-sunken)',
                border: `2px solid ${isOnline ? 'var(--action-bg)' : 'var(--strong)'}`,
                position: 'relative',
                cursor: 'pointer',
                flexShrink: 0,
                padding: 0,
                transition: 'background var(--dur-base) var(--ease)',
              }}
              aria-label="Toggle Online Duty Status"
            >
              <span
                style={{
                  position: 'absolute',
                  top: 3,
                  left: isOnline ? 31 : 3,
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: 'var(--stone-0)',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
                  transition: 'left var(--dur-base) var(--ease)',
                }}
              />
            </button>
          </div>
        </div>

        {/* Stats Row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.04em' }}>
              Completed Jobs
            </div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)', marginTop: 4 }}>
              {totalDeliveries}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Total deliveries</div>
          </div>

          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.04em' }}>
              Cash in Hand
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: unsettledCash > 0 ? 'var(--warn)' : 'var(--text)',
                marginTop: 4,
              }}
            >
              {formatMoneyCompact(unsettledCash)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {unsettledCash > 0 ? 'Unsettled COD cash' : 'All cash settled'}
            </div>
          </div>
        </div>

        {/* Radar Animation / Empty State */}
        {isOnline ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '40px 20px',
              textAlign: 'center',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              marginBottom: 16,
            }}
          >
            {/* Animated Radar Pulse */}
            <div
              style={{
                position: 'relative',
                width: 100,
                height: 100,
                display: 'grid',
                placeItems: 'center',
                marginBottom: 16,
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  border: '2px solid var(--action-bg)',
                  opacity: 0.3,
                  animation: 'ping 2s cubic-bezier(0,0,0.2,1) infinite',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  inset: 14,
                  borderRadius: '50%',
                  border: '2px solid var(--action-bg)',
                  opacity: 0.5,
                  animation: 'ping 2s cubic-bezier(0,0,0.2,1) infinite 0.6s',
                }}
              />
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  background: 'var(--action-bg)',
                  color: 'var(--action-fg)',
                  display: 'grid',
                  placeItems: 'center',
                  boxShadow: '0 4px 14px rgba(194,65,12,0.4)',
                }}
              >
                <Icon name="bike" size={26} />
              </div>
            </div>

            <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
              Looking for orders...
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: 0, maxWidth: 260 }}>
              Stay on this screen. Nearby delivery orders will pop up here with sound.
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '40px 20px',
              textAlign: 'center',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              marginBottom: 16,
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: 'var(--bg-sunken)',
                color: 'var(--text-subtle)',
                display: 'grid',
                placeItems: 'center',
                marginBottom: 14,
              }}
            >
              <Icon name="ban" size={28} />
            </div>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
              You are offline
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '0 0 16px', maxWidth: 260 }}>
              Turn your switch ON above when you are on your bike and ready for runs.
            </p>
            <button
              onClick={toggleOnline}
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
              Go Online Now
            </button>
          </div>
        )}
      </div>

      {/* Available READY Orders Queue when Online */}
      {isOnline && availableOrders.length > 0 && (
        <div style={{ padding: '0 16px 16px', display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)' }}>
            Ready for Pickup ({availableOrders.length})
          </div>
          {availableOrders.map((o) => (
            <div
              key={o._id}
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 14,
                padding: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>Order #{o.orderNumber}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {o.deliveryAddress?.addressLine || 'Delivery order'}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--action-bg)', marginTop: 2 }}>
                  COD {formatMoneyCompact(o.totalPaisa)}
                </div>
              </div>
              <button
                type="button"
                disabled={isAccepting}
                onClick={() => void acceptOrder(o._id)}
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'var(--action-bg)',
                  color: 'var(--action-fg)',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: isAccepting ? 'wait' : 'pointer',
                  flexShrink: 0,
                }}
              >
                Accept
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Incoming Job 30s Sheet Modal */}
      {pendingOffer && (
        <DeliveryRequestSheet
          request={{
            orderId: pendingOffer.orderId,
            orderNumber: pendingOffer.orderNumber,
            totalPaisa: pendingOffer.totalPaisa,
            pickupAddress: pendingOffer.restaurantAddress || appConfig?.restaurantAddress,
            deliveryAddress: pendingOffer.deliveryAddress
              ? pendingOffer.deliveryAddress
              : pendingOffer.dropArea
                ? { addressLine: pendingOffer.dropArea }
                : undefined,
            pickupDistance: computedPickupDist,
            dropoffDistance: computedDropDist,
          }}
          onAccept={() => void acceptOrder()}
          onDecline={declineRequest}
          loading={isAccepting}
        />
      )}

      <RiderBottomNav active="jobs" />

      <style>{`
        @keyframes dutyPulse {
          0% { transform: scale(1); opacity: 0.8; }
          70% { transform: scale(1.12); opacity: 0; }
          100% { transform: scale(1.12); opacity: 0; }
        }
        @keyframes ping {
          75%, 100% {
            transform: scale(1.8);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
